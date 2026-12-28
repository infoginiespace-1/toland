import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCuttingFabricMetrics,
  encodeStageAssignedWithMeta,
  decodeStageMeta,
  buildStageChallanUpsertPayload,
} from '../apps/web/src/lib/production-stages-helper.ts';

function evaluateApprovalVotes(votes, requiredCount) {
  const safeReq = Math.max(1, Math.min(3, Number(requiredCount || 2)));
  if (votes.some((v) => v.decision === 'rejected')) return 'rejected';
  const approvedCount = votes.filter((v) => v.decision === 'approved').length;
  return approvedCount >= safeReq ? 'approved' : 'pending';
}

describe('Cutting Fabric Roll Accounting & Stage Metadata Suite', () => {
  it('computes net used meters, per-piece avg, and clamps unused <= issued', () => {
    const m = computeCuttingFabricMetrics({
      issuedMeters: 150,
      unusedMeters: 25,
      wastageMeters: 4.5,
      cutPcs: 100,
    });
    assert.equal(m.netUsedMeters, 125);
    assert.equal(m.metersPerPiece, 1.25);
    assert.equal(m.wastageMeters, 4.5);
    assert.equal(m.netGarmentMeters, 120.5);

    const clamped = computeCuttingFabricMetrics({
      issuedMeters: 50,
      unusedMeters: 80,
      wastageMeters: 0,
      cutPcs: 40,
    });
    assert.equal(clamped.unusedMeters, 50);
    assert.equal(clamped.netUsedMeters, 0);
  });

  it('encodes and decodes stage metadata cleanly with fallback compatibility', () => {
    const encoded = encodeStageAssignedWithMeta('Udit Kumar', {
      roll_no: 'ROLL-012',
      net_used_meters: 127,
      meters_per_piece: 1.104,
    });
    const decoded = decodeStageMeta({ assigned_to: encoded });
    assert.equal(decoded.masterName, 'Udit Kumar');
    assert.equal(decoded.meta.roll_no, 'ROLL-012');
    assert.equal(decoded.meta.net_used_meters, 127);

    // Column stage_metadata overrides legacy assigned_to metadata
    const merged = decodeStageMeta({
      assigned_to: encoded,
      stage_metadata: { meters_per_piece: 1.15 },
    });
    assert.equal(merged.meta.meters_per_piece, 1.15);
    assert.equal(merged.meta.roll_no, 'ROLL-012');
  });
});

describe('3-Director Approvals & Sehmati Evaluation Suite', () => {
  it('stays pending until required majority (2 of 3) approves', () => {
    assert.equal(
      evaluateApprovalVotes([{ director_key: 'shubhjeet', decision: 'approved' }], 2),
      'pending'
    );
    assert.equal(
      evaluateApprovalVotes(
        [
          { director_key: 'shubhjeet', decision: 'approved' },
          { director_key: 'abhay', decision: 'approved' },
        ],
        2
      ),
      'approved'
    );
  });

  it('marks rejected immediately if any director rejects', () => {
    assert.equal(
      evaluateApprovalVotes(
        [
          { director_key: 'shubhjeet', decision: 'approved' },
          { director_key: 'sonu', decision: 'rejected' },
        ],
        2
      ),
      'rejected'
    );
  });

  it('requires all 3 approvals for unanimous (3 of 3) rules', () => {
    assert.equal(
      evaluateApprovalVotes(
        [
          { director_key: 'shubhjeet', decision: 'approved' },
          { director_key: 'abhay', decision: 'approved' },
        ],
        3
      ),
      'pending'
    );
    assert.equal(
      evaluateApprovalVotes(
        [
          { director_key: 'shubhjeet', decision: 'approved' },
          { director_key: 'abhay', decision: 'approved' },
          { director_key: 'sonu', decision: 'approved' },
        ],
        3
      ),
      'approved'
    );
  });

  it('builds stage challan payload across washing/finishing/packing with operation tag and wage calculation', () => {
    const p1 = buildStageChallanUpsertPayload({
      productionOrderId: 'ord-76',
      stage: 'washing',
      karigarId: 'kar-1',
      operationName: 'Enzyme Stone Wash',
      qtyOk: 120,
      qtyReject: 3,
      stageQtyIn: 125,
      ratePerPiece: 60,
      markStageComplete: true,
      todayStr: '2026-12-28',
    });
    assert.equal(p1.process_stage, 'washing');
    assert.equal(p1.qty_issued, 125);
    assert.equal(p1.qty_returned, 120);
    assert.equal(p1.qty_rejected, 3);
    assert.equal(p1.total_wage, 7200);
    assert.equal(p1.status, 'completed');
    assert.match(p1.challan_no, /^CH-WA-261228-/);
    assert.equal(p1.notes, 'Auto from Washing Stage (Enzyme Stone Wash)');
  });
});
