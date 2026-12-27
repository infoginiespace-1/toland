'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { ProofUploadField, ProofDocBadge, ProofDocRef } from '@/components/admin/proof-doc-widgets';
import {
  Truck,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  FileText,
  Printer,
  MessageSquare,
  X,
  Phone,
  Building,
  MapPin,
  ExternalLink,
  Package,
  Camera,
  ScanLine,
  Sparkles,
} from 'lucide-react';
import { ErpOcrScanner } from './erp-ocr-scanner';
import { ModuleExportBar } from '@/components/admin/module-export-bar';
import { sortByPriorityAndLatest, BILTY_STATUS_PRIORITY } from '@/lib/admin-sort';
import { ModalDialog } from '@/components/ui/modal-dialog';
import { showAppToast } from '@/components/ui/toast-confirm-provider';

interface Transporter {
  id: string;
  name: string;
  gstin?: string;
  contact_person?: string;
  phone?: string;
  booking_office_address?: string;
  city: string;
  tracking_url?: string;
}

interface ShipmentBilty {
  id: string;
  bilty_no: string;
  transporter_id?: string;
  invoice_id?: string;
  wholesale_order_id?: string;
  party_name: string;
  destination_city: string;
  booking_date: string;
  freight_mode: 'to_pay' | 'paid' | 'to_be_billed';
  freight_amount: number;
  bales_cartons_count: number;
  gross_weight_kg?: number;
  vehicle_no?: string;
  eway_bill_no?: string;
  status: 'booked' | 'dispatched' | 'in_transit' | 'delivered' | 'returned';
  receiver_phone?: string;
  notes?: string;
  metadata?: Record<string, any> | null;
  created_at: string;
  transporter?: Transporter;
  invoice?: {
    id: string;
    invoice_no: string;
    grand_total: number;
  };
}

interface InvoiceSummary {
  id: string;
  invoice_no: string;
  party_name: string;
  grand_total: number;
  party_state: string;
}

interface WholesaleOrderRef {
  id: string;
  quote_no: string;
  buyer_name: string;
  buyer_company?: string | null;
  buyer_phone?: string;
  buyer_address?: string | null;
  status: string;
}

interface TransportersManagerProps {
  initialTransporters: Transporter[];
  initialBilties: ShipmentBilty[];
  initialInvoices: InvoiceSummary[];
  initialWholesaleOrders?: WholesaleOrderRef[];
}

