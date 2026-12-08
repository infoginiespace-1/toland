'use client';

import React, { useState, useRef } from 'react';
import {
  Sparkles,
  UploadCloud,
  FileText,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RefreshCw,
  Zap,
  Camera,
  Image as ImageIcon,
} from 'lucide-react';

export type ErpOcrDocumentType =
  | 'expense_voucher'
  | 'bilty'
  | 'vendor_invoice'
  | 'marketplace_settlement'
  | 'marketplace_label'
  | 'bank_receipt_voucher'
  | 'payment_receipt'
  | 'b2b_order_slip'
  | 'supplier_bill_or_payment'
  | 'credit_debit_note'
  | 'accounting_voucher'
  | 'karigar_tally_sheet'
  | 'stock_register_matrix'
  | 'fabric_packing_list'
  | 'job_work_bill'
  | 'field_tada_bill'
  | 'upi_payment_proof';

export interface ErpOcrScannerProps {
  documentType: ErpOcrDocumentType;
  title?: string;
  description?: string;
  onExtracted: (data: any) => void;
  autoApply?: boolean;
  compact?: boolean;
  autoAttachProof?: boolean;
  proofModule?: string;
}

async function compressImageForOcr(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.size <= 450 * 1024) {
    return file;
  }
  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const maxDim = 1400;
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (!blob) {
              resolve(file);
              return;
            }
            const cleanName = file.name.replace(/\.[^/.]+$/, '') + '.jpg';
            resolve(new File([blob], cleanName, { type: 'image/jpeg' }));
          },
          'image/jpeg',
          0.82
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

