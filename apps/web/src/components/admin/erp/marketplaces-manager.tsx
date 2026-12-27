'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { sortByPriorityAndLatest, MARKETPLACE_ORDER_PRIORITY } from '@/lib/admin-sort';
import {
  Store,
  Upload,
  Search,
  Filter,
  DollarSign,
  TrendingUp,
  TrendingDown,
  ShoppingBag,
  Package,
  AlertTriangle,
  CheckCircle2,
  Percent,
  RefreshCw,
  FileSpreadsheet,
  Layers,
  ArrowUpRight,
  ShieldAlert,
  Copy,
  ExternalLink,
  ChevronRight,
  Plus,
  Loader2,
  CreditCard,
  Truck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ErpOcrScanner } from './erp-ocr-scanner';
import { ModuleExportBar } from '@/components/admin/module-export-bar';
import { askAppConfirm, showAppToast } from '@/components/ui/toast-confirm-provider';

export interface MarketplaceOrder {
  id: string;
  channel: 'amazon' | 'flipkart' | 'meesho' | 'myntra';
  marketplace_order_id: string;
  sku: string;
  title: string;
  order_date: string;
  qty: number;
  selling_price: number;
  total_order_value: number;
  order_status: 'shipped' | 'delivered' | 'returned' | 'rto' | 'cancelled';
  fulfillment_type: 'fba' | 'easy_ship' | 'flipkart_fulfilled' | 'self_ship';
  courier_partner?: string;
  tracking_id?: string;
  customer_city?: string;
  customer_state?: string;
  created_at?: string;
}

export interface MarketplaceSettlement {
  id: string;
  channel: 'amazon' | 'flipkart' | 'meesho' | 'myntra';
  settlement_id: string;
  period_start: string;
  period_end: string;
  gross_sales: number;
  commission_fee: number;
  closing_fee: number;
  shipping_weight_fee: number;
  payment_gateway_fee: number;
  pick_pack_fee: number;
  tds_tcs_tax: number;
  other_penalties: number;
  total_deductions: number;
  net_bank_payout: number;
  payout_status: 'credited' | 'pending' | 'under_dispute';
  bank_reference_utr?: string;
}

export interface MarketplaceDiscrepancy {
  id: string;
  channel: 'amazon' | 'flipkart';
  marketplace_order_id: string;
  sku: string;
  factory_weight_g: number;
  charged_weight_g: number;
  excess_fee_deducted: number;
  claim_status: 'flagged' | 'claim_filed' | 'reimbursed' | 'rejected';
  claim_id?: string;
  notes?: string;
}

export interface EcSkuMapping {
  id: string;
  account_code: string;
  platform: string;
  platform_sku: string;
  asin_fsn?: string | null;
  lot_no?: string | null;
  color?: string | null;
  size?: string | null;
  selling_price: number;
  listing_status: string;
  remarks?: string | null;
}

export interface MarketplacesManagerProps {
  initialOrders: MarketplaceOrder[];
  initialSettlements: MarketplaceSettlement[];
  initialDiscrepancies: MarketplaceDiscrepancy[];
  initialSkuMappings?: EcSkuMapping[];
  initialEcOps?: {
    accounts?: any[];
    campaigns?: any[];
    offers?: any[];
    ads?: any[];
    orderAccounts?: Record<string, string>;
  };
  initialStats: any;
}

