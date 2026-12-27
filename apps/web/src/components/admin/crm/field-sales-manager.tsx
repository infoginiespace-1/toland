'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  MapPin,
  Store,
  Plus,
  ShoppingBag,
  IndianRupee,
  Package,
  Receipt,
  CheckCircle2,
  XCircle,
  Clock,
  Navigation,
  Phone,
  MessageSquare,
  RefreshCw,
  Loader2,
  ExternalLink,
  Search,
  Award,
  Radio,
  Trash2,
  Sparkles,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { ModalDialog } from '@/components/ui/modal-dialog';
import { LiveSelfieCapture } from '@/components/ui/live-selfie-capture';
import { showAppToast } from '@/components/ui/toast-confirm-provider';
import { ModuleExportBar } from '@/components/admin/module-export-bar';
import { DvrImportModal } from '@/components/admin/crm/dvr-import-modal';
import { ErpOcrScanner } from '@/components/admin/erp/erp-ocr-scanner';
import {
  sortByLatest,
  sortByPriorityAndLatest,
  FIELD_COLLECTION_PRIORITY,
  FIELD_EXPENSE_PRIORITY,
  FIELD_KIT_PRIORITY,
} from '@/lib/admin-sort';

interface FieldSalesProps {
  initialVisits: any[];
  initialCollections: any[];
  initialKits: any[];
  initialExpenses: any[];
  wholesaleOrders: any[];
  products: any[];
  variants: any[];
  tiers: any[];
  reps: any[];
  isManager: boolean;
  currentRepName: string;
}

