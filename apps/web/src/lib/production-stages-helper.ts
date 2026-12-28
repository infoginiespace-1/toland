export const PRODUCTION_STAGES_SEQUENCE = [
  'cutting',
  'stitching',
  'washing',
  'finishing',
  'packing',
] as const;

export interface StageMetadata {
  // Common
  master_id?: string;
  master_name?: string;
  // Cutting
  roll_id?: string;
  roll_no?: string;
  fabric_id?: string;
  fabric_name?: string;
  shade?: string;
  issued_meters?: number;
  unused_meters?: number;
  wastage_meters?: number;
  net_used_meters?: number;
  meters_per_piece?: number;
  roll_deducted_meters?: number;
  cut_size_allocations?: Array<{
    variant_id: string;
    size: string;
    cut_qty: number;
  }>;
  // Stitching
  alter_qty?: number;
  reject_qty?: number;
  // Washing
  recipe_id?: string;
  recipe_name?: string;
  wash_type?: string;
  chemical_notes?: string;
  // Finishing
  finishing_checklist?: string;
  // Packing
  bin_id?: string;
  bin_label?: string;
  cartons_count?: number;
}

const META_MARKER = '::META::';

export function encodeStageAssignedWithMeta(
  masterName: string | null | undefined,
  meta?: StageMetadata | null
): string {
  const cleanName = String(masterName || '').trim();
  if (!meta || Object.keys(meta).length === 0) return cleanName;
  return `${cleanName}${META_MARKER}${JSON.stringify(meta)}`;
}

export function decodeStageMeta(stage: {
  assigned_to?: string | null;
  stage_metadata?: StageMetadata | null;
}): { masterName: string; meta: StageMetadata } {
  const rawAssigned = String(stage?.assigned_to || '');
  let masterName = rawAssigned;
  let parsedFromAssigned: StageMetadata = {};

  const idx = rawAssigned.indexOf(META_MARKER);
  if (idx !== -1) {
    masterName = rawAssigned.slice(0, idx).trim();
    const jsonPart = rawAssigned.slice(idx + META_MARKER.length).trim();
    try {
      parsedFromAssigned = JSON.parse(jsonPart) || {};
    } catch {
      parsedFromAssigned = {};
    }
  }

  const colMeta =
    stage?.stage_metadata && typeof stage.stage_metadata === 'object'
      ? stage.stage_metadata
      : {};

  const merged: StageMetadata = { ...parsedFromAssigned, ...colMeta };
  if (!masterName && merged.master_name) {
    masterName = String(merged.master_name);
  }
  return { masterName, meta: merged };
}

export function computeCuttingFabricMetrics(params: {
  issuedMeters: number;
  unusedMeters: number;
  wastageMeters: number;
  cutPcs: number;
}) {
  const issued = Math.max(0, Number(params.issuedMeters || 0));
  const unused = Math.min(issued, Math.max(0, Number(params.unusedMeters || 0)));
  const wastage = Math.max(0, Number(params.wastageMeters || 0));
  const cutPcs = Math.max(0, Math.round(Number(params.cutPcs || 0)));
  const netUsed = Math.round(Math.max(0, issued - unused) * 1000) / 1000;
  const metersPerPiece =
    cutPcs > 0 ? Math.round((netUsed / cutPcs) * 1000) / 1000 : 0;
  const netGarmentMeters = Math.round(Math.max(0, netUsed - wastage) * 1000) / 1000;

  return {
    issuedMeters: issued,
    unusedMeters: unused,
    wastageMeters: wastage,
    netUsedMeters: netUsed,
    metersPerPiece,
    netGarmentMeters,
  };
}

export function buildDefaultStagesPayload(
  order: {
    id: string;
    status?: string | null;
    planned_qty?: number | null;
    completed_qty?: number | null;
  },
  nowIso = new Date().toISOString()
) {
  const planned = Math.max(1, Number(order.planned_qty || 1));
  const completedQty = Number(order.completed_qty || 0);
  const isCompleted = order.status === 'completed';

  return PRODUCTION_STAGES_SEQUENCE.map((stage, idx) =>
    isCompleted
      ? {
          production_order_id: order.id,
          stage,
          qty_in: planned,
          qty_out: completedQty,
          wastage: 0,
          started_at: nowIso,
          ended_at: nowIso,
        }
      : {
          production_order_id: order.id,
          stage,
          qty_in: idx === 0 ? planned : 0,
          qty_out: 0,
          wastage: 0,
          started_at: idx === 0 ? nowIso : null,
        }
  );
}

export interface KarigarWorkSplitEntry {
  karigar_id: string;
  karigar_name?: string;
  operation_name?: string;
  qty_ok: number;
  qty_reject?: number;
  rate_per_piece?: number;
}

const STAGE_CHALLAN_PREFIX: Record<string, string> = {
  cutting: 'CH-CU',
  stitching: 'CH-ST',
  washing: 'CH-WA',
  finishing: 'CH-FI',
  packing: 'CH-PA',
};

export function buildStageChallanUpsertPayload(params: {
  productionOrderId: string;
  stage: string;
  karigarId: string;
  operationName?: string | null;
  qtyOk: number;
  qtyReject?: number;
  stageQtyIn?: number;
  ratePerPiece: number;
  markStageComplete: boolean;
  todayStr?: string;
}) {
  const stage = String(params.stage || 'stitching').toLowerCase();
  const ok = Math.max(0, Math.round(Number(params.qtyOk || 0)));
  const reject = Math.max(0, Math.round(Number(params.qtyReject || 0)));
  const issued = Math.max(ok + reject, Math.round(Number(params.stageQtyIn || 0)), ok);
  const rate = Math.max(0, Number(params.ratePerPiece || 0));
  const totalWage = Math.round(ok * rate * 100) / 100;
  const opClean = String(params.operationName || '').trim();
  const stageLabel = stage.charAt(0).toUpperCase() + stage.slice(1);
  const notesTag = opClean
    ? `Auto from ${stageLabel} Stage (${opClean})`
    : `Auto from ${stageLabel} Stage`;
  const todayStr = params.todayStr || new Date().toISOString().split('T')[0];
  const prefix = STAGE_CHALLAN_PREFIX[stage] || 'CH-JW';
  const challanNo = `${prefix}-${todayStr.replace(/-/g, '').slice(2)}-${Math.floor(100 + Math.random() * 900)}`;

  return {
    challan_no: challanNo,
    karigar_id: params.karigarId,
    production_order_id: params.productionOrderId,
    process_stage: stage,
    qty_issued: issued,
    qty_returned: ok,
    qty_rejected: reject,
    rate_per_piece: rate,
    total_wage: totalWage,
    paid_amount: 0,
    payment_status: 'unpaid',
    status: params.markStageComplete ? 'completed' : 'issued',
    issued_date: todayStr,
    notes: notesTag,
  };
}
