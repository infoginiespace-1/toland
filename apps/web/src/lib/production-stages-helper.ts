export const PRODUCTION_STAGES_SEQUENCE = [
  'cutting',
  'stitching',
  'washing',
  'finishing',
  'packing',
] as const;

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