export function TransportersManager({
  initialTransporters = [],
  initialBilties = [],
  initialInvoices = [],
  initialWholesaleOrders = [],
}: TransportersManagerProps) {
  const [activeTab, setActiveTab] = useState<'bilties' | 'transporters'>('bilties');
  const [transporters, setTransporters] = useState<Transporter[]>(initialTransporters);
  const [bilties, setBilties] = useState<ShipmentBilty[]>(initialBilties);

  useEffect(() => {
    setTransporters(initialTransporters);
  }, [initialTransporters]);

  useEffect(() => {
    setBilties(initialBilties);
  }, [initialBilties]);
  const [invoices] = useState<InvoiceSummary[]>(initialInvoices);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Modals
  const [isBiltyModalOpen, setIsBiltyModalOpen] = useState(false);
  const [isTransporterModalOpen, setIsTransporterModalOpen] = useState(false);
  const [selectedBilty, setSelectedBilty] = useState<ShipmentBilty | null>(null);

  // Forms
  const [biltyForm, setBiltyForm] = useState({
    bilty_no: '',
    transporter_id: '',
    invoice_id: '',
    wholesale_order_id: '',
    party_name: '',
    destination_city: '',
    booking_date: new Date().toISOString().split('T')[0],
    freight_mode: 'to_pay',
    freight_amount: '0',
    bales_cartons_count: '2',
    gross_weight_kg: '75',
    vehicle_no: 'BR-01-GB-4592',
    eway_bill_no: '',
    receiver_phone: '',
    notes: 'Denim Jeans cartons packed in waterproof gunny bags',
    send_whatsapp: true,
  });

  const [transporterForm, setTransporterForm] = useState({
    name: '',
    gstin: '',
    contact_person: '',
    phone: '',
    booking_office_address: '',
    city: 'Patna',
    tracking_url: '',
  });

  const [loading, setLoading] = useState(false);
  const [biltyProofDoc, setBiltyProofDoc] = useState<ProofDocRef | null>(null);
  const [isOcrScanning, setIsOcrScanning] = useState(false);
  const [ocrSuccessMsg, setOcrSuccessMsg] = useState('');
  const biltyFileInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleOcrBiltyExtracted = (ext: any) => {
    setBiltyForm((prev) => ({
      ...prev,
      bilty_no: ext.bilty_no || ext.lr_number || ext.bill_no || prev.bilty_no,
      destination_city: ext.destination_city || ext.destination || prev.destination_city,
      party_name: ext.consignee_party || ext.vendor || prev.party_name,
      booking_date: ext.booking_date || ext.date || prev.booking_date,
      bales_cartons_count: ext.cartons_count ? String(ext.cartons_count) : (ext.cartons ? String(ext.cartons) : prev.bales_cartons_count),
      gross_weight_kg: ext.gross_weight_kg ? String(ext.gross_weight_kg) : prev.gross_weight_kg,
      freight_amount: ext.freight_amount ? String(ext.freight_amount) : (ext.amount ? String(ext.amount) : prev.freight_amount),
      freight_mode: ext.freight_mode || prev.freight_mode,
      vehicle_no: ext.vehicle_no || prev.vehicle_no,
      eway_bill_no: ext.eway_bill_no || prev.eway_bill_no,
      notes: ext.notes || prev.notes,
    }));

    if (ext.transporter_name || ext.vendor) {
      const searchName = ext.transporter_name || ext.vendor;
      const matchedT = transporters.find(
        (t) =>
          t.name.toLowerCase().includes(searchName.toLowerCase()) ||
          searchName.toLowerCase().includes(t.name.toLowerCase())
      );
      if (matchedT) {
        setBiltyForm((prev) => ({ ...prev, transporter_id: matchedT.id }));
      }
    }
    if (ext._proofDoc?.path) {
      setBiltyProofDoc(ext._proofDoc);
    }
    showToast('Bilty PDF / Photo scanned & form auto-filled!', 'success');
  };

  const handleScanBilty = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsOcrScanning(true);
    setOcrSuccessMsg('');

    try {
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const base64 = reader.result as string;
          const res = await fetch('/api/admin/erp/ocr', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              imageBase64: base64,
              mimeType: file.type || 'image/jpeg',
              documentType: 'bilty',
            }),
          });

          const json = await res.json();
          if (json.success && json.extracted) {
            const ext = json.extracted;
            setBiltyForm((prev) => ({
              ...prev,
              bilty_no: ext.lr_number || ext.bill_no || prev.bilty_no,
              destination_city: ext.destination || prev.destination_city,
              party_name: ext.vendor || prev.party_name,
              booking_date: ext.date || prev.booking_date,
              bales_cartons_count: ext.cartons ? String(ext.cartons) : prev.bales_cartons_count,
              freight_amount: ext.freight_amount ? String(ext.freight_amount) : (ext.amount ? String(ext.amount) : prev.freight_amount),
              notes: ext.notes || prev.notes,
            }));

            // Match transporter if name present
            if (ext.vendor) {
              const matchedT = transporters.find(
                (t) =>
                  t.name.toLowerCase().includes(ext.vendor.toLowerCase()) ||
                  ext.vendor.toLowerCase().includes(t.name.toLowerCase())
              );
              if (matchedT) {
                setBiltyForm((prev) => ({ ...prev, transporter_id: matchedT.id }));
              }
            }

            setIsBiltyModalOpen(true);
            setOcrSuccessMsg('✨ Bilty document scanned successfully via AI OCR!');
            showToast('Bilty scanned and auto-filled!', 'success');
          } else {
            showToast('Could not extract bilty fields automatically', 'error');
          }
        } catch (fetchErr: any) {
          showToast('OCR Error: ' + fetchErr.message, 'error');
        } finally {
          setIsOcrScanning(false);
          if (biltyFileInputRef.current) biltyFileInputRef.current.value = '';
        }
      };
      reader.readAsDataURL(file);
    } catch (err: any) {
      setIsOcrScanning(false);
      showToast('Scan failed: ' + err.message, 'error');
      if (biltyFileInputRef.current) biltyFileInputRef.current.value = '';
    }
  };
  const [waBiltyModal, setWaBiltyModal] = useState<ShipmentBilty | null>(null);
  const [waBiltyPhone, setWaBiltyPhone] = useState('');

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    showAppToast(text, type);
  };

  // Metrics
  const metrics = useMemo(() => {
    const totalTransporters = transporters.length;
    const activeDispatched = bilties.filter(
      (b) => b.status === 'dispatched' || b.status === 'in_transit'
    ).length;
    const totalCartons = bilties.reduce((sum, b) => sum + (Number(b.bales_cartons_count) || 0), 0);
    const toPayFreight = bilties
      .filter((b) => b.freight_mode === 'to_pay')
      .reduce((sum, b) => sum + (Number(b.freight_amount) || 0), 0);

    return { totalTransporters, activeDispatched, totalCartons, toPayFreight };
  }, [transporters, bilties]);

  // Handle invoice selection to auto populate
  const handleSelectInvoice = (invId: string) => {
    const inv = invoices.find((i) => i.id === invId);
    if (inv) {
      setBiltyForm((prev) => ({
        ...prev,
        invoice_id: invId,
        party_name: inv.party_name,
        destination_city: inv.party_state || prev.destination_city,
      }));
    }
  };

  // Create Transporter
  const handleCreateTransporter = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch('/api/admin/erp/transporters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_transporter',
          ...transporterForm,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add transporter');

      setTransporters([data.transporter, ...transporters]);
      setIsTransporterModalOpen(false);
      setTransporterForm({
        name: '',
        gstin: '',
        contact_person: '',
        phone: '',
        booking_office_address: '',
        city: 'Patna',
        tracking_url: '',
      });
      showToast(`Transporter ${data.transporter.name} added successfully`);
    } catch (err: any) {
      showToast(err.message || 'Error creating transporter', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Book Bilty
  const handleCreateBilty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!biltyForm.bilty_no.trim() || !biltyForm.party_name.trim()) {
      showToast('Bilty No and Party Name are required', 'error');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/admin/erp/transporters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_bilty',
          ...biltyForm,
          freight_amount: Number(biltyForm.freight_amount) || 0,
          bales_cartons_count: Number(biltyForm.bales_cartons_count) || 1,
          gross_weight_kg: Number(biltyForm.gross_weight_kg) || null,
          proof_doc: biltyProofDoc,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to book bilty');

      setBilties([data.bilty, ...bilties]);
      setIsBiltyModalOpen(false);
      setBiltyForm({
        bilty_no: '',
        transporter_id: '',
        invoice_id: '',
        wholesale_order_id: '',
        party_name: '',
        destination_city: '',
        booking_date: new Date().toISOString().split('T')[0],
        freight_mode: 'to_pay',
        freight_amount: '0',
        bales_cartons_count: '2',
        gross_weight_kg: '75',
        vehicle_no: '',
        eway_bill_no: '',
        receiver_phone: '',
        notes: '',
        send_whatsapp: true,
      });
      setBiltyProofDoc(null);
      showToast(`Bilty LR #${data.bilty.bilty_no} booked successfully!`);
    } catch (err: any) {
      showToast(err.message || 'Error booking bilty', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Direct WhatsApp Alert for Bilty (opens branded ModalDialog instead of native window.prompt)
  const handleSendWhatsAppBilty = (bilty: ShipmentBilty) => {
    const cleanExisting = (bilty.receiver_phone || '').replace(/\D/g, '').slice(-10);
    setWaBiltyPhone(cleanExisting);
    setWaBiltyModal(bilty);
  };

  const submitSendWhatsAppBilty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!waBiltyModal) return;
    const bilty = waBiltyModal;
    const digits = waBiltyPhone.replace(/\D/g, '');
    if (digits.length < 10) {
      showToast('Please enter a valid 10-digit WhatsApp mobile number.', 'error');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/admin/whatsapp/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: digits.slice(-10),
          message:
            `*TOLAND - DISPATCH & BILTY (LR) ADVICE* 🚛\n\n` +
            `Dear *${bilty.party_name}*,\n` +
            `Aapka wholesale shipment dispatch ho chuka hai:\n` +
            `━━━━━━━━━━━━━━━━━━━━\n` +
            `📦 *Bilty No:* ${bilty.bilty_no}\n` +
            `🚚 *Transporter:* ${bilty.transporter?.name || 'Road Logistics'}\n` +
            `📍 *Destination:* ${bilty.destination_city}\n` +
            `📦 *Packages:* ${bilty.bales_cartons_count} Bales / Cartons\n` +
            `⚖️ *Gross Weight:* ${bilty.gross_weight_kg || 'N/A'} kg\n` +
            `💵 *Freight:* ${bilty.freight_mode.toUpperCase().replace('_', ' ')} (₹${bilty.freight_amount})\n` +
            (bilty.eway_bill_no ? `📑 *E-Way Bill:* ${bilty.eway_bill_no}\n` : '') +
            `━━━━━━━━━━━━━━━━━━━━\n` +
            `Station par Bilty show karke delivery receive karein. Dhanyawad! 🤝`,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send WhatsApp alert');
      showToast(`Bilty advice sent on WhatsApp to ${digits.slice(-10)}!`);
      setWaBiltyModal(null);
      setWaBiltyPhone('');
    } catch (err: any) {
      showToast(err.message || 'Error sending alert', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Update Status
  const handleUpdateStatus = async (biltyId: string, status: any) => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/erp/transporters', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: biltyId, status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update status');

      setBilties(bilties.map((b) => (b.id === biltyId ? data.bilty : b)));
      showToast(`Shipment status updated to ${status}`);
    } catch (err: any) {
      showToast(err.message || 'Error updating status', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Filtered & Priority-Sorted Bilties (Booked > In Transit > Delivered > Cancelled, latest first inside each)
  const filteredBilties = useMemo(() => {
    return sortByPriorityAndLatest(
      bilties.filter((b) => {
        const matchSearch =
          b.bilty_no.toLowerCase().includes(searchTerm.toLowerCase()) ||
          b.party_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          b.destination_city.toLowerCase().includes(searchTerm.toLowerCase()) ||
          (b.transporter?.name || '').toLowerCase().includes(searchTerm.toLowerCase());
        const matchStatus = statusFilter === 'all' || b.status === statusFilter;
        return matchSearch && matchStatus;
      }),
      {
        getStatus: (b) => b.status,
        priorityMap: BILTY_STATUS_PRIORITY,
      }
    );
  }, [bilties, searchTerm, statusFilter]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gray-200 pb-5">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold tracking-tight text-gray-900 flex items-center gap-2.5">
            <Truck className="w-7 h-7 text-[#14532D]" />
            Transporter & Bilty (Lorry Receipt / LR) Logistics
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Book road transport bilties, manage consignor gate passes, and auto-dispatch WhatsApp tracking advice to B2B buyers.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {activeTab === 'transporters' ? (
            <ModuleExportBar
              moduleTitle="Registered Road Transporters"
              filePrefix="TOLAND-Transporters"
              columns={[
                { header: 'Transporter', key: 'name' },
                { header: 'City', key: 'city' },
                { header: 'Contact', key: 'contact_person' },
                { header: 'Phone', key: 'phone' },
                { header: 'GSTIN', key: 'gstin' },
                { header: 'Booking Office', key: 'booking_office_address' },
              ]}
              rows={transporters}
              summaryPairs={[{ label: 'Carriers', value: transporters.length }]}
            />
          ) : (
            <ModuleExportBar
              moduleTitle="Transporters & Bilty (LR) Register"
              filePrefix="TOLAND-Bilty-LR"
              columns={[
                { header: 'Bilty / LR #', key: 'bilty_no' },
                { header: 'Transporter', accessor: (b) => b.transporter?.name || '' },
                { header: 'Party', key: 'party_name' },
                { header: 'Destination', key: 'destination_city' },
                { header: 'Date', key: 'booking_date' },
                { header: 'Cartons', key: 'bales_cartons_count' },
                { header: 'Freight (INR)', key: 'freight_amount' },
                { header: 'Status', key: 'status' },
              ]}
              rows={filteredBilties}
              summaryPairs={[{ label: 'Bilties', value: filteredBilties.length }]}
            />
          )}
          <input
            type="file"
            ref={biltyFileInputRef}
            onChange={handleScanBilty}
            accept="image/*"
            capture="environment"
            className="hidden"
          />
          <button
            onClick={() => biltyFileInputRef.current?.click()}
            disabled={isOcrScanning}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-sm font-semibold transition disabled:opacity-50"
            title="Scan physical bilty or gate pass with AI OCR"
          >
            <Camera className="w-4 h-4 text-emerald-600" />
            <span>{isOcrScanning ? 'Scanning Bilty...' : 'Scan Bilty (AI OCR)'}</span>
          </button>
          <button
            onClick={() => setIsTransporterModalOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-gray-800 text-sm font-medium transition"
          >
            <Building className="w-4 h-4 text-emerald-600" />
            Add Transporter
          </button>
          <button
            onClick={() => {
              setOcrSuccessMsg('');
              setIsBiltyModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#14532D] hover:bg-[#0f3e22] text-white text-sm font-medium shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            Book Bilty / LR
          </button>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-gray-500 text-xs font-semibold uppercase">
            <span>Transporters</span>
            <Building className="w-4 h-4 text-[#14532D]" />
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-2">
            {metrics.totalTransporters}
          </p>
          <p className="text-xs text-gray-500 mt-1">Carriers registered</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-gray-500 text-xs font-semibold uppercase">
            <span>In Transit</span>
            <Truck className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-blue-600 mt-2">
            {metrics.activeDispatched} Shipments
          </p>
          <p className="text-xs text-gray-500 mt-1">En-route to buyers</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-gray-500 text-xs font-semibold uppercase">
            <span>Total Packages</span>
            <Package className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-2">
            {metrics.totalCartons} Bales / Cartons
          </p>
          <p className="text-xs text-gray-500 mt-1">Wholesale dispatches</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-gray-500 text-xs font-semibold uppercase">
            <span>To-Pay Freight</span>
            <MapPin className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold text-amber-600 mt-2">
            ₹{metrics.toPayFreight.toLocaleString('en-IN')}
          </p>
          <p className="text-xs text-gray-500 mt-1">Payable at destination</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-gray-200">
        <button
          onClick={() => setActiveTab('bilties')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px flex items-center gap-2 ${
            activeTab === 'bilties'
              ? 'border-[#14532D] text-[#14532D] font-semibold'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <Truck className="w-4 h-4" />
          Bilty (LR) Shipments ({bilties.length})
        </button>

        <button
          onClick={() => setActiveTab('transporters')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px flex items-center gap-2 ${
            activeTab === 'transporters'
              ? 'border-[#14532D] text-[#14532D] font-semibold'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <Building className="w-4 h-4" />
          Transporter Carriers Directory ({transporters.length})
        </button>
      </div>

      {/* Tab 1: Bilty Table */}
      {activeTab === 'bilties' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 justify-between items-center">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Search bilty no, party, city, carrier..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-4 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Filter className="w-4 h-4 text-gray-400" />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm"
              >
                <option value="all">All Shipment Statuses</option>
                <option value="dispatched">Dispatched</option>
                <option value="in_transit">In Transit</option>
                <option value="delivered">Delivered</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white overflow-x-auto shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-gray-500 text-xs font-semibold uppercase border-b border-gray-200">
                <tr>
                  <th className="px-4 py-3">Bilty (LR) No</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Carrier Transporter</th>
                  <th className="px-4 py-3">Destination & Party</th>
                  <th className="px-4 py-3 text-center">Packages</th>
                  <th className="px-4 py-3 text-right">Freight (₹)</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredBilties.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-gray-400">
                      No bilties recorded yet. Click "Book Bilty / LR" to log a dispatch.
                    </td>
                  </tr>
                ) : (
                  filteredBilties.map((b) => (
                    <tr key={b.id} className="hover:bg-gray-50/50">
                      <td className="px-4 py-3 font-mono font-semibold text-gray-900">
                        {b.bilty_no}
                        {b.vehicle_no && (
                          <span className="block text-[11px] text-gray-400 font-sans">
                            Truck: {b.vehicle_no}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                        {b.booking_date}
                      </td>
                      <td className="px-4 py-3 font-medium text-gray-900">
                        {b.transporter?.name || 'Local Transport'}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-gray-900 block">
                          {b.destination_city}
                        </span>
                        <span className="text-xs text-gray-500">{b.party_name}</span>
                      </td>
                      <td className="px-4 py-3 text-center font-bold text-xs">
                        {b.bales_cartons_count} pkgs
                        {b.gross_weight_kg && (
                          <span className="block text-[11px] text-gray-400 font-normal">
                            {b.gross_weight_kg} kg
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold">
                        ₹{Number(b.freight_amount).toLocaleString('en-IN')}
                        <span className="block text-[11px] font-normal uppercase text-amber-600">
                          {b.freight_mode.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${
                            b.status === 'delivered'
                              ? 'bg-emerald-100 text-emerald-800'
                              : b.status === 'in_transit'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {b.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        <ProofDocBadge
                          path={b.metadata?.proof_path}
                          name={b.metadata?.proof_name}
                          contentType={b.metadata?.proof_type}
                        />
                        <button
                          onClick={() => handleSendWhatsAppBilty(b)}
                          className="px-2 py-1 text-xs font-medium rounded border border-emerald-300 text-emerald-700 hover:bg-emerald-50 transition"
                          title="Send Bilty Advice on WhatsApp"
                        >
                          <MessageSquare className="w-3.5 h-3.5 inline mr-1" /> WA
                        </button>
                        <button
                          onClick={() => setSelectedBilty(b)}
                          className="px-2 py-1 text-xs font-medium rounded border border-gray-200 hover:bg-gray-100 transition"
                          title="View / Print Gate Pass LR"
                        >
                          <Printer className="w-3.5 h-3.5 inline mr-1" /> Slip
                        </button>
                        {b.status === 'dispatched' && (
                          <button
                            onClick={() => handleUpdateStatus(b.id, 'delivered')}
                            disabled={loading}
                            className="px-2 py-1 text-xs font-semibold rounded bg-emerald-600 text-white hover:bg-emerald-700 transition"
                          >
                            Delivered
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Transporters Directory Cards */}
      {activeTab === 'transporters' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {transporters.map((t) => (
            <div
              key={t.id}
              className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-3"
            >
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="font-bold text-base text-gray-900">{t.name}</h3>
                  <p className="text-xs text-gray-500 font-mono mt-0.5">
                    GSTIN: {t.gstin || 'Unregistered'}
                  </p>
                </div>
                <span className="p-2 rounded-lg bg-emerald-50 text-[#14532D]">
                  <Truck className="w-5 h-5" />
                </span>
              </div>

              <div className="space-y-1 text-xs text-gray-600 pt-2 border-t border-gray-100">
                <div className="flex items-center gap-2">
                  <Phone className="w-3.5 h-3.5 text-gray-400" />
                  <span>{t.phone || 'N/A'}</span>
                  {t.contact_person && (
                    <span className="text-gray-400">({t.contact_person})</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <MapPin className="w-3.5 h-3.5 text-gray-400" />
                  <span className="truncate">{t.booking_office_address || `${t.city} Office`}</span>
                </div>
              </div>

              {t.tracking_url && (
                <div className="pt-2">
                  <a
                    href={t.tracking_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-blue-600 font-medium hover:underline inline-flex items-center gap-1"
                  >
                    Online Consignment Tracking <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Book Bilty Modal */}
      {isBiltyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-gray-200 shadow-2xl p-4 sm:p-6 space-y-3.5 sm:space-y-4 my-4 sm:my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3 border-gray-200">
              <h3 className="text-base sm:text-lg font-bold text-gray-900">
                Book Road Transport Bilty (Lorry Receipt / LR)
              </h3>
              <button onClick={() => setIsBiltyModalOpen(false)} className="text-gray-400 hover:text-gray-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateBilty} className="space-y-3.5 sm:space-y-4 text-sm">
              {/* AI Bilty / Gate Pass OCR Dropzone */}
              <ErpOcrScanner
                documentType="bilty"
                title="AI Bilty / LR Gate Pass OCR Scanner"
                description="Upload physical LR copy or gate pass (PDF or Photo) to auto-fill bilty #, freight, and party."
                onExtracted={handleOcrBiltyExtracted}
              />

              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                  Link to Tax Invoice (Optional)
                </label>
                <select
                  value={biltyForm.invoice_id}
                  onChange={(e) => handleSelectInvoice(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs"
                >
                  <option value="">-- Choose Invoice (Auto-fills party details) --</option>
                  {invoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoice_no} ({inv.party_name} - ₹{inv.grand_total})
                    </option>
                  ))}
                </select>
              </div>

              {initialWholesaleOrders.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Link Delivery Challan / Wholesale Order (Optional)
                  </label>
                  <select
                    value={biltyForm.wholesale_order_id}
                    onChange={(e) => {
                      const woId = e.target.value;
                      const wo = initialWholesaleOrders.find((w) => w.id === woId);
                      const dcNo = wo ? `DC-${wo.quote_no.replace(/^TLD-WQ-/i, '')}` : '';
                      setBiltyForm((prev) => ({
                        ...prev,
                        wholesale_order_id: woId,
                        party_name: wo ? (wo.buyer_company || wo.buyer_name) : prev.party_name,
                        destination_city: wo?.buyer_address || prev.destination_city,
                      }));
                      if (dcNo) {
                        setBiltyForm((prev) => ({
                          ...prev,
                          wholesale_order_id: woId,
                          party_name: wo ? (wo.buyer_company || wo.buyer_name) : prev.party_name,
                        }));
                      }
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs"
                  >
                    <option value="">-- Optional Delivery Challan --</option>
                    {initialWholesaleOrders.map((wo) => {
                      const dcNo = `DC-${wo.quote_no.replace(/^TLD-WQ-/i, '')}`;
                      return (
                        <option key={wo.id} value={wo.id}>
                          {dcNo} ({wo.buyer_company || wo.buyer_name} · {wo.status})
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Bilty / LR Number *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. VT-981029 / SFX-4820"
                    value={biltyForm.bilty_no}
                    onChange={(e) => setBiltyForm({ ...biltyForm, bilty_no: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Transporter Carrier *
                  </label>
                  <select
                    required
                    value={biltyForm.transporter_id}
                    onChange={(e) => setBiltyForm({ ...biltyForm, transporter_id: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs"
                  >
                    <option value="">-- Select Carrier --</option>
                    {transporters.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.city})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Consignee / Party Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Royal Garments Wholesale"
                    value={biltyForm.party_name}
                    onChange={(e) => setBiltyForm({ ...biltyForm, party_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Destination City / Station *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Muzaffarpur / Varanasi / Delhi"
                    value={biltyForm.destination_city}
                    onChange={(e) => setBiltyForm({ ...biltyForm, destination_city: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Cartons / Bales *
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={biltyForm.bales_cartons_count}
                    onChange={(e) => setBiltyForm({ ...biltyForm, bales_cartons_count: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white font-bold text-center"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Weight (kg)
                  </label>
                  <input
                    type="number"
                    placeholder="75"
                    value={biltyForm.gross_weight_kg}
                    onChange={(e) => setBiltyForm({ ...biltyForm, gross_weight_kg: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-center"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Freight Mode
                  </label>
                  <select
                    value={biltyForm.freight_mode}
                    onChange={(e) => setBiltyForm({ ...biltyForm, freight_mode: e.target.value as any })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs font-semibold"
                  >
                    <option value="to_pay">To-Pay (By Buyer)</option>
                    <option value="paid">Prepaid (Paid by Consignor)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Truck / Vehicle No
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. BR-01-GB-4592"
                    value={biltyForm.vehicle_no}
                    onChange={(e) => setBiltyForm({ ...biltyForm, vehicle_no: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white font-mono text-xs uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Buyer WhatsApp Phone
                  </label>
                  <input
                    type="tel"
                    placeholder="e.g. 9835012345"
                    value={biltyForm.receiver_phone}
                    onChange={(e) => setBiltyForm({ ...biltyForm, receiver_phone: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white font-mono text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="send_whatsapp_bilty"
                  checked={biltyForm.send_whatsapp}
                  onChange={(e) => setBiltyForm({ ...biltyForm, send_whatsapp: e.target.checked })}
                  className="rounded text-[#14532D]"
                />
                <label htmlFor="send_whatsapp_bilty" className="text-xs text-gray-700">
                  Send Bilty advice directly to buyer's WhatsApp on booking
                </label>
              </div>

              <ProofUploadField
                module="bilty"
                value={biltyProofDoc}
                onChange={setBiltyProofDoc}
                label="Bilty / LR Slip Proof (Image or PDF)"
              />

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsBiltyModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 rounded-lg bg-[#14532D] hover:bg-[#0f3e22] text-white text-xs font-semibold shadow-sm transition"
                >
                  {loading ? 'Booking...' : 'Confirm & Generate Bilty'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Transporter Modal */}
      {isTransporterModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-md w-full border border-gray-200 shadow-2xl p-4 sm:p-6 space-y-3.5 sm:space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3 border-gray-200">
              <h3 className="text-base font-bold text-gray-900">
                Add Road Logistics Transporter
              </h3>
              <button
                onClick={() => setIsTransporterModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateTransporter} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold uppercase text-gray-600 mb-1">
                  Transporter Carrier Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. V-Trans India Ltd / SafeXpress"
                  value={transporterForm.name}
                  onChange={(e) => setTransporterForm({ ...transporterForm, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                <div>
                  <label className="block font-semibold uppercase text-gray-600 mb-1">
                    GSTIN
                  </label>
                  <input
                    type="text"
                    maxLength={15}
                    placeholder="10AAACV1234F1Z8"
                    value={transporterForm.gstin}
                    onChange={(e) =>
                      setTransporterForm({ ...transporterForm, gstin: e.target.value.toUpperCase() })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white font-mono text-xs uppercase"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-gray-600 mb-1">
                    Phone / Mobile
                  </label>
                  <input
                    type="tel"
                    placeholder="9835012345"
                    value={transporterForm.phone}
                    onChange={(e) => setTransporterForm({ ...transporterForm, phone: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold uppercase text-gray-600 mb-1">
                  Contact Person
                </label>
                <input
                  type="text"
                  placeholder="Booking In-Charge Name"
                  value={transporterForm.contact_person}
                  onChange={(e) =>
                    setTransporterForm({ ...transporterForm, contact_person: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold uppercase text-gray-600 mb-1">
                  Booking Branch Office Address
                </label>
                <input
                  type="text"
                  placeholder="e.g. Transport Nagar, Zero Mile, Patna"
                  value={transporterForm.booking_office_address}
                  onChange={(e) =>
                    setTransporterForm({ ...transporterForm, booking_office_address: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs"
                />
              </div>

              <ProofUploadField
                module="bilty"
                value={biltyProofDoc}
                onChange={setBiltyProofDoc}
                label="Bilty / LR Slip Proof (Image or PDF)"
              />

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsTransporterModalOpen(false)}
                  className="px-3 py-1.5 rounded border border-gray-300 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-1.5 rounded bg-[#14532D] text-white font-semibold text-xs transition"
                >
                  Save Transporter
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Bilty Slip Modal */}
      {selectedBilty && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-gray-200 shadow-2xl p-4 sm:p-6 space-y-3.5 sm:space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b pb-2 border-gray-200">
              <span className="text-xs font-bold uppercase tracking-wider text-[#14532D]">
                Official Consignment Lorry Receipt (LR)
              </span>
              <button onClick={() => setSelectedBilty(null)} className="text-gray-400 hover:text-gray-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="border border-gray-400 p-3 sm:p-4 rounded-xl space-y-3 bg-white font-sans text-xs">
              <div className="text-center pb-2 border-b border-gray-200">
                <h4 className="font-extrabold text-sm text-gray-900 uppercase">
                  TOLAND
                </h4>
                <p className="text-gray-500 text-[11px]">
                  Consignor Gate Pass &amp; Transport Dispatch Advice | Nalanda, Bihar
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-gray-50 p-2.5 rounded-lg border border-gray-200 font-mono text-[11px]">
                <div>
                  <span className="text-gray-400 block text-[11px] font-sans uppercase">LR Bilty No:</span>
                  <strong>{selectedBilty.bilty_no}</strong>
                </div>
                <div>
                  <span className="text-gray-400 block text-[11px] font-sans uppercase">Date:</span>
                  <span>{selectedBilty.booking_date}</span>
                </div>
                <div>
                  <span className="text-gray-400 block text-[11px] font-sans uppercase">Carrier:</span>
                  <span>{selectedBilty.transporter?.name || 'Road Transport'}</span>
                </div>
                <div>
                  <span className="text-gray-400 block text-[11px] font-sans uppercase">Vehicle No:</span>
                  <span>{selectedBilty.vehicle_no || 'N/A'}</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1">
                <div>
                  <span className="text-gray-400 block text-[11px] uppercase font-semibold">CONSIGNOR (FROM):</span>
                  <strong>TOLAND</strong>
                  <p className="text-gray-500 text-[11px]">Nalanda, Bihar (GSTIN: 10AAACT1234F1Z5)</p>
                </div>
                <div>
                  <span className="text-gray-400 block text-[11px] uppercase font-semibold">CONSIGNEE (TO):</span>
                  <strong>{selectedBilty.party_name}</strong>
                  <p className="text-gray-500 text-[11px]">Destination: {selectedBilty.destination_city}</p>
                </div>
              </div>

              <div className="border-t border-b border-gray-200 py-2 space-y-1 text-xs">
                <div className="flex justify-between">
                  <span>Goods Description:</span>
                  <span className="font-semibold">Cotton Denim Trousers (HSN 62034200)</span>
                </div>
                <div className="flex justify-between">
                  <span>Packages Count:</span>
                  <span>{selectedBilty.bales_cartons_count} Bales / Cartons</span>
                </div>
                <div className="flex justify-between">
                  <span>Gross Weight:</span>
                  <span>{selectedBilty.gross_weight_kg ? `${selectedBilty.gross_weight_kg} kg` : 'N/A'}</span>
                </div>
                <div className="flex justify-between font-bold text-emerald-600">
                  <span>Freight Mode:</span>
                  <span>{selectedBilty.freight_mode.toUpperCase().replace('_', ' ')}</span>
                </div>
              </div>

              <div className="flex justify-between pt-6 text-[11px] text-gray-400">
                <div>Consignor Signature: ________________</div>
                <div>Driver / Transporter Signature: ________________</div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                onClick={() => handleSendWhatsAppBilty(selectedBilty)}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <MessageSquare className="w-4 h-4" /> Send on WhatsApp
              </button>
              <button
                onClick={() => window.print()}
                className="px-4 py-2 rounded-lg bg-[#14532D] hover:bg-[#0f3e22] text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" /> Print LR Slip
              </button>
            </div>
          </div>
        </div>
      )}

      <ModalDialog
        open={Boolean(waBiltyModal)}
        onClose={() => setWaBiltyModal(null)}
        title={waBiltyModal ? `Send Bilty LR #${waBiltyModal.bilty_no} on WhatsApp` : 'Send Bilty Alert'}
        subtitle={waBiltyModal ? `Party: ${waBiltyModal.party_name} · ${waBiltyModal.destination_city}` : undefined}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setWaBiltyModal(null)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="wa-bilty-form"
              disabled={loading}
              className="px-4 py-2 rounded-xl bg-[#14532D] hover:bg-[#14532D]/90 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{loading ? 'Sending...' : 'Send LR Advice'}</span>
            </button>
          </>
        }
      >
        <form id="wa-bilty-form" onSubmit={submitSendWhatsAppBilty} className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Buyer / Receiver WhatsApp Number (10-digit) *
            </label>
            <div className="flex">
              <span className="inline-flex items-center px-3 rounded-l-xl border border-r-0 border-slate-200 bg-slate-50 text-slate-600 font-mono text-xs font-bold">
                +91
              </span>
              <input
                type="tel"
                required
                maxLength={10}
                value={waBiltyPhone}
                onChange={(e) => setWaBiltyPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="Enter 10-digit WhatsApp number"
                className="w-full px-3.5 py-2.5 rounded-r-xl border border-[#CFE0D5] text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
              />
            </div>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
