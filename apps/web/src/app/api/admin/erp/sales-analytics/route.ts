import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import { safeSupabaseQuery } from '@/lib/accounting';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_sales_analytics', 'erp_overview', 'orders', 'erp_wholesale']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const { searchParams } = new URL(request.url);
    const range = searchParams.get('range') || 'all'; // '30d', '90d', 'all'
    const cutoffIso =
      range === '30d'
        ? new Date(Date.now() - 30 * 86400 * 1000).toISOString()
        : range === '90d'
        ? new Date(Date.now() - 90 * 86400 * 1000).toISOString()
        : null;

    // 1. Fetch D2C Orders
    let d2cQuery = supabase
      .from('orders')
      .select(`
        id,
        order_no,
        status,
        payment_method,
        payment_status,
        subtotal,
        discount,
        shipping,
        tax,
        total,
        created_at,
        order_items (
          id,
          qty,
          price,
          variant:product_variants (
            id,
            sku,
            size,
            color,
            product:products (id, name, slug)
          )
        )
      `)
      .order('created_at', { ascending: false });
    if (cutoffIso) d2cQuery = d2cQuery.gte('created_at', cutoffIso);

    let b2bQuery = supabase.from('erp_b2b_invoices').select('*').order('invoice_date', { ascending: false });
    if (cutoffIso) b2bQuery = b2bQuery.gte('created_at', cutoffIso);

    let mktQuery = supabase.from('erp_marketplace_orders').select('*').order('order_date', { ascending: false });
    if (cutoffIso) mktQuery = mktQuery.gte('created_at', cutoffIso);

    let expQuery = supabase.from('erp_expenses').select('amount');
    if (cutoffIso) expQuery = expQuery.gte('created_at', cutoffIso);

    const [d2cRes, b2bRes, mktRes, expRes, costingsRes] = await Promise.all([
      safeSupabaseQuery(d2cQuery),
      safeSupabaseQuery(b2bQuery),
      safeSupabaseQuery(mktQuery),
      safeSupabaseQuery(expQuery),
      safeSupabaseQuery(supabase.from('erp_costings').select('*').order('created_at', { ascending: false }).limit(10)),
    ]);

    const d2cOrders = (d2cRes.data || []) as any[];
    const b2bInvoices = (b2bRes.data || []) as any[];
    const mktOrders = (mktRes.data || []) as any[];
    const expenses = (expRes.data || []) as any[];
    const costings = (costingsRes.data || []) as any[];

    const avgFactoryLandedCost = (costings && costings.length > 0)
      ? costings.reduce((acc: number, c: any) => acc + (Number(c.target_cost_per_piece) || 580), 0) / costings.length
      : 580; // Standard 14oz Denim landed cost ₹580

    // Compute D2C aggregates
    let d2cRevenue = 0;
    let d2cPiecesSold = 0;
    let d2cCodCount = 0;
    let d2cCodRevenue = 0;
    let d2cPrepaidCount = 0;
    let d2cPrepaidRevenue = 0;
    let d2cDeliveredCount = 0;
    let d2cRtoCount = 0;

    const topProductsMap: Record<string, { name: string; qty: number; revenue: number }> = {};

    (d2cOrders || []).forEach((ord: any) => {
      const tot = Number(ord.total) || 0;
      d2cRevenue += tot;

      const isCod = (ord.payment_method || '').toLowerCase() === 'cod';
      if (isCod) {
        d2cCodCount++;
        d2cCodRevenue += tot;
      } else {
        d2cPrepaidCount++;
        d2cPrepaidRevenue += tot;
      }

      if (ord.status === 'delivered') d2cDeliveredCount++;
      if (ord.status === 'returned' || ord.status === 'rto') d2cRtoCount++;

      (ord.order_items || []).forEach((item: any) => {
        const q = Number(item.qty) || 1;
        const p = Number(item.price) || 0;
        d2cPiecesSold += q;

        const prodName = item.variant?.product?.name || 'Toland Denim Jeans';
        if (!topProductsMap[prodName]) {
          topProductsMap[prodName] = { name: prodName, qty: 0, revenue: 0 };
        }
        topProductsMap[prodName].qty += q;
        topProductsMap[prodName].revenue += q * p;
      });
    });

    // Compute B2B aggregates (fixing total_tax + real item qty sums)
    let b2bRevenue = 0;
    let b2bTaxCollected = 0;
    let b2bPaidTotal = 0;
    let b2bPendingTotal = 0;
    let b2bPiecesSold = 0;

    (b2bInvoices || []).forEach((inv: any) => {
      if (String(inv.status || '').toLowerCase() === 'cancelled') return;
      const gTot = Number(inv.grand_total) || 0;
      const tAmt = Number(inv.total_tax ?? inv.tax_amount) || 0;
      const pAmt = Number(inv.paid_amount) || (inv.status === 'paid' ? gTot : 0);
      const itemQtySum = Array.isArray(inv.items)
        ? inv.items.reduce((s: number, it: any) => s + (Number(it.qty) || 0), 0)
        : 0;
      const invPieces = Number(inv.total_qty) || itemQtySum;

      b2bRevenue += gTot;
      b2bTaxCollected += tAmt;
      b2bPaidTotal += pAmt;
      b2bPendingTotal += Math.max(0, gTot - pAmt);
      b2bPiecesSold += invPieces;
    });

    // Compute Marketplace aggregates
    let mktRevenue = 0;
    let mktPiecesSold = 0;
    (mktOrders || []).forEach((mo: any) => {
      const st = String(mo.order_status || '').toLowerCase();
      if (st === 'cancelled' || st === 'returned' || st === 'rto') return;
      mktRevenue += Number(mo.total_order_value) || 0;
      mktPiecesSold += Number(mo.qty) || 1;
    });

    const totalExpenses = (expenses || []).reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0);
    const totalOmniRevenue = d2cRevenue + b2bRevenue + mktRevenue;
    const totalOmniPieces = d2cPiecesSold + b2bPiecesSold + mktPiecesSold;

    // Estimated Manufacturing COGS + Recorded Factory OpEx
    const totalCogs = totalOmniPieces * avgFactoryLandedCost + totalExpenses;
    const grossEbitdaProfit = Math.round(totalOmniRevenue - totalCogs);
    const grossProfitMargin = totalOmniRevenue > 0 ? Math.round((grossEbitdaProfit / totalOmniRevenue) * 100) : 0;

    const topSellingProducts = Object.values(topProductsMap)
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 5);

    // Channel Distribution
    const channelSplit = [
      {
        channel: 'D2C Storefront',
        revenue: d2cRevenue,
        ordersCount: (d2cOrders || []).length,
        percentage: totalOmniRevenue > 0 ? Math.round((d2cRevenue / totalOmniRevenue) * 100) : 0,
        avgTicket: (d2cOrders || []).length > 0 ? Math.round(d2cRevenue / d2cOrders.length) : 0,
        pieces: d2cPiecesSold,
      },
      {
        channel: 'B2B Wholesale / Khata',
        revenue: b2bRevenue,
        ordersCount: (b2bInvoices || []).length,
        percentage: totalOmniRevenue > 0 ? Math.round((b2bRevenue / totalOmniRevenue) * 100) : 0,
        avgTicket: (b2bInvoices || []).length > 0 ? Math.round(b2bRevenue / b2bInvoices.length) : 0,
        pieces: b2bPiecesSold,
      },
      {
        channel: 'Amazon & Flipkart',
        revenue: mktRevenue,
        ordersCount: (mktOrders || []).length,
        percentage: totalOmniRevenue > 0 ? Math.round((mktRevenue / totalOmniRevenue) * 100) : 0,
        avgTicket: (mktOrders || []).length > 0 ? Math.round(mktRevenue / mktOrders.length) : 0,
        pieces: mktPiecesSold,
      },
    ];

    return NextResponse.json({
      success: true,
      summary: {
        totalOmniRevenue,
        totalOmniPieces,
        grossEbitdaProfit,
        grossProfitMargin,
        avgFactoryLandedCost: Math.round(avgFactoryLandedCost),
      },
      d2c: {
        revenue: d2cRevenue,
        ordersCount: (d2cOrders || []).length,
        piecesSold: d2cPiecesSold,
        codCount: d2cCodCount,
        codRevenue: d2cCodRevenue,
        prepaidCount: d2cPrepaidCount,
        prepaidRevenue: d2cPrepaidRevenue,
        rtoRate: (d2cOrders || []).length > 0 ? Math.round((d2cRtoCount / d2cOrders.length) * 100) : 0,
        aov: (d2cOrders || []).length > 0 ? Math.round(d2cRevenue / d2cOrders.length) : 0,
        recentOrders: (d2cOrders || []).slice(0, 10),
      },
      b2b: {
        revenue: b2bRevenue,
        invoicesCount: (b2bInvoices || []).length,
        taxCollected: b2bTaxCollected,
        paidTotal: b2bPaidTotal,
        pendingReceivables: b2bPendingTotal,
        piecesSold: b2bPiecesSold,
        recentInvoices: (b2bInvoices || []).slice(0, 10),
      },
      channelSplit,
      topSellingProducts,
    });
  } catch (error: any) {
    console.error('Error fetching sales analytics:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch sales analytics' },
      { status: 500 }
    );
  }
}