export function ErpOcrScanner({
  documentType,
  title = 'AI Document & Bill OCR Scanner',
  description = 'Upload bill, receipt or gate pass PDF/Photo — auto-fills details via AI Vision.',
  onExtracted,
  autoApply = true,
  compact = false,
  autoAttachProof = true,
  proofModule,
}: ErpOcrScannerProps) {
  const [file, setFile] = useState<File | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanStep, setScanStep] = useState<string>('');
  const [extractedData, setExtractedData] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
      setScanStep('Optimizing image/PDF & preparing AI vision payload...');
      const uploadFile = await compressImageForOcr(uploadedFile);

      const formData = new FormData();
      formData.append('file', uploadFile);
      formData.append('document_type', documentType);

      setScanStep('Calling Google Gemini AI Vision (Extracting Text & Numbers)...');

      const proofPromise = autoAttachProof
        ? (async () => {
            try {
              const pfd = new FormData();
              pfd.append('file', uploadedFile);
              pfd.append('module', proofModule || documentType);
              const pres = await fetch('/api/admin/erp/proof-docs', {
                method: 'POST',
                body: pfd,
              });
              if (!pres.ok) return null;
              const pdata = await pres.json();
              return {
                path: pdata.path,
                fileName: pdata.fileName,
                contentType: pdata.contentType,
                viewerUrl: pdata.viewerUrl,
              };
            } catch {
              return null;
            }
          })()
        : Promise.resolve(null);

      const [res, proofDoc] = await Promise.all([
        fetch('/api/admin/erp/ocr/extract', {
          method: 'POST',
          body: formData,
        }),
        proofPromise,
      ]);

      const resData = await res.json();
      if (!res.ok) {
        throw new Error(resData.error || 'Failed to extract text from document');
      }

      setScanStep('Normalizing fields & dates...');
      await new Promise((r) => setTimeout(r, 150));

      const data = proofDoc ? { ...resData.data, _proofDoc: proofDoc } : resData.data;
      setExtractedData(data);

      if (autoApply) {
        onExtracted(data);
        setApplied(true);
      }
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
    <div
      className={`rounded-2xl border border-[#CFE0D5] bg-gradient-to-br from-[#F0F7F2]/70 via-white to-gray-50/30 shadow-sm ${
        compact ? 'p-3 space-y-2' : 'p-4 space-y-3'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#14532D] text-white flex items-center justify-center shadow-sm shrink-0 mt-0.5 sm:mt-0">
            <Sparkles className="w-4 h-4 animate-pulse" />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs font-black text-gray-900 flex items-center gap-1.5 flex-wrap">
              <span>{title}</span>
              <span className="px-1.5 py-0.5 rounded-full bg-[#F0F7F2] border border-[#CFE0D5] text-[#14532D] text-[11px] font-extrabold uppercase tracking-wider shrink-0">
                PDF &amp; Photo Supported
              </span>
            </h4>
            <p className="text-[11px] text-gray-500 truncate">{description}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-300 shrink-0">
            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            <span>AI Vision Key Active</span>
          </span>

          {extractedData && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-gray-500 hover:text-gray-900 transition-colors shrink-0"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Scan Another</span>
            </button>
          )}
        </div>
      </div>

      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept="image/png,image/jpeg,image/webp,image/jpg,application/pdf"
        className="hidden"
      />

      {/* Upload Dropzone */}
      {!file && !scanning && !extractedData && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed border-[#14532D]/30 hover:border-[#14532D] rounded-xl text-center cursor-pointer transition-all bg-white hover:bg-[#F0F7F2]/50 flex flex-col items-center justify-center group ${
            compact ? 'p-3 gap-1.5' : 'p-5 gap-2'
          }`}
        >
          <div className="w-10 h-10 rounded-2xl bg-[#F0F7F2] text-[#14532D] flex items-center justify-center group-hover:scale-110 transition-transform shadow-inner">
            <UploadCloud className="w-5 h-5" />
          </div>
          <div className="space-y-0.5">
            <p className="text-xs font-bold text-gray-800 group-hover:text-[#14532D] transition-colors">
              Drop Invoice / Voucher / Bilty <span className="underline">PDF or Photo</span> here, or Browse
            </p>
            <p className="text-[11px] text-gray-400">
              Supports PDF documents, camera photos &amp; screenshots (PDF, JPG, PNG up to 10MB)
            </p>
          </div>
        </div>
      )}

      {/* Scanning In Progress */}
      {scanning && (
        <div className="border border-[#CFE0D5] rounded-xl p-5 bg-white text-center space-y-3">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-[#F0F7F2] text-[#14532D] animate-spin">
            <Loader2 className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-bold text-gray-900">Scanning Document with AI Vision</p>
            <p className="text-[11px] text-[#14532D] font-medium animate-pulse">{scanStep}</p>
          </div>
        </div>
      )}

      {/* Error State */}
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center justify-between gap-2">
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
                  <span
                    className={`px-2 py-0.5 text-white rounded text-[11px] font-bold inline-flex items-center gap-1 shrink-0 whitespace-nowrap ${
                      extractedData.is_simulated ? 'bg-amber-600' : 'bg-[#14532D]'
                    }`}
                  >
                    <Sparkles className="w-2.5 h-2.5" />
                    <span>{extractedData.is_simulated ? 'Fallback Mode' : 'Gemini Vision Active'}</span>
                  </span>
                </div>
                <p className="text-[11px] text-emerald-800/80 truncate mt-0.5">
                  {extractedData.title || extractedData.supplier_name || extractedData.transporter_name || 'Document Read'} ·{' '}
                  Ref #{extractedData.bill_no || extractedData.bilty_no || extractedData.supplier_invoice_no || 'N/A'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleApply}
              disabled={applied}
              className={`w-full sm:w-auto px-3.5 py-2 sm:py-1.5 rounded-xl font-bold text-xs inline-flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                applied
                  ? 'bg-emerald-600 text-white opacity-90 cursor-default'
                  : 'bg-[#14532D] hover:bg-[#0F3F22] text-white active:scale-95'
              }`}
            >
              {applied ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Applied to Form</span>
                </>
              ) : (
                <>
                  <Zap className="w-3.5 h-3.5 fill-current" />
                  <span>Auto-Fill Form</span>
                </>
              )}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-emerald-500/20 text-[11px]">
            <div className="p-2 rounded-lg bg-white/80 border border-emerald-500/15 min-w-0">
              <span className="block text-[11px] text-gray-400 font-bold uppercase truncate">Vendor / Payee</span>
              <span className="font-bold text-gray-900 truncate block">
                {extractedData.vendor || extractedData.supplier_name || extractedData.transporter_name || 'N/A'}
              </span>
            </div>
            <div className="p-2 rounded-lg bg-white/80 border border-emerald-500/15 min-w-0">
              <span className="block text-[11px] text-gray-400 font-bold uppercase truncate">Bill / LR #</span>
              <span className="font-bold text-gray-900 truncate block font-mono text-[11px]" title={extractedData.bill_no || extractedData.bilty_no || extractedData.supplier_invoice_no}>
                {extractedData.bill_no || extractedData.bilty_no || extractedData.supplier_invoice_no || 'N/A'}
              </span>
            </div>
            <div className="p-2 rounded-lg bg-white/80 border border-emerald-500/15 min-w-0">
              <span className="block text-[11px] text-gray-400 font-bold uppercase truncate">Amount (₹)</span>
              <span className="font-bold text-emerald-700 block truncate">
                ₹{Number(extractedData.amount || extractedData.freight_amount || extractedData.total_amount || 0).toLocaleString('en-IN')}
              </span>
            </div>
            <div className="p-2 rounded-lg bg-white/80 border border-emerald-500/15 min-w-0">
              <span className="block text-[11px] text-gray-400 font-bold uppercase truncate">Date</span>
              <span className="font-bold text-gray-900 block truncate">
                {extractedData.date || extractedData.booking_date || extractedData.invoice_date || 'N/A'}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
