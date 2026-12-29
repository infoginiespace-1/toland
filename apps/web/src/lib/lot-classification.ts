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
    s.match(/\blot[\s\-_#]*(\d{1,4})\b/i) ||
    s.match(/(?:^|[\s\-_])(\d{1,4})(?:hp)?(?:$|[\s\-_])/i);
  if (!lotMatch?.[1]) return null;
  const num = Number(lotMatch[1]);
  return Number.isFinite(num) ? num : null;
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
