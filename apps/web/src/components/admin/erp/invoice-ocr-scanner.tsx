'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  UploadCloud,
  FileText,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RefreshCw,
  Zap,
  Key,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react';

export interface ExtractedItem {
  raw_material_name: string;
  material_type?: string;
  qty: number;
  unit?: string;
  unit_price: number;
  gst_percent?: number;
  total: number;
}

export interface ExtractedInvoiceData {
  supplier_name: string;
  supplier_gstin?: string;
  supplier_invoice_no: string;
  invoice_date?: string;
  items: ExtractedItem[];
  subtotal: number;
  gst_amount: number;
  total_amount: number;
  notes?: string;
  is_simulated?: boolean;
}

interface InvoiceOcrScannerProps {
  onExtracted: (data: ExtractedInvoiceData) => void;
  documentType?: 'vendor_invoice' | 'fabric_roll_slip' | 'bilty';
}

export function InvoiceOcrScanner({
  onExtracted,
  documentType = 'vendor_invoice',
}: InvoiceOcrScannerProps) {
  const [file, setFile] = useState<File | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanStep, setScanStep] = useState<string>('');
  const [extractedData, setExtractedData] = useState<ExtractedInvoiceData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Gemini API Key management in browser
  const [apiKey, setApiKey] = useState<string>('');
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [keyInput, setKeyInput] = useState('');
  const [keySavedToast, setKeySavedToast] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('toland_gemini_api_key') || '';
      setApiKey(stored);
      setKeyInput(stored);
    }
  }, []);

  const handleSaveKey = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = keyInput.trim();
    if (typeof window !== 'undefined') {
      if (clean) {
        localStorage.setItem('toland_gemini_api_key', clean);
      } else {
        localStorage.removeItem('toland_gemini_api_key');
      }
    }
    setApiKey(clean);
    setShowKeyModal(false);
    setKeySavedToast(true);
    setTimeout(() => setKeySavedToast(false), 3000);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) {
      processFile(selected);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      processFile(dropped);
    }
  };

  const processFile = async (uploadedFile: File) => {
    setFile(uploadedFile);
    setError(null);
    setExtractedData(null);
    setApplied(false);
    setScanning(true);

    try {
      setScanStep('Uploading document & preparing vision payload...');
      await new Promise((r) => setTimeout(r, 400));

      const formData = new FormData();
      formData.append('file', uploadedFile);
      formData.append('document_type', documentType);

      setScanStep(
        apiKey
          ? 'Calling Google Gemini AI Vision (Real Extraction)...'
          : 'Processing invoice tables and reading line items...'
      );

      const headers: Record<string, string> = {};
      const activeKey = apiKey.trim() || (typeof window !== 'undefined' ? localStorage.getItem('toland_gemini_api_key') || '' : '');
      if (activeKey) {
        headers['x-gemini-key'] = activeKey;
      }

      const res = await fetch('/api/admin/erp/ocr/extract', {
        method: 'POST',
        headers,
        body: formData,
      });

      const resData = await res.json();
      if (!res.ok) {
        throw new Error(resData.error || 'Failed to extract text from document');
      }

      setScanStep('Normalizing line items, mill rates & tax brackets...');
      await new Promise((r) => setTimeout(r, 300));

      setExtractedData(resData.data);
    } catch (err: any) {
      setError(err?.message || 'Error parsing document with AI');
    } finally {
      setScanning(false);
      setScanStep('');
    }
  };

  const handleApply = () => {
    if (extractedData) {
      onExtracted(extractedData);
      setApplied(true);
    }
  };

  const handleReset = () => {
    setFile(null);
    setExtractedData(null);
    setError(null);
    setApplied(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className="rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/5 via-[#F0F7F2]/40 to-white p-4 space-y-3 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-xl bg-primary text-white flex items-center justify-center shadow-sm">
            <Sparkles className="w-4 h-4 animate-pulse" />
          </div>
          <div>
            <h4 className="text-xs font-black text-text flex items-center gap-1.5 flex-wrap">
              <span>AI Invoice & Bilty OCR Scanner</span>
              <span className="px-1.5 py-0.5 rounded-full bg-primary/15 text-primary text-[11px] font-extrabold uppercase tracking-wider">
                Instant Auto-Fill
              </span>
            </h4>
            <p className="text-[11px] text-muted">
              Upload vendor bill photo or PDF — auto-fills supplier, items, rates, and GST.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-center">
          {/* Gemini API Key Trigger */}
          <button
            type="button"
            onClick={() => setShowKeyModal(!showKeyModal)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
              apiKey
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100 animate-pulse'
            }`}
            title="Configure Google Gemini Vision API Key"
          >
            <Key className="w-3 h-3" />
            <span>{apiKey ? 'API Key Connected' : '🔑 Connect Free Gemini Key'}</span>
          </button>

          {extractedData && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-muted hover:text-text transition-colors"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Scan Another</span>
            </button>
          )}
        </div>
      </div>

      {keySavedToast && (
        <div className="p-2 rounded-lg bg-emerald-100 border border-emerald-300 text-emerald-900 text-[11px] font-semibold flex items-center gap-1.5 animate-fadeIn">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
          <span>Gemini API Key saved! Real Vision AI is now active for all your bill scans.</span>
        </div>
      )}

      {/* Key Config Panel */}
      {showKeyModal && (
        <form
          onSubmit={handleSaveKey}
          className="p-3.5 rounded-xl bg-white border border-[#CFE0D5] shadow-md space-y-2.5 text-xs animate-fadeIn"
        >
          <div className="flex items-center justify-between">
            <span className="font-bold text-text flex items-center gap-1.5">
              <Key className="w-3.5 h-3.5 text-primary" />
              <span>Google Gemini AI Vision Key (100% Free)</span>
            </span>
            <a
              href="https://aistudio.google.com/app/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] text-primary hover:underline font-bold inline-flex items-center gap-1"
            >
              <span>Get Free Key (Google AI Studio)</span>
              <ExternalLink className="w-2.5 h-2.5" />
            </a>
          </div>

          <p className="text-[11px] text-muted leading-relaxed">
            Real data extract karne ke liye Google AI Studio se free API key lekar yaha paste karein. Ye key aapke browser me securely save rahegi.
          </p>

          <div className="flex items-center gap-2">
            <input
              type="password"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="Paste AIzaSy... key here"
              className="flex-1 px-3 py-1.5 rounded-lg border border-[#CFE0D5] bg-[#F0F7F2]/50 font-mono text-[11px] focus:outline-none focus:border-primary"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-primary text-white font-bold text-xs hover:bg-accent cursor-pointer"
            >
              Save Key
            </button>
            <button
              type="button"
              onClick={() => setShowKeyModal(false)}
              className="px-2.5 py-1.5 rounded-lg border border-[#CFE0D5] text-muted hover:text-text text-xs"
            >
              Close
            </button>
          </div>
        </form>
      )}

      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept="image/png,image/jpeg,image/webp,application/pdf"
        className="hidden"
      />

      {/* Upload Dropzone */}
      {!file && !scanning && !extractedData && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className="border-2 border-dashed border-primary/30 hover:border-primary rounded-xl p-5 text-center cursor-pointer transition-all bg-white/70 hover:bg-white flex flex-col items-center justify-center gap-2 group"
        >
          <div className="w-10 h-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center group-hover:scale-110 transition-transform shadow-inner">
            <UploadCloud className="w-5 h-5" />
          </div>
          <div className="space-y-0.5">
            <p className="text-xs font-bold text-text group-hover:text-primary transition-colors">
              Drop Invoice PDF or Photo here, or <span className="underline">Browse</span>
            </p>
            <p className="text-[11px] text-muted">
              Supports mill invoices, GST bills, fabric roll bilty (PDF, JPG, PNG up to 10MB)
            </p>
          </div>
        </div>
      )}

      {/* Scanning In Progress */}
      {scanning && (
        <div className="border border-primary/20 rounded-xl p-5 bg-white text-center space-y-3">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-primary/10 text-primary animate-spin">
            <Loader2 className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-bold text-text">Scanning Document with AI Vision</p>
            <p className="text-[11px] text-primary font-medium animate-pulse">{scanStep}</p>
          </div>
        </div>
      )}

      {/* Error State */}
      {error && (
        <div className="p-3 rounded-xl bg-danger/10 border border-danger/25 text-danger text-xs font-medium flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="text-[11px] font-bold underline cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Extraction Result Summary */}
      {extractedData && (
        <div className="border border-emerald-500/30 rounded-xl p-3 sm:p-3.5 bg-emerald-50/50 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5 sm:mt-0" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-bold text-emerald-950">Data Extracted Successfully</span>
                  {extractedData.is_simulated ? (
                    <span className="px-1.5 py-0.5 bg-amber-100 text-amber-900 border border-amber-300 rounded text-[11px] font-bold shrink-0">
                      Demo Mode (Key Missing)
                    </span>
                  ) : (
                    <span className="px-1.5 py-0.5 bg-emerald-600 text-white rounded text-[11px] font-bold inline-flex items-center gap-1 shrink-0">
                      <Sparkles className="w-2.5 h-2.5" />
                      <span>Live Gemini Vision AI</span>
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-emerald-800/80 truncate mt-0.5">
                  Bill #{extractedData.supplier_invoice_no} · {extractedData.items?.length || 0} items identified
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleApply}
              disabled={applied}
              className={`w-full sm:w-auto px-3.5 py-2 sm:py-1.5 rounded-xl font-bold text-xs inline-flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer shrink-0 ${
                applied
                  ? 'bg-emerald-600 text-white opacity-90 cursor-default'
                  : 'bg-primary hover:bg-accent text-white active:scale-95'
              }`}
            >
              {applied ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Applied to PO</span>
                </>
              ) : (
                <>
                  <Zap className="w-3.5 h-3.5 fill-current" />
                  <span>Auto-Fill PO Form</span>
                </>
              )}
            </button>
          </div>

          {/* Demo Mode Notice Banner if simulated */}
          {extractedData.is_simulated && (
            <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-950 text-[11px] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <span className="font-bold">⚠️ Real bill ka data extract kyu nahi hua?</span>
                <p className="text-[11px] text-amber-900/80 mt-0.5">
                  Server par abhi Gemini Vision Key connect nahi hai, isliye simulated data dikh raha hai.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowKeyModal(true)}
                className="px-2.5 py-1 rounded-md bg-amber-800 text-white font-bold text-[11px] hover:bg-amber-900 w-fit shrink-0 cursor-pointer"
              >
                Connect Free Key Now
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-emerald-500/20 text-[11px]">
            <div className="p-2 rounded-lg bg-white/80 border border-emerald-500/15">
              <span className="block text-[11px] text-muted font-bold uppercase">Vendor / Mill</span>
              <span className="font-bold text-text truncate block" title={extractedData.supplier_name}>
                {extractedData.supplier_name}
              </span>
            </div>
            <div className="p-2 rounded-lg bg-white/80 border border-emerald-500/15">
              <span className="block text-[11px] text-muted font-bold uppercase">Invoice No</span>
              <span className="font-bold text-text truncate block">
                {extractedData.supplier_invoice_no}
              </span>
            </div>
            <div className="p-2 rounded-lg bg-white/80 border border-emerald-500/15">
              <span className="block text-[11px] text-muted font-bold uppercase">Taxable / Items</span>
              <span className="font-bold text-text block">
                ₹{Number(extractedData.subtotal || 0).toLocaleString('en-IN')} ({extractedData.items?.length} items)
              </span>
            </div>
            <div className="p-2 rounded-lg bg-white/80 border border-emerald-500/15">
              <span className="block text-[11px] text-muted font-bold uppercase">GST Amount</span>
              <span className="font-bold text-emerald-700 block">
                ₹{Number(extractedData.gst_amount || 0).toLocaleString('en-IN')}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
