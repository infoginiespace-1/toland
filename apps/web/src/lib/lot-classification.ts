export type GarmentCategoryKey =
  | 'denim_jeans'
  | 'half_pant'
  | 'shirt'
  | 'cotton_linen'
  | 'other';

export interface GarmentCategoryMeta {
  key: GarmentCategoryKey;
  label: string;
  shortLabel: string;
  badgeClass: string;
}

export const GARMENT_CATEGORY_META: Record<GarmentCategoryKey, GarmentCategoryMeta> = {
  denim_jeans: {
    key: 'denim_jeans',
    label: 'Denim Jeans',
    shortLabel: 'Denim Jeans',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  half_pant: {
    key: 'half_pant',
    label: 'Half Pant / Shorts',
    shortLabel: 'Half Pant',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  shirt: {
    key: 'shirt',
    label: 'Shirts',
    shortLabel: 'Shirt',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
  },
  cotton_linen: {
    key: 'cotton_linen',
    label: 'Cotton & Linen',
    shortLabel: 'Cotton / Linen',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  other: {
    key: 'other',
    label: 'Other / Misc',
    shortLabel: 'Other',
    badgeClass: 'bg-gray-100 text-gray-700 border-gray-200',
  },
};

export function classifyLotGarmentCategory(input: {
  name?: string | null;
  slug?: string | null;
  fit?: string | null;
  wash?: string | null;
  categoryName?: string | null;
}): GarmentCategoryMeta {
  const hay = [
    input.name,
    input.slug,
    input.fit,
    input.wash,
    input.categoryName,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (/half[\s-]*pant|halfpant|\bhp\b|\bshorts?\b|capri|bermuda/.test(hay)) {
    return GARMENT_CATEGORY_META.half_pant;
  }

  if (/\bshirts?\b|shirting|overshirt/.test(hay)) {
    return GARMENT_CATEGORY_META.shirt;
  }

  const hasLinenOrChino = /\blinen\b|\blenin\b|\bchino\b|\btrouser\b|\bkhaki\b|non[\s-]*denim/.test(hay);
  const hasCottonWithoutDenim =
    /\bcotton\b/.test(hay) && !/\bdenim\b|\bjeans\b/.test(hay);
  if (hasLinenOrChino || hasCottonWithoutDenim) {
    return GARMENT_CATEGORY_META.cotton_linen;
  }

  if (/\bdenim\b|\bjeans\b|cargo|baggy|selvedge|\brfd\b/.test(hay)) {
    return GARMENT_CATEGORY_META.denim_jeans;
  }

  return GARMENT_CATEGORY_META.other;
}

export function extractLotNumber(text: string | null | undefined): number | null {
  const s = String(text ?? '').trim();
  if (!s) return null;
  const lotMatch =
    s.match(/\b(?:lot|design)[\s\-_#]*(\d{1,4})\b/i) ||
    s.match(/(?:^|[\s\-_])l[\-_]?(\d{1,4})(?:hp)?(?:$|[\s\-_])/i) ||
    s.match(/(?:^|[\s\-_])(\d{1,4})(?:hp)?(?:$|[\s\-_])/i);
  if (!lotMatch?.[1]) return null;
  const num = Number(lotMatch[1]);
  return Number.isFinite(num) ? num : null;
}

export interface ResolvedLotDisplay {
  lotCode: string | null;
  lotNumber: number | null;
  lotBadge: string | null;
}

/**
 * Extracts a clean Lot # badge & numeric lot number from product name, slug, or variant SKUs (TPL-COLOR-SIZE-LOT).
 */
export function resolveLotDisplay(input: {
  name?: string | null;
  slug?: string | null;
  skus?: Array<string | null | undefined>;
}): ResolvedLotDisplay {
  const name = String(input.name ?? '').trim();
  const slug = String(input.slug ?? '').trim();

  // 1. Try explicit "Lot XX" / "Design XX" / "L-XX" in name or slug
  const explicitNameMatch = name.match(/\b(?:lot|design)[\s\-_#]*([0-9]{1,4}(?:\s*\(?hp\)?)?)/i);
  const explicitSlugMatch = slug.match(/\b(?:lot|design)[\-_]*([0-9]{1,4}(?:hp)?)\b/i);

  let lotCode: string | null = null;
  if (explicitNameMatch?.[1]) {
    lotCode = explicitNameMatch[1].replace(/[^a-z0-9]/gi, '').toUpperCase();
  } else if (explicitSlugMatch?.[1]) {
    lotCode = explicitSlugMatch[1].replace(/[^a-z0-9]/gi, '').toUpperCase();
  }

  // 2. Fallback to variant SKU 4th token: TPL-COLOR-SIZE-LOT
  if (!lotCode && Array.isArray(input.skus)) {
    for (const rawSku of input.skus) {
      const s = String(rawSku ?? '').trim().toUpperCase();
      const parts = s.split('-').filter(Boolean);
      if (parts.length === 4 && parts[0] === 'TPL' && /\d/.test(parts[3])) {
        lotCode = parts[3];
        break;
      }
    }
  }

  // 3. Fallback to standalone numeric token in name (e.g. "30 (Half Pant)")
  const lotNumber =
    extractLotNumber(lotCode) ?? extractLotNumber(name) ?? extractLotNumber(slug);

  if (!lotCode && lotNumber !== null) {
    const isHp = /half[\s-]*pant|\bhp\b/i.test(`${name} ${slug}`);
    lotCode = isHp ? `${lotNumber}HP` : String(lotNumber);
  }

  return {
    lotCode,
    lotNumber,
    lotBadge: lotCode ? `Lot ${lotCode}` : null,
  };
}

export function compareLotNumbers(
  aNum: number | null,
  bNum: number | null,
  direction: 'asc' | 'desc' = 'asc'
): number {
  if (aNum !== null && bNum !== null) {
    return direction === 'asc' ? aNum - bNum : bNum - aNum;
  }
  if (aNum !== null) return -1;
  if (bNum !== null) return 1;
  return 0;
}

export function matchesLotSearch(
  query: string,
  item: {
    name?: string | null;
    slug?: string | null;
    color?: string | null;
    size?: string | null;
    sku?: string | null;
    fit?: string | null;
    wash?: string | null;
    skus?: Array<string | null | undefined>;
  }
): boolean {
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return true;

  const lotDisplay = resolveLotDisplay({
    name: item.name,
    slug: item.slug,
    skus: item.skus || (item.sku ? [item.sku] : []),
  });

  // Explicit lot query like "lot 41", "lot-66", "#6", "lot 30hp"
  const explicitLotQuery = q.match(/^(?:lot[\s\-_#]*|#)(\d{1,4})\s*(hp)?$/i);
  if (explicitLotQuery) {
    const targetNum = Number(explicitLotQuery[1]);
    const wantsHp = Boolean(explicitLotQuery[2]);
    if (lotDisplay.lotNumber === targetNum) {
      if (!wantsHp || (lotDisplay.lotCode && lotDisplay.lotCode.includes('HP'))) {
        return true;
      }
    }
    return false;
  }

  const hay = [
    item.name,
    item.slug,
    item.color,
    item.size,
    item.sku,
    item.fit,
    item.wash,
    lotDisplay.lotBadge,
    lotDisplay.lotCode,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return hay.includes(q);
}

export type LotOriginKey = 'in_house_production' | 'direct_stock';

export interface LotOriginMeta {
  key: LotOriginKey;
  label: string;
  shortLabel: string;
  badgeClass: string;
}

export function classifyLotOrigin(hasProductionRecord: boolean): LotOriginMeta {
  if (hasProductionRecord) {
    return {
      key: 'in_house_production',
      label: 'In-House Production',
      shortLabel: 'Production Batch',
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  return {
    key: 'direct_stock',
    label: 'Direct Stock (No Production)',
    shortLabel: 'Direct Stock',
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
  };
}

export interface BatchStageSnapshot {
  stage?: string | null;
  qty_in?: number | null;
  qty_out?: number | null;
  wastage?: number | null;
  assigned_to?: string | null;
  started_at?: string | null;
  ended_at?: string | null;
}

export interface BatchCleanupCandidate {
  id: string;
  order_no?: string | null;
  batch_no?: string | null;
  status?: string | null;
  planned_qty?: number | null;
  completed_qty?: number | null;
  product_name?: string | null;
  stages?: BatchStageSnapshot[] | null;
}

export interface BatchCleanupDecision {
  id: string;
  batchLabel: string;
  productName: string;
  lotNumber: number | null;
  category: GarmentCategoryMeta;
  status: string;
  action: 'keep' | 'remove';
  reason: string;
}

export function hasActiveStageWork(stages?: BatchStageSnapshot[] | null): boolean {
  if (!Array.isArray(stages) || stages.length === 0) return false;
  return stages.some(
    (s) =>
      Number(s.qty_in || 0) > 0 ||
      Number(s.qty_out || 0) > 0 ||
      Number(s.wastage || 0) > 0 ||
      Boolean(s.ended_at) ||
      Boolean(s.assigned_to && String(s.assigned_to).trim().length > 0)
  );
}

export function evaluateBatchForCleanup(
  batch: BatchCleanupCandidate,
  opts?: {
    minLot?: number;
    maxLot?: number;
    onlyRange?: boolean;
    linkedOrderIds?: Set<string>;
  }
): BatchCleanupDecision {
  const productName = String(batch.product_name || 'Unnamed Lot').trim();
  const lotNumber = extractLotNumber(productName);
  const category = classifyLotGarmentCategory({ name: productName });
  const status = String(batch.status || 'planned').toLowerCase();
  const batchLabel = String(batch.batch_no || batch.order_no || batch.id.slice(0, 8));

  const minLot = opts?.minLot ?? 1;
  const maxLot = opts?.maxLot ?? 79;
  const onlyRange = opts?.onlyRange ?? true;

  if (onlyRange && (lotNumber === null || lotNumber < minLot || lotNumber > maxLot)) {
    return {
      id: batch.id,
      batchLabel,
      productName,
      lotNumber,
      category,
      status,
      action: 'keep',
      reason: `Outside Lot ${minLot}–${maxLot} scope`,
    };
  }

  if (status === 'in_progress') {
    return {
      id: batch.id,
      batchLabel,
      productName,
      lotNumber,
      category,
      status,
      action: 'keep',
      reason: 'Active production batch (in_progress)',
    };
  }

  if (opts?.linkedOrderIds?.has(batch.id)) {
    return {
      id: batch.id,
      batchLabel,
      productName,
      lotNumber,
      category,
      status,
      action: 'keep',
      reason: 'Linked to Karigar Job-Work Challan or QC record',
    };
  }

  if (hasActiveStageWork(batch.stages)) {
    return {
      id: batch.id,
      batchLabel,
      productName,
      lotNumber,
      category,
      status,
      action: 'keep',
      reason: 'Has recorded Cutting / Stitching / Washing / Packing stage work',
    };
  }

  return {
    id: batch.id,
    batchLabel,
    productName,
    lotNumber,
    category,
    status,
    action: 'remove',
    reason:
      category.key === 'shirt' || category.key === 'half_pant' || category.key === 'cotton_linen'
        ? `${category.label}: No cutting/stitching/washing record — keep in Stock Ledger only`
        : 'No active stage work (Cutting/Stitching/Washing) — keep in Stock Ledger only',
  };
}

export interface ProductWipSummary {
  totalWipQty: number;
  currentStageLabel: string;
  activeBatchesCount: number;
}

const STAGE_LABELS: Record<string, string> = {
  cutting: 'Cutting',
  stitching: 'Stitching',
  washing: 'Washing',
  finishing: 'Press & Pack',
  packing: 'Packing',
};

const STAGE_RANK: Record<string, number> = {
  cutting: 1,
  stitching: 2,
  washing: 3,
  finishing: 4,
  packing: 5,
};

export function computeProductWipMap(
  orders: Array<{
    product_id?: string | null;
    status?: string | null;
    planned_qty?: number | null;
    stages?: BatchStageSnapshot[] | null;
  }>
): Record<string, ProductWipSummary> {
  const result: Record<string, ProductWipSummary> = {};

  for (const o of orders || []) {
    const pid = o.product_id ? String(o.product_id) : '';
    if (!pid) continue;
    const status = String(o.status || '').toLowerCase();
    if (status === 'completed' || status === 'cancelled') continue;

    const active = status === 'in_progress' || hasActiveStageWork(o.stages);
    if (!active) continue;

    const stages = Array.isArray(o.stages) ? o.stages : [];
    const touchedStages = stages
      .filter(
        (s) =>
          Number(s.qty_in || 0) > 0 ||
          Number(s.qty_out || 0) > 0 ||
          Boolean(s.ended_at) ||
          Boolean(s.started_at)
      )
      .sort(
        (a, b) =>
          (STAGE_RANK[String(b.stage || '').toLowerCase()] || 0) -
          (STAGE_RANK[String(a.stage || '').toLowerCase()] || 0)
      );

    const topStage = touchedStages[0];
    const stageKey = String(topStage?.stage || 'cutting').toLowerCase();
    const stageLabel = STAGE_LABELS[stageKey] || 'In Production';
    const wipQty =
      Number(topStage?.qty_in || 0) ||
      Number(topStage?.qty_out || 0) ||
      Number(o.planned_qty || 0);

    if (!result[pid]) {
      result[pid] = {
        totalWipQty: 0,
        currentStageLabel: stageLabel,
        activeBatchesCount: 0,
      };
    }
    result[pid].totalWipQty += wipQty;
    result[pid].activeBatchesCount += 1;
    result[pid].currentStageLabel = stageLabel;
  }

  return result;
}
