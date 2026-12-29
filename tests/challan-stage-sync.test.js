import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  mergeAssignedMasterNames,
  computeStageDeltaPatch,
  findMatchingProductionOrderForLot,
} from '../apps/web/src/lib/challan-stage-sync.ts';
import { encodeStageAssignedWithMeta, decodeStageMeta } from '../apps/web/src/lib/production-stages-helper.ts';

describe('Karigar Challan & Work Slip -> Production Stage Sync Suite', () => {
  it('merges karigar names without duplicating or losing stage metadata', () => {
    const existing = encodeStageAssignedWithMeta('Ali Hussain', {
      wash_type: 'Sapata',
      chemical_notes: 'Challan 264',
    });
    const merged = mergeAssignedMasterNames(existing, null, 'Sanjay Prasad');
    const decoded = decodeStageMeta({ assigned_to: merged });
    assert.equal(decoded.masterName, 'Ali Hussain, Sanjay Prasad');
    assert.equal(decoded.meta.wash_type, 'Sapata');

    // Duplicate name is ignored (case-insensitive)
    const deduped = mergeAssignedMasterNames(merged, null, 'ali hussain');
    const decoded2 = decodeStageMeta({ assigned_to: deduped });
    assert.equal(decoded2.masterName, 'Ali Hussain, Sanjay Prasad');
  });

  it('computes stage delta patches cleanly for issue, return, slip upload, and delete reversal', () => {
    const now = '2026-12-29T10:00:00.000Z';

    // 1. Issue challan
    const issued = computeStageDeltaPatch(
      { qty_in: 0, qty_out: 0, wastage: 0, assigned_to: null, started_at: null, ended_at: null },
      { productionOrderId: 'po1', stage: 'stitching', karigarName: 'Satyendra', deltaIn: 100, markStarted: true, nowIso: now }
    );
    assert.equal(issued.qty_in, 100);
    assert.equal(issued.qty_out, 0);
    assert.equal(issued.started_at, now);
    assert.equal(issued.ended_at, null);
    assert.equal(issued.assigned_to, 'Satyendra');

    // 2. Return challan (completed)
    const returned = computeStageDeltaPatch(issued, {
      productionOrderId: 'po1',
      stage: 'stitching',
      karigarName: 'Satyendra',
      deltaOut: 98,
      deltaWastage: 2,
      markEnded: true,
      nowIso: '2026-12-29T18:00:00.000Z',
    });
    assert.equal(returned.qty_out, 98);
    assert.equal(returned.wastage, 2);
    assert.equal(returned.ended_at, '2026-12-29T18:00:00.000Z');

    // 3. Delete reversal clamps >= 0
    const reversed = computeStageDeltaPatch(returned, {
      productionOrderId: 'po1',
      stage: 'stitching',
      deltaIn: -120,
      deltaOut: -98,
      deltaWastage: -2,
    });
    assert.equal(reversed.qty_in, 0);
    assert.equal(reversed.qty_out, 0);
    assert.equal(reversed.wastage, 0);
  });

  it('matches production orders by product name, batch_no, or variant SKU and prefers in_progress', () => {
    const skusByProd = new Map([['p72', ['TPL-BLACK-32-72']]]);
    const orders = [
      { id: 'po-done', product_id: 'p71', batch_no: 'BATCH-71', status: 'completed', product: { name: 'TOLAND Denim' } },
      { id: 'po-active', product_id: 'p71', batch_no: 'LOT-71', status: 'in_progress', product: { name: 'TOLAND Denim' } },
      { id: 'po-sku', product_id: 'p72', batch_no: 'BATCH-A', status: 'planned', product: { name: 'TOLAND Straight Fit' } },
    ];

    const m71 = findMatchingProductionOrderForLot('71', orders, skusByProd);
    assert.equal(m71?.id, 'po-active');

    const m72 = findMatchingProductionOrderForLot('Lot 72', orders, skusByProd);
    assert.equal(m72?.id, 'po-sku');

    const m99 = findMatchingProductionOrderForLot('99', orders, skusByProd);
    assert.equal(m99, null);
  });
});
