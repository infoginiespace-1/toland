import {
  MASTER_FABRICS,
  MASTER_LOTS,
  getFabricConsumptionPerPiece,
} from '@/lib/master-catalog-data';
import { buildTolandVariantSku } from '@/lib/sku-helper';
import { buildDefaultStagesPayload } from '@/lib/production-stages-helper';

function slugify(val: string): string {
  return String(val || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normLotKey(val: string): string {
  return String(val || '')
    .toLowerCase()
    .replace(/toland\s+denim\s*[—-]?\s*/gi, '')
    .replace(/lot\s+/gi, '')
    .replace(/[^a-z0-9]/g, '');
}

export async function runMasterCatalogSync(adminDb: any) {
  const summary = {
    fabrics_synced: 0,
    fabric_rolls_created: 0,
    categories_ensured: 0,
    products_created: 0,
    products_updated: 0,
    variants_created: 0,
    boms_linked: 0,
    costings_synced: 0,
    production_orders_synced: 0,
    fabric_breakdown: [] as Array<{
      code: string;
      fabric: string;
      lots_count: number;
      ready_stock_pcs: number;
      estimated_fabric_consumed_m: number;
      live_stock_m: number;
    }>,
  };

  // 1. Sync 18 Fabrics into raw_materials
  const { data: existingMaterials } = await adminDb
    .from('raw_materials')
    .select('id, name, type, stock_qty');

  const matByName = new Map<string, any>();
  for (const m of existingMaterials || []) {
    matByName.set(String(m.name || '').trim().toLowerCase(), m);
  }

  const fabricIdByName = new Map<string, string>();
  const fabricIdByCode = new Map<string, string>();

  for (const f of MASTER_FABRICS) {
    const key = f.name.trim().toLowerCase();
    const existing = matByName.get(key);
    const payload = {
      name: f.name,
      type: 'fabric',
      unit: 'meters',
      stock_qty: f.stockMeters,
      reorder_level: 100,
      unit_price: f.fabricType.toLowerCase().includes('knitted') ? 195 : 145,
      updated_at: new Date().toISOString(),
    };

    if (existing?.id) {
      await adminDb.from('raw_materials').update(payload).eq('id', existing.id);
      fabricIdByName.set(key, existing.id);
      fabricIdByCode.set(f.code, existing.id);
      summary.fabrics_synced++;
    } else {
      const { data: inserted } = await adminDb
        .from('raw_materials')
        .insert(payload)
        .select('id')
        .maybeSingle();
      if (inserted?.id) {
        fabricIdByName.set(key, inserted.id);
        fabricIdByCode.set(f.code, inserted.id);
        summary.fabrics_synced++;
      }
    }
  }

  // 2. Ensure live erp_fabric_rolls for in-stock fabrics (FAB-013, FAB-016, FAB-018)
  const { data: existingRolls } = await adminDb
    .from('erp_fabric_rolls')
    .select('id, roll_no');
  const existingRollNos = new Set((existingRolls || []).map((r: any) => String(r.roll_no || '').toUpperCase()));

  for (const f of MASTER_FABRICS.filter((x) => x.stockMeters > 0)) {
    const rollNo = `${f.code}-MAIN`;
    if (existingRollNos.has(rollNo.toUpperCase())) continue;
    const rawMatId = fabricIdByCode.get(f.code) || null;
    const rollPayload: Record<string, any> = {
      roll_no: rollNo,
      raw_material_id: rawMatId,
      mill_name: f.name,
      lot_no: f.code,
      shade: f.fabricType || 'Standard',
      gsm: f.gsm || 360,
      width_inches: f.widthInches || 58,
      initial_meters: f.stockMeters,
      current_meters: f.stockMeters,
      status: 'in_stock',
    };
    const { error: rErr } = await adminDb.from('erp_fabric_rolls').insert(rollPayload);
    if (rErr && String(rErr.message || '').includes('erp_fabric_rolls_status_check')) {
      await adminDb.from('erp_fabric_rolls').insert({ ...rollPayload, status: 'available' });
    }
    summary.fabric_rolls_created++;
  }

  // 3. Ensure Categories
  const categoryNames = Array.from(new Set(MASTER_LOTS.map((l) => l.category)));
  const { data: existingCats } = await adminDb.from('categories').select('id, name, slug');
  const catByName = new Map<string, string>();
  for (const c of existingCats || []) {
    catByName.set(String(c.name || '').trim().toLowerCase(), c.id);
  }
  for (let i = 0; i < categoryNames.length; i++) {
    const cName = categoryNames[i];
    const cKey = cName.trim().toLowerCase();
    if (!catByName.has(cKey)) {
      const { data: createdCat } = await adminDb
        .from('categories')
        .insert({
          name: cName,
          slug: slugify(cName),
          is_active: true,
          sort: i + 1,
        })
        .select('id')
        .maybeSingle();
      if (createdCat?.id) {
        catByName.set(cKey, createdCat.id);
        summary.categories_ensured++;
      }
    }
  }

  // 4. Load existing Products & Variants to preserve live stock_qty
  const { data: existingProducts } = await adminDb
    .from('products')
    .select('id, name, slug, mrp, base_price');
  const prodByNormLot = new Map<string, any>();
  const prodBySlug = new Map<string, any>();
  for (const p of existingProducts || []) {
    prodBySlug.set(String(p.slug || '').toLowerCase(), p);
    prodByNormLot.set(normLotKey(p.name), p);
  }

  const { data: existingVariants } = await adminDb
    .from('product_variants')
    .select('id, product_id, sku, color, size, stock_qty');
  const variantsByProduct = new Map<string, any[]>();
  const existingSkus = new Set<string>();
  for (const v of existingVariants || []) {
    existingSkus.add(String(v.sku || '').toUpperCase());
    const arr = variantsByProduct.get(v.product_id) || [];
    arr.push(v);
    variantsByProduct.set(v.product_id, arr);
  }

  const { data: existingProdOrders } = await adminDb
    .from('production_orders')
    .select('id, order_no');
  const existingPoNos = new Set((existingProdOrders || []).map((po: any) => String(po.order_no || '').toUpperCase()));

  const { data: existingCostings } = await adminDb
    .from('erp_costings')
    .select('id, style_code');
  const existingCostCodes = new Set((existingCostings || []).map((c: any) => String(c.style_code || '').toUpperCase()));

  const fabricStats = new Map<string, { lots: number; pcs: number; consumedM: number }>();

  // 5. Upsert all 89 Product Lots + Variants + BOMs + Costings + Production Orders
  for (const lot of MASTER_LOTS) {
    const lotNorm = normLotKey(lot.lot);
    const displayName =
      lot.lot.toLowerCase().startsWith('lot ') || lot.lot.includes('/') || lot.lot.toLowerCase().includes('linen') || lot.lot.toLowerCase().includes('print')
        ? lot.lot
        : `${lot.productType} — Lot ${lot.lot}`;

    const matchedProd =
      prodByNormLot.get(lotNorm) ||
      prodBySlug.get(slugify(displayName)) ||
      prodBySlug.get(slugify(`toland-denim-lot-${lot.lot}`));

    const catId = catByName.get(lot.category.trim().toLowerCase()) || null;
    const effectiveMrp = lot.mrp > 0 ? lot.mrp : 1299;
    const effectiveBase =
      lot.mrp > 0
        ? Math.max(lot.stdCost > 0 ? Math.ceil(lot.stdCost * 1.35) : 0, Math.round(lot.mrp * 0.78))
        : Math.max(lot.stdCost > 0 ? Math.ceil(lot.stdCost * 1.5) : 599, 599);
    const safeBase = Math.min(effectiveBase, effectiveMrp);
    const gstPercent = safeBase <= 1000 ? 5 : 12;
    const isDamage = lot.lot.toUpperCase().includes('DAMAGE') || lot.productType.toUpperCase() === 'DAMAGE';
    const hsnCode = lot.category.toLowerCase().includes('shirt') ? '620520' : '620342';

    const desc = [
      `${lot.productType} (${lot.fit} Fit)`,
      lot.fabric ? `Fabric: ${lot.fabric}` : null,
      lot.stdCost > 0 ? `Std Cost: ₹${lot.stdCost}` : null,
      `Flow: ${lot.flow} · ${lot.status}`,
    ]
      .filter(Boolean)
      .join(' | ');

    let productId = matchedProd?.id as string | undefined;

    if (productId) {
      await adminDb
        .from('products')
        .update({
          category_id: catId,
          mrp: effectiveMrp,
          base_price: matchedProd.base_price && Number(matchedProd.base_price) > 0 && Number(matchedProd.base_price) <= effectiveMrp ? matchedProd.base_price : safeBase,
          gst_percent: gstPercent,
          hsn_code: hsnCode,
          is_active: !isDamage,
          description: desc,
          updated_at: new Date().toISOString(),
        })
        .eq('id', productId);
      summary.products_updated++;
    } else {
      const { data: createdProd } = await adminDb
        .from('products')
        .insert({
          name: displayName,
          slug: `${slugify(lot.sku + '-' + lot.lot)}`,
          description: desc,
          category_id: catId,
          base_price: safeBase,
          mrp: effectiveMrp,
          gst_percent: gstPercent,
          hsn_code: hsnCode,
          is_active: !isDamage,
          is_featured: false,
        })
        .select('id')
        .maybeSingle();
      productId = createdProd?.id;
      if (productId) summary.products_created++;
    }

    if (!productId) continue;

    // Ensure missing Colour × Size variants while preserving existing stock_qty
    const existingVars = variantsByProduct.get(productId) || [];
    const existingColorSize = new Set(
      existingVars.map(
        (v: any) => `${String(v.color || 'Standard').trim().toLowerCase()}__${String(v.size || '').trim()}`
      )
    );

    const newVariantsToInsert: any[] = [];
    for (const color of lot.colours) {
      for (const size of lot.sizes) {
        const csKey = `${color.trim().toLowerCase()}__${size.trim()}`;
        if (existingColorSize.has(csKey)) continue;

        let candidateSku = buildTolandVariantSku({
          lot: lot.lot,
          color,
          size,
          garmentType: lot.category.toLowerCase().includes('short') ? 'half_pant' : 'jeans',
        });
        if (existingSkus.has(candidateSku.toUpperCase())) {
          candidateSku = `${lot.sku}-${slugify(color).slice(0, 6).toUpperCase()}-${size}`;
        }
        if (existingSkus.has(candidateSku.toUpperCase())) {
          candidateSku = `${candidateSku}-${Math.floor(10 + Math.random() * 89)}`;
        }
        existingSkus.add(candidateSku.toUpperCase());

        newVariantsToInsert.push({
          product_id: productId,
          sku: candidateSku,
          size: size.trim(),
          fit: lot.fit || 'Regular',
          color: color.trim(),
          wash: lot.fabric || 'Standard',
          price: safeBase,
          stock_qty: 0,
        });
      }
    }

    if (newVariantsToInsert.length > 0) {
      const { data: insertedVars } = await adminDb
        .from('product_variants')
        .insert(newVariantsToInsert)
        .select('id, stock_qty');
      summary.variants_created += (insertedVars || []).length;
    }

    const totalReadyPcs = existingVars.reduce((s: number, v: any) => s + Number(v.stock_qty || 0), 0);
    const consumptionPerPc = getFabricConsumptionPerPiece(lot);

    // Link BOM (product_id -> raw_material_id)
    if (lot.fabric) {
      const rawMatId = fabricIdByName.get(lot.fabric.trim().toLowerCase());
      if (rawMatId) {
        await adminDb
          .from('boms')
          .upsert(
            {
              product_id: productId,
              raw_material_id: rawMatId,
              qty_per_piece: consumptionPerPc,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'product_id,raw_material_id' }
          );
        summary.boms_linked++;

        const curStat = fabricStats.get(lot.fabric) || { lots: 0, pcs: 0, consumedM: 0 };
        curStat.lots += 1;
        curStat.pcs += totalReadyPcs;
        curStat.consumedM += Math.round(totalReadyPcs * consumptionPerPc * 100) / 100;
        fabricStats.set(lot.fabric, curStat);
      }
    }

    // Costing record
    if (lot.stdCost > 0 && !existingCostCodes.has(lot.sku.toUpperCase())) {
      await adminDb.from('erp_costings').insert({
        style_code: lot.sku,
        style_name: displayName,
        product_id: productId,
        fabric_cost: lot.stdCost,
        total_cost: lot.stdCost,
        target_selling_price: safeBase,
        notes: `Fabric: ${lot.fabric || 'N/A'} | Fit: ${lot.fit} | Flow: ${lot.flow}`,
      });
      existingCostCodes.add(lot.sku.toUpperCase());
      summary.costings_synced++;
    }

    // Production Order record + 5 sequential stages
    const poOrderNo = `PRD-${lot.sku}`;
    if (!existingPoNos.has(poOrderNo.toUpperCase())) {
      const isInProd = lot.flow === 'cutting se' || lot.status === 'In Production';
      const planned = Math.max(totalReadyPcs, isInProd ? 50 : 1);
      const completedQty = isInProd ? Math.min(totalReadyPcs, planned) : totalReadyPcs;
      const nowIso = new Date().toISOString();

      const { data: insertedPo } = await adminDb
        .from('production_orders')
        .insert({
          order_no: poOrderNo,
          product_id: productId,
          planned_qty: planned,
          completed_qty: completedQty,
          status: isInProd ? 'in_progress' : 'completed',
          notes: `Synced from Master Lot ${lot.lot} · Fabric: ${lot.fabric || 'Unassigned'} (${consumptionPerPc}m/pc)`,
        })
        .select('id')
        .single();

      if (insertedPo?.id) {
        const stagesPayload = buildDefaultStagesPayload(
          {
            id: insertedPo.id,
            status: isInProd ? 'in_progress' : 'completed',
            planned_qty: planned,
            completed_qty: completedQty,
          },
          nowIso
        );
        await adminDb.from('production_stages').insert(stagesPayload);
      }

      existingPoNos.add(poOrderNo.toUpperCase());
      summary.production_orders_synced++;
    }
  }

  for (const f of MASTER_FABRICS) {
    const st = fabricStats.get(f.name) || { lots: 0, pcs: 0, consumedM: 0 };
    summary.fabric_breakdown.push({
      code: f.code,
      fabric: f.name,
      lots_count: st.lots,
      ready_stock_pcs: st.pcs,
      estimated_fabric_consumed_m: Math.round(st.consumedM * 100) / 100,
      live_stock_m: f.stockMeters,
    });
  }

  return summary;
}
