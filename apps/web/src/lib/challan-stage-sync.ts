import type { StageMetadata } from './production-stages-helper';

const META_MARKER = '::META::';

function decodeAssignedAndMeta(
  assignedTo?: string | null,
  stageMeta?: StageMetadata | null
): { masterName: string; meta: StageMetadata } {
  const raw = String(assignedTo || '');
  let masterName = raw;
  let parsed: StageMetadata = {};

  const idx = raw.indexOf(META_MARKER);
  if (idx !== -1) {
    masterName = raw.slice(0, idx).trim();
    const jsonPart = raw.slice(idx + META_MARKER.length).trim();
    try {
      parsed = JSON.parse(jsonPart) || {};
    } catch {
      parsed = {};
    }
  }

  const colMeta = stageMeta && typeof stageMeta === 'object' ? stageMeta : {};
  return { masterName, meta: { ...parsed, ...colMeta } };
}

function encodeAssignedAndMeta(masterName: string, meta?: StageMetadata | null): string {
  const cleanName = String(masterName || '').trim();
  if (!meta || Object.keys(meta).length === 0) return cleanName;
  return `${cleanName}${META_MARKER}${JSON.stringify(meta)}`;
}

export interface StageRowSnapshot {
  id?: string;
  qty_in?: number | null;
  qty_out?: number | null;
  wastage?: number | null;
  assigned_to?: string | null;
  stage_metadata?: StageMetadata | null;
  started_at?: string | null;
  ended_at?: string | null;
}

export interface StageSyncParams {
  productionOrderId: string;
  stage: string;
  karigarName?: string | null;
  deltaIn?: number;
  deltaOut?: number;
  deltaWastage?: number;
  markStarted?: boolean;
  markEnded?: boolean;
  nowIso?: string;
}

export function mergeAssignedMasterNames(
  existingAssignedTo: string | null | undefined,
  existingStageMeta: StageMetadata | null | undefined,
  newMasterName?: string | null
): string | null {
  const { masterName: prevName, meta } = decodeAssignedAndMeta(
    existingAssignedTo,
    existingStageMeta
  );

  const incoming = String(newMasterName || '').trim();
  const parts = prevName
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (incoming) {
    const exists = parts.some((p) => p.toLowerCase() === incoming.toLowerCase());
    if (!exists) parts.push(incoming);
  }

  const combinedName = parts.join(', ');
  if (!combinedName && Object.keys(meta).length === 0) return null;
  return encodeAssignedAndMeta(combinedName, meta);
}

export function computeStageDeltaPatch(
  current: StageRowSnapshot | null | undefined,
  params: StageSyncParams
): {
  qty_in: number;
  qty_out: number;
  wastage: number;
  assigned_to: string | null;
  started_at: string | null;
  ended_at: string | null;
} {
  const nowIso = params.nowIso || new Date().toISOString();
  const nextIn = Math.max(0, Math.round(Number(current?.qty_in || 0) + Number(params.deltaIn || 0)));
  const nextOut = Math.max(0, Math.round(Number(current?.qty_out || 0) + Number(params.deltaOut || 0)));
  const nextWastage = Math.max(
    0,
    Math.round(Number(current?.wastage || 0) + Number(params.deltaWastage || 0))
  );

  const mergedAssigned = mergeAssignedMasterNames(
    current?.assigned_to,
    current?.stage_metadata,
    params.karigarName
  );

  const shouldStart =
    Boolean(params.markStarted) ||
    Number(params.deltaIn || 0) > 0 ||
    Number(params.deltaOut || 0) > 0;

  const startedAt = current?.started_at || (shouldStart ? nowIso : null);
  const endedAt = current?.ended_at || (params.markEnded ? nowIso : null);

  return {
    qty_in: nextIn,
    qty_out: nextOut,
    wastage: nextWastage,
    assigned_to: mergedAssigned,
    started_at: startedAt,
    ended_at: endedAt,
  };
}

export async function syncChallanToProductionStage(
  db: any,
  params: StageSyncParams
): Promise<boolean> {
  if (!params.productionOrderId || !params.stage) return false;
  const stageKey = String(params.stage).trim().toLowerCase();
  const validStages = ['cutting', 'stitching', 'washing', 'finishing', 'packing'];
  if (!validStages.includes(stageKey)) return false;

  const nowIso = params.nowIso || new Date().toISOString();

  const { data: stageRow } = await db
    .from('production_stages')
    .select('id, qty_in, qty_out, wastage, assigned_to, started_at, ended_at')
    .eq('production_order_id', params.productionOrderId)
    .eq('stage', stageKey)
    .maybeSingle();

  const patch = computeStageDeltaPatch(stageRow, { ...params, nowIso });

  if (stageRow?.id) {
    const { error } = await db
      .from('production_stages')
      .update({
        ...patch,
        updated_at: nowIso,
      })
      .eq('id', stageRow.id);
    if (error) throw error;
  } else {
    const { error } = await db.from('production_stages').insert({
      production_order_id: params.productionOrderId,
      stage: stageKey,
      ...patch,
    });
    if (error) throw error;
  }

  // Promote planned batch to in_progress when real challan activity happens
  if (Number(params.deltaIn || 0) > 0 || Number(params.deltaOut || 0) > 0) {
    const { data: po } = await db
      .from('production_orders')
      .select('id, status')
      .eq('id', params.productionOrderId)
      .maybeSingle();

    if (po?.id && po.status === 'planned') {
      await db
        .from('production_orders')
        .update({ status: 'in_progress', updated_at: nowIso })
        .eq('id', po.id);
    }
  }

  return true;
}
