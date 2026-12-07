'use client';

import React, { useState } from 'react';
import { Paperclip, Upload, X, Eye, FileText, Loader2, ExternalLink } from 'lucide-react';

export interface ProofDocRef {
  path: string;
  fileName: string;
  contentType: string;
  viewerUrl: string;
}

interface ProofPreviewModalProps {
  proof: { url: string; name: string; contentType?: string } | null;
  onClose: () => void;
}

export function ProofPreviewModal({ proof, onClose }: ProofPreviewModalProps) {
  if (!proof) return null;
  const isPdf =
    proof.contentType?.includes('pdf') || proof.name.toLowerCase().endsWith('.pdf');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-[#CFE0D5]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 bg-[#F0F7F2]">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-[#14532D] shrink-0" />
            <span className="text-xs font-bold text-gray-900 truncate">{proof.name}</span>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={proof.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#14532D] text-white text-[11px] font-semibold hover:bg-[#0F3E22]"
            >
              <ExternalLink className="w-3 h-3" />
              Open / Download
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg text-gray-500 hover:bg-gray-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-auto bg-gray-100 p-4 flex items-center justify-center min-h-[340px]">
          {isPdf ? (
            <iframe
              src={proof.url}
              title={proof.name}
              className="w-full h-[70vh] rounded-lg border border-gray-300 bg-white"
            />
          ) : (
            <img
              src={proof.url}
              alt={proof.name}
              className="max-w-full max-h-[72vh] rounded-lg shadow object-contain"
            />
          )}
        </div>
      </div>
    </div>
  );
}

interface ProofDocBadgeProps {
  path?: string | null;
  name?: string | null;
  contentType?: string | null;
}

export function ProofDocBadge({ path, name, contentType }: ProofDocBadgeProps) {
  const [open, setOpen] = useState(false);
  if (!path) return null;

  const url = `/api/admin/erp/proof-docs?path=${encodeURIComponent(path)}`;
  const displayName = name || path.split('/').pop() || 'Proof Document';

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition cursor-pointer"
        title={`View reference proof: ${displayName}`}
      >
        <Paperclip className="w-3 h-3" />
        View Proof
      </button>
      {open && (
        <ProofPreviewModal
          proof={{ url, name: displayName, contentType: contentType || undefined }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

interface ProofUploadFieldProps {
  module: string;
  value: ProofDocRef | null;
  onChange: (val: ProofDocRef | null) => void;
  label?: string;
}

export function ProofUploadField({
  module,
  value,
  onChange,
  label = 'Reference Proof Doc (Photo / PDF)',
}: ProofUploadFieldProps) {
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErr(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('module', module);
      const res = await fetch('/api/admin/erp/proof-docs', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to upload proof');
      onChange({
        path: data.path,
        fileName: data.fileName,
        contentType: data.contentType,
        viewerUrl: data.viewerUrl,
      });
    } catch (e: any) {
      setErr(e?.message || 'Upload error');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-semibold text-gray-700">{label}</label>
      {value ? (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Paperclip className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <span className="truncate font-medium text-emerald-900">{value.fileName}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="p-1 rounded hover:bg-emerald-200/60 text-emerald-800"
              title="Preview Proof"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChange(null)}
              className="p-1 rounded hover:bg-rose-100 text-rose-600"
              title="Remove Proof"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ) : (
        <label className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-dashed border-[#CFE0D5] bg-[#F0F7F2]/40 hover:bg-[#F0F7F2] text-xs font-medium text-gray-700 cursor-pointer transition">
          {uploading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#14532D]" />
              <span>Uploading proof document...</span>
            </>
          ) : (
            <>
              <Upload className="w-3.5 h-3.5 text-[#14532D]" />
              <span>Attach Bill / Slip / Challan (Image or PDF)</span>
            </>
          )}
          <input
            type="file"
            accept="image/*,.pdf"
            className="hidden"
            disabled={uploading}
            onChange={handleFileChange}
          />
        </label>
      )}
      {err && <p className="text-[11px] text-rose-600">{err}</p>}
      {previewOpen && value && (
        <ProofPreviewModal
          proof={{ url: value.viewerUrl, name: value.fileName, contentType: value.contentType }}
          onClose={() => setPreviewOpen(false)}
        />
      )}
    </div>
  );
}
