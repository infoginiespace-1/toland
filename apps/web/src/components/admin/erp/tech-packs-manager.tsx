'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  Ruler,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Printer,
  Sparkles,
  Plus,
  X,
  Loader2,
  Scissors,
  Tag,
  ShieldCheck,
  ChevronRight,
  RefreshCw,
  Search,
  Check,
  Ban,
  FileText,
  Sliders,
  Layers,
  ArrowRight,
  TrendingDown,
  Info,
} from 'lucide-react';
import { ModuleExportBar } from '@/components/admin/module-export-bar';
import { sortByPriorityAndLatest, TECHPACK_STATUS_PRIORITY } from '@/lib/admin-sort';

export interface GradedSpecItem {
  pom_code: string;
  name: string;
  tol_cm: number;
  s28: number;
  s30: number;
  s32: number;
  s34: number;
  s36: number;
  s38: number;
}

export interface SampleMeasurementLog {
  sample_size: string;
  measured_by: string;
  inspection_date: string;
  measurements?: Record<string, number>;
  variances?: Array<{
    pom_code: string;
    name: string;
    target: number;
    actual: number;
    diff: number;
    passed: boolean;
  }>;
  result: string;
  notes?: string;
}

export interface TechPackItem {
  id: string;
  style_code: string;
  style_name: string;
  product_id?: string;
  season: string;
  fit_type: string;
  fabric_details: string;
  wash_recipe_id?: string;
  wash_type: string;
  thread_specs: string;
  hardware_specs: string;
  sample_stage: 'proto_sample' | 'fit_sample' | 'wash_sample' | 'pp_sample' | 'top_sample';
  approval_status: 'draft' | 'sample_in_stitching' | 'measure_pending' | 'approved_gold_seal' | 'rejected_alteration';
  graded_specs: GradedSpecItem[];
  sample_measurements?: SampleMeasurementLog;
  shrinkage_warp_pct: number;
  shrinkage_weft_pct: number;
  approved_by?: string;
  approved_at?: string;
  comments?: string;
  created_at: string;
  product?: {
    id: string;
    name: string;
    slug: string;
  };
  wash_recipe?: {
    id: string;
    recipe_name: string;
    wash_type: string;
  };
}

interface TechPacksManagerProps {
  initialTechPacks: TechPackItem[];
  products: Array<{ id: string; name: string; slug: string }>;
  washRecipes: Array<{ id: string; recipe_name: string; wash_type: string }>;
  canFinalApprove?: boolean;
}

const STAGES_LIST: Array<{ key: TechPackItem['sample_stage']; label: string; desc: string }> = [
  { key: 'proto_sample', label: '1. Pehla Sample', desc: 'First cutting & pattern test' },
  { key: 'fit_sample', label: '2. Fitting Check', desc: 'Waist, thigh & fitting balance' },
  { key: 'wash_sample', label: '3. Wash Check', desc: 'Wash ke baad sikudan check' },
  { key: 'pp_sample', label: '4. Final Bulk OK', desc: 'Cutting ke liye final approve' },
  { key: 'top_sample', label: '5. Running Lot OK', desc: 'Chalu bulk lot ka naap check' },
];

