'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Scissors,
  Sparkles,
  Droplets,
  CheckCircle2,
  Package,
  Plus,
  X,
  Loader2,
  AlertTriangle,
  ArrowRight,
  Layers,
  FileText,
  Printer,
  Ban,
  QrCode,
  ExternalLink,
  ShieldCheck,
  Tag,
  PlayCircle,
} from 'lucide-react';
import { PriceTagBarcodeModal } from '@/components/admin/erp/price-tag-barcode-modal';
import { ModuleExportBar } from '@/components/admin/module-export-bar';
import { ModalDialog } from '@/components/ui/modal-dialog';
import { showAppToast } from '@/components/ui/toast-confirm-provider';
import { sortByPriorityAndLatest, PRODUCTION_STATUS_PRIORITY } from '@/lib/admin-sort';
import {
  computeCuttingFabricMetrics,
  decodeStageMeta,
  StageMetadata,
} from '@/lib/production-stages-helper';

interface Product {
  id: string;
  name: string;
  slug: string;
  is_active?: boolean;
  base_price?: number;
  mrp?: number;
  images?: Array<{ id: string; path: string }>;
}

interface QcInspectionRecord {
  id: string;
  qc_no: string;
  status: 'passed' | 'rework' | 'failed';
  pass_qty?: number;
  rework_qty?: number;
  reject_qty?: number;
  production_order_id?: string;
  inspection_type?: string;
}

interface Variant {
  id: string;
  product_id: string;
  size: string;
  fit: string | null;
  wash: string | null;
  sku: string;
  stock_qty?: number;
}

interface BomRequirement {
  id: string;
  product_id: string;
  raw_material_id: string;
  qty_per_piece: number;
  scrap_percent?: number;
  raw_material?: {
    id: string;
    name: string;
    unit: string;
    stock_qty: number;
  };
}

interface ProductionStage {
  id: string;
  production_order_id: string;
  stage: 'cutting' | 'stitching' | 'washing' | 'finishing' | 'packing';
  qty_in: number;
  qty_out: number;
  wastage: number;
  assigned_to: string | null;
  stage_metadata?: StageMetadata | null;
  started_at: string | null;
  ended_at: string | null;
}

interface FabricRollOption {
  id: string;
  roll_no: string;
  raw_material_id?: string;
  mill_name?: string;
  lot_no?: string;
  shade?: string;
  initial_meters?: number;
  current_meters: number;
  status?: string;
  raw_material?: { id: string; name: string; unit?: string } | null;
}

interface KarigarOption {
  id: string;
  name: string;
  phone?: string | null;
  department: string;
  rate_per_piece?: number;
}

interface WashingRecipeOption {
  id: string;
  recipe_code?: string;
  name?: string;
  recipe_name?: string;
  wash_type?: string;
}

interface WarehouseBinOption {
  id: string;
  zone_code?: string;
  bin_code?: string;
  aisle?: string;
  rack?: string;
  description?: string;
}

interface SizeAllocation {
  variant_id: string;
  size: string;
  sku: string;
  planned_qty: number;
  completed_qty?: number;
}

interface ProductionOrder {
  id: string;
  order_no: string;
  product_id: string;
  variant_id: string | null;
  planned_qty: number;
  completed_qty: number;
  status: 'planned' | 'in_progress' | 'completed' | 'cancelled';
  size_allocations?: SizeAllocation[];
  allow_shortfall?: boolean;
  notes: string | null;
  created_at: string;
  product?: Product;
  variant?: Variant;
  stages?: ProductionStage[];
}

const STAGE_CONFIG: Array<{
  key: 'cutting' | 'stitching' | 'washing' | 'finishing' | 'packing';
  label: string;
  icon: React.ElementType;
  desc: string;
}> = [
  { key: 'cutting', label: '1. Cutting', icon: Scissors, desc: 'Fabric laying & marker cutting' },
  { key: 'stitching', label: '2. Stitching', icon: Sparkles, desc: '5-thread overlock & assembly' },
  { key: 'washing', label: '3. Washing', icon: Droplets, desc: 'Enzyme stone wash & fading' },
  { key: 'finishing', label: '4. Finishing', icon: CheckCircle2, desc: 'Rivets, shank button & ironing' },
  { key: 'packing', label: '5. Packing', icon: Package, desc: 'Tagging & 50-pcs carton boxing' },
];

