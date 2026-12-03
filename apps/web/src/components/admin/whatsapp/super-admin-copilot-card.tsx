'use client';

import React, { useState } from 'react';
import { Bot, Send, Loader2, ShieldCheck, Sparkles } from 'lucide-react';
import { SOLE_SUPER_ADMIN_PHONE } from '@/lib/rbac';

const QUICK_PROMPTS = [
  'Aaj ke orders, revenue aur cash/bank balance batao',
  'Total finished stock kitna hai aur low stock SKUs kaunse hain?',
  'Aaj kitne employees present hain aur field sales visits kitni hui?',
  'Production batches aur pending vasooli ka status batao',
];

export function SuperAdminCopilotCard() {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [reply, setReply] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runTest = async (promptText?: string) => {
    const msg = (promptText ?? query).trim();
    if (!msg) return;
    if (promptText) setQuery(promptText);
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/whatsapp/super-admin-copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to query copilot');
      setReply(data.reply || '');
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
                Owner Only ({SOLE_SUPER_ADMIN_PHONE})
              </span>
            </div>
            <p className="text-xs text-gray-600 mt-1">
              Apne Super Admin WhatsApp (<strong>{SOLE_SUPER_ADMIN_PHONE}</strong>) se connected Bridge number (<strong>+916206046861</strong>) par koi bhi sawal bhejein — sirf <strong>8797186001</strong> ko hi poore app ka live realtime business data reply mein milega.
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
    </div>
  );
}