export function TechPacksManager({
  initialTechPacks,
  products,
  washRecipes,
  canFinalApprove = true,
}: TechPacksManagerProps) {
  const router = useRouter();

  // State
  const [techPacks, setTechPacks] = useState<TechPackItem[]>(initialTechPacks);
  const [selectedTechPack, setSelectedTechPack] = useState<TechPackItem | null>(initialTechPacks[0] || null);

  useEffect(() => {
    setTechPacks(initialTechPacks);
  }, [initialTechPacks]);
  const [loading, setLoading] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filters
  const [filterStage, setFilterStage] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [measureUnit, setMeasureUnit] = useState<'inch' | 'cm'>('inch');

  // Modals
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [measureModalOpen, setMeasureModalOpen] = useState(false);
  const [printModalOpen, setPrintModalOpen] = useState(false);

  // Create Form State
  const [newStyleCode, setNewStyleCode] = useState('');
  const [newStyleName, setNewStyleName] = useState('');
  const [newProductId, setNewProductId] = useState('');
  const [newSeason, setNewSeason] = useState('AW-2026');
  const [newFitType, setNewFitType] = useState('Slim Straight');
  const [newFabricDetails, setNewFabricDetails] = useState('14.5oz Indigo Selvedge Denim, 100% Cotton, 3/1 Twill');
  const [newWashRecipeId, setNewWashRecipeId] = useState('');
  const [newWashType, setNewWashType] = useState('Vintage Stone Wash');
  const [newThreadSpecs, setNewThreadSpecs] = useState('Tex 80 Gold contrast topstitch, Tex 40 Navy seaming, 8-9 SPI');
  const [newHardwareSpecs, setNewHardwareSpecs] = useState('Toland 27mm Brass shank button, 9mm flat copper rivets');
  const [newShrinkageWarp, setNewShrinkageWarp] = useState('3.0');
  const [newShrinkageWeft, setNewShrinkageWeft] = useState('2.0');
  const [newComments, setNewComments] = useState('');
  const [creating, setCreating] = useState(false);

  // Measurement Form State
  const [measureSampleSize, setMeasureSampleSize] = useState('32');
  const [measuredBy, setMeasuredBy] = useState('Masterji Ramesh');
  const [measureInputs, setMeasureInputs] = useState<Record<string, string>>({});
  const [measuring, setMeasuring] = useState(false);

  const showNotification = (type: 'success' | 'error', text: string) => {
    setFeedbackMsg({ type, text });
    setTimeout(() => setFeedbackMsg(null), 4500);
  };

  const refreshData = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/erp/tech-packs');
      const data = await res.json();
      if (data.success) {
        setTechPacks(data.techPacks || []);
        if (selectedTechPack) {
          const found = (data.techPacks || []).find((tp: any) => tp.id === selectedTechPack.id);
          if (found) setSelectedTechPack(found);
        }
      }
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Create Submit
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStyleCode.trim() || !newStyleName.trim()) {
      showNotification('error', 'Style code and name are required');
      return;
    }
    setCreating(true);
    try {
      const res = await fetch('/api/admin/erp/tech-packs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_tech_pack',
          style_code: newStyleCode.trim(),
          style_name: newStyleName.trim(),
          product_id: newProductId || null,
          season: newSeason,
          fit_type: newFitType,
          fabric_details: newFabricDetails,
          wash_recipe_id: newWashRecipeId || null,
          wash_type: newWashType,
          thread_specs: newThreadSpecs,
          hardware_specs: newHardwareSpecs,
          shrinkage_warp_pct: Number(newShrinkageWarp || 3.0),
          shrinkage_weft_pct: Number(newShrinkageWeft || 2.0),
          comments: newComments.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to create tech pack');

      showNotification('success', 'Tech Pack created successfully with full graded POM specs!');
      setCreateModalOpen(false);
      setNewStyleCode('');
      setNewStyleName('');
      await refreshData();
      if (data.techPack) setSelectedTechPack(data.techPack);
    } catch (err: any) {
      showNotification('error', err.message);
    } finally {
      setCreating(false);
    }
  };

  // Measurement Submit
  const handleMeasureSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTechPack) return;
    setMeasuring(true);

    const numericMeasurements: Record<string, number> = {};
    Object.entries(measureInputs).forEach(([k, v]) => {
      if (v !== '' && !isNaN(Number(v))) {
        numericMeasurements[k] = Number(v);
      }
    });

    try {
      const res = await fetch('/api/admin/erp/tech-packs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'log_sample_measurement',
          tech_pack_id: selectedTechPack.id,
          sample_size: measureSampleSize,
          measured_by: measuredBy,
          measurements: numericMeasurements,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to log measurement');

      showNotification('success', data.message);
      setMeasureModalOpen(false);
      await refreshData();
    } catch (err: any) {
      showNotification('error', err.message);
    } finally {
      setMeasuring(false);
    }
  };

  // Status / Gold Seal Approval Change
  const handleUpdateApproval = async (newStatus: string, newStage?: string) => {
    if (!selectedTechPack) return;
    try {
      const res = await fetch('/api/admin/erp/tech-packs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_approval',
          tech_pack_id: selectedTechPack.id,
          approval_status: newStatus,
          sample_stage: newStage || selectedTechPack.sample_stage,
          approved_by: newStatus === 'approved_gold_seal' ? 'Quality & Sampling Head' : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to update approval');

      showNotification('success', `Status updated to ${newStatus.replace(/_/g, ' ').toUpperCase()}`);
      await refreshData();
    } catch (err: any) {
      showNotification('error', err.message);
    }
  };

  // Filtered & Priority-Sorted List (Pending Review > Revision Needed > Draft > Approved > Archived, latest first)
  const filteredTechPacks = useMemo(() => {
    return sortByPriorityAndLatest(
      techPacks.filter((tp) => {
        if (filterStage !== 'all' && tp.sample_stage !== filterStage) return false;
        if (filterStatus !== 'all' && tp.approval_status !== filterStatus) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          return (
            tp.style_code.toLowerCase().includes(q) ||
            tp.style_name.toLowerCase().includes(q) ||
            tp.fit_type.toLowerCase().includes(q)
          );
        }
        return true;
      }),
      {
        getStatus: (tp) => tp.approval_status,
        priorityMap: TECHPACK_STATUS_PRIORITY,
      }
    );
  }, [techPacks, filterStage, filterStatus, searchQuery]);

  // Current Graded Specs
  const currentSpecs = Array.isArray(selectedTechPack?.graded_specs) ? selectedTechPack.graded_specs : [];

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {feedbackMsg && (
        <div
          className={`fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-xl text-sm font-semibold transition-all duration-300 animate-in fade-in slide-in-from-top-4 ${
            feedbackMsg.type === 'success' ? 'bg-[#14532D] text-white' : 'bg-rose-600 text-white'
          }`}
        >
          {feedbackMsg.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 shrink-0" />
          )}
          <span>{feedbackMsg.text}</span>
        </div>
      )}

      {/* Top Banner */}
      <div className="flex flex-col gap-4 bg-white p-4 sm:p-6 rounded-2xl border border-[#CFE0D5] shadow-sm">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <span className="w-10 h-10 rounded-xl bg-[#14532D]/10 text-[#14532D] flex items-center justify-center shrink-0">
            <Ruler className="w-5 h-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
              Cutting Naap &amp; Size Chart (Design Blueprint)
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Har design ka size 28–38 naap, washing sikudan (shrinkage) margin, aur cutting master ke liye print sheet.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#CFE0D5]/60">
          <ModuleExportBar
            moduleTitle="Cutting Naap & Size Chart"
            filePrefix="TOLAND-Cutting-Size-Chart"
            columns={[
              { header: 'Style Code', key: 'style_code' },
              { header: 'Design Name', key: 'style_name' },
              { header: 'Fit Type', key: 'fit_type' },
              { header: 'Stage', key: 'sample_stage' },
              { header: 'Approval', key: 'approval_status' },
            ]}
            rows={filteredTechPacks}
            summaryPairs={[{ label: 'Designs', value: filteredTechPacks.length }]}
          />
          <button
            onClick={() => refreshData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#CFE0D5] text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>

          <button
            onClick={() => setPrintModalOpen(true)}
            disabled={!selectedTechPack}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#CFE0D5] text-xs font-semibold text-[#14532D] bg-[#F0F7F2] hover:bg-[#E3EFE7] transition shadow-subtle disabled:opacity-50"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Cutting Sheet</span>
          </button>

          <button
            onClick={() => setCreateModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#14532D]/90 transition shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Naya Design / Naap</span>
          </button>
        </div>
      </div>

      {/* Main Two-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Style Directory */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-[#CFE0D5] shadow-sm p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black uppercase text-slate-800 tracking-wider">Designs &amp; Naap List</h3>
            <span className="text-xs font-bold text-gray-400">({filteredTechPacks.length})</span>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Style Code, Name..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-[#CFE0D5] focus:outline-none focus:ring-1 focus:ring-[#14532D]"
            />
          </div>

          <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
            {filteredTechPacks.map((tp) => {
              const isSelected = selectedTechPack?.id === tp.id;
              const isApproved = tp.approval_status === 'approved_gold_seal';

              return (
                <div
                  key={tp.id}
                  onClick={() => setSelectedTechPack(tp)}
                  className={`p-3.5 rounded-xl border cursor-pointer transition ${
                    isSelected
                      ? 'border-[#14532D] bg-[#F0F7F2]/60 shadow-sm ring-1 ring-[#14532D]'
                      : 'border-slate-200 bg-white hover:border-[#14532D]/40 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-mono font-bold text-xs text-[#14532D]">{tp.style_code}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        isApproved
                          ? 'bg-teal-100 text-teal-800'
                          : tp.approval_status === 'rejected_alteration'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {tp.approval_status.replace(/_/g, ' ').toUpperCase()}
                    </span>
                  </div>

                  <h4 className="text-xs font-bold text-slate-900 line-clamp-1">{tp.style_name}</h4>

                  <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100 text-[11px] text-gray-500">
                    <span>Fit: {tp.fit_type}</span>
                    <span className="capitalize">{tp.sample_stage.replace('_', ' ')}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Active Tech Pack Detail, POM Graded Matrix & Sampling Sign-Off */}
        <div className="lg:col-span-8 space-y-6">
          {selectedTechPack ? (
            <>
              {/* Style Header Card */}
              <div className="bg-white p-6 rounded-2xl border border-[#CFE0D5] shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-black text-sm px-2.5 py-1 rounded-lg bg-[#14532D]/10 text-[#14532D]">
                        {selectedTechPack.style_code}
                      </span>
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700">
                        {selectedTechPack.season}
                      </span>
                      <span
                        className={`text-xs font-bold px-2.5 py-1 rounded-lg ${
                          selectedTechPack.approval_status === 'approved_gold_seal'
                            ? 'bg-teal-100 text-teal-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {selectedTechPack.approval_status === 'approved_gold_seal'
                          ? '★ CUTTING APPROVED'
                          : 'SAMPLE CHECK CHALU HAI'}
                      </span>
                    </div>
                    <h2 className="text-lg font-black text-slate-900 mt-2">{selectedTechPack.style_name}</h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => setMeasureModalOpen(true)}
                      className="px-3 py-1.5 rounded-xl border border-[#CFE0D5] bg-[#F0F7F2] hover:bg-[#E3EFE7] text-[#14532D] text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
                    >
                      <Ruler className="w-3.5 h-3.5" />
                      <span>Sample Naap Check Karein</span>
                    </button>
                    {!canFinalApprove ? (
                      <span className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
                        Final Approval: Sirf Directors / Super Admin
                      </span>
                    ) : selectedTechPack.approval_status !== 'approved_gold_seal' ? (
                      <button
                        onClick={() => handleUpdateApproval('approved_gold_seal', 'pp_sample')}
                        className="px-3.5 py-1.5 rounded-xl bg-[#14532D] hover:bg-[#14532D]/90 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Final Cutting Approve Karein</span>
                      </button>
                    ) : (
                      <button
                        onClick={() => handleUpdateApproval('rejected_alteration')}
                        className="px-3 py-1.5 rounded-xl border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs font-bold transition"
                      >
                        Approval Hatayein
                      </button>
                    )}
                  </div>
                </div>

                {/* Sampling Stage Stepper */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block">
                    Sample Progress Stage:
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {STAGES_LIST.map((st, i) => {
                      const isCurrent = selectedTechPack.sample_stage === st.key;
                      return (
                        <button
                          key={st.key}
                          onClick={() => handleUpdateApproval(selectedTechPack.approval_status, st.key)}
                          className={`p-2.5 rounded-xl border text-left transition ${
                            isCurrent
                              ? 'border-[#14532D] bg-[#F0F7F2] font-bold text-[#14532D]'
                              : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <span className="text-[11px] block">{st.label}</span>
                          <span className="text-[11px] text-gray-500 block truncate">{st.desc}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Tech Specs Summary Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-xs">
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <span className="text-[11px] uppercase font-bold text-gray-500 block">Kapda (Fabric Details)</span>
                    <strong className="text-slate-900 block mt-0.5">{selectedTechPack.fabric_details}</strong>
                    <span className="text-[11px] text-gray-500 mt-1 block">
                      Lambai Sikudan: {selectedTechPack.shrinkage_warp_pct}% · Chaudai Sikudan: {selectedTechPack.shrinkage_weft_pct}%
                    </span>
                  </div>

                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <span className="text-[11px] uppercase font-bold text-gray-500 block">Wash &amp; Finish Recipe</span>
                    <strong className="text-slate-900 block mt-0.5">{selectedTechPack.wash_type}</strong>
                    <span className="text-[11px] text-gray-500 mt-1 block">
                      Recipe Ref: {selectedTechPack.wash_recipe?.recipe_name || 'Standard Production Wash'}
                    </span>
                  </div>

                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <span className="text-[11px] uppercase font-bold text-gray-500 block">Trims &amp; Hardware</span>
                    <strong className="text-slate-900 block mt-0.5">{selectedTechPack.hardware_specs}</strong>
                    <span className="text-[11px] text-gray-500 mt-1 block">{selectedTechPack.thread_specs}</span>
                  </div>
                </div>
              </div>

              {/* Graded Spec Measurement Sheet (Size 28-38 Naap Table) */}
              <div className="bg-white p-4 sm:p-6 rounded-2xl border border-[#CFE0D5] shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-black text-slate-900">Size 28 se 38 Naap Table (Cutting Chart)</h3>
                    <p className="text-xs text-gray-500">
                      {measureUnit === 'inch'
                        ? 'Naap Inches me dikh raha hai (Cutting Master mode)'
                        : 'Naap CM me dikh raha hai (Margin/Tolerance ke sath)'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="inline-flex rounded-lg border border-[#CFE0D5] bg-[#F0F7F2] p-0.5 text-xs font-bold">
                      <button
                        type="button"
                        onClick={() => setMeasureUnit('inch')}
                        className={`px-2.5 py-1 rounded-md transition ${
                          measureUnit === 'inch' ? 'bg-[#14532D] text-white' : 'text-slate-700'
                        }`}
                      >
                        Inches
                      </button>
                      <button
                        type="button"
                        onClick={() => setMeasureUnit('cm')}
                        className={`px-2.5 py-1 rounded-md transition ${
                          measureUnit === 'cm' ? 'bg-[#14532D] text-white' : 'text-slate-700'
                        }`}
                      >
                        CM
                      </button>
                    </div>
                    <span className="text-xs font-semibold px-2.5 py-1 bg-[#F0F7F2] text-[#14532D] rounded-lg border border-[#CFE0D5]">
                      Fit: {selectedTechPack.fit_type}
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-700">
                    <thead className="bg-[#F0F7F2]/60 text-slate-800 font-bold border-y border-[#CFE0D5]">
                      <tr>
                        <th className="py-2.5 px-3">Code</th>
                        <th className="py-2.5 px-3">Naap Point</th>
                        <th className="py-2.5 px-2 text-center">Margin (±{measureUnit})</th>
                        <th className="py-2.5 px-2 text-center font-bold text-slate-900">28</th>
                        <th className="py-2.5 px-2 text-center font-bold text-slate-900">30</th>
                        <th className="py-2.5 px-2 text-center font-bold text-[#14532D] bg-[#14532D]/10">
                          32 (Base)
                        </th>
                        <th className="py-2.5 px-2 text-center font-bold text-slate-900">34</th>
                        <th className="py-2.5 px-2 text-center font-bold text-slate-900">36</th>
                        <th className="py-2.5 px-2 text-center font-bold text-slate-900">38</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono">
                      {currentSpecs.map((spec) => {
                        const fmt = (cmVal: number) =>
                          measureUnit === 'inch' ? (cmVal / 2.54).toFixed(2) : cmVal.toFixed(1);
                        return (
                        <tr key={spec.pom_code} className="hover:bg-slate-50 transition">
                          <td className="py-2 px-3 font-bold text-gray-500 font-sans">{spec.pom_code}</td>
                          <td className="py-2 px-3 font-semibold text-slate-900 font-sans">{spec.name}</td>
                          <td className="py-2 px-2 text-center text-gray-500 font-sans">±{fmt(spec.tol_cm)}</td>
                          <td className="py-2 px-2 text-center">{fmt(spec.s28)}</td>
                          <td className="py-2 px-2 text-center">{fmt(spec.s30)}</td>
                          <td className="py-2 px-2 text-center font-bold text-[#14532D] bg-[#14532D]/5">
                            {fmt(spec.s32)}
                          </td>
                          <td className="py-2 px-2 text-center">{fmt(spec.s34)}</td>
                          <td className="py-2 px-2 text-center">{fmt(spec.s36)}</td>
                          <td className="py-2 px-2 text-center">{fmt(spec.s38)}</td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Sample Inspection Audit Card if measurement exists */}
              {selectedTechPack.sample_measurements && selectedTechPack.sample_measurements.result && (
                <div className="bg-white p-6 rounded-2xl border border-[#CFE0D5] shadow-sm space-y-3">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <span className="w-8 h-8 rounded-xl bg-teal-100 text-teal-800 flex items-center justify-center">
                        <CheckCircle2 className="w-4 h-4" />
                      </span>
                      <div>
                        <h4 className="text-xs font-black uppercase text-slate-900">
                          Sample Fit Audit · Size {selectedTechPack.sample_measurements.sample_size}
                        </h4>
                        <span className="text-[11px] text-gray-500">
                          Audited by {selectedTechPack.sample_measurements.measured_by} on{' '}
                          {selectedTechPack.sample_measurements.inspection_date}
                        </span>
                      </div>
                    </div>
                    <span className="px-3 py-1 rounded-lg text-xs font-bold bg-teal-100 text-teal-800">
                      {selectedTechPack.sample_measurements.result}
                    </span>
                  </div>

                  {selectedTechPack.sample_measurements.variances && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs">
                      {selectedTechPack.sample_measurements.variances.map((v) => (
                        <div
                          key={v.pom_code}
                          className={`p-2.5 rounded-xl border ${
                            v.passed ? 'bg-teal-50/50 border-teal-200' : 'bg-rose-50 border-rose-300'
                          }`}
                        >
                          <span className="text-[11px] text-gray-500 block truncate">{v.name}</span>
                          <div className="flex items-baseline justify-between mt-1">
                            <span className="font-bold text-slate-900">{v.actual} cm</span>
                            <span
                              className={`text-[11px] font-bold ${
                                v.passed ? 'text-teal-700' : 'text-rose-600'
                              }`}
                            >
                              {v.diff >= 0 ? `+${v.diff}` : v.diff} cm
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="bg-white p-12 text-center rounded-2xl border border-[#CFE0D5] shadow-sm text-gray-400 space-y-2">
              <FileSpreadsheet className="w-12 h-12 mx-auto text-gray-300" />
              <p className="text-sm font-semibold">Select a tech pack style or create a new style</p>
            </div>
          )}
        </div>
      </div>

      {/* --------------------------------------------------------------------- */}
      {/* MODAL 1: CREATE NEW TECH PACK STYLE                                   */}
      {/* --------------------------------------------------------------------- */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-4 sm:p-6 shadow-2xl border border-[#CFE0D5] space-y-4 sm:space-y-5 max-h-[92vh] overflow-y-auto my-4 sm:my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-[#14532D]/10 text-[#14532D] flex items-center justify-center">
                  <Ruler className="w-4 h-4" />
                </span>
                <h3 className="text-base font-black text-slate-900">Naya Design &amp; Cutting Naap Banayein</h3>
              </div>
              <button
                onClick={() => setCreateModalOpen(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-[#F0F7F2] border border-[#CFE0D5] text-xs">
              <span className="font-bold text-[#14532D]">1-Click Template:</span>
              {[
                { code: 'TLD-BAGGY-01', name: 'Baggy Fit Denim Jeans', fit: 'Loose Baggy', warp: '3.0', weft: '2.0' },
                { code: 'TLD-NRW-01', name: 'Narrow Fit Stretch Jeans', fit: 'Slim Straight', warp: '2.5', weft: '1.5' },
                { code: 'TLD-STR-01', name: 'Straight Fit Classic Jeans', fit: 'Regular Fit', warp: '3.0', weft: '2.0' },
              ].map((tpl) => (
                <button
                  key={tpl.code}
                  type="button"
                  onClick={() => {
                    setNewStyleCode(tpl.code);
                    setNewStyleName(tpl.name);
                    setNewFitType(tpl.fit);
                    setNewShrinkageWarp(tpl.warp);
                    setNewShrinkageWeft(tpl.weft);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#CFE0D5] font-semibold text-slate-800 hover:border-[#14532D]"
                >
                  {tpl.name}
                </button>
              ))}
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">
                    Style Code <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={newStyleCode}
                    onChange={(e) => setNewStyleCode(e.target.value)}
                    placeholder="e.g. TP-TLD-DNM-02"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#CFE0D5] uppercase font-mono font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">
                    Style Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={newStyleName}
                    onChange={(e) => setNewStyleName(e.target.value)}
                    placeholder="e.g. Vintage Light Wash Relaxed Tapered"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#CFE0D5] font-semibold"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">Fit Type</label>
                  <select
                    value={newFitType}
                    onChange={(e) => setNewFitType(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#CFE0D5] bg-white font-semibold"
                  >
                    <option value="Slim Straight">Slim Straight</option>
                    <option value="Regular Fit">Regular Fit</option>
                    <option value="Relaxed Tapered">Relaxed Tapered</option>
                    <option value="Bootcut">Bootcut</option>
                    <option value="Loose Baggy">Loose Baggy</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">Season / Collection</label>
                  <input
                    type="text"
                    value={newSeason}
                    onChange={(e) => setNewSeason(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#CFE0D5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">Link Catalog Product</label>
                  <select
                    value={newProductId}
                    onChange={(e) => setNewProductId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#CFE0D5] bg-white"
                  >
                    <option value="">-- No Direct Link --</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">Fabric &amp; Weave Details</label>
                <input
                  type="text"
                  value={newFabricDetails}
                  onChange={(e) => setNewFabricDetails(e.target.value)}
                  placeholder="e.g. 14oz 100% Ring Spun Cotton Indigo Selvedge Denim, 3/1 RHT"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#CFE0D5]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">Washing Standard</label>
                  <input
                    type="text"
                    value={newWashType}
                    onChange={(e) => setNewWashType(e.target.value)}
                    placeholder="e.g. Bio-Enzyme Soft Wash + Light Sanding"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#CFE0D5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">Link Laundry Recipe</label>
                  <select
                    value={newWashRecipeId}
                    onChange={(e) => setNewWashRecipeId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#CFE0D5] bg-white"
                  >
                    <option value="">-- Custom Wash --</option>
                    {washRecipes.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.recipe_name} ({w.wash_type})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">Warp Shrinkage (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={newShrinkageWarp}
                    onChange={(e) => setNewShrinkageWarp(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#CFE0D5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">Weft Shrinkage (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={newShrinkageWeft}
                    onChange={(e) => setNewShrinkageWeft(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#CFE0D5]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-gray-600 hover:bg-slate-100 rounded-xl transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 text-xs font-bold text-white bg-[#14532D] hover:bg-[#14532D]/90 rounded-xl transition flex items-center gap-1.5 disabled:opacity-50"
                >
                  {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Generate Tech Pack with Graded Specs</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL 2: AUDIT SAMPLE MEASUREMENT                                     */}
      {/* --------------------------------------------------------------------- */}
      {measureModalOpen && selectedTechPack && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-[#CFE0D5] space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-[#F0F7F2] text-[#14532D] border border-[#CFE0D5] flex items-center justify-center">
                  <Ruler className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-base font-black text-slate-900">Log Physical Sample Measurements</h3>
                  <span className="text-xs text-gray-500">{selectedTechPack.style_code}</span>
                </div>
              </div>
              <button
                onClick={() => setMeasureModalOpen(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleMeasureSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">Sample Size</label>
                  <select
                    value={measureSampleSize}
                    onChange={(e) => setMeasureSampleSize(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#CFE0D5] bg-white font-semibold"
                  >
                    <option value="28">Size 28</option>
                    <option value="30">Size 30</option>
                    <option value="32">Size 32 (Standard Base)</option>
                    <option value="34">Size 34</option>
                    <option value="36">Size 36</option>
                    <option value="38">Size 38</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">Measured by Masterji</label>
                  <input
                    type="text"
                    value={measuredBy}
                    onChange={(e) => setMeasuredBy(e.target.value)}
                    placeholder="e.g. Masterji Ramesh"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#CFE0D5]"
                    required
                  />
                </div>
              </div>

              {/* Input for each POM */}
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                <span className="text-[11px] font-bold text-gray-500 uppercase block">Actual Garment Measurements (cm):</span>
                {currentSpecs.map((spec) => {
                  const targetVal = Number((spec as any)[`s${measureSampleSize}`] || 0);
                  return (
                    <div
                      key={spec.pom_code}
                      className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                    >
                      <div className="max-w-[200px]">
                        <span className="font-semibold text-slate-900 block truncate">{spec.name}</span>
                        <span className="text-[11px] text-gray-500">
                          Target: {targetVal} cm (±{spec.tol_cm}cm)
                        </span>
                      </div>
                      <input
                        type="number"
                        step="0.1"
                        placeholder={String(targetVal)}
                        value={measureInputs[spec.pom_code] ?? ''}
                        onChange={(e) =>
                          setMeasureInputs({ ...measureInputs, [spec.pom_code]: e.target.value })
                        }
                        className="w-24 px-2 py-1 text-right text-xs font-mono font-bold rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMeasureModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-gray-600 hover:bg-slate-100 rounded-xl transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={measuring}
                  className="px-4 py-2 text-xs font-bold text-white bg-[#14532D] hover:bg-[#0F3F22] rounded-xl transition flex items-center gap-1.5 disabled:opacity-50"
                >
                  {measuring && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Verify Variance &amp; Save Spec</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL 3: PRINT TECH PACK DOCUMENT                                     */}
      {/* --------------------------------------------------------------------- */}
      {printModalOpen && selectedTechPack && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto print:p-0 print:bg-white print:fixed print:inset-0">
          <div className="bg-white rounded-3xl max-w-4xl w-full p-6 sm:p-8 shadow-2xl border border-[#CFE0D5] space-y-6 print:shadow-none print:border-none print:max-w-full print:p-0">
            {/* Top Bar - Hidden in Print */}
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 print:hidden">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-[#14532D]/10 text-[#14532D] flex items-center justify-center">
                  <Printer className="w-4 h-4" />
                </span>
                <h3 className="text-base font-black text-slate-900">Print Industrial Master Tech Pack</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="px-4 py-2 bg-[#14532D] text-white rounded-xl text-xs font-bold hover:bg-[#14532D]/90 transition flex items-center gap-1.5 shadow-sm"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Document</span>
                </button>
                <button
                  onClick={() => setPrintModalOpen(false)}
                  className="p-2 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-slate-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Printable Document Body */}
            <div className="space-y-4 print:p-4 font-sans text-slate-900">
              {/* Header Box */}
              <div className="flex items-start justify-between border-b-2 border-slate-900 pb-3">
                <div>
                  <h1 className="text-2xl font-black uppercase tracking-wider text-slate-900">
                    TOLAND
                  </h1>
                  <span className="text-xs text-gray-500 uppercase tracking-widest block font-bold">
                    Official Garment Technical Specification Pack (Tech Pack)
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-sm font-mono font-black text-[#14532D] block">
                    {selectedTechPack.style_code}
                  </span>
                  <span className="text-xs font-bold text-slate-700 block">Season: {selectedTechPack.season}</span>
                  <span className="text-[11px] text-gray-500 block">
                    Date: {new Date(selectedTechPack.created_at).toLocaleDateString('en-IN')}
                  </span>
                </div>
              </div>

              {/* Style Specs Grid */}
              <div className="grid grid-cols-4 gap-2 text-xs py-2 border-b border-slate-300">
                <div>
                  <span className="text-[11px] text-gray-500 uppercase block font-bold">Style Name:</span>
                  <strong>{selectedTechPack.style_name}</strong>
                </div>
                <div>
                  <span className="text-[11px] text-gray-500 uppercase block font-bold">Fit Silhouette:</span>
                  <strong>{selectedTechPack.fit_type}</strong>
                </div>
                <div>
                  <span className="text-[11px] text-gray-500 uppercase block font-bold">Fabric Details:</span>
                  <span>{selectedTechPack.fabric_details}</span>
                </div>
                <div>
                  <span className="text-[11px] text-gray-500 uppercase block font-bold">Washing Recipe:</span>
                  <span>{selectedTechPack.wash_type}</span>
                </div>
              </div>

              {/* POM Table */}
              <div className="space-y-1">
                <span className="text-xs font-black uppercase tracking-wider text-slate-900 block">
                  Graded Points of Measure (All Dimensions in Centimeters):
                </span>
                <table className="w-full text-left text-xs border border-slate-900">
                  <thead className="bg-slate-100 font-bold border-b border-slate-900">
                    <tr>
                      <th className="p-2 border-r border-slate-300">POM</th>
                      <th className="p-2 border-r border-slate-300">Point of Measure</th>
                      <th className="p-2 border-r border-slate-300 text-center">Tol (±)</th>
                      <th className="p-2 border-r border-slate-300 text-center">28</th>
                      <th className="p-2 border-r border-slate-300 text-center">30</th>
                      <th className="p-2 border-r border-slate-300 text-center font-bold">32 (Base)</th>
                      <th className="p-2 border-r border-slate-300 text-center">34</th>
                      <th className="p-2 border-r border-slate-300 text-center">36</th>
                      <th className="p-2 text-center">38</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-mono">
                    {currentSpecs.map((spec) => (
                      <tr key={spec.pom_code}>
                        <td className="p-1.5 border-r border-slate-200 font-sans text-gray-600">{spec.pom_code}</td>
                        <td className="p-1.5 border-r border-slate-200 font-sans font-semibold">{spec.name}</td>
                        <td className="p-1.5 border-r border-slate-200 text-center font-sans">±{spec.tol_cm}</td>
                        <td className="p-1.5 border-r border-slate-200 text-center">{spec.s28.toFixed(1)}</td>
                        <td className="p-1.5 border-r border-slate-200 text-center">{spec.s30.toFixed(1)}</td>
                        <td className="p-1.5 border-r border-slate-200 text-center font-bold bg-slate-50">
                          {spec.s32.toFixed(1)}
                        </td>
                        <td className="p-1.5 border-r border-slate-200 text-center">{spec.s34.toFixed(1)}</td>
                        <td className="p-1.5 border-r border-slate-200 text-center">{spec.s36.toFixed(1)}</td>
                        <td className="p-1.5 text-center">{spec.s38.toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Trims & Construction Callouts */}
              <div className="grid grid-cols-2 gap-4 pt-2 text-xs">
                <div className="p-3 border border-slate-300 rounded-lg space-y-1">
                  <span className="font-bold uppercase text-[11px] text-gray-500 block">Sewing Thread &amp; SPI:</span>
                  <p>{selectedTechPack.thread_specs}</p>
                </div>
                <div className="p-3 border border-slate-300 rounded-lg space-y-1">
                  <span className="font-bold uppercase text-[11px] text-gray-500 block">
                    Hardware, Rivets &amp; Buttons:
                  </span>
                  <p>{selectedTechPack.hardware_specs}</p>
                </div>
              </div>

              {/* Sign-off boxes for Sampling Approval */}
              <div className="grid grid-cols-3 gap-4 pt-6 border-t-2 border-slate-900 text-xs">
                <div className="border border-slate-400 p-3 h-24 flex flex-col justify-between">
                  <span className="text-[11px] font-bold text-gray-500 uppercase">Pattern Masterji Sign:</span>
                  <span className="border-t border-dashed border-slate-400 pt-1 text-center font-bold">
                    Masterji Signature / Date
                  </span>
                </div>
                <div className="border border-slate-400 p-3 h-24 flex flex-col justify-between">
                  <span className="text-[11px] font-bold text-gray-500 uppercase">Washing Master Sign:</span>
                  <span className="border-t border-dashed border-slate-400 pt-1 text-center font-bold">
                    Laundry Approval / Date
                  </span>
                </div>
                <div className="border border-slate-400 p-3 h-24 flex flex-col justify-between bg-slate-50">
                  <span className="text-[11px] font-bold text-gray-500 uppercase">Gold Seal Clearance:</span>
                  <span className="border-t border-dashed border-slate-400 pt-1 text-center font-bold text-[#14532D]">
                    {selectedTechPack.approval_status === 'approved_gold_seal'
                      ? 'APPROVED FOR BULK CUT'
                      : 'PENDING SIGN-OFF'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
