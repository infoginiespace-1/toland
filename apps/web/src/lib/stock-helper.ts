import { COPILOT_AUTHORIZED_LAST10 } from '@/lib/rbac';
import { triggerBridgeEndpoint } from '@/lib/admin-auth';
import { getEvolutionConfig, sendWhatsAppText } from '@/lib/whatsapp-provider';

export interface StockAdjustResult {
  ok: boolean;
  previousStock: number;
  nextStock: number;
}

const LOW_VARIANT_THRESHOLD = 5;

async function notifyLowStockWhatsApp(messageBody: string, metadata: Record<string, any>) {
  try {
    const evo = getEvolutionConfig();
    if (evo.enabled) {
      await Promise.allSettled(
        COPILOT_AUTHORIZED_LAST10.map((last10) => sendWhatsAppText(`91${last10}`, messageBody))
      );
      return;
    }

    const bridgeUrl =
      process.env.WHATSAPP_BRIDGE_URL || 'https://toland-whatsapp-bridge.onrender.com';
    const { createAdminClient } = await import('@/lib/supabase/admin');
    const adminDb = createAdminClient() as any;

    const rows = COPILOT_AUTHORIZED_LAST10.map((last10) => ({
      direction: 'outbound',
      phone: `91${last10}`,
      body: messageBody,
      priority: 2,
      template_key: 'low_stock_alert',
      status: 'queued',
      metadata,
    }));

    if (rows.length > 0) {
      await adminDb.from('wa_messages').insert(rows);
      triggerBridgeEndpoint('/trigger-queue').catch(() => {});
      fetch(`${bridgeUrl}/health`, { cache: 'no-store' }).catch(() => {});
    }
  } catch {
    // Non-blocking: never fail a stock update if WhatsApp alert queuing fails
  }
}

/**
 * Adjusts finished product variant stock, logs a matching stock_ledger entry,
 * and triggers a low-stock WhatsApp alert if stock crosses <= 5 pcs.
 */
export async function adjustVariantStock(
  supabase: any,
  params: {
    variantId: string;
    delta: number;
    reason: string;
    refId?: string | null;
  }
): Promise<StockAdjustResult> {
  const { variantId, delta, reason, refId = null } = params;
  if (!variantId || !Number.isFinite(delta) || delta === 0) {
    return { ok: false, previousStock: 0, nextStock: 0 };
  }

  const { data: variant } = await supabase
    .from('product_variants')
    .select('stock_qty, sku, size, color')
    .eq('id', variantId)
    .maybeSingle();

  if (!variant) {
    return { ok: false, previousStock: 0, nextStock: 0 };
  }

  const previousStock = Number(variant.stock_qty || 0);
  const nextStock = Math.max(0, Math.round(previousStock + delta));

  await supabase
    .from('product_variants')
    .update({ stock_qty: nextStock, updated_at: new Date().toISOString() })
    .eq('id', variantId);

  await supabase.from('stock_ledger').insert({
    item_type: 'finished_variant',
    item_id: variantId,
    change: delta,
    reason,
    ref_id: refId,
  });

  if (delta < 0 && previousStock > LOW_VARIANT_THRESHOLD && nextStock <= LOW_VARIANT_THRESHOLD) {
    const label = [variant.sku, variant.size, variant.color].filter(Boolean).join(' • ') || variantId;
    await notifyLowStockWhatsApp(
      `⚠️ *LOW STOCK ALERT — TOLAND DENIM*\n\n` +
        `SKU: *${label}*\n` +
        `Remaining Stock: *${nextStock} pcs* (dropped from ${previousStock})\n` +
        `Reason: ${reason}\n\n` +
        `Please plan cutting/production batch soon.`,
      { type: 'low_stock_variant', variant_id: variantId, next_stock: nextStock }
    );
  }

  return { ok: true, previousStock, nextStock };
}

/**
 * Adjusts raw material stock, logs a matching stock_ledger entry,
 * and triggers a reorder WhatsApp alert if stock drops to <= reorder_level.
 */
export async function adjustRawMaterialStock(
  supabase: any,
  params: {
    rawMaterialId: string;
    delta: number;
    reason: string;
    refId?: string | null;
  }
): Promise<StockAdjustResult> {
  const { rawMaterialId, delta, reason, refId = null } = params;
  if (!rawMaterialId || !Number.isFinite(delta) || delta === 0) {
    return { ok: false, previousStock: 0, nextStock: 0 };
  }

  const { data: mat } = await supabase
    .from('raw_materials')
    .select('stock_qty, name, unit, reorder_level')
    .eq('id', rawMaterialId)
    .maybeSingle();

  if (!mat) {
    return { ok: false, previousStock: 0, nextStock: 0 };
  }

  const previousStock = Number(mat.stock_qty || 0);
  const nextStock = Math.max(0, Math.round((previousStock + delta) * 1000) / 1000);
  const reorderLvl = Number(mat.reorder_level || 10);

  await supabase
    .from('raw_materials')
    .update({ stock_qty: nextStock, updated_at: new Date().toISOString() })
    .eq('id', rawMaterialId);

  await supabase.from('stock_ledger').insert({
    item_type: 'raw_material',
    item_id: rawMaterialId,
    change: delta,
    reason,
    ref_id: refId,
  });

  if (delta < 0 && previousStock > reorderLvl && nextStock <= reorderLvl) {
    await notifyLowStockWhatsApp(
      `⚠️ *RAW MATERIAL REORDER ALERT — TOLAND*\n\n` +
        `Material: *${mat.name || rawMaterialId}*\n` +
        `Remaining: *${nextStock} ${mat.unit || 'units'}* (Reorder Level: ${reorderLvl})\n` +
        `Reason: ${reason}`,
      { type: 'low_stock_raw_material', raw_material_id: rawMaterialId, next_stock: nextStock }
    );
  }

  return { ok: true, previousStock, nextStock };
}

/**
 * Case-insensitive variant lookup by SKU.
 */
export async function findVariantBySku(supabase: any, sku: string) {
  const cleanSku = String(sku || '').trim();
  if (!cleanSku) return null;

  const { data } = await supabase
    .from('product_variants')
    .select('id, sku, stock_qty')
    .ilike('sku', cleanSku)
    .limit(1)
    .maybeSingle();

  return data || null;
}
