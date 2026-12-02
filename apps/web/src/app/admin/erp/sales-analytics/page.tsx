import React from 'react';
import { createClient } from '@/lib/supabase/server';
import SalesAnalyticsManager from '@/components/admin/erp/sales-analytics-manager';

export const dynamic = 'force-dynamic';

export default async function AdminErpSalesAnalyticsPage() {
  const supabase = createClient() as any;

  // 1. Fetch D2C Orders
  const { data: d2cOrders } = await supabase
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

  // 2. Fetch B2B Invoices
  const { data: b2bInvoices } = await supabase
    .from('erp_b2b_invoices')
    .select('*')
    .order('invoice_date', { ascending: false });

  // 3. Fetch Landed Costing
  const { data: costings } = await supabase
    .from('erp_costings')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(10);

  const avgFactoryLandedCost = (costings && costings.length > 0)
    ? costings.reduce((acc: number, c: any) => acc + (Number(c.target_cost_per_piece) || 580), 0) / costings.length
    : 580;

  // Computations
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

  let b2bRevenue = 0;
  let b2bTaxCollected = 0;
  let b2bPaidTotal = 0;
  let b2bPendingTotal = 0;
  let b2bPiecesSold = 0;

  (b2bInvoices || []).forEach((inv: any) => {
    const gTot = Number(inv.grand_total) || 0;
    const tAmt = Number(inv.tax_amount) || 0;
    const pAmt = Number(inv.paid_amount) || 0;
    b2bRevenue += gTot;
    b2bTaxCollected += tAmt;
    b2bPaidTotal += pAmt;
    b2bPendingTotal += Math.max(0, gTot - pAmt);
    b2bPiecesSold += Number(inv.total_qty) || 100;
  });

  const totalOmniRevenue = d2cRevenue + b2bRevenue;
  const totalOmniPieces = d2cPiecesSold + b2bPiecesSold;
  const totalCogs = totalOmniPieces * avgFactoryLandedCost;
  const grossEbitdaProfit = Math.max(0, totalOmniRevenue - totalCogs);
  const grossProfitMargin = totalOmniRevenue > 0 ? Math.round((grossEbitdaProfit / totalOmniRevenue) * 100) : 0;

  const topSellingProducts = Object.values(topProductsMap)
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 5);

  const channelSplit = [
    {
      channel: 'D2C Storefront',
      revenue: d2cRevenue,
      ordersCount: (d2cOrders || []).length,
      percentage: totalOmniRevenue > 0 ? Math.round((d2cRevenue / totalOmniRevenue) * 100) : 50,
      avgTicket: (d2cOrders || []).length > 0 ? Math.round(d2cRevenue / d2cOrders.length) : 0,
      pieces: d2cPiecesSold,
    },
    {
      channel: 'B2B Wholesale / Khata',
      revenue: b2bRevenue,
      ordersCount: (b2bInvoices || []).length,
      percentage: totalOmniRevenue > 0 ? Math.round((b2bRevenue / totalOmniRevenue) * 100) : 50,
      avgTicket: (b2bInvoices || []).length > 0 ? Math.round(b2bRevenue / b2bInvoices.length) : 0,
      pieces: b2bPiecesSold,
    },
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
      <SalesAnalyticsManager
        initialData={{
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
        }}
      />
    </div>
  );
}
