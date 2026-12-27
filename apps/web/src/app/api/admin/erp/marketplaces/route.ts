import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import { adjustVariantStock, findVariantBySku } from '@/lib/stock-helper';
import { postAccountingVoucher } from '@/lib/accounting';
import { pushRecordToProductionTrackerSheet } from '@/lib/google-sheets-sync';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_marketplaces', 'erp_overview', 'erp_wholesale', 'orders']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const { searchParams } = new URL(request.url);
    const channel = searchParams.get('channel') || 'all';

    // 1. Fetch Orders
    let ordQuery = supabase
      .from('erp_marketplace_orders')
      .select('*')
      .order('created_at', { ascending: false })
      .order('order_date', { ascending: false });

    if (channel !== 'all') {
      ordQuery = ordQuery.eq('channel', channel);
    }

    const { data: orders, error: ordErr } = await ordQuery;
    if (ordErr) throw ordErr;

    // 2. Fetch Settlements
    let setQuery = supabase
      .from('erp_marketplace_settlements')
      .select('*')
      .order('created_at', { ascending: false })
      .order('period_end', { ascending: false });

    if (channel !== 'all') {
      setQuery = setQuery.eq('channel', channel);
    }

    const { data: settlements, error: setErr } = await setQuery;
    if (setErr) throw setErr;

    // 3. Fetch Discrepancies
    let discQuery = supabase
      .from('erp_marketplace_discrepancies')
      .select('*')
      .order('created_at', { ascending: false });

    if (channel !== 'all') {
      discQuery = discQuery.eq('channel', channel);
    }

    const { data: discrepancies, error: discErr } = await discQuery;
    if (discErr) throw discErr;

    // 4. Compute Metrics
    let totalGrossSales = 0;
    let totalNetPayout = 0;
    let totalDeductions = 0;
    let totalCommission = 0;
    let totalShipping = 0;
    let totalClosingFee = 0;
    let totalTdsTcs = 0;

    let amzGross = 0;
    let amzPayout = 0;
    let amzOrdersCount = 0;

    let fkGross = 0;
    let fkPayout = 0;
    let fkOrdersCount = 0;

    (settlements || []).forEach((s: any) => {
      const g = Number(s.gross_sales) || 0;
      const p = Number(s.net_bank_payout) || 0;
      const d = Number(s.total_deductions) || 0;

      totalGrossSales += g;
      totalNetPayout += p;
      totalDeductions += d;

      totalCommission += Number(s.commission_fee) || 0;
      totalShipping += Number(s.shipping_weight_fee) || 0;
      totalClosingFee += Number(s.closing_fee) || 0;
      totalTdsTcs += Number(s.tds_tcs_tax) || 0;

      if (s.channel === 'amazon') {
        amzGross += g;
        amzPayout += p;
      } else if (s.channel === 'flipkart') {
        fkGross += g;
        fkPayout += p;
      }
    });

    (orders || []).forEach((o: any) => {
      if (o.channel === 'amazon') amzOrdersCount++;
      if (o.channel === 'flipkart') fkOrdersCount++;
    });

    let openDiscrepanciesCount = 0;
    let discrepancyLossAmount = 0;

    (discrepancies || []).forEach((disc: any) => {
      if (disc.claim_status === 'flagged' || disc.claim_status === 'claim_filed') {
        openDiscrepanciesCount++;
        discrepancyLossAmount += Number(disc.excess_fee_deducted) || 0;
      }
    });

    const deductionRate = totalGrossSales > 0 ? Math.round((totalDeductions / totalGrossSales) * 100) : 0;

    return NextResponse.json({
      success: true,
      orders: orders || [],
      settlements: settlements || [],
      discrepancies: discrepancies || [],
      stats: {
        totalGrossSales,
        totalNetPayout,
        totalDeductions,
        deductionRate,
        feeBreakdown: {
          commission: totalCommission,
          shipping: totalShipping,
          closingFee: totalClosingFee,
          tdsTcs: totalTdsTcs,
        },
        amazon: {
          gross: amzGross,
          payout: amzPayout,
          ordersCount: amzOrdersCount,
          deductionRate: amzGross > 0 ? Math.round(((amzGross - amzPayout) / amzGross) * 100) : 0,
        },
        flipkart: {
          gross: fkGross,
          payout: fkPayout,
          ordersCount: fkOrdersCount,
          deductionRate: fkGross > 0 ? Math.round(((fkGross - fkPayout) / fkGross) * 100) : 0,
        },
        openDiscrepanciesCount,
        discrepancyLossAmount,
      },
    });
  } catch (error: any) {
    console.error('Error fetching marketplace data:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch marketplace data' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_marketplaces', 'erp_overview', 'erp_wholesale', 'orders']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const body = await request.json();
    const { action } = body;

    if (action === 'create_settlement') {
      const {
        channel,
        settlement_id,
        period_start,
        period_end,
        gross_sales,
        commission_fee,
        closing_fee,
        shipping_weight_fee,
        payment_gateway_fee,
        pick_pack_fee,
        tds_tcs_tax,
        other_penalties,
        bank_reference_utr,
      } = body;

      const gross = Number(gross_sales) || 0;
      const comm = Number(commission_fee) || 0;
      const close = Number(closing_fee) || 0;
      const ship = Number(shipping_weight_fee) || 0;
      const pg = Number(payment_gateway_fee) || 0;
      const pick = Number(pick_pack_fee) || 0;
      const tax = Number(tds_tcs_tax) || 0;
      const pen = Number(other_penalties) || 0;

      const totalDeductions = comm + close + ship + pg + pick + tax + pen;
      const netPayout = Math.max(0, gross - totalDeductions);

      const { data, error } = await supabase
        .from('erp_marketplace_settlements')
        .insert({
          channel: channel || 'amazon',
          settlement_id: settlement_id || `${channel?.toUpperCase()}-SETTL-${Date.now()}`,
          period_start: period_start || new Date().toISOString().split('T')[0],
          period_end: period_end || new Date().toISOString().split('T')[0],
          gross_sales: gross,
          commission_fee: comm,
          closing_fee: close,
          shipping_weight_fee: ship,
          payment_gateway_fee: pg,
          pick_pack_fee: pick,
          tds_tcs_tax: tax,
          other_penalties: pen,
          total_deductions: totalDeductions,
          net_bank_payout: netPayout,
          bank_reference_utr: bank_reference_utr || null,
        })
        .select()
        .single();

      if (error) throw error;

      if (netPayout > 0) {
        await postAccountingVoucher(supabase, {
          voucher_type: 'receipt',
          voucher_date: period_end || new Date().toISOString().split('T')[0],
          party_type: 'marketplace',
          party_name: String(channel || 'amazon').toUpperCase(),
          taxable_amount: gross,
          tds_amount: tax,
          total_amount: netPayout,
          payment_mode: 'bank_transfer',
          utr_ref: bank_reference_utr || data.settlement_id,
          source_module: 'erp_marketplaces',
          source_id: data.id,
          is_reconciled: Boolean(bank_reference_utr),
          notes: `Marketplace Settlement ${data.settlement_id} (Gross ₹${gross}, Deductions ₹${totalDeductions})`,
        });
      }

      return NextResponse.json({ success: true, settlement: data });
    }

    if (action === 'batch_orders') {
      const { orders, deduct_stock = false } = body;
      if (!Array.isArray(orders) || orders.length === 0) {
        return NextResponse.json({ error: 'Orders array required' }, { status: 400 });
      }

      // Check existing order IDs to avoid duplicate entries
      const incomingIds = orders
        .map((o: any) => String(o.marketplace_order_id || '').trim())
        .filter(Boolean);

      const { data: existingRows } = incomingIds.length
        ? await supabase
            .from('erp_marketplace_orders')
            .select('marketplace_order_id')
            .in('marketplace_order_id', incomingIds)
        : { data: [] };

      const existingSet = new Set(
        (existingRows || []).map((r: any) => String(r.marketplace_order_id).trim())
      );

      const cleanOrders = orders
        .filter((o: any) => {
          const id = String(o.marketplace_order_id || '').trim();
          return id && !existingSet.has(id);
        })
        .map((o: any) => {
          const price = Number(o.selling_price) || 0;
          const qty = Math.max(1, Number(o.qty) || 1);
          const channel = o.channel === 'flipkart' ? 'flipkart' : 'amazon';
          return {
            channel,
            marketplace_order_id: String(o.marketplace_order_id).trim(),
            sku: String(o.sku || 'TLND-DNM-SKU').trim(),
            title: String(o.title || `Toland Denim ${o.sku || ''}`).trim(),
            order_date: o.order_date || new Date().toISOString().split('T')[0],
            qty,
            selling_price: price,
            total_order_value: Number(o.total_order_value) || price * qty,
            order_status: o.order_status || 'shipped',
            fulfillment_type:
              o.fulfillment_type || (channel === 'amazon' ? 'easy_ship' : 'flipkart_fulfilled'),
            courier_partner: o.courier_partner || null,
            tracking_id: o.tracking_id || null,
            customer_city: o.customer_city || null,
            customer_state: o.customer_state || null,
          };
        });

      const skippedDuplicates = orders.length - cleanOrders.length;

      if (cleanOrders.length === 0) {
        return NextResponse.json({
          success: true,
          count: 0,
          skippedDuplicates,
          message: 'All order IDs already exist in marketplace ledger.',
        });
      }

      const { data, error } = await supabase
        .from('erp_marketplace_orders')
        .insert(cleanOrders)
        .select();

      if (error) throw error;

      // Deduct matching SKU from finished product_variants stock & log in stock_ledger
      let stockDeductedCount = 0;
      if (deduct_stock && data?.length) {
        for (const savedOrder of data) {
          if (!savedOrder.sku) continue;
          const variant = await findVariantBySku(supabase, savedOrder.sku);
          if (variant) {
            const qty = Math.max(1, Number(savedOrder.qty) || 1);
            const adj = await adjustVariantStock(supabase, {
              variantId: variant.id,
              delta: -qty,
              reason: 'marketplace_sale',
              refId: savedOrder.id,
            });
            if (adj.ok) stockDeductedCount++;
          }
        }
      }

      return NextResponse.json({
        success: true,
        count: data?.length || 0,
        skippedDuplicates,
        stockDeductedCount,
      });
    }

    if (action === 'create_discrepancy') {
      const { channel, marketplace_order_id, sku, factory_weight_g, charged_weight_g, excess_fee_deducted, notes } = body;
      const { data, error } = await supabase
        .from('erp_marketplace_discrepancies')
        .insert({
          channel,
          marketplace_order_id,
          sku,
          factory_weight_g: Number(factory_weight_g) || 650,
          charged_weight_g: Number(charged_weight_g),
          excess_fee_deducted: Number(excess_fee_deducted),
          notes,
        })
        .select()
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, discrepancy: data });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    console.error('Error creating marketplace record:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to process marketplace action' },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_marketplaces', 'erp_overview']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const body = await request.json();
    const { target = 'order', id, updates = {} } = body;

    if (!id) {
      return NextResponse.json({ error: 'Record ID is required' }, { status: 400 });
    }

    const tableMap: Record<string, string> = {
      order: 'erp_marketplace_orders',
      settlement: 'erp_marketplace_settlements',
      discrepancy: 'erp_marketplace_discrepancies',
    };
    const table = tableMap[target];
    if (!table) {
      return NextResponse.json({ error: 'Invalid target type' }, { status: 400 });
    }

    const cleanUpdates = { ...updates };
    delete cleanUpdates.id;
    delete cleanUpdates.created_at;

    let existingOrder: any = null;
    if (target === 'order' && cleanUpdates.status !== undefined) {
      const { data: prev } = await supabase
        .from('erp_marketplace_orders')
        .select('id, sku, qty, status')
        .eq('id', id)
        .maybeSingle();
      existingOrder = prev;
    }

    const { data, error } = await supabase
      .from(table)
      .update(cleanUpdates)
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;

    // Reverse stock if marketplace order transitions to returned/cancelled/rto after a recorded sale deduction
    if (target === 'order' && existingOrder && cleanUpdates.status) {
      const prevStatus = String(existingOrder.status || '').toLowerCase();
      const nextStatus = String(cleanUpdates.status || '').toLowerCase();
      const reversalStatuses = ['returned', 'cancelled', 'rto'];
      if (!reversalStatuses.includes(prevStatus) && reversalStatuses.includes(nextStatus) && existingOrder.sku) {
        const [{ data: saleEntry }, { data: revEntry }] = await Promise.all([
          supabase
            .from('stock_ledger')
            .select('id, item_id')
            .eq('ref_id', id)
            .eq('reason', 'marketplace_sale')
            .limit(1)
            .maybeSingle(),
          supabase
            .from('stock_ledger')
            .select('id')
            .eq('ref_id', id)
            .eq('reason', 'marketplace_return_reversal')
            .limit(1)
            .maybeSingle(),
        ]);

        if (saleEntry?.item_id && !revEntry) {
          await adjustVariantStock(supabase, {
            variantId: saleEntry.item_id,
            delta: Math.max(1, Number(existingOrder.qty) || 1),
            reason: 'marketplace_return_reversal',
            refId: id,
          });
        }
      }
    }

    void pushRecordToProductionTrackerSheet({
      entity: 'marketplace_order',
      recordId: data.id,
      rowKey: data.marketplace_order_id || data.id,
      fields: {
        channel: data.channel,
        marketplace_order_id: data.marketplace_order_id,
        sku: data.sku,
        qty: data.qty,
        selling_price: data.selling_price,
        status: data.status,
        tracking_no: data.tracking_no,
      },
    });

    return NextResponse.json({ success: true, record: data });
  } catch (error: any) {
    console.error('Error updating marketplace record:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to update marketplace record' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_marketplaces', 'erp_overview']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const { searchParams } = new URL(request.url);
    const target = searchParams.get('target') || 'order';
    const id = searchParams.get('id');

    const tableMap: Record<string, string> = {
      order: 'erp_marketplace_orders',
      settlement: 'erp_marketplace_settlements',
      discrepancy: 'erp_marketplace_discrepancies',
    };

    if (searchParams.get('clear_demo') === 'true') {
      await Promise.all([
        supabase.from('erp_marketplace_orders').delete().neq('id', '00000000-0000-0000-0000-000000000000'),
        supabase.from('erp_marketplace_settlements').delete().neq('id', '00000000-0000-0000-0000-000000000000'),
        supabase.from('erp_marketplace_discrepancies').delete().neq('id', '00000000-0000-0000-0000-000000000000'),
      ]);
      return NextResponse.json({ success: true, message: 'All marketplace records cleared' });
    }

    if (!id) {
      return NextResponse.json({ error: 'Record ID is required' }, { status: 400 });
    }

    const table = tableMap[target];
    if (!table) {
      return NextResponse.json({ error: 'Invalid target type' }, { status: 400 });
    }

    const { error } = await supabase.from(table).delete().eq('id', id);
    if (error) throw error;
    return NextResponse.json({ success: true, message: 'Record deleted' });
  } catch (error: any) {
    console.error('Error deleting marketplace record:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to delete marketplace record' },
      { status: 500 }
    );
  }
}
