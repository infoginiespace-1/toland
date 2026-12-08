'use client';

import React, { useState } from 'react';
import { Bot, Send, Loader2, ShieldCheck, Sparkles, Download, FileSpreadsheet, FileText, Image as ImageIcon } from 'lucide-react';
import { COPILOT_AUTHORIZED_LAST10 } from '@/lib/rbac';

const QUICK_PROMPTS = [
  'Aaj ke orders, revenue aur cash/bank balance batao',
  'Total finished stock ka Excel bhejo',
  'Aaj ke orders aur revenue ka PDF report bhejo',
  'Stock summary image bhejo',
];

interface CopilotMediaDoc {
  fileName: string;
  mimetype: string;
  base64: string;
  caption?: string;
  format?: string;
}

interface CopilotMediaImage {
  url: string;
  caption?: string;
}

export function SuperAdminCopilotCard() {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [reply, setReply] = useState<string | null>(null);
  const [docs, setDocs] = useState<CopilotMediaDoc[]>([]);
  const [mediaImages, setMediaImages] = useState<CopilotMediaImage[]>([]);
  const [error, setError] = useState<string | null>(null);

  const downloadDoc = (doc: CopilotMediaDoc) => {
    const byteChars = atob(doc.base64);
    const byteNums = new Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) {
      byteNums[i] = byteChars.charCodeAt(i);
    }
    const blob = new Blob([new Uint8Array(byteNums)], { type: doc.mimetype });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = doc.fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const runTest = async (promptText?: string) => {
    const msg = (promptText ?? query).trim();
    if (!msg) return;
    if (promptText) setQuery(promptText);
    setLoading(true);
    setError(null);
    setDocs([]);
    setMediaImages([]);
    try {
      const res = await fetch('/api/admin/whatsapp/super-admin-copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to query copilot');
      setReply(data.reply || '');
      if (Array.isArray(data.media_documents)) {
        setDocs(data.media_documents);
      }
      if (Array.isArray(data.media_images)) {
        setMediaImages(data.media_images);
      }
    } catch (err: any) {
      setError(err?.message || 'Error querying Super Admin Copilot');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-[#CFE0D5] p-5 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#14532D] text-white flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-black text-gray-900">
                WhatsApp Super Admin AI Copilot (Live Query)
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                <ShieldCheck className="w-3 h-3" />
                Authorized: {COPILOT_AUTHORIZED_LAST10.map((p) => `+91${p}`).join(', ')}
              </span>
            </div>
            <p className="text-xs text-gray-600 mt-1">
              Authorized WhatsApp numbers (<strong>{COPILOT_AUTHORIZED_LAST10.join(', ')}</strong>) se connected Bridge (<strong>+916206046861</strong>) par koi bhi sawal, PDF, Excel, ya Image report mangwa sakte hain.
            </p>
          </div>
        </div>
      </div>

      {/* Quick Test Prompts */}
      <div className="flex flex-wrap gap-2">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={loading}
            onClick={() => runTest(q)}
            className="text-[11px] font-semibold px-3 py-1.5 rounded-xl bg-[#F0F7F2] hover:bg-[#E1EFE6] text-[#14532D] border border-[#CFE0D5] transition text-left"
          >
            <Sparkles className="w-3 h-3 inline mr-1" />
            {q}
          </button>
        ))}
      </div>

      {/* Input Bar */}
      <div className="flex gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              runTest();
            }
          }}
          placeholder="Ask anything about live orders, Lot stock, attendance, cash balance..."
          className="flex-1 px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs font-medium focus:outline-none focus:border-[#14532D]"
        />
        <button
          type="button"
          disabled={loading || !query.trim()}
          onClick={() => runTest()}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#14532D] hover:bg-[#0F3E22] text-white text-xs font-bold disabled:opacity-50 transition shrink-0"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          Test Copilot
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}

      {reply && (
        <div className="p-4 rounded-xl bg-[#F0F7F2]/70 border border-[#CFE0D5] text-xs text-gray-900 whitespace-pre-wrap font-sans leading-relaxed">
          {reply}
        </div>
      )}

      {mediaImages.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {mediaImages.map((img, idx) => (
            <div key={`${img.url}-${idx}`} className="rounded-xl overflow-hidden border border-[#CFE0D5] bg-white p-2 space-y-1.5">
              <img src={img.url} alt={img.caption || `Product ${idx + 1}`} className="w-full h-40 object-cover rounded-lg" />
              {img.caption && <p className="text-[11px] text-gray-600 line-clamp-2">{img.caption}</p>}
            </div>
          ))}
        </div>
      )}

      {docs.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {docs.map((doc) => (
              <button
                key={doc.fileName}
                type="button"
                onClick={() => downloadDoc(doc)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-bold transition shadow-sm"
              >
                {doc.format === 'xlsx' ? (
                  <FileSpreadsheet className="w-4 h-4 text-emerald-300" />
                ) : doc.format === 'pdf' ? (
                  <FileText className="w-4 h-4 text-rose-300" />
                ) : (
                  <ImageIcon className="w-4 h-4 text-sky-300" />
                )}
                <span>{doc.fileName}</span>
                <Download className="w-3.5 h-3.5 opacity-80" />
              </button>
            ))}
          </div>
          {docs
            .filter((d) => d.mimetype?.startsWith('image/'))
            .map((img) => (
              <div key={img.fileName} className="rounded-xl overflow-hidden border border-[#CFE0D5] bg-white">
                <img
                  src={`data:${img.mimetype};base64,${img.base64}`}
                  alt={img.fileName}
                  className="w-full max-w-2xl h-auto"
                />
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
