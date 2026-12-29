import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyLotGarmentCategory,
  classifyLotOrigin,
  compareLotNumbers,
  computeProductWipMap,
  extractLotNumber,
  evaluateBatchForCleanup,
  matchesLotSearch,
  resolveLotDisplay,
} from '../apps/web/src/lib/lot-classification.ts';

describe('Lot Garment Categorization, Origin & Cleanup Suite', () => {
  it('classifies Denim Jeans, Half Pant, Shirt, and Cotton/Linen accurately', () => {
    assert.equal(
      classifyLotGarmentCategory({ name: 'TOLAND Denim — Lot 12' }).key,
      'denim_jeans'
    );
    assert.equal(
      classifyLotGarmentCategory({ name: 'TOLAND Half Pant — Lot 30 (Half Pant)' }).key,
      'half_pant'
    );
    assert.equal(
      classifyLotGarmentCategory({ name: 'TOLAND Formal Check Shirt — Lot 45' }).key,
      'shirt'
    );
    assert.equal(
      classifyLotGarmentCategory({ name: 'TOLAND Cotton Lenin Trouser — Lot 58' }).key,
      'cotton_linen'
    );
    assert.equal(
      classifyLotGarmentCategory({ name: 'TOLAND Pure Cotton Chino — Lot 61' }).key,
      'cotton_linen'
    );
    // Cotton Denim should stay denim_jeans
    assert.equal(
      classifyLotGarmentCategory({ name: 'TOLAND Cotton Denim Jeans — Lot 04' }).key,
      'denim_jeans'
    );
  });

  it('extracts lot numbers cleanly across formats', () => {
    assert.equal(extractLotNumber('TOLAND Denim — Lot 34'), 34);
    assert.equal(extractLotNumber('Lot 03'), 3);
    assert.equal(extractLotNumber('30 (Half Pant)'), 30);
    assert.equal(extractLotNumber('Random Style'), null);
  });

  it('labels In-House Production vs Direct Stock (No Production)', () => {
    const prod = classifyLotOrigin(true);
    assert.equal(prod.key, 'in_house_production');
    assert.equal(prod.label, 'In-House Production');

    const direct = classifyLotOrigin(false);
    assert.equal(direct.key, 'direct_stock');
    assert.equal(direct.label, 'Direct Stock (No Production)');
  });

  it('keeps active Lot 1-79 batches and marks unrecorded Shirt/Half Pant/Cotton-Linen batches for removal without touching stock', () => {
    const keepActive = evaluateBatchForCleanup({
      id: 'b1',
      batch_no: 'BATCH-12',
      status: 'in_progress',
      product_name: 'TOLAND Denim — Lot 12',
      stages: [],
    });
    assert.equal(keepActive.action, 'keep');

    const keepWithStageWork = evaluateBatchForCleanup({
      id: 'b2',
      batch_no: 'BATCH-18',
      status: 'planned',
      product_name: 'TOLAND Denim — Lot 18',
      stages: [{ stage: 'cutting', qty_in: 120, qty_out: 118 }],
    });
    assert.equal(keepWithStageWork.action, 'keep');

    const removeUnrecordedShirt = evaluateBatchForCleanup({
      id: 'b3',
      batch_no: 'BATCH-45',
      status: 'planned',
      product_name: 'TOLAND Shirt — Lot 45',
      stages: [{ stage: 'cutting', qty_in: 0, qty_out: 0 }],
    });
    assert.equal(removeUnrecordedShirt.action, 'remove');

    const keepOutsideRange = evaluateBatchForCleanup({
      id: 'b4',
      batch_no: 'BATCH-85',
      status: 'planned',
      product_name: 'TOLAND Denim — Lot 85',
      stages: [],
    });
    assert.equal(keepOutsideRange.action, 'keep');
  });

  it('resolves Lot # badge from name, slug, or variant SKU and sorts numerically', () => {
    const fromSku = resolveLotDisplay({
      name: "TOLAND Men's Regular Fit Slub Denim",
      skus: ['TPL-DARKBLUE-34-12'],
    });
    assert.equal(fromSku.lotNumber, 12);
    assert.equal(fromSku.lotBadge, 'Lot 12');

    const fromHp = resolveLotDisplay({
      name: 'TOLAND Half Pant — Lot 30 (Half Pant)',
      slug: 'toland-half-pant-lot-30hp',
    });
    assert.equal(fromHp.lotNumber, 30);
    assert.equal(fromHp.lotBadge, 'Lot 30');

    const nums = [10, null, 2, 1, 79];
    nums.sort((a, b) => compareLotNumbers(a, b, 'asc'));
    assert.deepEqual(nums, [1, 2, 10, 79, null]);
  });

  it('matches "lot 41", "lot 66", and "lot 6" across SKU, slug, and zero-padded names', () => {
    assert.equal(
      matchesLotSearch('lot 41', {
        name: "TOLAND Men's Regular Fit Slub Denim",
        sku: 'TPL-DARKBLUE-34-41',
      }),
      true
    );
    assert.equal(
      matchesLotSearch('lot 6', {
        name: 'TOLAND Denim — Lot 06',
        sku: 'TPL-BLACK-32-06',
      }),
      true
    );
    assert.equal(
      matchesLotSearch('lot 66', {
        name: 'TOLAND Denim — Lot 06',
        sku: 'TPL-BLACK-32-06',
      }),
      false
    );
    assert.equal(extractLotNumber('TOLAND Design 70'), 70);
    assert.equal(extractLotNumber('L-70 Straight Fit'), 70);
  });

  it('computes active WIP stage and piece count per product', () => {
    const wip = computeProductWipMap([
      {
        product_id: 'prod-70',
        status: 'in_progress',
        planned_qty: 336,
        stages: [
          { stage: 'cutting', qty_in: 336, qty_out: 336, ended_at: '2026-10-03T18:00:00Z' },
          { stage: 'washing', qty_in: 335, qty_out: 335, ended_at: '2026-12-15T18:00:00Z' },
          { stage: 'finishing', qty_in: 335, qty_out: 199, started_at: '2026-12-17T09:00:00Z' },
        ],
      },
      {
        product_id: 'prod-done',
        status: 'completed',
        planned_qty: 100,
        stages: [{ stage: 'packing', qty_in: 100, qty_out: 100, ended_at: '2026-12-01T18:00:00Z' }],
      },
    ]);
    assert.equal(wip['prod-70']?.totalWipQty, 335);
    assert.equal(wip['prod-70']?.currentStageLabel, 'Press & Pack');
    assert.equal(wip['prod-done'], undefined);
  });
});
