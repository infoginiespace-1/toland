import React from 'react';
import { createClient } from '@/lib/supabase/server';
import MarketplacesManager from '@/components/admin/erp/marketplaces-manager';

export const dynamic = 'force-dynamic';

export default async function AdminErpMarketplacesPage() {
  const supabase = createClient() as any;

  const [
    { data: orders },
    { data: settlements },
    { data: discrepancies },
    { data: skuMappings },
    { data: ecOpsRows },
  ] = await Promise.all([
    supabase
      .from('erp_marketplace_orders')
      .select('*')
      .order('created_at', { ascending: false })
      .order('order_date', { ascending: false })
      .limit(100),
    supabase
      .from('erp_marketplace_settlements')
      .select('*')
      .order('created_at', { ascending: false })
      .order('period_end', { ascending: false })
      .limit(50),
    supabase
      .from('erp_marketplace_discrepancies')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50),
    supabase
      .from('erp_ec_sku_mappings')
      .select('*')
      .order('account_code', { ascending: true })
      .order('platform_sku', { ascending: true })
      .limit(500),
    supabase
      .from('activities')
      .select('metadata')
      .eq('activity_type', 'ec_tracker_ops')
      .order('created_at', { ascending: false })
      .limit(1),
  ]);

  const ecOps = ecOpsRows?.[0]?.metadata || {
    accounts: [],
    campaigns: [],
    offers: [],
    ads: [],
  };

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

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
      <MarketplacesManager
        initialOrders={orders || []}
        initialSettlements={settlements || []}
        initialDiscrepancies={discrepancies || []}
        initialSkuMappings={skuMappings || []}
        initialEcOps={ecOps}
        initialStats={{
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
        }}
      />
    </div>
  );
}