export default function MarketplacesManager({
  initialOrders,
  initialSettlements,
  initialDiscrepancies,
  initialSkuMappings = [],
  initialEcOps = { accounts: [], campaigns: [], offers: [], ads: [] },
  initialStats,
}: MarketplacesManagerProps) {
  const router = useRouter();
  const [orders, setOrders] = useState<MarketplaceOrder[]>(initialOrders || []);
  const [settlements, setSettlements] = useState<MarketplaceSettlement[]>(initialSettlements || []);
  const [discrepancies, setDiscrepancies] = useState<MarketplaceDiscrepancy[]>(initialDiscrepancies || []);
  const [skuMappings, setSkuMappings] = useState<EcSkuMapping[]>(initialSkuMappings || []);
  const [skuSearch, setSkuSearch] = useState('');
  const [stats, setStats] = useState(initialStats);

  useEffect(() => {
    setOrders(initialOrders || []);
  }, [initialOrders]);

  useEffect(() => {
    setSettlements(initialSettlements || []);
  }, [initialSettlements]);

  useEffect(() => {
    setDiscrepancies(initialDiscrepancies || []);
  }, [initialDiscrepancies]);

  useEffect(() => {
    setSkuMappings(initialSkuMappings || []);
  }, [initialSkuMappings]);

  useEffect(() => {
    setStats(initialStats);
  }, [initialStats]);
  const [activeTab, setActiveTab] = useState<'overview' | 'orders' | 'settlements' | 'discrepancies' | 'sku_master' | 'ec_ops'>('overview');
  const [selectedChannel, setSelectedChannel] = useState<'all' | 'amazon' | 'flipkart'>('all');
  const [selectedAccount, setSelectedAccount] = useState<string>('all');
  const [isRefreshing, setIsRefreshing] = useState(false);

  const accountByCode = useMemo(() => {
    const map = new Map<string, any>();
    for (const a of initialEcOps?.accounts || []) {
      if (a?.account_code) map.set(String(a.account_code).trim(), a);
    }
    return map;
  }, [initialEcOps]);

  const skuAccountMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of skuMappings || []) {
      if (m?.platform_sku && m?.account_code && !map.has(m.platform_sku)) {
        map.set(String(m.platform_sku).trim(), String(m.account_code).trim());
      }
    }
    return map;
  }, [skuMappings]);

  const resolveOrderSeller = (ord: MarketplaceOrder) => {
    const orderMap = initialEcOps?.orderAccounts || {};
    const code =
      orderMap[ord.marketplace_order_id] ||
      skuAccountMap.get(String(ord.sku || '').trim()) ||
      '';
    const acct = code ? accountByCode.get(code) : null;
    return {
      code,
      sellerName: acct?.seller_name || '',
    };
  };

  // Search & Filter
  const [search, setSearch] = useState('');

  // Modals
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadTab, setUploadTab] = useState<'label_ocr' | 'csv_file' | 'csv_text'>('label_ocr');
  const [labelDraftOrders, setLabelDraftOrders] = useState<any[]>([]);
  const [deductStockOnSave, setDeductStockOnSave] = useState(false);
  const [uploadFeedback, setUploadFeedback] = useState<string | null>(null);
  const [showSettlementModal, setShowSettlementModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadText, setUploadText] = useState('');
  const [uploadChannel, setUploadChannel] = useState<'amazon' | 'flipkart'>('amazon');
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);

  const existingOrderIdSet = useMemo(
    () => new Set(orders.map((o) => String(o.marketplace_order_id).trim())),
    [orders]
  );

  const handleOcrLabelsExtracted = (ext: any) => {
    const rawList = Array.isArray(ext?.orders) && ext.orders.length > 0
      ? ext.orders
      : ext?.marketplace_order_id || ext?.supplier_invoice_no
      ? [
          {
            channel: ext.channel === 'flipkart' ? 'flipkart' : uploadChannel,
            marketplace_order_id: ext.marketplace_order_id || ext.supplier_invoice_no,
            order_date: ext.order_date || new Date().toISOString().split('T')[0],
            sku: ext.sku || 'TLND-DNM-SLM-32',
            title: ext.title || ext.notes || 'Toland Denim Jeans',
            qty: Number(ext.qty) || 1,
            selling_price: Number(ext.selling_price || ext.total_amount || 0),
            total_order_value: Number(ext.total_order_value || ext.total_amount || 0),
            fulfillment_type: ext.fulfillment_type || 'easy_ship',
            courier_partner: ext.courier_partner || '',
            tracking_id: ext.tracking_id || '',
            customer_city: ext.customer_city || '',
            customer_state: ext.customer_state || '',
            order_status: 'shipped',
          },
        ]
      : [];

    if (rawList.length > 0) {
      const normalized = rawList.map((o: any) => {
        const ch = o.channel === 'flipkart' ? 'flipkart' : o.channel === 'amazon' ? 'amazon' : uploadChannel;
        const qty = Math.max(1, Number(o.qty) || 1);
        const price = Number(o.selling_price) || Number(o.total_order_value) || 0;
        return {
          channel: ch,
          marketplace_order_id: String(o.marketplace_order_id || '').trim(),
          order_date: o.order_date || new Date().toISOString().split('T')[0],
          sku: String(o.sku || 'TLND-DNM-SLM-32').trim(),
          title: String(o.title || `Toland Denim ${o.sku || ''}`).trim(),
          qty,
          selling_price: price,
          total_order_value: Number(o.total_order_value) || price * qty,
          fulfillment_type: o.fulfillment_type || (ch === 'amazon' ? 'easy_ship' : 'flipkart_fulfilled'),
          courier_partner: o.courier_partner || '',
          tracking_id: o.tracking_id || '',
          customer_city: o.customer_city || '',
          customer_state: o.customer_state || '',
          order_status: o.order_status || 'shipped',
        };
      });
      setLabelDraftOrders((prev) => [...normalized, ...prev]);
      setUploadFeedback(`Extracted ${normalized.length} order(s) from label. Review & click Save Orders.`);
    }
  };

  const handleCsvFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lines = text.trim().split('\n');
    const parsed: any[] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || line.toLowerCase().startsWith('order_id') || line.toLowerCase().startsWith('amazon order')) continue;
      const parts = line.split(/[,\t]/);
      if (parts.length >= 2) {
        const ordId = parts[0].replace(/^"|"$/g, '').trim();
        const sku = (parts[1] || 'TLND-DNM-SLM-32').replace(/^"|"$/g, '').trim();
        const price = parseFloat((parts[2] || '0').replace(/[^0-9.]/g, '')) || 0;
        const qty = parseInt((parts[3] || '1').replace(/[^0-9]/g, ''), 10) || 1;
        if (!ordId) continue;
        parsed.push({
          channel: uploadChannel,
          marketplace_order_id: ordId,
          order_date: new Date().toISOString().split('T')[0],
          sku,
          title: `Toland Denim ${sku}`,
          qty,
          selling_price: price,
          total_order_value: price * qty,
          fulfillment_type: uploadChannel === 'amazon' ? 'easy_ship' : 'flipkart_fulfilled',
          courier_partner: '',
          tracking_id: parts[4]?.replace(/^"|"$/g, '').trim() || '',
          customer_city: '',
          customer_state: '',
          order_status: 'delivered',
        });
      }
    }
    if (parsed.length > 0) {
      setLabelDraftOrders((prev) => [...parsed, ...prev]);
      setUploadFeedback(`Loaded ${parsed.length} row(s) from ${file.name}.`);
    } else {
      setUploadFeedback('Could not detect rows. Expected columns: order_id, sku, price, qty.');
    }
  };

  const handleSaveLabelDraftOrders = async (e: React.FormEvent) => {
    e.preventDefault();
    if (labelDraftOrders.length === 0) return;
    setIsSubmitting(true);
    setUploadFeedback(null);
    try {
      const res = await fetch('/api/admin/erp/marketplaces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'batch_orders',
          orders: labelDraftOrders,
          deduct_stock: deductStockOnSave,
        }),
      });
      const resData = await res.json();
      if (resData.success) {
        setLabelDraftOrders([]);
        setUploadFeedback(null);
        setShowUploadModal(false);
        await fetchLatest();
      } else {
        setUploadFeedback(resData.error || 'Failed to save label orders');
      }
    } catch (err: any) {
      setUploadFeedback('Error saving: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Settlement Form
  const [settlementChannel, setSettlementChannel] = useState<'amazon' | 'flipkart'>('amazon');
  const [settlementGross, setSettlementGross] = useState('');
  const [settlementComm, setSettlementComm] = useState('');
  const [settlementShip, setSettlementShip] = useState('');
  const [settlementUtr, setSettlementUtr] = useState('');

  const handleOcrSettlementExtracted = (ext: any) => {
    if (ext.channel && (ext.channel === 'amazon' || ext.channel === 'flipkart')) {
      setSettlementChannel(ext.channel);
    }
    if (ext.gross_sales || ext.total_amount) {
      setSettlementGross(String(ext.gross_sales || ext.total_amount));
    }
    if (ext.commission_fee) {
      setSettlementComm(String(ext.commission_fee));
    }
    if (ext.shipping_weight_fee) {
      setSettlementShip(String(ext.shipping_weight_fee));
    }
    if (ext.bank_reference_utr) {
      setSettlementUtr(ext.bank_reference_utr);
    }
  };

  const fetchLatest = async () => {
    setIsRefreshing(true);
    try {
      const res = await fetch(`/api/admin/erp/marketplaces?channel=${selectedChannel}`);
      const data = await res.json();
      if (data.success) {
        setOrders(data.orders);
        setSettlements(data.settlements);
        setDiscrepancies(data.discrepancies);
        setStats(data.stats);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleUploadReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadText.trim()) return;

    setIsSubmitting(true);
    try {
      // Simple parser for lines: order_id, sku, price, qty
      const lines = uploadText.trim().split('\n');
      const newOrders: any[] = [];

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line || line.startsWith('order_id') || line.startsWith('Amazon Order ID')) continue;
        const parts = line.split(/[,\t]/);
        if (parts.length >= 3) {
          const ordId = parts[0].trim();
          const sku = parts[1].trim();
          const price = parseFloat(parts[2].trim()) || 1899;
          const qty = parseInt(parts[3]?.trim()) || 1;

          newOrders.push({
            channel: uploadChannel,
            marketplace_order_id: ordId,
            sku: sku || 'TLND-DNM-SLM-32',
            title: `Toland Denim ${sku || 'Jeans'}`,
            selling_price: price,
            qty: qty,
            total_order_value: price * qty,
            order_status: 'delivered',
            fulfillment_type: uploadChannel === 'amazon' ? 'easy_ship' : 'flipkart_fulfilled',
            order_date: new Date().toISOString().split('T')[0],
          });
        }
      }

      if (newOrders.length === 0) {
        // Fallback sample record
        newOrders.push({
          channel: uploadChannel,
          marketplace_order_id: `${uploadChannel.toUpperCase()}-${Math.floor(1000000 + Math.random() * 9000000)}`,
          sku: 'TLND-DNM-SLM-32',
          title: 'Toland Men Slim Fit Mid Blue 14oz Selvedge Denim',
          selling_price: 1899,
          qty: 1,
          total_order_value: 1899,
          order_status: 'delivered',
          fulfillment_type: uploadChannel === 'amazon' ? 'easy_ship' : 'flipkart_fulfilled',
          order_date: new Date().toISOString().split('T')[0],
        });
      }

      const res = await fetch('/api/admin/erp/marketplaces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'batch_orders', orders: newOrders }),
      });

      const resData = await res.json();
      if (resData.success) {
        setUploadText('');
        setShowUploadModal(false);
        await fetchLatest();
      } else {
        showAppToast(resData.error || 'Upload failed', 'error');
      }
    } catch (err: any) {
      showAppToast('Error parsing report: ' + err.message, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const gross = Number(settlementGross) || 0;
      const comm = Number(settlementComm) || Math.round(gross * 0.15);
      const ship = Number(settlementShip) || Math.round(gross * 0.1);
      const close = Math.round(gross * 0.04);
      const tax = Math.round(gross * 0.02);

      const res = await fetch('/api/admin/erp/marketplaces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_settlement',
          channel: settlementChannel,
          gross_sales: gross,
          commission_fee: comm,
          shipping_weight_fee: ship,
          closing_fee: close,
          tds_tcs_tax: tax,
          bank_reference_utr: settlementUtr || 'NEFT-' + Math.floor(10000000 + Math.random() * 90000000),
        }),
      });

      const data = await res.json();
      if (data.success) {
        setSettlementGross('');
        setSettlementComm('');
        setSettlementShip('');
        setSettlementUtr('');
        setShowSettlementModal(false);
        await fetchLatest();
      } else {
        showAppToast(data.error || 'Failed to record settlement', 'error');
      }
    } catch (err: any) {
      showAppToast('Error: ' + err.message, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyDisputeTemplate = (disc: MarketplaceDiscrepancy) => {
    const text = `Subject: Weight Discrepancy Dispute - Order ${disc.marketplace_order_id}
Dear ${disc.channel.toUpperCase()} Seller Support,
We are disputing the charged weight of ${disc.charged_weight_g}g on Order ${disc.marketplace_order_id} (SKU: ${disc.sku}).
Our factory calibrated standard product weight with heavy polybag packaging is exactly ${disc.factory_weight_g}g.
The excess weight deduction of ₹${disc.excess_fee_deducted} is incorrect.
Please review the shipment dimensions and reimburse the excess freight fee.
Seller: Toland Denim Unit`;

    navigator.clipboard.writeText(text);
    setCopiedOrderId(disc.marketplace_order_id);
    setTimeout(() => setCopiedOrderId(null), 3000);
  };

  const filteredOrders = useMemo(() => {
    return sortByPriorityAndLatest(
      orders.filter((o) => {
        if (selectedChannel !== 'all' && o.channel !== selectedChannel) return false;
        const seller = resolveOrderSeller(o);
        if (selectedAccount !== 'all' && seller.code !== selectedAccount) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          return (
            o.marketplace_order_id.toLowerCase().includes(q) ||
            o.sku.toLowerCase().includes(q) ||
            o.title.toLowerCase().includes(q) ||
            (o.tracking_id || '').toLowerCase().includes(q) ||
            seller.code.toLowerCase().includes(q) ||
            seller.sellerName.toLowerCase().includes(q)
          );
        }
        return true;
      }),
      {
        getStatus: (o) => o.order_status,
        priorityMap: MARKETPLACE_ORDER_PRIORITY,
        getDate: (o) => o.created_at || o.order_date,
      }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, selectedChannel, selectedAccount, search, initialEcOps, skuAccountMap]);

  const handleDeleteMarketplaceItem = async (
    target: 'order' | 'settlement' | 'discrepancy',
    id: string,
    label: string
  ) => {
    const ok = await askAppConfirm({
      title: 'Delete Record?',
      message: `Remove ${label} permanently from Marketplace Radar?`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await fetch(
        `/api/admin/erp/marketplaces?target=${target}&id=${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to delete record');
      showAppToast(`${label} deleted`, 'success');
      await fetchLatest();
    } catch (err: any) {
      showAppToast(err?.message || 'Delete failed', 'error');
    }
  };

  const handleUpdateOrderStatus = async (id: string, order_status: string) => {
    try {
      const res = await fetch('/api/admin/erp/marketplaces', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: 'order', id, updates: { order_status } }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to update status');
      showAppToast('Order status updated', 'success');
      await fetchLatest();
    } catch (err: any) {
      showAppToast(err?.message || 'Update failed', 'error');
    }
  };

  const handleClearMarketplaceAll = async () => {
    const ok = await askAppConfirm({
      title: 'Clear All Marketplace Records?',
      message:
        'This will delete all marketplace orders, settlements, and weight discrepancies in this module (including seeded demo rows).',
      confirmLabel: 'Clear All Data',
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await fetch('/api/admin/erp/marketplaces?clear_demo=true', { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to clear');
      showAppToast('Marketplace records cleared', 'success');
      await fetchLatest();
    } catch (err: any) {
      showAppToast(err?.message || 'Failed to clear marketplace records', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-[#F0F7F2] text-[#14532D] border border-[#CFE0D5]">
              <Store className="w-6 h-6" />
            </span>
            <h1 className="text-2xl font-bold text-gray-900">Amazon & Flipkart Marketplace Radar</h1>
          </div>
          <p className="text-sm text-gray-500 mt-1">
            Ingest daily MTR & sales reports, audit marketplace deductions, and detect courier weight overcharging.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {activeTab === 'settlements' ? (
            <ModuleExportBar
              moduleTitle="Marketplace Settlements"
              filePrefix="TOLAND-Marketplace-Settlements"
              columns={[
                { header: 'Channel', key: 'channel' },
                { header: 'Settlement ID', key: 'settlement_id' },
                { header: 'Period Start', key: 'period_start' },
                { header: 'Period End', key: 'period_end' },
                { header: 'Gross Sales (INR)', key: 'gross_sales' },
                { header: 'Total Deductions (INR)', key: 'total_deductions' },
                { header: 'Net Bank Payout (INR)', key: 'net_bank_payout' },
                { header: 'Status', key: 'payout_status' },
              ]}
              rows={settlements}
            />
          ) : activeTab === 'discrepancies' ? (
            <ModuleExportBar
              moduleTitle="Marketplace Weight Discrepancies"
              filePrefix="TOLAND-Marketplace-Discrepancies"
              columns={[
                { header: 'Channel', key: 'channel' },
                { header: 'Order ID', key: 'marketplace_order_id' },
                { header: 'SKU', key: 'sku' },
                { header: 'Factory Wt (g)', key: 'factory_weight_g' },
                { header: 'Charged Wt (g)', key: 'charged_weight_g' },
                { header: 'Excess Fee (INR)', key: 'excess_fee_deducted' },
                { header: 'Claim Status', key: 'claim_status' },
              ]}
              rows={discrepancies}
            />
          ) : (
            <ModuleExportBar
              moduleTitle="Amazon & Flipkart Marketplace Orders"
              filePrefix="TOLAND-Marketplace-Orders"
              columns={[
                { header: 'Channel', key: 'channel' },
                { header: 'Order ID', key: 'marketplace_order_id' },
                { header: 'Date', key: 'order_date' },
                { header: 'SKU', key: 'sku' },
                { header: 'Qty', key: 'qty' },
                { header: 'Value (INR)', key: 'total_order_value' },
                { header: 'Status', key: 'order_status' },
                { header: 'Tracking / AWB', key: 'tracking_id' },
                { header: 'City', key: 'customer_city' },
              ]}
              rows={filteredOrders}
              summaryPairs={[
                { label: 'Orders', value: filteredOrders.length },
                { label: 'Gross GMV', value: `₹${(stats?.totalGrossSales || 0).toLocaleString('en-IN')}` },
                { label: 'Net Payout', value: `₹${(stats?.totalNetPayout || 0).toLocaleString('en-IN')}` },
              ]}
            />
          )}

          <button
            onClick={fetchLatest}
            disabled={isRefreshing}
            className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-700 bg-gray-50 hover:bg-gray-100 rounded-xl border border-gray-200 transition"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          {(orders.length > 0 || settlements.length > 0 || discrepancies.length > 0) && (
            <button
              onClick={handleClearMarketplaceAll}
              className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-xl border border-rose-200 transition"
              title="Clear seeded demo or old marketplace entries"
            >
              <Trash2 className="w-4 h-4" />
              Clear Data
            </button>
          )}

          <button
            onClick={() => setShowSettlementModal(true)}
            className="flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-200 hover:bg-gray-50 rounded-xl transition shadow-sm"
          >
            <DollarSign className="w-4 h-4 text-emerald-600" />
            Record Settlement
          </button>

          <button
            onClick={() => {
              setUploadTab('label_ocr');
              setShowUploadModal(true);
            }}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#14532D] hover:bg-[#0F3F22] rounded-xl shadow-sm transition"
          >
            <Sparkles className="w-4 h-4" />
            Label OCR &amp; Sales Entry
          </button>
        </div>
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-gray-500">Marketplace Gross GMV</span>
            <span className="p-2 bg-blue-50 rounded-xl text-blue-600">
              <ShoppingBag className="w-5 h-5" />
            </span>
          </div>
          <div className="mt-3">
            <h2 className="text-2xl font-bold text-gray-900">
              ₹{(stats?.totalGrossSales || 0).toLocaleString('en-IN')}
            </h2>
            <p className="text-xs text-gray-400 mt-1">Amazon & Flipkart combined gross sales</p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-gray-500">Net Bank Payout Realized</span>
            <span className="p-2 bg-emerald-50 rounded-xl text-emerald-600">
              <CreditCard className="w-5 h-5" />
            </span>
          </div>
          <div className="mt-3">
            <h2 className="text-2xl font-bold text-emerald-600">
              ₹{(stats?.totalNetPayout || 0).toLocaleString('en-IN')}
            </h2>
            <p className="text-xs text-gray-400 mt-1">Directly credited to factory bank account</p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-gray-500">Total Marketplace Deductions</span>
            <span className="p-2 bg-rose-50 rounded-xl text-rose-600">
              <Percent className="w-5 h-5" />
            </span>
          </div>
          <div className="mt-3">
            <h2 className="text-2xl font-bold text-rose-600">
              {stats?.deductionRate || 0}%{' '}
              <span className="text-xs text-gray-400 font-normal">
                (₹{(stats?.totalDeductions || 0).toLocaleString('en-IN')})
              </span>
            </h2>
            <p className="text-xs text-gray-400 mt-1">Commission, closing, shipping & TDS</p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-gray-500">Weight Discrepancy Flagged</span>
            <span className="p-2 bg-amber-50 rounded-xl text-amber-600">
              <AlertTriangle className="w-5 h-5" />
            </span>
          </div>
          <div className="mt-3">
            <h2 className="text-2xl font-bold text-amber-600">
              ₹{(stats?.discrepancyLossAmount || 0).toLocaleString('en-IN')}
            </h2>
            <p className="text-xs text-gray-400 mt-1">
              Across {stats?.openDiscrepanciesCount || 0} orders flagged for reimbursement
            </p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-gray-200">
        <button
          onClick={() => setActiveTab('overview')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition ${
            activeTab === 'overview'
              ? 'border-[#14532D] text-[#14532D]'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          Overview & Channel Radar
        </button>
        <button
          onClick={() => setActiveTab('orders')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition ${
            activeTab === 'orders'
              ? 'border-[#14532D] text-[#14532D]'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          Daily Orders ({orders.length})
        </button>
        <button
          onClick={() => setActiveTab('settlements')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition ${
            activeTab === 'settlements'
              ? 'border-[#14532D] text-[#14532D]'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          Settlements & Bank Credits ({settlements.length})
        </button>
        <button
          onClick={() => setActiveTab('discrepancies')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition flex items-center gap-1.5 ${
            activeTab === 'discrepancies'
              ? 'border-[#14532D] text-[#14532D]'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          Weight Watchdog
          {discrepancies.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
              {discrepancies.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('sku_master')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition ${
            activeTab === 'sku_master'
              ? 'border-[#14532D] text-[#14532D]'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          EC SKU Master ({skuMappings.length})
        </button>
        <button
          onClick={() => setActiveTab('ec_ops')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition ${
            activeTab === 'ec_ops'
              ? 'border-[#14532D] text-[#14532D]'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          EC Accounts, Ads &amp; Offers ({(initialEcOps?.accounts || []).length})
        </button>
      </div>

      {/* TAB 1: Overview & Channel Radar */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Account-Wise EC Dashboard P&L */}
          {(initialEcOps?.accounts || []).length > 0 && (
            <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-hidden shadow-sm">
              <div className="px-4 py-3 bg-[#F0F7F2] border-b border-[#CFE0D5] flex items-center justify-between">
                <span className="font-bold text-xs uppercase text-[#14532D]">
                  EC Dashboard — Account-Wise Sales, Ads &amp; Net P&amp;L
                </span>
                <span className="text-[11px] text-gray-500 font-mono">
                  {(initialEcOps?.accounts || []).length} Seller Accounts
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 text-gray-500 uppercase text-[11px] font-bold border-b border-gray-100">
                    <tr>
                      <th className="px-4 py-2.5">Account</th>
                      <th className="px-4 py-2.5">Platform</th>
                      <th className="px-4 py-2.5">Seller</th>
                      <th className="px-4 py-2.5 text-right">Orders</th>
                      <th className="px-4 py-2.5 text-right">Active Pcs</th>
                      <th className="px-4 py-2.5 text-right">Bikri (₹)</th>
                      <th className="px-4 py-2.5 text-right">Ads Spend (₹)</th>
                      <th className="px-4 py-2.5 text-right">Net After Ads (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {(initialEcOps?.accounts || []).map((acc: any) => {
                      const acctOrders = orders.filter((o) => resolveOrderSeller(o).code === acc.account_code);
                      const activeAcctOrders = acctOrders.filter((o) => o.order_status !== 'cancelled');
                      const pcs = activeAcctOrders.reduce((s, o) => s + Number(o.qty || 0), 0);
                      const sales = activeAcctOrders.reduce((s, o) => s + Number(o.total_order_value || 0), 0);
                      const adsSpend = (initialEcOps?.ads || [])
                        .filter((ad: any) => ad.account_code === acc.account_code)
                        .reduce((s: number, ad: any) => s + Number(ad.spend || 0), 0);
                      const net = Math.round((sales - adsSpend) * 100) / 100;
                      return (
                        <tr key={acc.account_code} className="hover:bg-[#F8FBF9]">
                          <td className="px-4 py-2.5 font-mono font-bold text-[#14532D]">{acc.account_code}</td>
                          <td className="px-4 py-2.5">{acc.platform}</td>
                          <td className="px-4 py-2.5 font-semibold">{acc.seller_name}</td>
                          <td className="px-4 py-2.5 text-right font-mono">{acctOrders.length}</td>
                          <td className="px-4 py-2.5 text-right font-mono">{pcs}</td>
                          <td className="px-4 py-2.5 text-right font-mono font-bold">₹{sales.toLocaleString('en-IN')}</td>
                          <td className="px-4 py-2.5 text-right font-mono text-rose-700">₹{adsSpend.toLocaleString('en-IN')}</td>
                          <td className={`px-4 py-2.5 text-right font-mono font-black ${net >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                            ₹{net.toLocaleString('en-IN')}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Amazon Performance Card */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-[#FF9900]/10 text-[#FF9900] border border-[#FF9900]/30">
                    AMAZON SELLER
                  </span>
                  <h3 className="text-base font-bold text-gray-900">Amazon Marketplace Performance</h3>
                </div>
                <span className="text-xs text-gray-400">{stats?.amazon?.ordersCount || 0} Orders</span>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="p-3.5 rounded-xl bg-gray-50">
                  <div className="text-xs text-gray-500 font-medium">Gross MTR Sales</div>
                  <div className="text-lg font-bold text-gray-900 mt-1">
                    ₹{(stats?.amazon?.gross || 0).toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-emerald-50">
                  <div className="text-xs text-emerald-700 font-medium">Net Bank Payout</div>
                  <div className="text-lg font-bold text-emerald-900 mt-1">
                    ₹{(stats?.amazon?.payout || 0).toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-amber-50 text-xs text-amber-900 flex items-center justify-between">
                <span>Total Amazon Deductions:</span>
                <span className="font-bold">{stats?.amazon?.deductionRate || 0}% of GMV</span>
              </div>
            </div>

            {/* Flipkart Performance Card */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-[#2874F0]/10 text-[#2874F0] border border-[#2874F0]/30">
                    FLIPKART HUB
                  </span>
                  <h3 className="text-base font-bold text-gray-900">Flipkart Marketplace Performance</h3>
                </div>
                <span className="text-xs text-gray-400">{stats?.flipkart?.ordersCount || 0} Orders</span>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="p-3.5 rounded-xl bg-gray-50">
                  <div className="text-xs text-gray-500 font-medium">Gross Invoiced Sales</div>
                  <div className="text-lg font-bold text-gray-900 mt-1">
                    ₹{(stats?.flipkart?.gross || 0).toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-emerald-50">
                  <div className="text-xs text-emerald-700 font-medium">Net Bank Payout</div>
                  <div className="text-lg font-bold text-emerald-900 mt-1">
                    ₹{(stats?.flipkart?.payout || 0).toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-blue-50 text-xs text-blue-900 flex items-center justify-between">
                <span>Total Flipkart Deductions:</span>
                <span className="font-bold">{stats?.flipkart?.deductionRate || 0}% of GMV</span>
              </div>
            </div>
          </div>

          {/* Omnichannel Channel Net Margin Comparison */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
            <h3 className="text-base font-semibold text-gray-900">
              Omnichannel Margin Comparison: Same 14oz Denim Jeans
            </h3>
            <p className="text-xs text-gray-500">
              Shows where the factory earns maximum net profit per unit after deducting logistics and marketplace fees:
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-100 space-y-2">
                <div className="font-bold text-emerald-900 text-sm">Toland Web D2C Store</div>
                <div className="text-gray-600">Retail ASP: ₹1,999</div>
                <div className="text-gray-600">Fees: 2% PG (₹40) + ₹100 Ship</div>
                <div className="font-bold text-emerald-700 text-base pt-1">
                  Net Profit: ₹1,279 / pc (64%)
                </div>
              </div>

              <div className="p-4 rounded-xl bg-amber-50 border border-amber-100 space-y-2">
                <div className="font-bold text-amber-900 text-sm">Amazon / Flipkart Marketplaces</div>
                <div className="text-gray-600">Retail ASP: ₹1,899</div>
                <div className="text-gray-600">Fees: 35% Deductions (₹665)</div>
                <div className="font-bold text-amber-700 text-base pt-1">
                  Net Profit: ₹654 / pc (34%)
                </div>
              </div>

              <div className="p-4 rounded-xl bg-blue-50 border border-blue-100 space-y-2">
                <div className="font-bold text-blue-900 text-sm">B2B Wholesale / Distributor</div>
                <div className="text-gray-600">Wholesale Price: ₹850</div>
                <div className="text-gray-600">Fees: Zero (Buyer pays freight)</div>
                <div className="font-bold text-blue-700 text-base pt-1">
                  Net Profit: ₹270 / pc (32% Bulk)
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Daily Orders */}
      {activeTab === 'orders' && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden space-y-4 p-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search by order ID, SKU, title or tracking..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2 text-sm rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
              />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={selectedAccount}
                onChange={(e) => setSelectedAccount(e.target.value)}
                className="px-3 py-2 text-sm rounded-xl border border-gray-200 bg-white font-semibold text-[#14532D]"
              >
                <option value="all">All Seller Accounts</option>
                {(initialEcOps?.accounts || []).map((a: any) => (
                  <option key={a.account_code} value={a.account_code}>
                    {a.account_code} ({a.seller_name})
                  </option>
                ))}
              </select>
              <select
                value={selectedChannel}
                onChange={(e) => setSelectedChannel(e.target.value as any)}
                className="px-3 py-2 text-sm rounded-xl border border-gray-200 bg-white"
              >
                <option value="all">All Channels</option>
                <option value="amazon">Amazon Only</option>
                <option value="flipkart">Flipkart Only</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-gray-600">
              <thead className="bg-gray-50 text-xs font-semibold text-gray-700 uppercase tracking-wider border-b border-gray-100">
                <tr>
                  <th className="px-4 py-3">Channel / Order ID</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">SKU & Product</th>
                  <th className="px-4 py-3 text-center">Qty</th>
                  <th className="px-4 py-3 text-right">Selling Price</th>
                  <th className="px-4 py-3 text-center">Fulfillment</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-gray-400">
                      No marketplace orders found.
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((ord) => {
                    const seller = resolveOrderSeller(ord);
                    return (
                    <tr key={ord.id} className="hover:bg-gray-50/80 transition">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 flex-wrap mb-1">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                              ord.channel === 'amazon'
                                ? 'bg-[#FF9900]/10 text-[#FF9900]'
                                : 'bg-[#2874F0]/10 text-[#2874F0]'
                            }`}
                          >
                            {ord.channel}
                          </span>
                          {seller.code && (
                            <span className="inline-block px-2 py-0.5 rounded bg-[#F0F7F2] border border-[#CFE0D5] text-[#14532D] text-[10px] font-mono font-bold">
                              {seller.code}{seller.sellerName ? ` • ${seller.sellerName}` : ''}
                            </span>
                          )}
                        </div>
                        <div className="font-mono font-medium text-gray-900 text-xs">
                          {ord.marketplace_order_id}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-gray-500">
                        {ord.order_date}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-gray-900 text-xs">{ord.sku}</div>
                        <div className="text-xs text-gray-400 line-clamp-1">{ord.title}</div>
                      </td>
                      <td className="px-4 py-3 text-center font-bold text-xs">{ord.qty}</td>
                      <td className="px-4 py-3 text-right font-bold text-gray-900">
                        ₹{Number(ord.total_order_value).toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-700">
                          {ord.fulfillment_type.replace('_', ' ').toUpperCase()}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <select
                          value={ord.order_status}
                          onChange={(e) => handleUpdateOrderStatus(ord.id, e.target.value)}
                          className={`text-[11px] font-semibold px-2 py-1 rounded-lg border border-gray-200 cursor-pointer ${
                            ord.order_status === 'delivered'
                              ? 'bg-emerald-50 text-emerald-700'
                              : ord.order_status === 'shipped'
                              ? 'bg-blue-50 text-blue-700'
                              : ord.order_status === 'rto'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          <option value="shipped">SHIPPED</option>
                          <option value="delivered">DELIVERED</option>
                          <option value="rto">RTO</option>
                          <option value="returned">RETURNED</option>
                          <option value="cancelled">CANCELLED</option>
                        </select>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          onClick={() => handleDeleteMarketplaceItem('order', ord.id, `Order ${ord.marketplace_order_id}`)}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition"
                          title="Delete Order"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 6: EC Accounts, Campaigns, Offers & Ads */}
      {activeTab === 'ec_ops' && (
        <div className="space-y-6">
          {/* Seller Accounts */}
          <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-hidden shadow-sm">
            <div className="px-4 py-3 bg-[#F0F7F2] border-b border-[#CFE0D5] font-bold text-xs uppercase text-[#14532D]">
              Seller Accounts ({(initialEcOps?.accounts || []).length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 text-gray-500 uppercase text-[11px] font-bold border-b border-gray-100">
                  <tr>
                    <th className="px-4 py-2.5">Code</th>
                    <th className="px-4 py-2.5">Platform</th>
                    <th className="px-4 py-2.5">Seller / GST</th>
                    <th className="px-4 py-2.5">GSTIN</th>
                    <th className="px-4 py-2.5">Fulfilment</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {(initialEcOps?.accounts || []).map((a: any) => (
                    <tr key={a.account_code}>
                      <td className="px-4 py-2.5 font-mono font-bold text-[#14532D]">{a.account_code}</td>
                      <td className="px-4 py-2.5">{a.platform}</td>
                      <td className="px-4 py-2.5 font-semibold">{a.seller_name}</td>
                      <td className="px-4 py-2.5 font-mono text-gray-500">{a.gstin || '—'}</td>
                      <td className="px-4 py-2.5 text-gray-600">{a.fulfilment || '—'}</td>
                      <td className="px-4 py-2.5">
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                          {a.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Ads & Campaigns */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-hidden shadow-sm">
              <div className="px-4 py-3 bg-[#F0F7F2] border-b border-[#CFE0D5] font-bold text-xs uppercase text-[#14532D]">
                EC Ads Spend &amp; ROAS ({(initialEcOps?.ads || []).length})
              </div>
              <div className="divide-y divide-gray-100 text-xs">
                {(initialEcOps?.ads || []).map((ad: any, i: number) => (
                  <div key={i} className="p-4 space-y-1">
                    <div className="flex justify-between font-bold">
                      <span>{ad.account_code} • {ad.campaign_name}</span>
                      <span className="text-rose-700 font-mono">Spend: ₹{Number(ad.spend || 0).toLocaleString('en-IN')}</span>
                    </div>
                    <div className="text-gray-600 font-mono">
                      Ad Orders: {ad.ad_orders} • Ad Sales: ₹{Number(ad.ad_sales || 0).toLocaleString('en-IN')}
                    </div>
                    {ad.remarks && <p className="text-[11px] text-gray-500">{ad.remarks}</p>}
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-hidden shadow-sm">
              <div className="px-4 py-3 bg-[#F0F7F2] border-b border-[#CFE0D5] font-bold text-xs uppercase text-[#14532D]">
                Active Campaigns ({(initialEcOps?.campaigns || []).length}) &amp; Offers ({(initialEcOps?.offers || []).length})
              </div>
              <div className="divide-y divide-gray-100 text-xs max-h-72 overflow-y-auto">
                {(initialEcOps?.campaigns || []).map((c: any, i: number) => (
                  <div key={`c-${i}`} className="p-3 flex justify-between">
                    <div>
                      <span className="font-bold block">{c.account_code}: {c.campaign_name}</span>
                      <span className="text-[11px] text-gray-500">{c.campaign_type} • {c.targeting}</span>
                    </div>
                    <span className="font-mono font-bold text-[#14532D]">₹{c.daily_budget}/day</span>
                  </div>
                ))}
                {(initialEcOps?.offers || []).map((o: any, i: number) => (
                  <div key={`o-${i}`} className="p-3 flex justify-between">
                    <div>
                      <span className="font-bold block">{o.account_code}: {o.offer_name}</span>
                      <span className="text-[11px] text-gray-500">{o.offer_type} • {o.discount_pct}% off</span>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold h-fit ${o.status === 'Ongoing' ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-600'}`}>
                      {o.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Settlements */}
      {activeTab === 'settlements' && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-gray-100 pb-3">
            <h3 className="text-base font-bold text-gray-900">Marketplace Payout Settlements</h3>
            <span className="text-xs text-gray-400">Direct NEFT/RTGS bank settlements</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-gray-600">
              <thead className="bg-gray-50 text-xs font-semibold text-gray-700 uppercase tracking-wider border-b border-gray-100">
                <tr>
                  <th className="px-4 py-3">Settlement ID / Channel</th>
                  <th className="px-4 py-3">Period</th>
                  <th className="px-4 py-3 text-right">Gross Sales</th>
                  <th className="px-4 py-3 text-right">Commission &amp; Fees</th>
                  <th className="px-4 py-3 text-right font-bold text-gray-900">Net Bank Payout</th>
                  <th className="px-4 py-3">Bank UTR Reference</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {settlements.map((s) => (
                  <tr key={s.id} className="hover:bg-gray-50/80 transition">
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold uppercase mb-1 ${
                          s.channel === 'amazon'
                            ? 'bg-[#FF9900]/10 text-[#FF9900]'
                            : 'bg-[#2874F0]/10 text-[#2874F0]'
                        }`}
                      >
                        {s.channel}
                      </span>
                      <div className="font-semibold text-gray-900 text-xs">{s.settlement_id}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                      {s.period_start} to {s.period_end}
                    </td>
                    <td className="px-4 py-3 text-right text-xs">
                      ₹{Number(s.gross_sales).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-rose-600 font-medium">
                      - ₹{Number(s.total_deductions).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-emerald-700 text-sm">
                      ₹{Number(s.net_bank_payout).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-xs font-mono text-gray-500">
                      {s.bank_reference_utr || 'Pending UTR'}
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {s.payout_status.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        onClick={() => handleDeleteMarketplaceItem('settlement', s.id, `Settlement ${s.settlement_id}`)}
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition"
                        title="Delete Settlement"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 6: EC Accounts, Campaigns, Offers & Ads */}
      {activeTab === 'ec_ops' && (
        <div className="space-y-6">
          {/* Seller Accounts */}
          <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-hidden shadow-sm">
            <div className="px-4 py-3 bg-[#F0F7F2] border-b border-[#CFE0D5] font-bold text-xs uppercase text-[#14532D]">
              Seller Accounts ({(initialEcOps?.accounts || []).length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 text-gray-500 uppercase text-[11px] font-bold border-b border-gray-100">
                  <tr>
                    <th className="px-4 py-2.5">Code</th>
                    <th className="px-4 py-2.5">Platform</th>
                    <th className="px-4 py-2.5">Seller / GST</th>
                    <th className="px-4 py-2.5">GSTIN</th>
                    <th className="px-4 py-2.5">Fulfilment</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {(initialEcOps?.accounts || []).map((a: any) => (
                    <tr key={a.account_code}>
                      <td className="px-4 py-2.5 font-mono font-bold text-[#14532D]">{a.account_code}</td>
                      <td className="px-4 py-2.5">{a.platform}</td>
                      <td className="px-4 py-2.5 font-semibold">{a.seller_name}</td>
                      <td className="px-4 py-2.5 font-mono text-gray-500">{a.gstin || '—'}</td>
                      <td className="px-4 py-2.5 text-gray-600">{a.fulfilment || '—'}</td>
                      <td className="px-4 py-2.5">
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                          {a.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Ads & Campaigns */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-hidden shadow-sm">
              <div className="px-4 py-3 bg-[#F0F7F2] border-b border-[#CFE0D5] font-bold text-xs uppercase text-[#14532D]">
                EC Ads Spend &amp; ROAS ({(initialEcOps?.ads || []).length})
              </div>
              <div className="divide-y divide-gray-100 text-xs">
                {(initialEcOps?.ads || []).map((ad: any, i: number) => (
                  <div key={i} className="p-4 space-y-1">
                    <div className="flex justify-between font-bold">
                      <span>{ad.account_code} • {ad.campaign_name}</span>
                      <span className="text-rose-700 font-mono">Spend: ₹{Number(ad.spend || 0).toLocaleString('en-IN')}</span>
                    </div>
                    <div className="text-gray-600 font-mono">
                      Ad Orders: {ad.ad_orders} • Ad Sales: ₹{Number(ad.ad_sales || 0).toLocaleString('en-IN')}
                    </div>
                    {ad.remarks && <p className="text-[11px] text-gray-500">{ad.remarks}</p>}
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-hidden shadow-sm">
              <div className="px-4 py-3 bg-[#F0F7F2] border-b border-[#CFE0D5] font-bold text-xs uppercase text-[#14532D]">
                Active Campaigns ({(initialEcOps?.campaigns || []).length}) &amp; Offers ({(initialEcOps?.offers || []).length})
              </div>
              <div className="divide-y divide-gray-100 text-xs max-h-72 overflow-y-auto">
                {(initialEcOps?.campaigns || []).map((c: any, i: number) => (
                  <div key={`c-${i}`} className="p-3 flex justify-between">
                    <div>
                      <span className="font-bold block">{c.account_code}: {c.campaign_name}</span>
                      <span className="text-[11px] text-gray-500">{c.campaign_type} • {c.targeting}</span>
                    </div>
                    <span className="font-mono font-bold text-[#14532D]">₹{c.daily_budget}/day</span>
                  </div>
                ))}
                {(initialEcOps?.offers || []).map((o: any, i: number) => (
                  <div key={`o-${i}`} className="p-3 flex justify-between">
                    <div>
                      <span className="font-bold block">{o.account_code}: {o.offer_name}</span>
                      <span className="text-[11px] text-gray-500">{o.offer_type} • {o.discount_pct}% off</span>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold h-fit ${o.status === 'Ongoing' ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-600'}`}>
                      {o.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Weight & Dispute Watchdog */}
      {activeTab === 'discrepancies' && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-gray-100 pb-3">
            <div>
              <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-amber-600" />
                Weight Discrepancy &amp; Excess Freight Watchdog
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                Marketplaces charged higher courier weight slabs than factory master product weight.
              </p>
            </div>
            <span className="text-xs font-bold text-amber-700 bg-amber-50 px-3 py-1 rounded-lg">
              Total Overcharged: ₹{(stats?.discrepancyLossAmount || 0).toLocaleString('en-IN')}
            </span>
          </div>

          <div className="space-y-3">
            {discrepancies.map((d) => (
              <div
                key={d.id}
                className="p-4 rounded-xl border border-amber-200 bg-amber-50/50 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-[11px] font-bold uppercase bg-white border border-gray-200">
                      {d.channel}
                    </span>
                    <span className="font-mono font-bold text-gray-900 text-xs">
                      Order: {d.marketplace_order_id}
                    </span>
                    <span className="text-xs text-gray-500">({d.sku})</span>
                  </div>

                  <div className="flex items-center gap-4 text-xs pt-1">
                    <span className="text-gray-600">
                      Factory Weight: <strong>{d.factory_weight_g}g</strong>
                    </span>
                    <span className="text-rose-700">
                      Charged by Courier: <strong>{d.charged_weight_g}g</strong>
                    </span>
                    <span className="font-bold text-rose-700">
                      Excess Deducted: ₹{d.excess_fee_deducted}
                    </span>
                  </div>

                  {d.notes && <p className="text-xs text-gray-500 italic mt-0.5">{d.notes}</p>}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => copyDisputeTemplate(d)}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-white border border-gray-300 text-gray-800 hover:bg-gray-50 transition shadow-subtle"
                  >
                    <Copy className="w-3.5 h-3.5 text-gray-500" />
                    <span>
                      {copiedOrderId === d.marketplace_order_id
                        ? 'Copied Template!'
                        : 'Copy Dispute Ticket'}
                    </span>
                  </button>
                  <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
                    {d.claim_status.replace('_', ' ').toUpperCase()}
                  </span>
                  <button
                    onClick={() => handleDeleteMarketplaceItem('discrepancy', d.id, `Dispute ${d.marketplace_order_id}`)}
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-100 transition"
                    title="Delete Discrepancy"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'sku_master' && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-gray-900">E-Commerce SKU Master ({skuMappings.length} Listings)</h3>
              <p className="text-xs text-gray-500">
                Amazon &amp; Flipkart Seller SKU to Toland Lot / Colour / Size mapping (`erp_ec_sku_mappings`).
              </p>
            </div>
            <input
              type="text"
              placeholder="Search SKU, ASIN/FSN, Lot, Account..."
              value={skuSearch}
              onChange={(e) => setSkuSearch(e.target.value)}
              className="px-3 py-2 rounded-xl border border-gray-200 text-sm w-full sm:w-72 focus:outline-none focus:border-[#14532D]"
            />
          </div>
          <div className="overflow-x-auto max-h-[540px]">
            <table className="w-full text-sm text-left">
              <thead className="bg-gray-50 text-xs uppercase text-gray-500 sticky top-0">
                <tr>
                  <th className="px-4 py-3">Account</th>
                  <th className="px-4 py-3">Platform</th>
                  <th className="px-4 py-3">Platform SKU</th>
                  <th className="px-4 py-3">ASIN / FSN</th>
                  <th className="px-4 py-3">Lot</th>
                  <th className="px-4 py-3">Colour / Size</th>
                  <th className="px-4 py-3 text-right">Price</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {skuMappings
                  .filter((s) => {
                    const q = skuSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      s.platform_sku.toLowerCase().includes(q) ||
                      (s.asin_fsn || '').toLowerCase().includes(q) ||
                      (s.lot_no || '').toLowerCase().includes(q) ||
                      s.account_code.toLowerCase().includes(q)
                    );
                  })
                  .slice(0, 150)
                  .map((s) => (
                    <tr key={s.id} className="hover:bg-gray-50/70">
                      <td className="px-4 py-2.5 font-mono text-xs font-bold text-gray-700">{s.account_code}</td>
                      <td className="px-4 py-2.5 text-xs">{s.platform}</td>
                      <td className="px-4 py-2.5 font-mono text-xs font-semibold text-gray-900">{s.platform_sku}</td>
                      <td className="px-4 py-2.5 font-mono text-xs text-gray-500">{s.asin_fsn || '—'}</td>
                      <td className="px-4 py-2.5 font-bold text-[#14532D]">{s.lot_no ? `Lot ${s.lot_no}` : '—'}</td>
                      <td className="px-4 py-2.5 text-xs text-gray-700">
                        {[s.color, s.size].filter(Boolean).join(' · ') || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold">₹{Number(s.selling_price || 0)}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            s.listing_status.toLowerCase() === 'live'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {s.listing_status}
                        </span>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 6: EC Accounts, Campaigns, Offers & Ads */}
      {activeTab === 'ec_ops' && (
        <div className="space-y-6">
          {/* Seller Accounts */}
          <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-hidden shadow-sm">
            <div className="px-4 py-3 bg-[#F0F7F2] border-b border-[#CFE0D5] font-bold text-xs uppercase text-[#14532D]">
              Seller Accounts ({(initialEcOps?.accounts || []).length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 text-gray-500 uppercase text-[11px] font-bold border-b border-gray-100">
                  <tr>
                    <th className="px-4 py-2.5">Code</th>
                    <th className="px-4 py-2.5">Platform</th>
                    <th className="px-4 py-2.5">Seller / GST</th>
                    <th className="px-4 py-2.5">GSTIN</th>
                    <th className="px-4 py-2.5">Fulfilment</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {(initialEcOps?.accounts || []).map((a: any) => (
                    <tr key={a.account_code}>
                      <td className="px-4 py-2.5 font-mono font-bold text-[#14532D]">{a.account_code}</td>
                      <td className="px-4 py-2.5">{a.platform}</td>
                      <td className="px-4 py-2.5 font-semibold">{a.seller_name}</td>
                      <td className="px-4 py-2.5 font-mono text-gray-500">{a.gstin || '—'}</td>
                      <td className="px-4 py-2.5 text-gray-600">{a.fulfilment || '—'}</td>
                      <td className="px-4 py-2.5">
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                          {a.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Ads & Campaigns */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-hidden shadow-sm">
              <div className="px-4 py-3 bg-[#F0F7F2] border-b border-[#CFE0D5] font-bold text-xs uppercase text-[#14532D]">
                EC Ads Spend &amp; ROAS ({(initialEcOps?.ads || []).length})
              </div>
              <div className="divide-y divide-gray-100 text-xs">
                {(initialEcOps?.ads || []).map((ad: any, i: number) => (
                  <div key={i} className="p-4 space-y-1">
                    <div className="flex justify-between font-bold">
                      <span>{ad.account_code} • {ad.campaign_name}</span>
                      <span className="text-rose-700 font-mono">Spend: ₹{Number(ad.spend || 0).toLocaleString('en-IN')}</span>
                    </div>
                    <div className="text-gray-600 font-mono">
                      Ad Orders: {ad.ad_orders} • Ad Sales: ₹{Number(ad.ad_sales || 0).toLocaleString('en-IN')}
                    </div>
                    {ad.remarks && <p className="text-[11px] text-gray-500">{ad.remarks}</p>}
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-hidden shadow-sm">
              <div className="px-4 py-3 bg-[#F0F7F2] border-b border-[#CFE0D5] font-bold text-xs uppercase text-[#14532D]">
                Active Campaigns ({(initialEcOps?.campaigns || []).length}) &amp; Offers ({(initialEcOps?.offers || []).length})
              </div>
              <div className="divide-y divide-gray-100 text-xs max-h-72 overflow-y-auto">
                {(initialEcOps?.campaigns || []).map((c: any, i: number) => (
                  <div key={`c-${i}`} className="p-3 flex justify-between">
                    <div>
                      <span className="font-bold block">{c.account_code}: {c.campaign_name}</span>
                      <span className="text-[11px] text-gray-500">{c.campaign_type} • {c.targeting}</span>
                    </div>
                    <span className="font-mono font-bold text-[#14532D]">₹{c.daily_budget}/day</span>
                  </div>
                ))}
                {(initialEcOps?.offers || []).map((o: any, i: number) => (
                  <div key={`o-${i}`} className="p-3 flex justify-between">
                    <div>
                      <span className="font-bold block">{o.account_code}: {o.offer_name}</span>
                      <span className="text-[11px] text-gray-500">{o.offer_type} • {o.discount_pct}% off</span>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold h-fit ${o.status === 'Ongoing' ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-600'}`}>
                      {o.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Label OCR & Daily Sales Entry Modal */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white w-full max-w-2xl rounded-2xl shadow-xl overflow-hidden p-4 sm:p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3 border-gray-100">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-gray-900 flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-amber-600" />
                  Amazon &amp; Flipkart Label OCR / Sales Entry
                </h3>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Upload shipping label photo/PDF to auto-extract &amp; save daily orders, or import CSV.
                </p>
              </div>
              <button onClick={() => setShowUploadModal(false)} className="text-gray-400 hover:text-gray-600 p-1">
                ✕
              </button>
            </div>

            {/* 3 Input Mode Tabs */}
            <div className="flex flex-wrap gap-1.5 bg-gray-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setUploadTab('label_ocr')}
                className={`flex-1 min-w-[140px] px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  uploadTab === 'label_ocr'
                    ? 'bg-white text-[#14532D] shadow-sm'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Label Photo / PDF (AI OCR)
              </button>
              <button
                type="button"
                onClick={() => setUploadTab('csv_file')}
                className={`flex-1 min-w-[120px] px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  uploadTab === 'csv_file'
                    ? 'bg-white text-[#14532D] shadow-sm'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Upload CSV File
              </button>
              <button
                type="button"
                onClick={() => setUploadTab('csv_text')}
                className={`flex-1 min-w-[110px] px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  uploadTab === 'csv_text'
                    ? 'bg-white text-[#14532D] shadow-sm'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Paste CSV Text
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase mb-1">
                Default Marketplace Channel
              </label>
              <select
                value={uploadChannel}
                onChange={(e) => setUploadChannel(e.target.value as any)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-gray-200 bg-white"
              >
                <option value="amazon">Amazon Seller Central (Easy Ship / FBA)</option>
                <option value="flipkart">Flipkart Seller Hub (Ekart / Smart Fulfillment)</option>
              </select>
            </div>

            {uploadFeedback && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
                {uploadFeedback}
              </div>
            )}

            {uploadTab === 'label_ocr' && (
              <div className="space-y-4">
                <ErpOcrScanner
                  documentType="marketplace_label"
                  title="AI Shipping Label OCR (Single Photo or Multi-Label PDF)"
                  description="Upload Amazon/Flipkart shipping label photo or PDF — extracts Order ID, SKU, Qty, Price, AWB & City."
                  onExtracted={handleOcrLabelsExtracted}
                />
              </div>
            )}

            {uploadTab === 'csv_file' && (
              <div className="p-4 rounded-xl border-2 border-dashed border-[#CFE0D5] bg-[#F0F7F2]/60 space-y-2 text-center">
                <FileSpreadsheet className="w-7 h-7 text-[#14532D] mx-auto" />
                <p className="text-xs font-bold text-gray-800">
                  Select Amazon MTR or Flipkart Sales `.csv` / `.tsv` file
                </p>
                <input
                  type="file"
                  accept=".csv,.tsv,.txt"
                  onChange={handleCsvFileUpload}
                  className="text-xs text-gray-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-[#14532D] file:text-white hover:file:bg-[#0F3F22] cursor-pointer"
                />
              </div>
            )}

            {(uploadTab === 'label_ocr' || uploadTab === 'csv_file') && (
              <form onSubmit={handleSaveLabelDraftOrders} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-gray-700 uppercase">
                    Extracted Sales Preview ({labelDraftOrders.length} rows)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setLabelDraftOrders((prev) => [
                        ...prev,
                        {
                          channel: uploadChannel,
                          marketplace_order_id: '',
                          order_date: new Date().toISOString().split('T')[0],
                          sku: 'TLND-DNM-SLM-32',
                          title: 'Toland Denim Jeans',
                          qty: 1,
                          selling_price: 1899,
                          total_order_value: 1899,
                          fulfillment_type: uploadChannel === 'amazon' ? 'easy_ship' : 'flipkart_fulfilled',
                          courier_partner: '',
                          tracking_id: '',
                          customer_city: '',
                          customer_state: '',
                          order_status: 'shipped',
                        },
                      ])
                    }
                    className="text-xs font-bold text-amber-700 hover:underline flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Manual Row
                  </button>
                </div>

                {labelDraftOrders.length > 0 && (
                  <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                    {labelDraftOrders.map((row, idx) => {
                      const isDup =
                        row.marketplace_order_id &&
                        existingOrderIdSet.has(String(row.marketplace_order_id).trim());
                      return (
                        <div
                          key={idx}
                          className={`p-3 rounded-xl border space-y-2 text-xs ${
                            isDup
                              ? 'bg-amber-50/70 border-amber-300'
                              : 'bg-gray-50 border-gray-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-gray-700">
                              #{idx + 1}{' '}
                              {isDup && (
                                <span className="ml-1 text-[11px] px-1.5 py-0.5 rounded bg-amber-200 text-amber-900">
                                  Already Exists (Will Skip)
                                </span>
                              )}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setLabelDraftOrders((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="text-rose-500 hover:text-rose-700 p-1"
                              title="Remove row"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div>
                              <label className="text-[11px] font-bold text-gray-500 uppercase">Channel</label>
                              <select
                                value={row.channel}
                                onChange={(e) =>
                                  setLabelDraftOrders((prev) =>
                                    prev.map((r, i) =>
                                      i === idx ? { ...r, channel: e.target.value } : r
                                    )
                                  )
                                }
                                className="w-full px-2 py-1.5 rounded-lg border border-gray-200 bg-white text-xs"
                              >
                                <option value="amazon">Amazon</option>
                                <option value="flipkart">Flipkart</option>
                              </select>
                            </div>
                            <div>
                              <label className="text-[11px] font-bold text-gray-500 uppercase">Order ID *</label>
                              <input
                                type="text"
                                required
                                value={row.marketplace_order_id}
                                onChange={(e) =>
                                  setLabelDraftOrders((prev) =>
                                    prev.map((r, i) =>
                                      i === idx ? { ...r, marketplace_order_id: e.target.value } : r
                                    )
                                  )
                                }
                                placeholder="Order ID"
                                className="w-full px-2 py-1.5 rounded-lg border border-gray-200 bg-white font-mono text-xs"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-bold text-gray-500 uppercase">SKU *</label>
                              <input
                                type="text"
                                required
                                value={row.sku}
                                onChange={(e) =>
                                  setLabelDraftOrders((prev) =>
                                    prev.map((r, i) => (i === idx ? { ...r, sku: e.target.value } : r))
                                  )
                                }
                                placeholder="SKU"
                                className="w-full px-2 py-1.5 rounded-lg border border-gray-200 bg-white font-mono text-xs"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <div>
                              <label className="text-[11px] font-bold text-gray-500 uppercase">Qty</label>
                              <input
                                type="number"
                                min="1"
                                value={row.qty}
                                onChange={(e) => {
                                  const q = Math.max(1, Number(e.target.value) || 1);
                                  setLabelDraftOrders((prev) =>
                                    prev.map((r, i) =>
                                      i === idx
                                        ? { ...r, qty: q, total_order_value: q * Number(r.selling_price || 0) }
                                        : r
                                    )
                                  );
                                }}
                                className="w-full px-2 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-mono"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-bold text-gray-500 uppercase">Price (₹)</label>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={row.selling_price}
                                onChange={(e) => {
                                  const p = Number(e.target.value) || 0;
                                  setLabelDraftOrders((prev) =>
                                    prev.map((r, i) =>
                                      i === idx
                                        ? { ...r, selling_price: p, total_order_value: p * Number(r.qty || 1) }
                                        : r
                                    )
                                  );
                                }}
                                className="w-full px-2 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-mono font-bold"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-bold text-gray-500 uppercase">Tracking / AWB</label>
                              <input
                                type="text"
                                value={row.tracking_id || ''}
                                onChange={(e) =>
                                  setLabelDraftOrders((prev) =>
                                    prev.map((r, i) =>
                                      i === idx ? { ...r, tracking_id: e.target.value } : r
                                    )
                                  )
                                }
                                placeholder="AWB"
                                className="w-full px-2 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-mono"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-bold text-gray-500 uppercase">City</label>
                              <input
                                type="text"
                                value={row.customer_city || ''}
                                onChange={(e) =>
                                  setLabelDraftOrders((prev) =>
                                    prev.map((r, i) =>
                                      i === idx ? { ...r, customer_city: e.target.value } : r
                                    )
                                  )
                                }
                                placeholder="City"
                                className="w-full px-2 py-1.5 rounded-lg border border-gray-200 bg-white text-xs"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <label className="flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={deductStockOnSave}
                    onChange={(e) => setDeductStockOnSave(e.target.checked)}
                    className="w-4 h-4 rounded border-gray-300 text-[#14532D]"
                  />
                  <span>Auto-deduct matching SKU quantity from Finished Product Variants stock</span>
                </label>

                <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-2 border-t border-gray-100">
                  <button
                    type="button"
                    onClick={() => setShowUploadModal(false)}
                    className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || labelDraftOrders.length === 0}
                    className="px-5 py-2 text-sm font-bold text-white bg-[#14532D] hover:bg-[#0F3F22] rounded-xl transition disabled:opacity-50"
                  >
                    {isSubmitting
                      ? 'Saving Sales...'
                      : `Save ${labelDraftOrders.length} Extracted Order(s)`}
                  </button>
                </div>
              </form>
            )}

            {uploadTab === 'csv_text' && (
              <form onSubmit={handleUploadReport} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase mb-1">
                    Paste CSV Data or Tab-Delimited Orders
                  </label>
                  <textarea
                    rows={5}
                    placeholder={`order_id,sku,price,qty\n402-8819201-9921821,TLND-DNM-SLM-32,1899,1\n403-1192842-8821910,TLND-DNM-STR-34,1999,1`}
                    value={uploadText}
                    onChange={(e) => setUploadText(e.target.value)}
                    className="w-full px-3 py-2 font-mono text-xs rounded-xl border border-gray-200"
                  />
                  <p className="text-[11px] text-gray-400 mt-1">
                    Supports copy-pasting directly from Amazon/Flipkart Excel or CSV reports.
                  </p>
                </div>

                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowUploadModal(false)}
                    className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-5 py-2 text-sm font-medium text-white bg-[#14532D] hover:bg-[#0F3F22] rounded-xl transition disabled:opacity-50"
                  >
                    {isSubmitting ? 'Importing...' : 'Parse & Save Orders'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Record Settlement Modal */}
      {showSettlementModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-xl overflow-hidden p-4 sm:p-6 space-y-3.5 sm:space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3 border-gray-100">
              <h3 className="text-base sm:text-lg font-bold text-gray-900 flex items-center gap-2">
                <DollarSign className="w-5 h-5 text-emerald-600" />
                Record Marketplace Settlement
              </h3>
              <button onClick={() => setShowSettlementModal(false)} className="text-gray-400 hover:text-gray-600 p-1">
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateSettlement} className="space-y-3.5 sm:space-y-4">
              {/* AI Marketplace Statement OCR Dropzone */}
              <ErpOcrScanner
                documentType="marketplace_settlement"
                title="AI Marketplace Settlement OCR"
                description="Upload Amazon MTR or Flipkart settlement PDF/Photo — auto-fills gross, commission & payout."
                onExtracted={handleOcrSettlementExtracted}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase mb-1">
                    Channel
                  </label>
                  <select
                    value={settlementChannel}
                    onChange={(e) => setSettlementChannel(e.target.value as any)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-gray-200 bg-white"
                  >
                    <option value="amazon">Amazon</option>
                    <option value="flipkart">Flipkart</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase mb-1">
                    Gross Sales (₹) *
                  </label>
                  <input
                    type="number"
                    required
                    placeholder="e.g. 150000"
                    value={settlementGross}
                    onChange={(e) => setSettlementGross(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-gray-200 font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase mb-1">
                    Commission Fee (₹)
                  </label>
                  <input
                    type="number"
                    placeholder="Auto: ~15%"
                    value={settlementComm}
                    onChange={(e) => setSettlementComm(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-gray-200"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase mb-1">
                    Shipping/Weight Fee (₹)
                  </label>
                  <input
                    type="number"
                    placeholder="Auto: ~10%"
                    value={settlementShip}
                    onChange={(e) => setSettlementShip(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-gray-200"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase mb-1">
                  Bank UTR Reference
                </label>
                <input
                  type="text"
                  placeholder="e.g. CMS/NEFT/AMZ/9921820"
                  value={settlementUtr}
                  onChange={(e) => setSettlementUtr(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-gray-200"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSettlementModal(false)}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition disabled:opacity-50"
                >
                  {isSubmitting ? 'Saving...' : 'Save Settlement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