const OUTCOME_BADGES: Record<string, { label: string; cls: string }> = {
  order_booked: { label: 'Order Booked', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  payment_collected: { label: 'Vasooli Done', cls: 'bg-green-100 text-green-800 border-green-200' },
  sample_shown: { label: 'Sample Shown', cls: 'bg-blue-100 text-blue-800 border-blue-200' },
  interested: { label: 'Interested', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
  follow_up: { label: 'Follow-up Due', cls: 'bg-purple-100 text-purple-800 border-purple-200' },
  not_interested: { label: 'Not Interested', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  shop_closed: { label: 'Shop Closed', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};

export function FieldSalesManager({
  initialVisits,
  initialCollections,
  initialKits,
  initialExpenses,
  wholesaleOrders: initialWholesale,
  products,
  variants,
  tiers,
  reps,
  isManager,
  currentRepName,
}: FieldSalesProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'visits' | 'collections' | 'kits' | 'expenses'>('visits');

  const [visits, setVisits] = useState<any[]>(initialVisits);
  const [collections, setCollections] = useState<any[]>(initialCollections);
  const [kits, setKits] = useState<any[]>(initialKits);
  const [expenses, setExpenses] = useState<any[]>(initialExpenses);
  const [wholesaleOrders, setWholesaleOrders] = useState<any[]>(initialWholesale);
  const [realtimeLive, setRealtimeLive] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [dvrImportOpen, setDvrImportOpen] = useState(false);

  const [search, setSearch] = useState('');
  const [cityFilter, setCityFilter] = useState('all');

  const refreshLive = useCallback(async () => {
    try {
      setSyncing(true);
      const res = await fetch('/api/admin/crm/field-sales', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data.success) {
        setVisits(data.visits || []);
        setCollections(data.collections || []);
        setKits(data.kits || []);
        setExpenses(data.expenses || []);
        setWholesaleOrders(data.wholesaleOrders || []);
      }
    } finally {
      setSyncing(false);
    }
  }, []);

  // Supabase Realtime Live Feed across Visits, Vasooli, Sample Kits & TA/DA Claims
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel('toland-field-sales-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'field_visits' }, () => {
        refreshLive();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'field_collections' }, () => {
        refreshLive();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'field_sample_kits' }, () => {
        refreshLive();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'field_expenses' }, () => {
        refreshLive();
      })
      .subscribe((status) => {
        setRealtimeLive(status === 'SUBSCRIBED');
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [refreshLive]);

  // Modal States
  const [visitModalOpen, setVisitModalOpen] = useState(false);
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [vasooliModalOpen, setVasooliModalOpen] = useState(false);
  const [kitModalOpen, setKitModalOpen] = useState(false);
  const [returnKitTarget, setReturnKitTarget] = useState<any | null>(null);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actioningId, setActioningId] = useState<string | null>(null);

  // Visit Form
  const [vRepId, setVRepId] = useState('');
  const [vBeatCity, setVBeatCity] = useState('');
  const [vMarketArea, setVMarketArea] = useState('');
  const [vShopName, setVShopName] = useState('');
  const [vOwnerName, setVOwnerName] = useState('');
  const [vShopPhone, setVShopPhone] = useState('');
  const [vOutcome, setVOutcome] = useState('interested');
  const [vSampleCarried, setVSampleCarried] = useState('0');
  const [vSampleLeft, setVSampleLeft] = useState('0');
  const [vEstValue, setVEstValue] = useState('');
  const [vNextFollowup, setVNextFollowup] = useState('');
  const [vNotes, setVNotes] = useState('');
  const [vSendWa, setVSendWa] = useState(true);
  const [vGps, setVGps] = useState<{ lat: number; lng: number; acc?: number } | null>(null);
  const [vPhotoUrl, setVPhotoUrl] = useState('');
  const [zoomPhotoUrl, setZoomPhotoUrl] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);

  // Quick Order Form
  const [oRepId, setORepId] = useState('');
  const [oBuyerName, setOBuyerName] = useState('');
  const [oCompany, setOCompany] = useState('');
  const [oPhone, setOPhone] = useState('');
  const [oGst, setOGst] = useState('');
  const [oCity, setOCity] = useState('');
  const [oAddress, setOAddress] = useState('');
  const [oPaymentTerms, setOPaymentTerms] = useState('Net 15 Days');
  const [oNotes, setONotes] = useState('');
  const [oSendWa, setOSendWa] = useState(true);
  const [oItems, setOItems] = useState<
    Array<{ product_id: string; variant_id: string; size: string; qty: number; unit_price: number }>
  >([]);

  const getSuggestedB2BPrice = useCallback(
    (productId: string, qty: number) => {
      const prod = products.find((p) => p.id === productId);
      const base = Number(prod?.base_price || 750);
      const matchingTier = [...tiers]
        .filter((t) => qty >= Number(t.min_qty || 0))
        .sort((a, b) => Number(b.min_qty || 0) - Number(a.min_qty || 0))[0];
      if (matchingTier?.unit_price) return Number(matchingTier.unit_price);
      if (matchingTier?.discount_percent) {
        return Math.round(base * (1 - Number(matchingTier.discount_percent) / 100));
      }
      return Math.round(base * 0.65);
    },
    [products, tiers]
  );

  const openOrderModal = () => {
    const firstProd = products[0];
    const firstVars = firstProd ? variants.filter((v) => v.product_id === firstProd.id) : [];
    const firstVar = firstVars[0];
    const defaultQty = 20;
    setOItems(
      firstProd
        ? [
            {
              product_id: firstProd.id,
              variant_id: firstVar?.id || '',
              size: firstVar?.size || 'Assorted Ratio (28-36)',
              qty: defaultQty,
              unit_price: getSuggestedB2BPrice(firstProd.id, defaultQty),
            },
          ]
        : []
    );
    setOrderModalOpen(true);
  };

  // Vasooli Form
  const [cRepId, setCRepId] = useState('');
  const [cShopName, setCShopName] = useState('');
  const [cShopPhone, setCShopPhone] = useState('');
  const [cOrderId, setCOrderId] = useState('');
  const [cAmount, setCAmount] = useState('');
  const [cMode, setCMode] = useState<'upi' | 'cash' | 'bank_transfer' | 'cheque'>('upi');
  const [cRefNo, setCRefNo] = useState('');
  const [cNotes, setCNotes] = useState('');

  // Sample Kit Form
  const [kRepId, setKRepId] = useState('');
  const [kProducts, setKProducts] = useState('');
  const [kIssuedQty, setKIssuedQty] = useState('5');
  const [kNotes, setKNotes] = useState('');
  const [rkReturnedQty, setRkReturnedQty] = useState('0');
  const [rkLeftQty, setRkLeftQty] = useState('0');
  const [rkNotes, setRkNotes] = useState('');

  // TA/DA Expense Form
  const [eRepId, setERepId] = useState('');
  const [eType, setEType] = useState('travel');
  const [eCity, setECity] = useState('');
  const [eAmount, setEAmount] = useState('');
  const [eDate, setEDate] = useState(new Date().toISOString().split('T')[0]);
  const [eNotes, setENotes] = useState('');

  const captureGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showAppToast('GPS geolocation is not supported in this browser.', 'error');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setVGps({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          acc: Math.round(pos.coords.accuracy),
        });
        setGpsLoading(false);
        showAppToast('Shop GPS coordinates locked!', 'success');
      },
      (err) => {
        setGpsLoading(false);
        showAppToast(err.message || 'Unable to fetch GPS location. Allow permission.', 'error');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  // KPIs & Sorting
  const sortedVisits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortByLatest(
      visits.filter((v) => {
        const matchQ =
          !q ||
          (v.shop_name || '').toLowerCase().includes(q) ||
          (v.beat_city || '').toLowerCase().includes(q) ||
          (v.rep_name || '').toLowerCase().includes(q) ||
          (v.shop_phone || '').toLowerCase().includes(q);
        const matchCity = cityFilter === 'all' || (v.beat_city || '').toLowerCase() === cityFilter;
        return matchQ && matchCity;
      }),
      (v) => v.visited_at || v.created_at
    );
  }, [visits, search, cityFilter]);

  const sortedCollections = useMemo(
    () =>
      sortByPriorityAndLatest(
        collections.filter((c) => {
          const q = search.trim().toLowerCase();
          return (
            !q ||
            (c.shop_name || '').toLowerCase().includes(q) ||
            (c.rep_name || '').toLowerCase().includes(q) ||
            (c.receipt_no || '').toLowerCase().includes(q)
          );
        }),
        {
          getStatus: (c) => c.status,
          priorityMap: FIELD_COLLECTION_PRIORITY,
          getDate: (c) => c.collected_at || c.created_at,
        }
      ),
    [collections, search]
  );

  const sortedKits = useMemo(
    () =>
      sortByPriorityAndLatest(kits, {
        getStatus: (k) => k.status,
        priorityMap: FIELD_KIT_PRIORITY,
        getDate: (k) => k.issued_at || k.created_at,
      }),
    [kits]
  );

  const sortedExpenses = useMemo(
    () =>
      sortByPriorityAndLatest(expenses, {
        getStatus: (e) => e.status,
        priorityMap: FIELD_EXPENSE_PRIORITY,
        getDate: (e) => e.created_at,
      }),
    [expenses]
  );

  const uniqueCities = useMemo(() => {
    const map = new Map<string, string>();
    for (const v of visits) {
      const c = String(v.beat_city || '').trim();
      if (c && !map.has(c.toLowerCase())) map.set(c.toLowerCase(), c);
    }
    return Array.from(map.entries());
  }, [visits]);

  const todayIso = new Date().toISOString().split('T')[0];
  const visitsToday = visits.filter((v) => String(v.visited_at || v.created_at).startsWith(todayIso)).length;
  const bookedVisitsCount = visits.filter((v) => v.outcome === 'order_booked').length;
  const pendingVasooli = collections.filter((c) => c.status === 'pending_verification');
  const pendingVasooliAmt = pendingVasooli.reduce((s, c) => s + Number(c.amount || 0), 0);
  const verifiedVasooliAmt = collections
    .filter((c) => c.status === 'verified')
    .reduce((s, c) => s + Number(c.amount || 0), 0);
  const samplesInField = kits.reduce(
    (s, k) => s + Math.max(0, Number(k.issued_qty || 0) - Number(k.returned_qty || 0)),
    0
  );
  const pendingExpenses = expenses.filter((e) => e.status === 'pending');

  // Rep Leaderboard (Admin/Manager view)
  const repStats = useMemo(() => {
    const map = new Map<
      string,
      { name: string; visits: number; bookings: number; vasooliVerified: number }
    >();
    for (const v of visits) {
      const key = v.rep_name || 'Rep';
      const cur = map.get(key) || { name: key, visits: 0, bookings: 0, vasooliVerified: 0 };
      cur.visits += 1;
      if (v.outcome === 'order_booked') cur.bookings += 1;
      map.set(key, cur);
    }
    for (const c of collections) {
      if (c.status !== 'verified') continue;
      const key = c.rep_name || 'Rep';
      const cur = map.get(key) || { name: key, visits: 0, bookings: 0, vasooliVerified: 0 };
      cur.vasooliVerified += Number(c.amount || 0);
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.visits - a.visits).slice(0, 5);
  }, [visits, collections]);

  // Handlers
  const postFieldAction = async (payload: any, onSuccessMsg: string, closeFn: () => void) => {
    try {
      setSubmitting(true);
      const res = await fetch('/api/admin/crm/field-sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Action failed');
      showAppToast(onSuccessMsg, 'success');
      closeFn();
      await refreshLive();
      router.refresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Server error', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const putFieldAction = async (payload: any, okMsg: string) => {
    try {
      setActioningId(payload.id);
      const res = await fetch('/api/admin/crm/field-sales', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Update failed');
      showAppToast(okMsg, 'success');
      await refreshLive();
      router.refresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Error updating record', 'error');
    } finally {
      setActioningId(null);
    }
  };

  const quickOrderSubtotal = oItems.reduce((s, it) => s + Number(it.qty || 0) * Number(it.unit_price || 0), 0);
  const quickOrderTotal = Math.round(quickOrderSubtotal * 1.12);

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#CFE0D5]">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#F0F7F2] text-[#14532D] border border-[#CFE0D5]">
              <MapPin className="w-3.5 h-3.5" />
              <span>Field Sales &amp; Market Beat Hub</span>
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                realtimeLive
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-slate-50 text-slate-500 border-slate-200'
              }`}
            >
              <Radio className={`w-3 h-3 ${realtimeLive ? 'animate-pulse text-emerald-600' : ''}`} />
              <span>{realtimeLive ? 'Realtime Live Sync' : 'Connecting Live...'}</span>
            </span>
            {!isManager && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-teal-50 text-teal-800 border border-teal-200">
                Rep View: {currentRepName}
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            Market Visits, Samples &amp; On-Spot B2B Booking
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Track dukaan check-ins with GPS, sync new buyers to CRM, book wholesale orders directly into Stage 4 Khata, and verify market vasooli in real time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeTab === 'collections' ? (
            <ModuleExportBar
              moduleTitle="Field Vasooli & Collections"
              filePrefix="toland-field-vasooli"
              columns={[
                { header: 'Receipt #', key: 'receipt_no' },
                { header: 'Rep', key: 'rep_name' },
                { header: 'Shop / Party', key: 'party_name' },
                { header: 'Amount (INR)', key: 'amount' },
                { header: 'Mode', key: 'payment_mode' },
                { header: 'Status', key: 'status' },
                { header: 'Date', accessor: (r) => new Date(r.collected_at || r.created_at).toLocaleDateString('en-IN') },
              ]}
              rows={collections}
            />
          ) : activeTab === 'kits' ? (
            <ModuleExportBar
              moduleTitle="Sample Gaddi & Kits Register"
              filePrefix="toland-sample-gaddi"
              columns={[
                { header: 'Kit #', key: 'kit_code' },
                { header: 'Rep', key: 'rep_name' },
                { header: 'Items / Lots', key: 'lot_summary' },
                { header: 'Total Pcs', key: 'total_pieces' },
                { header: 'Status', key: 'status' },
              ]}
              rows={kits}
            />
          ) : activeTab === 'expenses' ? (
            <ModuleExportBar
              moduleTitle="Field Sales TA/DA Claims"
              filePrefix="toland-tada-claims"
              columns={[
                { header: 'Date', key: 'expense_date' },
                { header: 'Rep', key: 'rep_name' },
                { header: 'Category', key: 'category' },
                { header: 'KM', key: 'distance_km' },
                { header: 'Amount (INR)', key: 'amount' },
                { header: 'Status', key: 'status' },
                { header: 'Notes', key: 'notes' },
              ]}
              rows={expenses}
            />
          ) : (
            <ModuleExportBar
              moduleTitle="Field Visits Beat Report"
              filePrefix="toland-field-visits"
              columns={[
                { header: 'Visit #', key: 'visit_no' },
                { header: 'Rep', key: 'rep_name' },
                { header: 'Beat City', key: 'beat_city' },
                { header: 'Shop Name', key: 'shop_name' },
                { header: 'Phone', key: 'shop_phone' },
                { header: 'Outcome', key: 'outcome' },
                { header: 'Visited At', accessor: (r) => new Date(r.visited_at || r.created_at).toLocaleString('en-IN') },
              ]}
              rows={sortedVisits}
            />
          )}
          <button
            type="button"
            onClick={() => refreshLive()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#CFE0D5] text-xs font-semibold text-[#14532D] hover:bg-[#F0F7F2] transition"
            title="Sync Latest Field Data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setDvrImportOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-primary/40 bg-primary/10 text-[#14532D] text-xs font-bold hover:bg-primary/15 transition"
          >
            <Sparkles className="w-4 h-4 text-primary" />
            <span>Import Visit Report</span>
          </button>
          <button
            type="button"
            onClick={() => setVisitModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#14532D]/90 transition shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Log Shop Visit</span>
          </button>
          <button
            type="button"
            onClick={openOrderModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition shadow-sm"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Quick B2B Booking</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="bg-white p-4 rounded-xl border border-[#CFE0D5] shadow-sm">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Visits Today / Total
          </span>
          <p className="text-2xl font-black text-[#14532D] mt-1">
            {visitsToday} <span className="text-sm font-semibold text-slate-400">/ {visits.length}</span>
          </p>
          <span className="text-[11px] text-slate-500">Market check-ins logged</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#CFE0D5] shadow-sm">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Spot Orders Booked
          </span>
          <p className="text-2xl font-black text-emerald-700 mt-1">{bookedVisitsCount}</p>
          <Link href="/admin/erp/wholesale" className="text-[11px] text-[#14532D] font-semibold hover:underline">
            View in B2B Khata →
          </Link>
        </div>

        <div className="bg-white p-4 rounded-xl border border-amber-200 bg-amber-50/30 shadow-sm">
          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
            Vasooli Pending Verify
          </span>
          <p className="text-2xl font-black text-amber-700 mt-1">
            ₹{pendingVasooliAmt.toLocaleString('en-IN')}
          </p>
          <span className="text-[11px] text-amber-800 font-medium">
            {pendingVasooli.length} receipt(s) awaiting check
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#CFE0D5] shadow-sm">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Verified Vasooli
          </span>
          <p className="text-2xl font-black text-slate-900 mt-1">
            ₹{verifiedVasooliAmt.toLocaleString('en-IN')}
          </p>
          <span className="text-[11px] text-emerald-700 font-medium">Synced to accounts</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#CFE0D5] shadow-sm col-span-2 lg:col-span-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Samples Out / TA-DA
          </span>
          <p className="text-2xl font-black text-slate-900 mt-1">
            {samplesInField} <span className="text-xs font-semibold text-slate-500">pcs</span>
          </p>
          <span className="text-[11px] text-slate-500">
            {pendingExpenses.length} TA/DA claim(s) pending
          </span>
        </div>
      </div>

      {/* Manager Rep Pulse Bar */}
      {isManager && repStats.length > 0 && (
        <div className="bg-[#F0F7F2]/70 border border-[#CFE0D5] rounded-xl p-3.5 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#14532D] mr-2">
            <Award className="w-4 h-4" />
            <span>Field Rep Pulse:</span>
          </div>
          {repStats.map((r) => (
            <div
              key={r.name}
              className="px-3 py-1.5 rounded-lg bg-white border border-[#CFE0D5] text-xs flex items-center gap-2 shadow-sm"
            >
              <span className="font-bold text-slate-900">{r.name}</span>
              <span className="text-slate-400">·</span>
              <span className="text-slate-600">{r.visits} visits</span>
              <span className="text-emerald-700 font-semibold">{r.bookings} orders</span>
              {r.vasooliVerified > 0 && (
                <span className="font-mono text-[#14532D] font-bold">
                  ₹{r.vasooliVerified.toLocaleString('en-IN')}
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Navigation Tabs + Quick Secondary Action Buttons */}
      <div className="bg-white p-3 sm:p-4 rounded-xl border border-[#CFE0D5] shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0">
          {[
            { key: 'visits', label: `1. Shop Visits (${visits.length})`, icon: Store },
            {
              key: 'collections',
              label: `2. Vasooli (${pendingVasooli.length} Pending)`,
              icon: IndianRupee,
            },
            { key: 'kits', label: `3. Sample Gaddi (${kits.length})`, icon: Package },
            { key: 'expenses', label: `4. TA/DA Claims (${pendingExpenses.length} Open)`, icon: Receipt },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key as any)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition ${
                  active
                    ? 'bg-[#14532D] text-white shadow-sm'
                    : 'bg-[#F0F7F2] text-slate-700 hover:bg-[#E3EFE7]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search shop, city, rep..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-[#F0F7F2]/40 focus:outline-none focus:ring-1 focus:ring-[#14532D]"
            />
          </div>
          {activeTab === 'collections' && (
            <button
              type="button"
              onClick={() => setVasooliModalOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-bold hover:bg-[#14532D]/90"
            >
              + Log Vasooli
            </button>
          )}
          {activeTab === 'kits' && (
            <button
              type="button"
              onClick={() => setKitModalOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-bold hover:bg-[#14532D]/90"
            >
              + Issue Sample Kit
            </button>
          )}
          {activeTab === 'expenses' && (
            <button
              type="button"
              onClick={() => setExpenseModalOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-bold hover:bg-[#14532D]/90"
            >
              + Claim TA/DA
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: MARKET VISITS */}
      {activeTab === 'visits' && (
        <div className="space-y-4">
          {uniqueCities.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap text-xs">
              <button
                type="button"
                onClick={() => setCityFilter('all')}
                className={`px-2.5 py-1 rounded-full font-semibold border ${
                  cityFilter === 'all'
                    ? 'bg-[#14532D] text-white border-[#14532D]'
                    : 'bg-white text-slate-600 border-[#CFE0D5]'
                }`}
              >
                All Beats
              </button>
              {uniqueCities.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCityFilter(key)}
                  className={`px-2.5 py-1 rounded-full font-semibold border ${
                    cityFilter === key
                      ? 'bg-[#14532D] text-white border-[#14532D]'
                      : 'bg-white text-slate-600 border-[#CFE0D5]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {sortedVisits.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#CFE0D5] p-10 text-center space-y-2">
              <Store className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-800">No Market Shop Visits Logged Yet</p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Tap &ldquo;Log Shop Visit&rdquo; at a retailer shop to capture beat GPS, sample count, CRM lead sync, and instant WhatsApp catalog delivery.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {sortedVisits.map((v) => {
                const badge = OUTCOME_BADGES[v.outcome] || {
                  label: v.outcome,
                  cls: 'bg-slate-100 text-slate-700 border-slate-200',
                };
                const cleanDigits = String(v.shop_phone || '').replace(/\D/g, '').slice(-10);
                return (
                  <div
                    key={v.id}
                    className="bg-white rounded-xl border border-[#CFE0D5] p-4 shadow-sm space-y-3 hover:border-[#14532D]/50 transition"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] font-bold bg-[#E3EFE7] text-[#14532D] px-2 py-0.5 rounded">
                            {v.visit_no}
                          </span>
                          <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-slate-900 mt-1.5">{v.shop_name}</h3>
                        <p className="text-xs text-slate-600">
                          {v.beat_city}
                          {v.market_area ? ` · ${v.market_area}` : ''}
                          {v.owner_name ? ` · Owner: ${v.owner_name}` : ''}
                        </p>
                      </div>
                      <span className="text-[11px] text-slate-400 whitespace-nowrap">
                        {new Date(v.visited_at || v.created_at).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 pt-1 border-t border-slate-100">
                      <span className="font-semibold text-slate-800">Rep: {v.rep_name}</span>
                      <span>•</span>
                      <a
                        href={`tel:${v.shop_phone}`}
                        className="inline-flex items-center gap-1 text-[#14532D] font-mono font-semibold hover:underline"
                      >
                        <Phone className="w-3 h-3" />
                        {v.shop_phone}
                      </a>
                      {v.sample_pcs_carried > 0 && (
                        <>
                          <span>•</span>
                          <span>
                            Samples: <strong>{v.sample_pcs_carried}</strong> shown ({v.sample_pcs_left} left)
                          </span>
                        </>
                      )}
                    </div>

                    {v.notes && (
                      <p className="text-xs text-slate-600 bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                        {v.notes}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {v.photo_url && (
                          <button
                            type="button"
                            onClick={() =>
                              setZoomPhotoUrl(
                                String(v.photo_url).startsWith('http')
                                  ? v.photo_url
                                  : `/api/admin/erp/employees/selfie?path=${encodeURIComponent(
                                      v.photo_url
                                    )}`
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#F0F7F2] border border-[#CFE0D5] text-[11px] font-bold text-[#14532D] hover:bg-[#E3EFE7]"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={
                                String(v.photo_url).startsWith('http')
                                  ? v.photo_url
                                  : `/api/admin/erp/employees/selfie?path=${encodeURIComponent(
                                      v.photo_url
                                    )}`
                              }
                              alt="Shop Photo"
                              className="w-5 h-5 rounded object-cover"
                            />
                            <span>Shop Photo</span>
                          </button>
                        )}
                        {v.gps_lat && v.gps_lng && (
                          <a
                            href={`https://maps.google.com/?q=${v.gps_lat},${v.gps_lng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold hover:bg-blue-100"
                          >
                            <Navigation className="w-3 h-3" />
                            <span>GPS Map Pin</span>
                          </a>
                        )}
                        {v.lead_id && (
                          <Link
                            href="/admin/crm/leads"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F0F7F2] text-[#14532D] border border-[#CFE0D5] text-[11px] font-bold hover:bg-[#E3EFE7]"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Synced in CRM Leads</span>
                          </Link>
                        )}
                      </div>

                      {cleanDigits.length === 10 && (
                        <a
                          href={`https://wa.me/91${cleanDigits}?text=${encodeURIComponent(
                            `Namaste ${v.shop_name}! TOLAND Denim Factory se bulk catalog link: https://toland-web.vercel.app/b2b`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold hover:bg-emerald-100"
                        >
                          <MessageSquare className="w-3 h-3" />
                          <span>WhatsApp</span>
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: VASOOLI & KHATA SYNC */}
      {activeTab === 'collections' && (
        <div className="bg-white rounded-xl border border-[#CFE0D5] shadow-sm overflow-hidden">
          <div className="p-4 border-b border-[#CFE0D5] flex flex-wrap items-center justify-between gap-2 bg-[#F0F7F2]/50">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Market Payment Vasooli Queue</h3>
              <p className="text-xs text-slate-500">
                Pending verification entries stay at the top. Verifying auto-credits linked B2B Khata orders.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setVasooliModalOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-bold hover:bg-[#14532D]/90"
            >
              + Log Payment Receipt
            </button>
          </div>
          {sortedCollections.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No market vasooli entries yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px] border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Receipt #</th>
                    <th className="px-4 py-3">Shop &amp; Rep</th>
                    <th className="px-4 py-3">Mode / Ref</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    {isManager && <th className="px-4 py-3 text-right">Admin Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedCollections.map((c) => (
                    <tr key={c.id} className="hover:bg-[#F0F7F2]/40">
                      <td className="px-4 py-3 font-mono font-bold text-[#14532D]">{c.receipt_no}</td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900">{c.shop_name}</p>
                        <p className="text-[11px] text-slate-500">Rep: {c.rep_name}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span className="uppercase font-bold text-slate-700">{c.payment_mode}</span>
                        {c.reference_no && (
                          <span className="block font-mono text-[11px] text-slate-500">
                            Ref: {c.reference_no}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                        ₹{Number(c.amount || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                            c.status === 'verified'
                              ? 'bg-emerald-100 text-emerald-800'
                              : c.status === 'rejected'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {c.status.replace('_', ' ')}
                        </span>
                      </td>
                      {isManager && (
                        <td className="px-4 py-3 text-right">
                          {c.status === 'pending_verification' ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={actioningId === c.id}
                                onClick={() =>
                                  putFieldAction(
                                    { action: 'verify_collection', id: c.id },
                                    `Verified ${c.receipt_no} (₹${Number(c.amount).toLocaleString('en-IN')})`
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#14532D] text-white text-[11px] font-bold hover:bg-[#14532D]/90 disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Verify</span>
                              </button>
                              <button
                                type="button"
                                disabled={actioningId === c.id}
                                onClick={() =>
                                  putFieldAction(
                                    { action: 'reject_collection', id: c.id },
                                    `Rejected ${c.receipt_no}`
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 text-rose-600 text-[11px] font-bold hover:bg-rose-50 disabled:opacity-50"
                              >
                                <XCircle className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">Settled</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SAMPLE GADDI TRACKER */}
      {activeTab === 'kits' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sortedKits.length === 0 ? (
            <div className="col-span-full bg-white rounded-xl border border-[#CFE0D5] p-10 text-center text-xs text-slate-500">
              No Sample Gaddi Kits issued yet. Click &ldquo;+ Issue Sample Kit&rdquo; when handing denim samples to a rep.
            </div>
          ) : (
            sortedKits.map((k) => {
              const balance = Math.max(
                0,
                Number(k.issued_qty || 0) - Number(k.returned_qty || 0) - Number(k.left_with_shops_qty || 0)
              );
              return (
                <div key={k.id} className="bg-white rounded-xl border border-[#CFE0D5] p-4 shadow-sm space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="font-mono text-[11px] font-bold bg-[#E3EFE7] text-[#14532D] px-2 py-0.5 rounded">
                        {k.kit_no}
                      </span>
                      <h4 className="text-sm font-bold text-slate-900 mt-1">{k.rep_name}</h4>
                      <p className="text-xs text-slate-600">{k.product_names}</p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold uppercase bg-blue-50 text-blue-800 border border-blue-200">
                      {k.status.replace('_', ' ')}
                    </span>
                  </div>

                  <div className="grid grid-cols-4 gap-2 pt-2 border-t border-slate-100 text-center text-xs">
                    <div className="p-2 rounded-lg bg-slate-50">
                      <span className="text-[10px] text-slate-500 block">Issued</span>
                      <strong className="font-mono">{k.issued_qty}</strong>
                    </div>
                    <div className="p-2 rounded-lg bg-emerald-50">
                      <span className="text-[10px] text-emerald-700 block">Returned</span>
                      <strong className="font-mono text-emerald-800">{k.returned_qty}</strong>
                    </div>
                    <div className="p-2 rounded-lg bg-amber-50">
                      <span className="text-[10px] text-amber-700 block">At Shops</span>
                      <strong className="font-mono text-amber-800">{k.left_with_shops_qty}</strong>
                    </div>
                    <div className="p-2 rounded-lg bg-[#F0F7F2]">
                      <span className="text-[10px] text-[#14532D] block">In Bag</span>
                      <strong className="font-mono text-[#14532D]">{balance}</strong>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setReturnKitTarget(k);
                      setRkReturnedQty(String(k.returned_qty || 0));
                      setRkLeftQty(String(k.left_with_shops_qty || 0));
                      setRkNotes(k.notes || '');
                    }}
                    className="w-full py-1.5 rounded-lg border border-[#CFE0D5] bg-[#F0F7F2] text-xs font-bold text-[#14532D] hover:bg-[#E3EFE7]"
                  >
                    Update Return / Shop Sample Count
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 4: TA/DA CLAIMS */}
      {activeTab === 'expenses' && (
        <div className="bg-white rounded-xl border border-[#CFE0D5] shadow-sm overflow-hidden">
          <div className="p-4 border-b border-[#CFE0D5] flex items-center justify-between bg-[#F0F7F2]/50">
            <h3 className="text-sm font-bold text-slate-900">Field Travel &amp; Market Allowance (TA/DA)</h3>
            <button
              type="button"
              onClick={() => setExpenseModalOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-bold"
            >
              + Submit TA/DA Claim
            </button>
          </div>
          {sortedExpenses.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">No TA/DA expense claims submitted yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px] border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Claim #</th>
                    <th className="px-4 py-3">Rep &amp; City</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    {isManager && <th className="px-4 py-3 text-right">Approval</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedExpenses.map((ex) => (
                    <tr key={ex.id}>
                      <td className="px-4 py-3 font-mono font-bold text-[#14532D]">{ex.claim_no}</td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900">{ex.rep_name}</p>
                        <p className="text-[11px] text-slate-500">
                          {ex.beat_city || 'Market Tour'} · {ex.expense_date}
                        </p>
                      </td>
                      <td className="px-4 py-3 capitalize font-medium">{ex.expense_type.replace('_', ' ')}</td>
                      <td className="px-4 py-3 text-right font-mono font-bold">
                        ₹{Number(ex.amount || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                            ex.status === 'paid' || ex.status === 'approved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : ex.status === 'rejected'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {ex.status}
                        </span>
                      </td>
                      {isManager && (
                        <td className="px-4 py-3 text-right space-x-1.5">
                          {ex.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                disabled={actioningId === ex.id}
                                onClick={() =>
                                  putFieldAction(
                                    { action: 'approve_expense', id: ex.id },
                                    `Approved ${ex.claim_no}`
                                  )
                                }
                                className="px-2.5 py-1 rounded-lg bg-[#14532D] text-white text-[11px] font-bold"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={actioningId === ex.id}
                                onClick={() =>
                                  putFieldAction(
                                    { action: 'reject_expense', id: ex.id },
                                    `Rejected ${ex.claim_no}`
                                  )
                                }
                                className="px-2 py-1 rounded-lg border border-rose-200 text-rose-600 text-[11px] font-bold"
                              >
                                Reject
                              </button>
                            </>
                          )}
                          {ex.status === 'approved' && (
                            <button
                              type="button"
                              disabled={actioningId === ex.id}
                              onClick={() =>
                                putFieldAction(
                                  { action: 'mark_expense_paid', id: ex.id },
                                  `Marked ${ex.claim_no} Paid`
                                )
                              }
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold"
                            >
                              Mark Paid
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODAL 1: LOG SHOP VISIT */}
      <ModalDialog
        open={visitModalOpen}
        onClose={() => setVisitModalOpen(false)}
        title="Log Market Shop Visit"
        subtitle="Capture shop GPS, sample feedback, auto-create CRM lead & send WhatsApp catalog."
        maxWidthClass="max-w-xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            postFieldAction(
              {
                action: 'create_visit',
                rep_id: vRepId || undefined,
                beat_city: vBeatCity,
                market_area: vMarketArea,
                shop_name: vShopName,
                owner_name: vOwnerName,
                shop_phone: vShopPhone,
                outcome: vOutcome,
                sample_pcs_carried: Number(vSampleCarried || 0),
                sample_pcs_left: Number(vSampleLeft || 0),
                estimated_value: Number(vEstValue || 0),
                next_followup_at: vNextFollowup ? new Date(vNextFollowup).toISOString() : null,
                notes: vNotes,
                gps_lat: vGps?.lat,
                gps_lng: vGps?.lng,
                gps_accuracy: vGps?.acc,
                photo_url: vPhotoUrl || undefined,
                send_whatsapp: vSendWa,
              },
              'Shop Visit logged & synced to CRM Leads!',
              () => {
                setVisitModalOpen(false);
                setVShopName('');
                setVShopPhone('');
                setVOwnerName('');
                setVNotes('');
                setVGps(null);
                setVPhotoUrl('');
              }
            );
          }}
          className="space-y-3.5 text-xs"
        >
          {isManager && reps.length > 0 && (
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Field Representative</label>
              <select
                value={vRepId}
                onChange={(e) => setVRepId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              >
                <option value="">Myself ({currentRepName})</option>
                {reps.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name || r.phone} ({r.role})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Beat City / Town *</label>
              <input
                type="text"
                required
                value={vBeatCity}
                onChange={(e) => setVBeatCity(e.target.value)}
                placeholder="e.g. Bihar Sharif / Patna"
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Market Area</label>
              <input
                type="text"
                value={vMarketArea}
                onChange={(e) => setVMarketArea(e.target.value)}
                placeholder="e.g. Kankarbagh / Pulpar"
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Shop / Counter Name *</label>
              <input
                type="text"
                required
                value={vShopName}
                onChange={(e) => setVShopName(e.target.value)}
                placeholder="e.g. Maa Fashion Point"
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Owner WhatsApp Phone *</label>
              <input
                type="tel"
                required
                value={vShopPhone}
                onChange={(e) => setVShopPhone(e.target.value)}
                placeholder="10-digit mobile"
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5] font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Owner Name</label>
              <input
                type="text"
                value={vOwnerName}
                onChange={(e) => setVOwnerName(e.target.value)}
                placeholder="e.g. Rajesh Kumar"
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Visit Outcome *</label>
              <select
                value={vOutcome}
                onChange={(e) => setVOutcome(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              >
                <option value="interested">Interested</option>
                <option value="sample_shown">Sample Shown</option>
                <option value="order_booked">Order Booked</option>
                <option value="payment_collected">Payment Collected</option>
                <option value="follow_up">Follow-up Scheduled</option>
                <option value="not_interested">Not Interested</option>
                <option value="shop_closed">Shop Closed</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Samples Shown</label>
              <input
                type="number"
                min="0"
                value={vSampleCarried}
                onChange={(e) => setVSampleCarried(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Samples Left</label>
              <input
                type="number"
                min="0"
                value={vSampleLeft}
                onChange={(e) => setVSampleLeft(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Est. Deal (₹)</label>
              <input
                type="number"
                min="0"
                value={vEstValue}
                onChange={(e) => setVEstValue(e.target.value)}
                placeholder="25000"
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Next Follow-up Date/Time</label>
              <input
                type="datetime-local"
                value={vNextFollowup}
                onChange={(e) => setVNextFollowup(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              />
            </div>
            <button
              type="button"
              onClick={captureGps}
              disabled={gpsLoading}
              className="w-full py-2 px-3 rounded-lg border border-blue-300 bg-blue-50 text-blue-800 font-bold flex items-center justify-center gap-1.5 hover:bg-blue-100"
            >
              {gpsLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Navigation className="w-3.5 h-3.5" />}
              <span>{vGps ? `GPS Locked (${vGps.lat}, ${vGps.lng})` : 'Capture Shop GPS Pin'}</span>
            </button>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Shop Front / Rep Live Camera Photo
            </label>
            <LiveSelfieCapture
              kind="field_visit"
              defaultFacing="environment"
              allowCameraSwitch={true}
              gpsCoords={vGps}
              watermarkLabel="TOLAND Beat"
              onCaptured={(path) => setVPhotoUrl(path)}
              onReset={() => setVPhotoUrl('')}
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Visit Remarks</label>
            <textarea
              rows={2}
              value={vNotes}
              onChange={(e) => setVNotes(e.target.value)}
              placeholder="Party preference: slim fit dark wash, needs 30-pcs set next Monday..."
              className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
            />
          </div>

          <label className="flex items-center gap-2 font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 p-2.5 rounded-lg cursor-pointer">
            <input
              type="checkbox"
              checked={vSendWa}
              onChange={(e) => setVSendWa(e.target.checked)}
              className="rounded text-[#14532D]"
            />
            <span>Auto-send TOLAND Wholesale Catalog PDF link via WhatsApp Bridge</span>
          </label>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#CFE0D5]">
            <button
              type="button"
              onClick={() => setVisitModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 font-semibold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-[#14532D] text-white font-bold flex items-center gap-1.5 disabled:opacity-50"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Save Visit &amp; Sync CRM</span>
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* MODAL 2: QUICK ON-SPOT B2B ORDER BOOKING */}
      <ModalDialog
        open={orderModalOpen}
        onClose={() => setOrderModalOpen(false)}
        title="Quick On-Spot B2B Booking"
        subtitle="Creates a live Wholesale Quote in ERP Stage 4.2 + records shop visit + notifies buyer on WhatsApp."
        maxWidthClass="max-w-2xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            postFieldAction(
              {
                action: 'create_quick_order',
                rep_id: oRepId || undefined,
                buyer_name: oBuyerName,
                buyer_company: oCompany,
                buyer_phone: oPhone,
                buyer_gst: oGst,
                buyer_address: oAddress,
                beat_city: oCity,
                payment_terms: oPaymentTerms,
                notes: oNotes,
                send_whatsapp: oSendWa,
                items: oItems.map((it) => {
                  const p = products.find((x) => x.id === it.product_id);
                  return {
                    ...it,
                    product_name: p?.name || 'TOLAND Denim',
                  };
                }),
              },
              'B2B Order Booked! Sent to Stage 4.2 Wholesale Khata.',
              () => {
                setOrderModalOpen(false);
                setOBuyerName('');
                setOPhone('');
                setOCompany('');
              }
            );
          }}
          className="space-y-3.5 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Owner / Buyer Name *</label>
              <input
                type="text"
                required
                value={oBuyerName}
                onChange={(e) => setOBuyerName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Shop / Firm Name</label>
              <input
                type="text"
                value={oCompany}
                onChange={(e) => setOCompany(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">WhatsApp Phone *</label>
              <input
                type="tel"
                required
                value={oPhone}
                onChange={(e) => setOPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5] font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Beat City</label>
              <input
                type="text"
                value={oCity}
                onChange={(e) => setOCity(e.target.value)}
                placeholder="e.g. Gaya"
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Buyer GSTIN (Optional)</label>
              <input
                type="text"
                value={oGst}
                onChange={(e) => setOGst(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5] uppercase font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Payment Terms</label>
              <select
                value={oPaymentTerms}
                onChange={(e) => setOPaymentTerms(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              >
                <option value="Advance / Cash on Dispatch">Advance / Cash on Dispatch</option>
                <option value="Net 7 Days">Net 7 Days</option>
                <option value="Net 15 Days">Net 15 Days</option>
                <option value="Net 30 Days">Net 30 Days</option>
              </select>
            </div>
          </div>

          <div className="space-y-2 p-3 rounded-xl bg-[#F0F7F2]/60 border border-[#CFE0D5]">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#14532D]">Denim Line Items (Auto B2B Tier Rate)</span>
              <button
                type="button"
                onClick={() => {
                  const first = products[0];
                  if (!first) return;
                  setOItems((prev) => [
                    ...prev,
                    {
                      product_id: first.id,
                      variant_id: '',
                      size: 'Assorted Ratio (28-36)',
                      qty: 20,
                      unit_price: getSuggestedB2BPrice(first.id, 20),
                    },
                  ]);
                }}
                className="text-[11px] font-bold text-[#14532D] hover:underline"
              >
                + Add Style
              </button>
            </div>

            {oItems.map((it, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-white p-2 rounded-lg border border-[#CFE0D5]">
                <select
                  value={it.product_id}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setOItems((prev) =>
                      prev.map((row, i) =>
                        i === idx
                          ? { ...row, product_id: pid, unit_price: getSuggestedB2BPrice(pid, row.qty) }
                          : row
                      )
                    );
                  }}
                  className="col-span-5 px-2 py-1.5 rounded border border-slate-200 font-semibold"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={it.size}
                  onChange={(e) =>
                    setOItems((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, size: e.target.value } : row))
                    )
                  }
                  placeholder="Sizes / Ratio"
                  className="col-span-3 px-2 py-1.5 rounded border border-slate-200"
                />
                <input
                  type="number"
                  min="1"
                  value={it.qty}
                  onChange={(e) => {
                    const q = Math.max(1, Number(e.target.value || 1));
                    setOItems((prev) =>
                      prev.map((row, i) =>
                        i === idx
                          ? { ...row, qty: q, unit_price: getSuggestedB2BPrice(row.product_id, q) }
                          : row
                      )
                    );
                  }}
                  className="col-span-2 px-2 py-1.5 rounded border border-slate-200 font-mono text-right"
                  title="Pieces"
                />
                <input
                  type="number"
                  min="1"
                  value={it.unit_price}
                  onChange={(e) =>
                    setOItems((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, unit_price: Number(e.target.value || 0) } : row
                      )
                    )
                  }
                  className="col-span-1.5 px-2 py-1.5 rounded border border-slate-200 font-mono text-right"
                  title="Rate ₹"
                />
                {oItems.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setOItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-0.5 text-rose-500 flex justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}

            <div className="flex justify-between pt-2 border-t border-[#CFE0D5] font-bold text-slate-900">
              <span>Estimated Total (incl. 12% GST):</span>
              <span className="font-mono text-[#14532D]">₹{quickOrderTotal.toLocaleString('en-IN')}</span>
            </div>
          </div>

          <label className="flex items-center gap-2 font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 p-2.5 rounded-lg cursor-pointer">
            <input
              type="checkbox"
              checked={oSendWa}
              onChange={(e) => setOSendWa(e.target.checked)}
              className="rounded text-[#14532D]"
            />
            <span>Send instant Booking Confirmation to buyer via WhatsApp</span>
          </label>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#CFE0D5]">
            <button
              type="button"
              onClick={() => setOrderModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 font-semibold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || oItems.length === 0}
              className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-bold flex items-center gap-1.5 disabled:opacity-50"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Confirm On-Spot Booking</span>
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* MODAL 3: LOG VASOOLI */}
      <ModalDialog
        open={vasooliModalOpen}
        onClose={() => setVasooliModalOpen(false)}
        title="Log Market Vasooli (Payment Receipt)"
        subtitle="Admin verification automatically credits the linked B2B Khata order."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            postFieldAction(
              {
                action: 'create_collection',
                rep_id: cRepId || undefined,
                shop_name: cShopName,
                shop_phone: cShopPhone,
                wholesale_order_id: cOrderId || null,
                amount: Number(cAmount || 0),
                payment_mode: cMode,
                reference_no: cRefNo,
                notes: cNotes,
              },
              'Vasooli receipt submitted for Admin verification!',
              () => {
                setVasooliModalOpen(false);
                setCShopName('');
                setCAmount('');
                setCRefNo('');
              }
            );
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Shop / Party Name *</label>
            <input
              type="text"
              required
              value={cShopName}
              onChange={(e) => setCShopName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
            />
          </div>
          {wholesaleOrders.length > 0 && (
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Link to B2B Order / Khata (Optional)</label>
              <select
                value={cOrderId}
                onChange={(e) => {
                  setCOrderId(e.target.value);
                  const ord = wholesaleOrders.find((w) => w.id === e.target.value);
                  if (ord) {
                    setCShopName(ord.buyer_company || ord.buyer_name);
                    setCShopPhone(ord.buyer_phone || '');
                  }
                }}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              >
                <option value="">-- Standalone / Advance Collection --</option>
                {wholesaleOrders.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.quote_no} · {w.buyer_company || w.buyer_name} (Due ₹
                    {Math.max(0, Number(w.total_amount || 0) - Number(w.paid_amount || 0)).toLocaleString('en-IN')})
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Amount Collected (₹) *</label>
              <input
                type="number"
                required
                min="1"
                value={cAmount}
                onChange={(e) => setCAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5] font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Payment Mode *</label>
              <select
                value={cMode}
                onChange={(e) => setCMode(e.target.value as any)}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              >
                <option value="upi">UPI</option>
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cheque">Cheque</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">UTR / Cheque / Receipt Note</label>
            <input
              type="text"
              value={cRefNo}
              onChange={(e) => setCRefNo(e.target.value)}
              placeholder="UPI Ref # or Hand Receipt #"
              className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#CFE0D5]">
            <button
              type="button"
              onClick={() => setVasooliModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 font-semibold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-[#14532D] text-white font-bold"
            >
              Submit Vasooli
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* MODAL 4: ISSUE SAMPLE KIT */}
      <ModalDialog
        open={kitModalOpen}
        onClose={() => setKitModalOpen(false)}
        title="Issue Sample Gaddi Kit"
        subtitle="Track sample jeans handed to a field representative."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            postFieldAction(
              {
                action: 'issue_sample_kit',
                rep_id: kRepId || undefined,
                product_names: kProducts,
                issued_qty: Number(kIssuedQty || 0),
                notes: kNotes,
              },
              'Sample Gaddi Kit issued!',
              () => {
                setKitModalOpen(false);
                setKProducts('');
              }
            );
          }}
          className="space-y-3 text-xs"
        >
          {isManager && reps.length > 0 && (
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Assign to Rep</label>
              <select
                value={kRepId}
                onChange={(e) => setKRepId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              >
                <option value="">Myself ({currentRepName})</option>
                {reps.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name || r.phone}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Styles / Articles Included *</label>
            <input
              type="text"
              required
              value={kProducts}
              onChange={(e) => setKProducts(e.target.value)}
              placeholder="e.g. Mid Blue Slim (2), Raw Selvedge (2), Black Comfort (1)"
              className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Total Sample Pieces Issued *</label>
            <input
              type="number"
              required
              min="1"
              value={kIssuedQty}
              onChange={(e) => setKIssuedQty(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5] font-mono"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#CFE0D5]">
            <button type="button" onClick={() => setKitModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="px-4 py-2 rounded-lg bg-[#14532D] text-white font-bold">
              Issue Kit
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* MODAL 5: UPDATE SAMPLE RETURN */}
      <ModalDialog
        open={Boolean(returnKitTarget)}
        onClose={() => setReturnKitTarget(null)}
        title={`Update Sample Kit ${returnKitTarget?.kit_no || ''}`}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!returnKitTarget) return;
            await putFieldAction(
              {
                action: 'update_sample_kit',
                id: returnKitTarget.id,
                returned_qty: Number(rkReturnedQty || 0),
                left_with_shops_qty: Number(rkLeftQty || 0),
                notes: rkNotes,
              },
              'Sample kit accountability updated!'
            );
            setReturnKitTarget(null);
          }}
          className="space-y-3 text-xs"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Returned to Factory (pcs)</label>
              <input
                type="number"
                min="0"
                value={rkReturnedQty}
                onChange={(e) => setRkReturnedQty(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5] font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Left with Shops (pcs)</label>
              <input
                type="number"
                min="0"
                value={rkLeftQty}
                onChange={(e) => setRkLeftQty(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5] font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Notes</label>
            <input
              type="text"
              value={rkNotes}
              onChange={(e) => setRkNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#CFE0D5]">
            <button type="button" onClick={() => setReturnKitTarget(null)} className="px-4 py-2 rounded-lg border border-slate-200">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white font-bold">
              Save Count
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* MODAL 6: TA/DA EXPENSE CLAIM */}
      <ModalDialog
        open={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        title="Submit Field TA/DA Expense Claim"
      >
        <ErpOcrScanner
          documentType="field_tada_bill"
          proofModule="field_expenses"
          compact
          title="Scan Petrol / Hotel / Travel Bill"
          description="Upload bill photo or PDF to auto-fill category, amount, date & notes"
          onExtracted={(data) => {
            if (data.expense_type) {
              const t = String(data.expense_type).toLowerCase();
              setEType(t === 'hotel' ? 'lodging' : t);
            }
            if (data.amount) setEAmount(String(data.amount));
            if (data.expense_date) setEDate(data.expense_date);
            if (data.title || data.vendor_name || data.notes) {
              setENotes([data.title, data.vendor_name, data.notes].filter(Boolean).join(' · '));
            }
            showAppToast('TA/DA bill details auto-filled!', 'success');
          }}
        />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            postFieldAction(
              {
                action: 'create_expense',
                rep_id: eRepId || undefined,
                expense_type: eType,
                beat_city: eCity,
                amount: Number(eAmount || 0),
                expense_date: eDate,
                notes: eNotes,
              },
              'TA/DA Expense Claim submitted!',
              () => {
                setExpenseModalOpen(false);
                setEAmount('');
                setENotes('');
              }
            );
          }}
          className="space-y-3 text-xs"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Category *</label>
              <select
                value={eType}
                onChange={(e) => setEType(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              >
                <option value="travel">Bus / Train / Auto</option>
                <option value="fuel">Bike / Car Fuel</option>
                <option value="food">Daily Food (DA)</option>
                <option value="lodging">Hotel / Stay</option>
                <option value="sample_courier">Sample Courier</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Amount (₹) *</label>
              <input
                type="number"
                required
                min="1"
                value={eAmount}
                onChange={(e) => setEAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5] font-mono"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Beat City</label>
              <input
                type="text"
                value={eCity}
                onChange={(e) => setECity(e.target.value)}
                placeholder="e.g. Nawada"
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Expense Date</label>
              <input
                type="date"
                value={eDate}
                onChange={(e) => setEDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Details</label>
            <input
              type="text"
              value={eNotes}
              onChange={(e) => setENotes(e.target.value)}
              placeholder="e.g. Patna market tour fuel + lunch"
              className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#CFE0D5]">
            <button type="button" onClick={() => setExpenseModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="px-4 py-2 rounded-lg bg-[#14532D] text-white font-bold">
              Submit Claim
            </button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(zoomPhotoUrl)}
        onClose={() => setZoomPhotoUrl(null)}
        title="Shop Visit Verification Photo"
      >
        {zoomPhotoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={zoomPhotoUrl}
            alt="Shop Visit Verification"
            className="w-full rounded-xl border border-[#CFE0D5] object-contain max-h-[70vh]"
          />
        )}
      </ModalDialog>

      <DvrImportModal
        open={dvrImportOpen}
        onClose={() => setDvrImportOpen(false)}
        onImported={() => refreshLive()}
      />
    </div>
  );
}
