export interface StockAdjustResult {
  ok: boolean;
  previousStock: number;
  nextStock: number;
}

/**
 * Adjusts finished product variant stock and logs a matching stock_ledger entry.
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
    .select('stock_qty')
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

  return { ok: true, previousStock, nextStock };
}

/**
 * Adjusts raw material stock and logs a matching stock_ledger entry.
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
    .select('stock_qty')
    .eq('id', rawMaterialId)
    .maybeSingle();

  if (!mat) {
    return { ok: false, previousStock: 0, nextStock: 0 };
  }

  const previousStock = Number(mat.stock_qty || 0);
  const nextStock = Math.max(0, Math.round((previousStock + delta) * 1000) / 1000);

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