export function ProductionManager({
  productionOrders,
  products,
  variants,
  boms = [],
  qcInspections = [],
  fabricRolls = [],
  karigars = [],
  washingRecipes = [],
  warehouseBins = [],
  operationRates = [],
  stageChallans = [],
  initialProductId,
  initialVariantId,
}: {
  productionOrders: ProductionOrder[];
  products: Product[];
  variants: Variant[];
  boms?: BomRequirement[];
  qcInspections?: QcInspectionRecord[];
  fabricRolls?: FabricRollOption[];
  karigars?: KarigarOption[];
  washingRecipes?: WashingRecipeOption[];
  warehouseBins?: WarehouseBinOption[];
  operationRates?: Array<{ id: string; name: string; section?: string; piece_rate?: number }>;
  stageChallans?: Array<{
    id: string;
    challan_no: string;
    production_order_id: string;
    process_stage: string;
    karigar_id: string;
    qty_returned: number;
    qty_rejected?: number;
    total_wage: number;
    notes?: string | null;
    karigar?: { id: string; name: string } | null;
  }>;
  initialProductId?: string;
  initialVariantId?: string;
}) {
  const router = useRouter();
  const [ordersState, setOrdersState] = useState<ProductionOrder[]>(productionOrders);
  useEffect(() => {
    setOrdersState(productionOrders);
  }, [productionOrders]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [viewMode, setViewMode] = useState<'batches' | 'lot_360'>('batches');
  const [selectedLotId, setSelectedLotId] = useState<string>(productionOrders[0]?.id || '');

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [productId, setProductId] = useState(initialProductId || products[0]?.id || '');
  const [variantId, setVariantId] = useState(initialVariantId || '');
  const [multiSizeMode, setMultiSizeMode] = useState(false);
  const [sizeQtyMap, setSizeQtyMap] = useState<Record<string, string>>({});
  const [plannedQty, setPlannedQty] = useState('100');
  const [allowShortfall, setAllowShortfall] = useState(false);
  const [notes, setNotes] = useState('');
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [stageModalOpen, setStageModalOpen] = useState(false);
  const [activeOrder, setActiveOrder] = useState<ProductionOrder | null>(null);
  const [activeStage, setActiveStage] = useState<ProductionStage | null>(null);
  const [qtyOut, setQtyOut] = useState('');
  const [wastage, setWastage] = useState('0');
  const [assignedTo, setAssignedTo] = useState('');
  const [selectedMasterId, setSelectedMasterId] = useState('');
  const [selectedRollId, setSelectedRollId] = useState('');
  const [issuedMeters, setIssuedMeters] = useState('');
  const [unusedMeters, setUnusedMeters] = useState('0');
  const [wastageMeters, setWastageMeters] = useState('0');
  const [alterQty, setAlterQty] = useState('0');
  const [rejectQty, setRejectQty] = useState('0');
  const [autoCreateChallan, setAutoCreateChallan] = useState(true);
  const [karigarWorkSplits, setKarigarWorkSplits] = useState<
    Array<{
      karigar_id: string;
      operation_name: string;
      qty_ok: string;
      qty_reject: string;
      rate_per_piece: string;
    }>
  >([]);
  const [selectedRecipeId, setSelectedRecipeId] = useState('');
  const [chemicalNotes, setChemicalNotes] = useState('');
  const [finishingChecklist, setFinishingChecklist] = useState('');
  const [selectedBinId, setSelectedBinId] = useState('');
  const [cartonsCount, setCartonsCount] = useState('');
  const [markComplete, setMarkComplete] = useState(true);
  const [completedSizeMap, setCompletedSizeMap] = useState<Record<string, string>>({});
  const [stageLoading, setStageLoading] = useState(false);
  const [stageError, setStageError] = useState<string | null>(null);
  const [overrideQcGate, setOverrideQcGate] = useState(false);

  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [reopeningId, setReopeningId] = useState<string | null>(null);
  const [initStagesId, setInitStagesId] = useState<string | null>(null);
  const [cancelModalOrder, setCancelModalOrder] = useState<ProductionOrder | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Lot 1-79 Audit & Cleanup Modal
  const [cleanupModalOpen, setCleanupModalOpen] = useState(false);
  const [cleanupLoading, setCleanupLoading] = useState(false);
  const [cleanupExecuting, setCleanupExecuting] = useState(false);
  const [cleanupOnlyRange, setCleanupOnlyRange] = useState(true);
  const [cleanupAudit, setCleanupAudit] = useState<{
    total: number;
    keepCount: number;
    removeCount: number;
    byCategory: Record<string, { keep: number; remove: number }>;
    keep: Array<{ id: string; batchLabel: string; productName: string; category: { label: string }; reason: string }>;
    remove: Array<{ id: string; batchLabel: string; productName: string; category: { label: string }; reason: string }>;
  } | null>(null);

  const loadCleanupAudit = async (onlyRangeVal: boolean) => {
    setCleanupLoading(true);
    try {
      const res = await fetch(
        `/api/admin/erp/production/lot-cleanup?minLot=1&maxLot=79&onlyRange=${onlyRangeVal}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Audit failed');
      setCleanupAudit(data);
    } catch (err: any) {
      showAppToast(err?.message || 'Failed to audit batches', 'error');
    } finally {
      setCleanupLoading(false);
    }
  };

  const openCleanupModal = () => {
    setCleanupModalOpen(true);
    loadCleanupAudit(cleanupOnlyRange);
  };

  const executeLotCleanup = async () => {
    if (!cleanupAudit || cleanupAudit.removeCount === 0) return;
    setCleanupExecuting(true);
    try {
      const res = await fetch('/api/admin/erp/production/lot-cleanup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          minLot: 1,
          maxLot: 79,
          onlyRange: cleanupOnlyRange,
          batchIds: cleanupAudit.remove.map((r) => r.id),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Cleanup failed');
      showAppToast(
        data.message || `${data.removedCount} batches cleaned (Stock Ledger preserved)`,
        'success'
      );
      setCleanupModalOpen(false);
      router.refresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Failed to clean batches', 'error');
    } finally {
      setCleanupExecuting(false);
    }
  };

  const handleToggleProductActive = async (targetProductId: string, nextActive: boolean) => {
    try {
      setPublishingId(targetProductId);
      const res = await fetch('/api/admin/products', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: targetProductId,
          is_active: nextActive,
          ...(nextActive ? { is_featured: true } : {}),
          action: 'toggle_active',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update storefront visibility');

      setOrdersState((prev) =>
        prev.map((o) =>
          o.product_id === targetProductId && o.product
            ? { ...o, product: { ...o.product, is_active: nextActive } }
            : o
        )
      );
      showAppToast(
        data.message ||
          (nextActive ? 'Product is now Live on Storefront!' : 'Product moved to Draft'),
        'success'
      );
      router.refresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Error updating storefront visibility', 'error');
    } finally {
      setPublishingId(null);
    }
  };

  const handleReopenPacking = async (order: ProductionOrder) => {
    try {
      setReopeningId(order.id);
      const res = await fetch('/api/admin/erp/production', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reopen_packing',
          production_order_id: order.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to re-open packing stage');

      showAppToast(`Packing stage re-opened for ${order.order_no}. Enter packed pcs now.`, 'success');
      setOrdersState((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? {
                ...o,
                status: 'in_progress',
                stages: o.stages?.map((s) =>
                  s.stage === 'packing' ? { ...s, ended_at: null, qty_out: 0 } : s
                ),
              }
            : o
        )
      );
      router.refresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Error re-opening packing stage', 'error');
    } finally {
      setReopeningId(null);
    }
  };

  const handleInitStages = async (order: ProductionOrder) => {
    try {
      setInitStagesId(order.id);
      const res = await fetch('/api/admin/erp/production', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'init_stages',
          production_order_id: order.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to initialize production stages');

      showAppToast(`Initialized 5 production stages for ${order.order_no}.`, 'success');
      if (Array.isArray(data.stages)) {
        setOrdersState((prev) =>
          prev.map((o) => (o.id === order.id ? { ...o, stages: data.stages } : o))
        );
      }
      router.refresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Error initializing production stages', 'error');
    } finally {
      setInitStagesId(null);
    }
  };

  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [printBatch, setPrintBatch] = useState<ProductionOrder | null>(null);
  const [pcsPerCarton, setPcsPerCarton] = useState('50');

  useEffect(() => {
    if (initialProductId || initialVariantId) {
      if (initialProductId) setProductId(initialProductId);
      if (initialVariantId) setVariantId(initialVariantId);
      setCreateModalOpen(true);
    }
  }, [initialProductId, initialVariantId]);

  const availableVariants = variants.filter((v) => v.product_id === productId);
  const productBoms = boms.filter((b) => b.product_id === productId);

  const effectiveRatioQty = multiSizeMode
    ? availableVariants.reduce((sum, v) => sum + Math.max(0, Number(sizeQtyMap[v.id] || 0)), 0)
    : Number(plannedQty || 0);

  const bomRequirements = productBoms.map((b) => {
    const scrapMult = 1 + Number(b.scrap_percent || 0) / 100;
    const needed = Math.round(Number(b.qty_per_piece || 0) * scrapMult * effectiveRatioQty * 1000) / 1000;
    const available = Number(b.raw_material?.stock_qty || 0);
    return {
      ...b,
      needed,
      available,
      hasShortfall: available < needed - 0.0001,
    };
  });
  const anyShortfall = bomRequirements.some((r) => r.hasShortfall);

  const filteredOrders = sortByPriorityAndLatest(
    ordersState.filter((o) => {
      const q = search.toLowerCase();
      const matchesSearch =
        o.order_no.toLowerCase().includes(q) ||
        (o.product?.name || '').toLowerCase().includes(q) ||
        (o.variant?.sku || '').toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'all' || o.status === statusFilter;
      return matchesSearch && matchesStatus;
    }),
    {
      getStatus: (o) => o.status,
      priorityMap: PRODUCTION_STATUS_PRIORITY,
    }
  );

  const inProgressOrders = ordersState.filter((o) => o.status === 'in_progress');
  const completedOrders = ordersState.filter((o) => o.status === 'completed');
  const totalGarmentsInProgress = inProgressOrders.reduce((sum, o) => sum + o.planned_qty, 0);
  const totalGarmentsCompleted = completedOrders.reduce(
    (sum, o) => sum + (o.completed_qty || o.planned_qty),
    0
  );

  const handleOpenCreateModal = () => {
    setCreateError(null);
    const defaultPid = productId || products[0]?.id || '';
    setProductId(defaultPid);
    setVariantId('');
    setMultiSizeMode(false);
    setSizeQtyMap({});
    setPlannedQty('100');
    setAllowShortfall(false);
    setNotes('');
    setCreateModalOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateLoading(true);
    setCreateError(null);

    try {
      const sizeAllocations = multiSizeMode
        ? availableVariants
            .filter((v) => Number(sizeQtyMap[v.id] || 0) > 0)
            .map((v) => ({
              variant_id: v.id,
              size: v.size,
              sku: v.sku,
              planned_qty: Math.round(Number(sizeQtyMap[v.id])),
            }))
        : undefined;

      if (multiSizeMode && (!sizeAllocations || sizeAllocations.length === 0)) {
        throw new Error('Enter planned pieces for at least one size in Multi-Size Ratio mode.');
      }

      const res = await fetch('/api/admin/erp/production', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product_id: productId,
          variant_id: multiSizeMode ? null : variantId || null,
          planned_qty: multiSizeMode ? effectiveRatioQty : Number(plannedQty),
          size_allocations: sizeAllocations,
          allow_shortfall: allowShortfall,
          notes,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to start production batch');

      setCreateModalOpen(false);
      router.refresh();
    } catch (err: any) {
      setCreateError(err?.message || 'Error starting production');
    } finally {
      setCreateLoading(false);
    }
  };

  const handleOpenStageModal = (order: ProductionOrder, stage: ProductionStage) => {
    setStageError(null);
    setOverrideQcGate(false);
    setActiveOrder(order);
    setActiveStage(stage);
    const { masterName, meta } = decodeStageMeta(stage);
    setQtyOut(String(stage.qty_out > 0 ? stage.qty_out : stage.qty_in || 0));
    setWastage(String(stage.wastage || 0));
    setAssignedTo(masterName || '');
    setSelectedMasterId(meta.master_id || '');
    setSelectedRollId(meta.roll_id || '');
    setIssuedMeters(
      meta.issued_meters !== undefined ? String(meta.issued_meters) : ''
    );
    setUnusedMeters(
      meta.unused_meters !== undefined ? String(meta.unused_meters) : '0'
    );
    setWastageMeters(
      meta.wastage_meters !== undefined ? String(meta.wastage_meters) : '0'
    );
    setAlterQty(meta.alter_qty !== undefined ? String(meta.alter_qty) : '0');
    setRejectQty(meta.reject_qty !== undefined ? String(meta.reject_qty) : '0');
    setAutoCreateChallan(true);
    setKarigarWorkSplits([]);
    setSelectedRecipeId(meta.recipe_id || '');
    setChemicalNotes(meta.chemical_notes || '');
    setFinishingChecklist(meta.finishing_checklist || '');
    setSelectedBinId(meta.bin_id || '');
    setCartonsCount(
      meta.cartons_count !== undefined ? String(meta.cartons_count) : ''
    );
    setMarkComplete(true);

    if (stage.stage === 'packing' && order.size_allocations && order.size_allocations.length > 0) {
      const initMap: Record<string, string> = {};
      order.size_allocations.forEach((a) => {
        const useSavedCompleted =
          order.status === 'completed' && Number(a.completed_qty || 0) > 0;
        initMap[a.variant_id] = String(
          useSavedCompleted ? a.completed_qty : a.planned_qty ?? 0
        );
      });
      setCompletedSizeMap(initMap);
    } else {
      setCompletedSizeMap({});
    }

    setStageModalOpen(true);
  };

  const handleStageSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrder || !activeStage) return;

    setStageLoading(true);
    setStageError(null);

    try {
      const completedSizeAllocs =
        activeStage.stage === 'packing' &&
        activeOrder.size_allocations &&
        activeOrder.size_allocations.length > 0
          ? activeOrder.size_allocations.map((a) => ({
              variant_id: a.variant_id,
              completed_qty: Number(completedSizeMap[a.variant_id] ?? a.planned_qty ?? 0),
            }))
          : undefined;

      const finalOut = completedSizeAllocs
        ? completedSizeAllocs.reduce((s, a) => s + a.completed_qty, 0)
        : Number(qtyOut || 0);

      const stageMetadata: StageMetadata = {
        ...(selectedMasterId ? { master_id: selectedMasterId } : {}),
        ...(assignedTo.trim() ? { master_name: assignedTo.trim() } : {}),
      };

      if (activeStage.stage === 'cutting') {
        const chosenRoll = fabricRolls.find((r) => r.id === selectedRollId);
        const metrics = computeCuttingFabricMetrics({
          issuedMeters: Number(issuedMeters || 0),
          unusedMeters: Number(unusedMeters || 0),
          wastageMeters: Number(wastageMeters || 0),
          cutPcs: finalOut,
        });
        if (chosenRoll) {
          stageMetadata.roll_id = chosenRoll.id;
          stageMetadata.roll_no = chosenRoll.roll_no;
          stageMetadata.fabric_id = chosenRoll.raw_material_id || undefined;
          stageMetadata.fabric_name = chosenRoll.raw_material?.name || undefined;
          stageMetadata.shade = chosenRoll.shade || undefined;
        }
        if (issuedMeters !== '' || Number(unusedMeters || 0) > 0 || Number(wastageMeters || 0) > 0) {
          stageMetadata.issued_meters = metrics.issuedMeters;
          stageMetadata.unused_meters = metrics.unusedMeters;
          stageMetadata.wastage_meters = metrics.wastageMeters;
          stageMetadata.net_used_meters = metrics.netUsedMeters;
          stageMetadata.meters_per_piece = metrics.metersPerPiece;
        }
      } else if (activeStage.stage === 'stitching') {
        stageMetadata.alter_qty = Number(alterQty || 0);
        stageMetadata.reject_qty = Number(rejectQty || 0);
      } else if (activeStage.stage === 'washing') {
        const chosenRecipe = washingRecipes.find((r) => r.id === selectedRecipeId);
        if (chosenRecipe) {
          stageMetadata.recipe_id = chosenRecipe.id;
          stageMetadata.recipe_name = chosenRecipe.recipe_name || chosenRecipe.name || chosenRecipe.recipe_code;
          stageMetadata.wash_type = chosenRecipe.wash_type;
        }
        if (chemicalNotes.trim()) stageMetadata.chemical_notes = chemicalNotes.trim();
      } else if (activeStage.stage === 'finishing') {
        if (finishingChecklist.trim()) {
          stageMetadata.finishing_checklist = finishingChecklist.trim();
        }
      } else if (activeStage.stage === 'packing') {
        const chosenBin = warehouseBins.find((b) => b.id === selectedBinId);
        if (chosenBin) {
          stageMetadata.bin_id = chosenBin.id;
          stageMetadata.bin_label = chosenBin.zone_code || chosenBin.bin_code || 'Bin';
        }
        if (cartonsCount) {
          stageMetadata.cartons_count = Math.max(0, Math.round(Number(cartonsCount)));
        }
      }

      const karigarWorkEntries = karigarWorkSplits
        .filter((r) => r.karigar_id && Number(r.qty_ok || 0) > 0)
        .map((r) => ({
          karigar_id: r.karigar_id,
          operation_name: r.operation_name || undefined,
          qty_ok: Math.max(0, Math.round(Number(r.qty_ok || 0))),
          qty_reject: Math.max(0, Math.round(Number(r.qty_reject || 0))),
          rate_per_piece: Math.max(0, Number(r.rate_per_piece || 0)),
        }));

      const res = await fetch('/api/admin/erp/production', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stage_id: activeStage.id,
          production_order_id: activeOrder.id,
          qty_out: finalOut,
          wastage: Number(wastage || 0),
          assigned_to: assignedTo,
          stage_metadata: stageMetadata,
          auto_create_challan: autoCreateChallan,
          karigar_work_entries: karigarWorkEntries,
          mark_stage_complete: markComplete,
          completed_size_allocations: completedSizeAllocs,
          override_qc_gate: overrideQcGate,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update manufacturing stage');

      showAppToast(
        markComplete
          ? `${activeStage.stage.toUpperCase()} stage completed${activeStage.stage === 'packing' ? ' & finished stock synced!' : '.'}`
          : 'Stage progress saved.',
        'success'
      );
      setStageModalOpen(false);
      router.refresh();
    } catch (err: any) {
      setStageError(err?.message || 'Error updating stage');
    } finally {
      setStageLoading(false);
    }
  };

  const handleCancelBatch = (order: ProductionOrder) => {
    setCancelReason('');
    setCancelModalOrder(order);
  };

  const submitCancelBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelModalOrder) return;
    const order = cancelModalOrder;
    setCancellingId(order.id);
    try {
      const res = await fetch('/api/admin/erp/production', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'cancel',
          production_order_id: order.id,
          cancel_reason: cancelReason.trim() || 'Cancelled from Production Floor',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to cancel batch');
      showAppToast(`Batch ${order.order_no} cancelled and BOM stock restored.`, 'success');
      setCancelModalOrder(null);
      setCancelReason('');
      router.refresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Error cancelling batch', 'error');
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl sm:text-2xl font-bold text-[#14532D]">Production Runs & 5-Stage Tracker</h1>
          <p className="text-sm text-gray-600 mt-1">
            Multi-size ratio cutting, BOM pre-flight validation, batch reversal & carton packing slip print.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ModuleExportBar
            moduleTitle="Production Runs"
            filePrefix="TOLAND-Production-Batches"
            columns={[
              { header: 'Batch #', key: 'order_no' },
              { header: 'Product', accessor: (o) => o.product?.name || '' },
              { header: 'Planned Qty', key: 'planned_qty' },
              { header: 'Status', key: 'status' },
              { header: 'Started', accessor: (o) => new Date(o.created_at).toLocaleDateString('en-IN') },
            ]}
            rows={filteredOrders}
            summaryPairs={[
              { label: 'Active Batches', value: inProgressOrders.length },
              { label: 'Pcs in Flow', value: totalGarmentsInProgress },
              { label: 'Completed', value: completedOrders.length },
            ]}
          />
          <button
            type="button"
            onClick={openCleanupModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-amber-300 bg-amber-50 text-amber-800 rounded-lg hover:bg-amber-100 text-sm font-semibold transition shadow-subtle w-fit cursor-pointer"
          >
            <Tag className="w-4 h-4" />
            Lot 1–79 Audit &amp; Cleanup
          </button>
          <Link
            href="/admin/erp/bundles"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#CFE0D5] bg-white text-[#14532D] rounded-lg hover:bg-[#F0F7F2] text-sm font-semibold transition shadow-subtle w-fit"
          >
            <QrCode className="w-4 h-4" />
            Bundle QR &amp; Line Balancing
          </Link>
          <button
            onClick={handleOpenCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#14532D] text-white rounded-lg hover:bg-[#14532D]/90 text-sm font-medium transition shadow-sm w-fit"
          >
            <Plus className="w-4 h-4" />
            New Production Batch
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-xl border border-[#CFE0D5] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
              Active Batches
            </span>
            <div className="w-9 h-9 rounded-lg bg-[#F0F7F2] flex items-center justify-center text-[#14532D]">
              <Layers className="w-5 h-5" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-bold text-[#14532D] mt-2">{inProgressOrders.length}</p>
          <span className="text-xs text-gray-500 mt-1 block">In production pipeline</span>
        </div>

        <div className="bg-white p-5 rounded-xl border border-[#CFE0D5] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
              Garments In Flow
            </span>
            <div className="w-9 h-9 rounded-lg bg-[#F0F7F2] flex items-center justify-center text-[#228B22]">
              <Scissors className="w-5 h-5" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-bold text-gray-900 mt-2">
            {totalGarmentsInProgress.toLocaleString()} pcs
          </p>
          <span className="text-xs text-gray-500 mt-1 block">Planned manufacturing volume</span>
        </div>

        <div className="bg-white p-5 rounded-xl border border-[#CFE0D5] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
              Completed Batches
            </span>
            <div className="w-9 h-9 rounded-lg bg-[#F0F7F2] flex items-center justify-center text-[#14532D]">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-bold text-[#14532D] mt-2">{completedOrders.length}</p>
          <span className="text-xs text-emerald-600 font-medium mt-1 block">
            {totalGarmentsCompleted.toLocaleString()} pcs boxed
          </span>
        </div>

        <div className="bg-white p-5 rounded-xl border border-[#CFE0D5] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
              Nalanda Factory
            </span>
            <div className="w-9 h-9 rounded-lg bg-[#F0F7F2] flex items-center justify-center text-[#14532D]">
              <Package className="w-5 h-5" />
            </div>
          </div>
          <p className="text-lg font-bold text-gray-900 mt-2">Nalanda Unit</p>
          <span className="text-xs text-gray-500 mt-1 block">Nalanda, Bihar 803101</span>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="bg-white p-4 rounded-xl border border-[#CFE0D5] shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-2 flex-wrap">
          {[
            { key: 'all', label: `All (${ordersState.length})` },
            { key: 'in_progress', label: `In Progress (${inProgressOrders.length})` },
            { key: 'completed', label: `Completed (${completedOrders.length})` },
            {
              key: 'cancelled',
              label: `Cancelled (${ordersState.filter((o) => o.status === 'cancelled').length})`,
            },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                statusFilter === tab.key
                  ? 'bg-[#14532D] text-white shadow-sm'
                  : 'bg-[#F0F7F2] text-gray-700 hover:bg-[#E3EFE7]'
              }`}
            >
              {tab.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setViewMode(viewMode === 'lot_360' ? 'batches' : 'lot_360')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 border ${
              viewMode === 'lot_360'
                ? 'bg-emerald-700 text-white border-emerald-700 shadow-sm'
                : 'bg-emerald-50 text-[#14532D] border-[#CFE0D5] hover:bg-emerald-100'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Lot Khojein (360°)</span>
          </button>
        </div>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by Batch #, Product or SKU..."
          className="px-3.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-[#F0F7F2]/40 focus:outline-none focus:ring-1 focus:ring-[#14532D] w-full md:w-72"
        />
      </div>

      {viewMode === 'lot_360' ? (
        (() => {
          const activeLot =
            ordersState.find((o) => o.id === selectedLotId) ||
            filteredOrders[0] ||
            ordersState[0] ||
            null;
          const lotStages = activeLot?.stages || [];
          const cuttingStage = lotStages.find((s) => s.stage === 'cutting');
          const { masterName: cuttingMasterName, meta: cuttingMeta } = decodeStageMeta(
            cuttingStage || {}
          );
          const stageOrderMap: Record<string, number> = {
            cutting: 0,
            stitching: 1,
            washing: 2,
            finishing: 3,
            packing: 4,
          };
          const sortedLotStages = [...lotStages].sort(
            (a, b) => (stageOrderMap[a.stage] ?? 99) - (stageOrderMap[b.stage] ?? 99)
          );
          const totalLotWastage = sortedLotStages.reduce((sum, s) => sum + (s.wastage || 0), 0);

          return (
            <div className="bg-white rounded-2xl border border-[#CFE0D5] shadow-sm p-5 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#CFE0D5]">
                <div className="min-w-0 flex-1">
                  <h3 className="text-base font-bold text-gray-900">
                    Lot Khojein (360° Unified Tracker)
                  </h3>
                  <p className="text-xs text-gray-500">
                    Select any Lot / Batch to inspect Fabric Roll, Cutting Master, 5-Stage Output & Size Breakdown.
                  </p>
                </div>
                <select
                  value={activeLot?.id || ''}
                  onChange={(e) => setSelectedLotId(e.target.value)}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#CFE0D5] bg-[#F0F7F2]/50 text-gray-800 focus:outline-none focus:ring-1 focus:ring-[#14532D] min-w-[260px]"
                >
                  {(filteredOrders.length > 0 ? filteredOrders : ordersState).map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.order_no} — {o.product?.name || 'Product'} ({o.completed_qty || 0}/{o.planned_qty} pcs)
                    </option>
                  ))}
                </select>
              </div>

              {!activeLot ? (
                <div className="py-10 text-center text-sm text-gray-500">
                  No production lots available.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-xl bg-[#F0F7F2] border border-[#CFE0D5]">
                      <div className="text-[11px] font-semibold text-gray-500 uppercase">Batch / Lot</div>
                      <div className="text-sm font-bold text-[#14532D] mt-0.5">{activeLot.order_no}</div>
                      <div className="text-xs text-gray-600 truncate">{activeLot.product?.name || '-'}</div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200">
                      <div className="text-[11px] font-semibold text-gray-500 uppercase">Planned / Ready</div>
                      <div className="text-sm font-bold text-gray-900 mt-0.5">
                        {activeLot.completed_qty || 0} / {activeLot.planned_qty} pcs
                      </div>
                      <div className="text-xs text-gray-600">Wastage: {totalLotWastage} pcs</div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200">
                      <div className="text-[11px] font-semibold text-blue-700 uppercase">Fabric & Roll</div>
                      <div className="text-sm font-bold text-gray-900 mt-0.5">
                        {cuttingMeta?.roll_no || 'Not tagged'}
                      </div>
                      <div className="text-xs text-gray-600">
                        {cuttingMeta?.fabric_name || '-'}{' '}
                        {cuttingMeta?.issued_meters ? `(${cuttingMeta.issued_meters}m)` : ''}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200">
                      <div className="text-[11px] font-semibold text-amber-800 uppercase">Cutting Master</div>
                      <div className="text-sm font-bold text-gray-900 mt-0.5">
                        {cuttingMasterName || cuttingStage?.assigned_to || 'Unassigned'}
                      </div>
                      <div className="text-xs text-gray-600">
                        Avg: {cuttingMeta?.meters_per_piece ? `${cuttingMeta.meters_per_piece} m/pc` : '-'}
                      </div>
                    </div>
                  </div>

                  <div className="overflow-x-auto border border-[#CFE0D5] rounded-xl">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#F0F7F2] text-gray-700 uppercase text-[11px]">
                        <tr>
                          <th className="px-4 py-2.5">Stage</th>
                          <th className="px-4 py-2.5">Qty In</th>
                          <th className="px-4 py-2.5">Qty Out</th>
                          <th className="px-4 py-2.5">Wastage</th>
                          <th className="px-4 py-2.5">Assigned / Master</th>
                          <th className="px-4 py-2.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {sortedLotStages.map((st) => {
                          const { masterName } = decodeStageMeta(st);
                          return (
                            <tr key={st.id} className="hover:bg-gray-50">
                              <td className="px-4 py-2.5 font-semibold capitalize text-gray-900">
                                {st.stage}
                              </td>
                              <td className="px-4 py-2.5 font-mono">{st.qty_in}</td>
                              <td className="px-4 py-2.5 font-mono font-bold text-[#14532D]">{st.qty_out}</td>
                              <td className="px-4 py-2.5 font-mono text-rose-700">{st.wastage || 0}</td>
                              <td className="px-4 py-2.5 text-gray-700">
                                {masterName || st.assigned_to || '-'}
                              </td>
                              <td className="px-4 py-2.5">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                    st.ended_at || st.qty_out > 0
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : st.qty_in > 0
                                      ? 'bg-blue-100 text-blue-800'
                                      : 'bg-gray-100 text-gray-600'
                                  }`}
                                >
                                  {st.ended_at || st.qty_out > 0
                                    ? 'Finished'
                                    : st.qty_in > 0
                                    ? 'In Progress'
                                    : 'Pending'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {activeLot.size_allocations && activeLot.size_allocations.length > 0 && (
                    <div>
                      <h4 className="text-xs font-bold text-gray-700 uppercase mb-2">
                        Size-Wise Breakdown
                      </h4>
                      <div className="flex flex-wrap gap-2">
                        {activeLot.size_allocations.map((sz, i) => (
                          <div
                            key={`${sz.variant_id || sz.size}-${i}`}
                            className="px-3 py-1.5 rounded-lg border border-[#CFE0D5] bg-[#F0F7F2]/60 text-xs"
                          >
                            <span className="font-bold text-gray-900">Size {sz.size}:</span>{' '}
                            <span className="font-mono text-[#14532D] font-semibold">
                              {sz.completed_qty ?? 0}/{sz.planned_qty} pcs
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })()
      ) : filteredOrders.length === 0 ? (
        <div className="bg-white p-12 rounded-xl border border-[#CFE0D5] text-center">
          <Layers className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-gray-800">No production batches found</h3>
          <p className="text-sm text-gray-500 mt-1 max-w-sm mx-auto">
            {search
              ? 'Try adjusting your search criteria.'
              : 'Create your first production run to track garment manufacturing.'}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {filteredOrders.map((order) => {
            const stages = order.stages || [];
            const stageOrderMap: Record<string, number> = {
              cutting: 0,
              stitching: 1,
              washing: 2,
              finishing: 3,
              packing: 4,
            };
            const sortedStages = [...stages].sort(
              (a, b) => (stageOrderMap[a.stage] ?? 99) - (stageOrderMap[b.stage] ?? 99)
            );

            const firstStageIn = sortedStages[0]?.qty_in || order.planned_qty || 1;
            const finalStageOut = sortedStages[sortedStages.length - 1]?.qty_out || 0;
            const totalWastage = sortedStages.reduce((sum, s) => sum + (s.wastage || 0), 0);
            const yieldPct = Math.round((finalStageOut / firstStageIn) * 100);
            const isCancelled = order.status === 'cancelled';

            return (
              <div
                key={order.id}
                className="bg-white rounded-xl border border-[#CFE0D5] shadow-sm overflow-hidden"
              >
                <div className="p-5 border-b border-[#CFE0D5] bg-[#F0F7F2]/40 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-sm font-bold text-[#14532D] bg-[#E3EFE7] px-2.5 py-1 rounded">
                        {order.order_no}
                      </span>
                      <span
                        className={`text-xs px-2.5 py-0.5 rounded-full font-semibold capitalize ${
                          order.status === 'completed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : order.status === 'in_progress'
                            ? 'bg-blue-100 text-blue-800'
                            : isCancelled
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {order.status === 'in_progress' ? 'In Production' : order.status}
                      </span>
                      {order.status === 'completed' && (
                        <span className="text-[11px] font-mono text-emerald-700 font-bold">
                          Yield: {yieldPct}%
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-700 pt-1">
                      <span className="font-semibold text-gray-900">
                        {order.product?.name || 'Toland Denim Garment'}
                      </span>
                      {order.size_allocations && order.size_allocations.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {order.size_allocations.map((sa, idx) => (
                            <span
                              key={idx}
                              className="text-[11px] font-mono bg-white px-2 py-0.5 rounded border border-[#CFE0D5] text-gray-700"
                            >
                              Sz {sa.size}: <strong>{sa.planned_qty}</strong>
                              {order.status === 'completed' && sa.completed_qty !== undefined
                                ? ` (${sa.completed_qty} ok)`
                                : ''}
                            </span>
                          ))}
                        </div>
                      ) : (
                        order.variant && (
                          <span className="text-gray-500 text-xs bg-white px-2 py-0.5 rounded border border-[#CFE0D5]">
                            Size: {order.variant.size} {order.variant.fit ? `• ${order.variant.fit}` : ''}
                          </span>
                        )
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-sm">
                    <div>
                      <span className="text-xs text-gray-500 block">Planned</span>
                      <span className="font-bold text-gray-900">{order.planned_qty} pcs</span>
                    </div>
                    <div>
                      <span className="text-xs text-gray-500 block">Packed</span>
                      <span className="font-bold text-[#14532D]">
                        {order.status === 'completed'
                          ? `${order.completed_qty} pcs`
                          : `${finalStageOut} pcs`}
                      </span>
                    </div>
                    <div>
                      <span className="text-xs text-gray-500 block">Scrap</span>
                      <span className="font-bold text-rose-600">{totalWastage} pcs</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPrintBatch(order)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#CFE0D5] bg-white text-xs font-semibold text-[#14532D] hover:bg-[#E3EFE7] transition shadow-subtle cursor-pointer"
                        title="Print Garment Price Hang-Tags, Barcodes & Master Carton Slip"
                      >
                        <Tag className="w-3.5 h-3.5 text-primary" />
                        <span>Price Tags &amp; Barcode</span>
                      </button>

                      {order.status !== 'completed' && !isCancelled && (
                        <button
                          type="button"
                          onClick={() => handleCancelBatch(order)}
                          disabled={cancellingId === order.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-white text-xs font-semibold text-rose-600 hover:bg-rose-50 transition disabled:opacity-50"
                          title="Cancel Batch & Reverse BOM Stock"
                        >
                          {cancellingId === order.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Ban className="w-3.5 h-3.5" />
                          )}
                          <span>Cancel</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="p-5">
                  {!isCancelled && (!order.stages || order.stages.length === 0) && (
                    <div className="mb-4 p-3.5 rounded-xl border border-amber-300 bg-amber-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 text-xs text-amber-900">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-bold">Production stage records missing for this batch</p>
                          <p className="text-amber-800 mt-0.5">
                            Initialize the 5 sequential stages (Cutting → Stitching → Washing → Finishing → Packing) to enable stage updates.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleInitStages(order)}
                        disabled={initStagesId === order.id}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 text-white hover:bg-amber-700 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition disabled:opacity-50"
                      >
                        {initStagesId === order.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <PlayCircle className="w-3.5 h-3.5" />
                        )}
                        <span>Initialize 5 Stages</span>
                      </button>
                    </div>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                    {STAGE_CONFIG.map((conf, idx) => {
                      const stageRecord = sortedStages.find((s) => s.stage === conf.key);
                      const isZeroCompletedPacking = Boolean(
                        conf.key === 'packing' &&
                          order.status === 'completed' &&
                          (stageRecord?.qty_out || 0) === 0 &&
                          (order.completed_qty || 0) === 0
                      );
                      const isDone = Boolean(
                        stageRecord &&
                          !isZeroCompletedPacking &&
                          (stageRecord.qty_out > 0 || Boolean(stageRecord.ended_at))
                      );
                      const isCurrent = Boolean(
                        stageRecord &&
                          !isDone &&
                          !isZeroCompletedPacking &&
                          stageRecord.qty_in > 0 &&
                          order.status === 'in_progress'
                      );

                      return (
                        <div
                          key={conf.key}
                          className={`p-3.5 rounded-xl border transition flex flex-col justify-between ${
                            isDone
                              ? 'bg-[#F0F7F2] border-[#228B22]/30'
                              : isZeroCompletedPacking
                              ? 'bg-amber-50/80 border-amber-300 ring-1 ring-amber-300'
                              : isCurrent
                              ? 'bg-blue-50/70 border-blue-300 ring-1 ring-blue-300'
                              : 'bg-gray-50 border-gray-200 opacity-70'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between mb-2">
                              <span
                                className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold ${
                                  isDone
                                    ? 'bg-[#14532D] text-white'
                                    : isZeroCompletedPacking
                                    ? 'bg-amber-600 text-white'
                                    : isCurrent
                                    ? 'bg-blue-600 text-white animate-pulse'
                                    : 'bg-gray-200 text-gray-600'
                                }`}
                              >
                                {idx + 1}
                              </span>
                              <span
                                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                                  isDone
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : isZeroCompletedPacking
                                    ? 'bg-amber-100 text-amber-800'
                                    : isCurrent
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-gray-200 text-gray-600'
                                }`}
                              >
                                {isDone
                                  ? 'Finished'
                                  : isZeroCompletedPacking
                                  ? '0 pcs Packed'
                                  : isCurrent
                                  ? 'In Progress'
                                  : 'Pending'}
                              </span>
                            </div>

                            <p className="text-xs font-bold text-gray-900">{conf.label.slice(3)}</p>
                            <p className="text-[11px] text-gray-500">{conf.desc}</p>

                            <div className="mt-3 pt-2.5 border-t border-gray-200/80 space-y-1 text-xs">
                              <div className="flex justify-between text-gray-600">
                                <span>In:</span>
                                <span className="font-semibold text-gray-900">
                                  {stageRecord?.qty_in || 0}
                                </span>
                              </div>
                              <div className="flex justify-between text-gray-600">
                                <span>Out:</span>
                                <span className="font-semibold text-[#14532D]">
                                  {stageRecord?.qty_out || 0}
                                </span>
                              </div>
                              <div className="flex justify-between text-rose-600 text-[11px]">
                                <span>Scrap / Waste:</span>
                                <span>{stageRecord?.wastage || 0}</span>
                              </div>
                              {(() => {
                                if (!stageRecord) return null;
                                const { masterName, meta } = decodeStageMeta(stageRecord);
                                const linkedChallans = stageChallans.filter(
                                  (c) =>
                                    c.production_order_id === order.id &&
                                    String(c.process_stage || '').toLowerCase() === conf.key
                                );
                                const totalChallanWage = linkedChallans.reduce(
                                  (sum, c) => sum + Number(c.total_wage || 0),
                                  0
                                );
                                return (
                                  <div className="pt-1 space-y-0.5 text-[10px] text-gray-600">
                                    {masterName && (
                                      <p className="truncate font-semibold text-gray-700">
                                        Master: {masterName}
                                      </p>
                                    )}
                                    {linkedChallans.length > 0 && (
                                      <Link
                                        href="/admin/erp/job-work"
                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100/80 text-[#14532D] font-bold hover:underline"
                                      >
                                        <span>
                                          {linkedChallans.length} Challan{linkedChallans.length > 1 ? 's' : ''} · ₹{Math.round(totalChallanWage).toLocaleString('en-IN')}
                                        </span>
                                      </Link>
                                    )}
                                    {conf.key === 'cutting' && (meta.roll_no || meta.net_used_meters !== undefined) && (
                                      <p className="truncate text-[#14532D] font-mono">
                                        {meta.roll_no ? `${meta.roll_no} · ` : ''}
                                        {meta.net_used_meters ?? 0}m ({meta.meters_per_piece ?? 0}m/pc)
                                      </p>
                                    )}
                                    {conf.key === 'cutting' && (Number(meta.wastage_meters || 0) > 0 || Number(meta.unused_meters || 0) > 0) && (
                                      <p className="truncate text-amber-700 font-mono">
                                        Waste: {meta.wastage_meters || 0}m · Unused: {meta.unused_meters || 0}m
                                      </p>
                                    )}
                                    {conf.key === 'washing' && meta.recipe_name && (
                                      <p className="truncate text-blue-700">Wash: {meta.recipe_name}</p>
                                    )}
                                    {conf.key === 'packing' && meta.bin_label && (
                                      <p className="truncate text-emerald-700">Bin: {meta.bin_label}</p>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                          </div>

                          {conf.key === 'packing' && (
                            <button
                              type="button"
                              onClick={() => setPrintBatch(order)}
                              className="mt-2 w-full py-1.5 px-2 rounded-lg text-xs font-bold bg-[#E3EFE7] text-[#14532D] hover:bg-[#CFE0D5] flex items-center justify-center gap-1.5 transition cursor-pointer"
                              title="Print Batch Price Tags & Barcodes"
                            >
                              <Tag className="w-3.5 h-3.5" />
                              <span>Print Price Tags</span>
                            </button>
                          )}

                          {stageRecord && order.status !== 'completed' && !isCancelled && (
                            <button
                              onClick={() => handleOpenStageModal(order, stageRecord)}
                              className={`mt-2.5 w-full py-1.5 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition ${
                                isCurrent
                                  ? 'bg-[#14532D] text-white hover:bg-[#14532D]/90'
                                  : 'bg-white border border-[#CFE0D5] text-[#14532D] hover:bg-[#F0F7F2]'
                              }`}
                            >
                              Update Stage
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          )}

                          {isZeroCompletedPacking && (
                            <button
                              type="button"
                              onClick={() => handleReopenPacking(order)}
                              disabled={reopeningId === order.id}
                              className="mt-2.5 w-full py-1.5 px-2 rounded-lg text-xs font-bold bg-amber-600 text-white hover:bg-amber-700 flex items-center justify-center gap-1.5 transition disabled:opacity-50"
                            >
                              {reopeningId === order.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <AlertTriangle className="w-3.5 h-3.5" />
                              )}
                              <span>Re-open &amp; Fix Packing</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {order.notes && (
                    <div className="mt-4 p-3 bg-gray-50 rounded-lg text-xs text-gray-600 flex items-start gap-2 border border-gray-200">
                      <FileText className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
                      <span className="whitespace-pre-line">{order.notes}</span>
                    </div>
                  )}

                  {/* Storefront Readiness & 1-Click Publishing Banner */}
                  <div className="mt-4 p-4 rounded-xl border border-[#CFE0D5] bg-[#F0F7F2]/60 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-gray-900">
                        <Package className="w-4 h-4 text-[#14532D]" />
                        <span>Finished Ready:</span>
                        <span
                          className={`font-mono font-black ${
                            (order.completed_qty || 0) > 0 ? 'text-[#14532D]' : 'text-amber-700'
                          }`}
                        >
                          {order.completed_qty || 0} pcs
                        </span>
                      </div>
                      <span className="text-gray-400">•</span>
                      <div className="flex items-center gap-1.5 text-xs text-gray-700">
                        <span>Photos:</span>
                        <span
                          className={`font-mono font-bold ${
                            (order.product?.images?.length || 0) > 0
                              ? 'text-gray-900'
                              : 'text-amber-700'
                          }`}
                        >
                          {order.product?.images?.length || 0} uploaded
                        </span>
                      </div>
                      <span className="text-gray-400">•</span>
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="text-gray-700">Storefront:</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-black uppercase tracking-wider ${
                            order.product?.is_active
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {order.product?.is_active ? 'Live on Storefront' : 'Draft / Hidden'}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {(order.product?.images?.length || 0) === 0 && (
                        <Link
                          href={`/admin/products/${order.product_id}/edit`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-xs font-bold text-amber-900 hover:bg-amber-100 transition shadow-sm"
                        >
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                          <span>Upload Photos</span>
                        </Link>
                      )}
                      {order.product?.is_active ? (
                        <>
                          {order.product?.slug && (
                            <Link
                              href={`/products/${order.product.slug}`}
                              target="_blank"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#CFE0D5] text-xs font-bold text-[#14532D] hover:bg-[#E3EFE7] transition shadow-sm"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>View Live Storefront</span>
                            </Link>
                          )}
                          <button
                            type="button"
                            onClick={() => handleToggleProductActive(order.product_id, false)}
                            disabled={publishingId === order.product_id}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-xs font-bold text-amber-800 hover:bg-amber-100 transition disabled:opacity-50"
                          >
                            {publishingId === order.product_id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <span>Set to Draft</span>
                            )}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleToggleProductActive(order.product_id, true)}
                          disabled={publishingId === order.product_id}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-bold uppercase tracking-wider hover:bg-[#14532D]/90 transition shadow-sm disabled:opacity-50"
                        >
                          {publishingId === order.product_id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5" />
                          )}
                          <span>1-Click Publish to Storefront</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* CREATE BATCH MODAL */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-4 sm:p-6 shadow-xl border border-[#CFE0D5] max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-[#CFE0D5]">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-[#F0F7F2] flex items-center justify-center text-[#14532D]">
                  <Plus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">New Production Batch</h3>
                  <p className="text-xs text-gray-500">
                    Multi-size ratio cut & live BOM stock verification
                  </p>
                </div>
              </div>
              <button
                onClick={() => setCreateModalOpen(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {createError && (
              <div className="mt-4 p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{createError}</span>
              </div>
            )}

            <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Target Product *
                </label>
                <select
                  value={productId}
                  onChange={(e) => {
                    setProductId(e.target.value);
                    setVariantId('');
                    setSizeQtyMap({});
                  }}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#CFE0D5] focus:outline-none focus:ring-1 focus:ring-[#14532D]"
                  required
                >
                  <option value="">Select product...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              {availableVariants.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-gray-700">
                      Size Selection Mode
                    </label>
                    <button
                      type="button"
                      onClick={() => setMultiSizeMode(!multiSizeMode)}
                      className="text-xs font-bold text-[#14532D] underline"
                    >
                      {multiSizeMode
                        ? 'Switch to Single Size Run'
                        : 'Use Multi-Size Ratio Cut (28-36)'}
                    </button>
                  </div>

                  {!multiSizeMode ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <select
                        value={variantId}
                        onChange={(e) => setVariantId(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-[#CFE0D5]"
                      >
                        <option value="">Unassigned / Standard run</option>
                        {availableVariants.map((v) => (
                          <option key={v.id} value={v.id}>
                            Size {v.size} {v.fit ? `(${v.fit})` : ''} [Stock: {v.stock_qty ?? 0}]
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min="1"
                        value={plannedQty}
                        onChange={(e) => setPlannedQty(e.target.value)}
                        placeholder="Planned Pcs"
                        className="w-full px-3 py-2 text-xs rounded-lg border border-[#CFE0D5] font-mono font-bold"
                        required
                      />
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-[#F0F7F2]/60 border border-[#CFE0D5] space-y-2">
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {availableVariants.map((v) => (
                          <div
                            key={v.id}
                            className="p-2 rounded-lg bg-white border border-[#CFE0D5] text-xs"
                          >
                            <div className="flex justify-between font-bold text-gray-800 mb-1">
                              <span>Sz {v.size}</span>
                              <span className="text-[11px] font-mono text-gray-400">
                                Cur:{v.stock_qty ?? 0}
                              </span>
                            </div>
                            <input
                              type="number"
                              min="0"
                              placeholder="0"
                              value={sizeQtyMap[v.id] || ''}
                              onChange={(e) =>
                                setSizeQtyMap((prev) => ({ ...prev, [v.id]: e.target.value }))
                              }
                              className="w-full px-2 py-1 rounded border border-[#CFE0D5] font-mono font-bold text-right"
                            />
                          </div>
                        ))}
                      </div>
                      <div className="text-right text-xs font-bold text-[#14532D]">
                        Total Ratio Cut: {effectiveRatioQty} pcs
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Live BOM Requirement Preview */}
              {bomRequirements.length > 0 && effectiveRatioQty > 0 && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-[11px]">
                  <span className="font-bold uppercase tracking-wider text-slate-600 block">
                    Live BOM Material Requirement ({effectiveRatioQty} pcs w/ Scrap %)
                  </span>
                  {bomRequirements.map((r) => (
                    <div key={r.id} className="flex justify-between items-center">
                      <span className="text-slate-700 truncate max-w-[55%]">
                        {r.raw_material?.name}
                      </span>
                      <span
                        className={`font-mono font-bold ${
                          r.hasShortfall ? 'text-rose-600' : 'text-emerald-700'
                        }`}
                      >
                        Need {r.needed} / Avail {r.available} {r.raw_material?.unit}
                      </span>
                    </div>
                  ))}
                  {anyShortfall && (
                    <label className="flex items-center gap-2 pt-2 border-t border-slate-200 text-rose-700 font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowShortfall}
                        onChange={(e) => setAllowShortfall(e.target.checked)}
                        className="rounded border-rose-300"
                      />
                      <span>Override shortfall check (Proceed with available partial materials)</span>
                    </label>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Batch Notes / Work Order Instructions
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. 14oz Selvedge Denim, double needle stitching, antique brass rivets..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#CFE0D5] focus:outline-none focus:ring-1 focus:ring-[#14532D]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#CFE0D5]">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-gray-700 hover:bg-gray-100 rounded-lg transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createLoading || (anyShortfall && !allowShortfall)}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#14532D] text-white rounded-lg hover:bg-[#14532D]/90 text-xs font-medium transition disabled:opacity-50"
                >
                  {createLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Launch Batch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* UPDATE STAGE MODAL */}
      {stageModalOpen && activeOrder && activeStage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-4 sm:p-6 shadow-xl border border-[#CFE0D5] max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-[#CFE0D5]">
              <div>
                <span className="text-xs font-mono text-[#14532D] font-bold">
                  {activeOrder.order_no}
                </span>
                <h3 className="text-base font-bold text-gray-900 capitalize">
                  Update {activeStage.stage} Stage
                </h3>
              </div>
              <button
                onClick={() => setStageModalOpen(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {stageError && (
              <div className="mt-4 p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{stageError}</span>
              </div>
            )}

            <form onSubmit={handleStageSubmit} className="mt-4 space-y-4">
              <div className="bg-[#F0F7F2] p-3 rounded-lg text-xs text-gray-700 flex justify-between items-center">
                <span>Input Quantity Received:</span>
                <span className="font-bold text-gray-900">{activeStage.qty_in} pcs</span>
              </div>

              {activeStage.stage === 'packing' &&
              activeOrder.size_allocations &&
              activeOrder.size_allocations.length > 0 ? (
                <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2 text-xs">
                  <span className="font-bold text-emerald-900 block">
                    Size-Wise Finished Stock Credit (Boxes Ready):
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeOrder.size_allocations.map((a) => (
                      <div
                        key={a.variant_id}
                        className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded border border-emerald-200"
                      >
                        <span className="font-bold">Sz {a.size}</span>
                        <input
                          type="number"
                          min="0"
                          value={completedSizeMap[a.variant_id] ?? String(a.planned_qty)}
                          onChange={(e) =>
                            setCompletedSizeMap((prev) => ({
                              ...prev,
                              [a.variant_id]: e.target.value,
                            }))
                          }
                          className="w-16 px-1.5 py-0.5 rounded border border-emerald-300 font-mono font-bold text-right"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Output Quantity (Passed QA) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={activeStage.qty_in}
                    value={qtyOut}
                    onChange={(e) => setQtyOut(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#CFE0D5]"
                    required
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Wastage / Scrap Quantity
                </label>
                <input
                  type="number"
                  min="0"
                  value={wastage}
                  onChange={(e) => setWastage(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#CFE0D5]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  {activeStage.stage === 'cutting'
                    ? 'Cutting Master / Incharge'
                    : activeStage.stage === 'stitching'
                    ? 'Stitching Master / Karigar'
                    : activeStage.stage === 'washing'
                    ? 'Washing Master / Vendor'
                    : activeStage.stage === 'finishing'
                    ? 'Finishing Master / Checker'
                    : 'Packing Supervisor'}
                </label>
                {karigars.length > 0 && (
                  <select
                    value={selectedMasterId}
                    onChange={(e) => {
                      const kId = e.target.value;
                      setSelectedMasterId(kId);
                      const k = karigars.find((x) => x.id === kId);
                      if (k) setAssignedTo(k.name);
                    }}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[#CFE0D5] bg-[#F7FAF8] mb-2"
                  >
                    <option value="">-- Select Master / Karigar (or type below) --</option>
                    {karigars.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name} ({k.department})
                      </option>
                    ))}
                  </select>
                )}
                <input
                  type="text"
                  value={assignedTo}
                  onChange={(e) => {
                    setAssignedTo(e.target.value);
                    setSelectedMasterId('');
                  }}
                  placeholder="e.g. Masterji Cutting Dept, Akram, Stitching Line B"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#CFE0D5]"
                />
              </div>

              {activeStage.stage === 'cutting' && (() => {
                const chosenRoll = fabricRolls.find((r) => r.id === selectedRollId);
                const previewMetrics = computeCuttingFabricMetrics({
                  issuedMeters: Number(issuedMeters || 0),
                  unusedMeters: Number(unusedMeters || 0),
                  wastageMeters: Number(wastageMeters || 0),
                  cutPcs: Number(qtyOut || 0),
                });
                const fabricBom = boms.find(
                  (b) =>
                    b.product_id === activeOrder.product_id &&
                    String(b.raw_material?.unit || '').toLowerCase().includes('m')
                );
                const rollRemainingAfter = chosenRoll
                  ? Math.max(
                      0,
                      Math.round(
                        (Number(chosenRoll.current_meters || 0) - previewMetrics.netUsedMeters) * 100
                      ) / 100
                    )
                  : null;

                return (
                  <div className="p-3.5 rounded-xl bg-[#F0F7F2] border border-[#CFE0D5] space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#14532D] uppercase tracking-wider text-[11px]">
                        Fabric Roll &amp; Meter Accounting
                      </span>
                      <span className="font-mono text-[11px] text-gray-600">
                        Lot: {activeOrder.order_no}
                      </span>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                        Select Fabric Roll (from Roll Inventory)
                      </label>
                      <select
                        value={selectedRollId}
                        onChange={(e) => {
                          const rId = e.target.value;
                          setSelectedRollId(rId);
                          const roll = fabricRolls.find((x) => x.id === rId);
                          if (roll && !issuedMeters) {
                            setIssuedMeters(String(roll.current_meters || 0));
                          }
                        }}
                        className="w-full px-2.5 py-2 text-xs rounded-lg border border-[#CFE0D5] bg-white"
                      >
                        <option value="">-- Optional: Select Fabric Roll --</option>
                        {fabricRolls.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.roll_no} • {r.raw_material?.name || 'Fabric'}{' '}
                            {r.shade ? `(${r.shade})` : ''} — {Number(r.current_meters || 0).toFixed(1)}m left
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-gray-700 mb-1">
                          Issued (m)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={issuedMeters}
                          onChange={(e) => setIssuedMeters(e.target.value)}
                          placeholder="e.g. 125"
                          className="w-full px-2 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-gray-700 mb-1">
                          Unused / Left (m)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={unusedMeters}
                          onChange={(e) => setUnusedMeters(e.target.value)}
                          placeholder="0"
                          className="w-full px-2 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-rose-700 mb-1">
                          Waste / Chindi (m)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={wastageMeters}
                          onChange={(e) => setWastageMeters(e.target.value)}
                          placeholder="0"
                          className="w-full px-2 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-white font-mono"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#CFE0D5] font-mono text-[11px]">
                      <div>
                        <span className="text-gray-500 block text-[10px]">Net Used</span>
                        <strong className="text-[#14532D]">{previewMetrics.netUsedMeters} m</strong>
                      </div>
                      <div>
                        <span className="text-gray-500 block text-[10px]">Per-Pc Avg</span>
                        <strong className="text-gray-900">
                          {previewMetrics.metersPerPiece} m/pc
                        </strong>
                        {fabricBom && (
                          <span className="block text-[9px] text-gray-500">
                            BOM: {fabricBom.qty_per_piece} m/pc
                          </span>
                        )}
                      </div>
                      <div>
                        <span className="text-gray-500 block text-[10px]">Roll Balance</span>
                        <strong className="text-blue-700">
                          {rollRemainingAfter !== null ? `${rollRemainingAfter} m` : '—'}
                        </strong>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {activeStage.stage === 'stitching' && (
                <div className="p-3 rounded-xl bg-[#F0F7F2] border border-[#CFE0D5] space-y-2.5 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                        Alter / Rework Pcs
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={alterQty}
                        onChange={(e) => setAlterQty(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-rose-700 mb-1">
                        Stitching Reject Pcs
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={rejectQty}
                        onChange={(e) => setRejectQty(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-white font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}

              {activeStage.stage === 'washing' && (
                <div className="p-3 rounded-xl bg-[#F0F7F2] border border-[#CFE0D5] space-y-2.5 text-xs">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-semibold text-gray-700">
                        Washing Recipe
                      </label>
                      <Link
                        href="/admin/erp/washing-recipes"
                        className="text-[11px] font-semibold text-[#14532D] hover:underline"
                      >
                        + Manage Recipes
                      </Link>
                    </div>
                    <select
                      value={selectedRecipeId}
                      onChange={(e) => setSelectedRecipeId(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-white"
                    >
                      <option value="">-- Select Washing Recipe (Optional) --</option>
                      {washingRecipes.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.recipe_name || r.name || r.recipe_code} {r.wash_type ? `(${r.wash_type})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                      Chemical / Wash Notes
                    </label>
                    <input
                      type="text"
                      value={chemicalNotes}
                      onChange={(e) => setChemicalNotes(e.target.value)}
                      placeholder="e.g. Enzyme + Stone wash, PP spray"
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-white"
                    />
                  </div>
                </div>
              )}

              {activeStage.stage === 'finishing' && (
                <div className="p-3 rounded-xl bg-[#F0F7F2] border border-[#CFE0D5] text-xs">
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                    Finishing Operations Done
                  </label>
                  <input
                    type="text"
                    value={finishingChecklist}
                    onChange={(e) => setFinishingChecklist(e.target.value)}
                    placeholder="e.g. Thread cutting, Bartack, Button/Rivet, Steam Press"
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-white"
                  />
                </div>
              )}

              {activeStage.stage === 'packing' && (
                <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-[#F0F7F2] border border-[#CFE0D5] text-xs">
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                      Target Warehouse Bin
                    </label>
                    <select
                      value={selectedBinId}
                      onChange={(e) => setSelectedBinId(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-white"
                    >
                      <option value="">-- Select Bin --</option>
                      {warehouseBins.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.zone_code || b.bin_code} {b.description ? `(${b.description})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                      Cartons / Boxes
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={cartonsCount}
                      onChange={(e) => setCartonsCount(e.target.value)}
                      placeholder="e.g. 2"
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-white font-mono"
                    />
                  </div>
                </div>
              )}

              {/* Unified All-Stage Karigar Work Challan Sync & Multi-Karigar Split */}
              <div className="p-3 rounded-xl bg-emerald-50/70 border border-[#CFE0D5] space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-[#14532D] font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoCreateChallan}
                      onChange={(e) => setAutoCreateChallan(e.target.checked)}
                      className="h-4 w-4 rounded border-[#CFE0D5] text-[#14532D]"
                    />
                    <span>Auto-sync to Karigar Work Challan (Daily Log &amp; Wages)</span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setKarigarWorkSplits((prev) => [
                        ...prev,
                        {
                          karigar_id: selectedMasterId || karigars[0]?.id || '',
                          operation_name: '',
                          qty_ok: qtyOut || '0',
                          qty_reject: '0',
                          rate_per_piece: String(
                            karigars.find((k) => k.id === (selectedMasterId || karigars[0]?.id))
                              ?.rate_per_piece || 0
                          ),
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#CFE0D5] text-[11px] font-bold text-[#14532D] hover:bg-[#F0F7F2]"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Split Multi-Karigar / Operation</span>
                  </button>
                </div>

                {karigarWorkSplits.length > 0 && (() => {
                  const stageMatchedOps = operationRates.filter(
                    (op) => String(op.section || '').toLowerCase() === activeStage.stage
                  );
                  const otherOps = operationRates.filter(
                    (op) => String(op.section || '').toLowerCase() !== activeStage.stage
                  );
                  return (
                  <div className="space-y-2 pt-1 border-t border-[#CFE0D5]/70">
                    {karigarWorkSplits.map((row, idx) => (
                      <div
                        key={idx}
                        className="space-y-1.5 bg-white p-2.5 rounded-lg border border-[#CFE0D5]"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          <select
                            value={row.karigar_id}
                            onChange={(e) => {
                              const kid = e.target.value;
                              const k = karigars.find((x) => x.id === kid);
                              setKarigarWorkSplits((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        karigar_id: kid,
                                        rate_per_piece:
                                          Number(item.rate_per_piece || 0) > 0
                                            ? item.rate_per_piece
                                            : String(k?.rate_per_piece || 0),
                                      }
                                    : item
                                )
                              );
                            }}
                            className="w-full px-2 py-1.5 text-[11px] rounded border border-[#CFE0D5]"
                          >
                            <option value="">-- Select Karigar --</option>
                            {karigars.map((k) => (
                              <option key={k.id} value={k.id}>
                                {k.name} ({k.department})
                              </option>
                            ))}
                          </select>

                          <select
                            value={row.operation_name}
                            onChange={(e) => {
                              const opName = e.target.value;
                              const op = operationRates.find((o) => o.name === opName);
                              setKarigarWorkSplits((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        operation_name: opName,
                                        rate_per_piece: op
                                          ? String(op.piece_rate || 0)
                                          : item.rate_per_piece,
                                      }
                                    : item
                                )
                              );
                            }}
                            className="w-full px-2 py-1.5 text-[11px] rounded border border-[#CFE0D5]"
                          >
                            <option value="">-- Operation (Rate Master) --</option>
                            {stageMatchedOps.length > 0 && (
                              <optgroup label={`${activeStage.stage.toUpperCase()} Operations`}>
                                {stageMatchedOps.map((op) => (
                                  <option key={op.id} value={op.name}>
                                    {op.name} (₹{op.piece_rate || 0}/pc)
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            {otherOps.length > 0 && (
                              <optgroup label="Other Operations">
                                {otherOps.map((op) => (
                                  <option key={op.id} value={op.name}>
                                    {op.name} (₹{op.piece_rate || 0}/pc)
                                  </option>
                                ))}
                              </optgroup>
                            )}
                          </select>
                        </div>

                        <div className="flex items-center gap-2">
                          <div className="flex-1 flex items-center gap-1">
                            <span className="text-[10px] text-gray-500">OK Pcs:</span>
                            <input
                              type="number"
                              min="0"
                              placeholder="OK"
                              title="OK Pcs"
                              value={row.qty_ok}
                              onChange={(e) =>
                                setKarigarWorkSplits((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, qty_ok: e.target.value } : item))
                                )
                              }
                              className="w-full px-2 py-1 text-[11px] rounded border border-[#CFE0D5] font-mono"
                            />
                          </div>

                          <div className="flex-1 flex items-center gap-1">
                            <span className="text-[10px] text-gray-500">₹/pc:</span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              placeholder="₹/pc"
                              title="Rate per piece"
                              value={row.rate_per_piece}
                              onChange={(e) =>
                                setKarigarWorkSplits((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, rate_per_piece: e.target.value } : item
                                  )
                                )
                              }
                              className="w-full px-2 py-1 text-[11px] rounded border border-[#CFE0D5] font-mono"
                            />
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setKarigarWorkSplits((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="p-1.5 text-rose-600 hover:bg-rose-50 rounded flex justify-center shrink-0"
                            title="Remove row"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  );
                })()}
              </div>

              {activeStage.stage === 'packing' && (() => {
                const batchQcs = qcInspections.filter(
                  (q) => q.production_order_id === activeOrder.id
                );
                const hasPassed = batchQcs.some(
                  (q) => q.status === 'passed' && Number(q.pass_qty || 0) > 0
                );

                return (
                  <div className="p-3.5 rounded-xl border text-xs space-y-2 bg-amber-50/70 border-amber-200 text-amber-900">
                    <div className="flex items-center justify-between font-bold">
                      <span className="flex items-center gap-1.5 text-amber-800">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                        Mandatory AQL Packing QC Gate
                      </span>
                      <Link
                        href="/admin/erp/qc"
                        target="_blank"
                        className="text-[11px] text-[#14532D] underline inline-flex items-center gap-0.5"
                      >
                        <span>Open QC Lab</span>
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    </div>

                    {hasPassed ? (
                      <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>AQL Packing QC Passed: Ready to box and credit finished inventory.</span>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <p className="text-amber-800 text-[11px]">
                          No passed final garment QC inspection recorded for this batch ({activeOrder.order_no}). Packing uninspected pieces may result in customer quality complaints.
                        </p>
                        <label className="flex items-center gap-2 pt-1 text-amber-950 font-bold cursor-pointer">
                          <input
                            type="checkbox"
                            checked={overrideQcGate}
                            onChange={(e) => setOverrideQcGate(e.target.checked)}
                            className="w-4 h-4 rounded text-[#14532D] focus:ring-[#14532D] accent-[#14532D]"
                          />
                          <span>Override QC Gate (Approved by Production Floor Manager)</span>
                        </label>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="markComplete"
                  checked={markComplete}
                  onChange={(e) => setMarkComplete(e.target.checked)}
                  className="h-4 w-4 rounded border-[#CFE0D5] text-[#14532D]"
                />
                <label htmlFor="markComplete" className="text-xs text-gray-700 font-medium cursor-pointer">
                  Mark stage complete and push output to next stage
                </label>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#CFE0D5]">
                <button
                  type="button"
                  onClick={() => setStageModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-gray-700 hover:bg-gray-100 rounded-lg transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={stageLoading}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#14532D] text-white rounded-lg hover:bg-[#14532D]/90 text-xs font-medium transition disabled:opacity-50"
                >
                  {stageLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save Stage Progress
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PROFESSIONAL PRICE TAG, BARCODE & CARTON DISPATCH MODAL */}
      {printBatch && (
        <PriceTagBarcodeModal
          order={printBatch as any}
          variants={variants as any}
          onClose={() => setPrintBatch(null)}
        />
      )}

      <ModalDialog
        open={Boolean(cancelModalOrder)}
        onClose={() => setCancelModalOrder(null)}
        title={cancelModalOrder ? `Cancel Batch ${cancelModalOrder.order_no}?` : 'Cancel Batch'}
        subtitle="All BOM-deducted raw materials will be automatically reversed back to factory stock."
        footer={
          <>
            <button
              type="button"
              onClick={() => setCancelModalOrder(null)}
              className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-lg border border-gray-200 cursor-pointer"
            >
              Keep Batch
            </button>
            <button
              type="submit"
              form="cancel-batch-form"
              disabled={Boolean(cancelModalOrder && cancellingId === cancelModalOrder.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-lg transition disabled:opacity-50 cursor-pointer"
            >
              {cancelModalOrder && cancellingId === cancelModalOrder.id && (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              )}
              <span>Confirm Cancel &amp; Restore Stock</span>
            </button>
          </>
        }
      >
        <form id="cancel-batch-form" onSubmit={submitCancelBatch} className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Cancellation Reason (Optional)
            </label>
            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Fabric shade variation / buyer order revised"
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-[#CFE0D5] focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
            />
          </div>
        </form>
      </ModalDialog>

      {/* Lot 1-79 Audit & Cleanup Modal */}
      <ModalDialog
        open={cleanupModalOpen}
        onClose={() => setCleanupModalOpen(false)}
        title="Lot 1–79 Production Batch Audit & Cleanup"
        subtitle="Active Cutting/Stitching/Washing batches stay; unrecorded batches move to Stock Ledger only."
        maxWidthClass="max-w-2xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCleanupModalOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-lg border border-gray-200 cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              disabled={cleanupLoading || cleanupExecuting || !cleanupAudit || cleanupAudit.removeCount === 0}
              onClick={executeLotCleanup}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-lg transition disabled:opacity-50 cursor-pointer"
            >
              {cleanupExecuting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>
                Remove {cleanupAudit?.removeCount || 0} Unrecorded Batches (Keep Stock Ledger)
              </span>
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F0F7F2] p-3 rounded-xl border border-[#CFE0D5]">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-gray-800 cursor-pointer">
              <input
                type="checkbox"
                checked={cleanupOnlyRange}
                onChange={(e) => {
                  const next = e.target.checked;
                  setCleanupOnlyRange(next);
                  loadCleanupAudit(next);
                }}
                className="rounded border-[#CFE0D5]"
              />
              <span>Only audit Lot 1 to Lot 79 (recommended)</span>
            </label>
            <span className="text-[11px] font-semibold text-emerald-700">
              100% Safe: Stock Ledger &amp; Variant Qty untouched
            </span>
          </div>

          {cleanupLoading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-gray-500">
              <Loader2 className="w-4 h-4 animate-spin text-[#14532D]" />
              <span>Scanning batches &amp; stage records...</span>
            </div>
          ) : cleanupAudit ? (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 rounded-xl border border-gray-200 bg-gray-50">
                  <span className="text-[10px] font-bold uppercase text-gray-500">Total Batches</span>
                  <p className="text-lg font-black text-gray-900">{cleanupAudit.total}</p>
                </div>
                <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50">
                  <span className="text-[10px] font-bold uppercase text-emerald-700">Keep (Active)</span>
                  <p className="text-lg font-black text-emerald-700">{cleanupAudit.keepCount}</p>
                </div>
                <div className="p-3 rounded-xl border border-amber-200 bg-amber-50">
                  <span className="text-[10px] font-bold uppercase text-amber-800">Remove from Prod</span>
                  <p className="text-lg font-black text-amber-800">{cleanupAudit.removeCount}</p>
                </div>
              </div>

              {Object.keys(cleanupAudit.byCategory || {}).length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {Object.entries(cleanupAudit.byCategory).map(([catName, counts]) => (
                    <span
                      key={catName}
                      className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white border border-gray-200 text-gray-700"
                    >
                      {catName}: <b className="text-emerald-700">{counts.keep} keep</b> /{' '}
                      <b className="text-amber-700">{counts.remove} remove</b>
                    </span>
                  ))}
                </div>
              )}

              <div className="max-h-60 overflow-y-auto border border-gray-200 rounded-xl divide-y divide-gray-100">
                {cleanupAudit.remove.length === 0 ? (
                  <div className="p-6 text-center text-xs text-gray-500">
                    All batches in this scope have active production stage records! Nothing to clean.
                  </div>
                ) : (
                  cleanupAudit.remove.map((item) => (
                    <div key={item.id} className="p-2.5 flex items-start justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-bold text-gray-900 truncate">
                          {item.batchLabel} — {item.productName}
                        </p>
                        <p className="text-[11px] text-amber-700">{item.reason}</p>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold shrink-0">
                        {item.category.label}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </>
          ) : null}
        </div>
      </ModalDialog>
    </div>
  );
}
