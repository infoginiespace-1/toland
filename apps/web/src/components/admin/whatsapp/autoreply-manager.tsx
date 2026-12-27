'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bot,
  Plus,
  Edit,
  Trash2,
  CheckCircle2,
  XCircle,
  Search,
  FileSpreadsheet,
  AlertTriangle,
  Loader2,
  Sparkles,
  Info,
} from 'lucide-react';
import { ModuleExportBar } from '@/components/admin/module-export-bar';
import { ModalDialog } from '@/components/ui/modal-dialog';
import { askAppConfirm, showAppToast } from '@/components/ui/toast-confirm-provider';
import { sortByPriorityAndLatest, PRODUCT_ACTIVE_PRIORITY } from '@/lib/admin-sort';

interface AutoReplyRule {
  id: string;
  keyword: string;
  match_type: 'exact' | 'contains' | 'regex';
  reply_template_key?: string | null;
  is_active: boolean;
  created_at: string;
}

interface TemplateOption {
  key: string;
  name: string;
  body?: string;
}

interface AutoReplyManagerProps {
  rules: AutoReplyRule[];
  templates: TemplateOption[];
}

export function AutoReplyManager({ rules, templates }: AutoReplyManagerProps) {
  const router = useRouter();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<AutoReplyRule | null>(null);
  const [keyword, setKeyword] = useState('');
  const [matchType, setMatchType] = useState<'exact' | 'contains' | 'regex'>('exact');
  const [templateKey, setTemplateKey] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [loading, setLoading] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [testInput, setTestInput] = useState('');
  const [testResult, setTestResult] = useState<{
    matched: boolean;
    rule?: AutoReplyRule;
    previewBody?: string;
  } | null>(null);

  const runBotSimulator = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = testInput.trim();
    if (!raw) return;
    const norm = raw.toLowerCase();

    for (const rule of rules) {
      if (!rule.is_active) continue;
      const kw = (rule.keyword || '').trim();
      if (!kw) continue;

      // Support comma-separated multi-keywords (e.g."HI , HELLO , HYE , GOOD MORNING")
      const tokens = kw
        .split(',')
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean);

      let matched = false;
      if (rule.match_type === 'exact') {
        matched = tokens.some((token) => norm === token);
      } else if (rule.match_type === 'regex') {
        try {
          matched = tokens.some((token) => new RegExp(token, 'i').test(raw));
        } catch {
          matched = false;
        }
      } else {
        matched = tokens.some((token) => norm.includes(token));
      }

      if (matched) {
        const tpl = templates.find((t) => t.key === rule.reply_template_key);
        const fallback =
          `Namaste Valued Customer! Welcome to *TOLAND Denim Pvt. Ltd.* (Nalanda, Bihar).\n` +
          `• Shop Denim: https://toland-web.vercel.app/products\n` +
          `• Track Order: https://toland-web.vercel.app/track-order\n` +
          `• Bulk Wholesale: https://toland-web.vercel.app/b2b`;
        setTestResult({
          matched: true,
          rule,
          previewBody: tpl?.body || fallback,
        });
        return;
      }
    }

    setTestResult({ matched: false });
  };

  const openCreateModal = () => {
    setEditingRule(null);
    setKeyword('');
    setMatchType('exact');
    setTemplateKey(templates[0]?.key || '');
    setIsActive(true);
    setError(null);
    setModalOpen(true);
  };

  const openEditModal = (rule: AutoReplyRule) => {
    setEditingRule(rule);
    setKeyword(rule.keyword);
    setMatchType(rule.match_type);
    setTemplateKey(rule.reply_template_key || '');
    setIsActive(rule.is_active);
    setError(null);
    setModalOpen(true);
  };

  const handleSaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyword.trim()) {
      setError('Keyword trigger is required');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const isEdit = Boolean(editingRule);
      const res = await fetch('/api/admin/whatsapp/auto-replies', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          isEdit
            ? {
                id: editingRule!.id,
                keyword,
                match_type: matchType,
                reply_template_key: templateKey || null,
                is_active: isActive,
              }
            : {
                keyword,
                match_type: matchType,
                reply_template_key: templateKey || null,
                is_active: isActive,
              }
        ),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save rule');

      setModalOpen(false);
      showAppToast(isEdit ? 'Auto-reply rule updated.' : 'Auto-reply rule created.', 'success');
      router.refresh();
    } catch (err: any) {
      setError(err?.message || 'Error saving rule');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleActive = async (rule: AutoReplyRule) => {
    try {
      setTogglingId(rule.id);
      const res = await fetch('/api/admin/whatsapp/auto-replies', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: rule.id, is_active: !rule.is_active }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update rule');
      router.refresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Error toggling rule', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!(await askAppConfirm({ title: 'Confirm Delete', message: 'Are you sure you want to delete this auto-reply rule?', confirmLabel: 'Delete', danger: true }))) return;

    try {
      setDeletingId(id);
      const res = await fetch(`/api/admin/whatsapp/auto-replies?id=${id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete rule');
      router.refresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Error deleting rule', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const filteredRules = sortByPriorityAndLatest(
    rules.filter((r) => {
      if (search) {
        const q = search.toLowerCase();
        const matchKey = r.keyword.toLowerCase().includes(q);
        const matchTpl = r.reply_template_key?.toLowerCase().includes(q);
        if (!matchKey && !matchTpl) return false;
      }
      return true;
    }),
    {
      getStatus: (r) => String(Boolean(r.is_active)),
      priorityMap: PRODUCT_ACTIVE_PRIORITY,
    }
  );

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold text-[#14532D]">WhatsApp Auto-Reply Bot Rules</h1>
          <p className="text-sm text-gray-600 mt-1">
            Instant 24/7 conversational bot responses for catalogs, rate inquiries, swatch samples, and order tracking.
          </p>
        </div>
        <div className="flex flex-wrap md:flex-nowrap items-center gap-2.5 shrink-0">
          <ModuleExportBar
            moduleTitle="WhatsApp Auto-Reply Rules"
            filePrefix="TOLAND-WA-Bot-Rules"
            columns={[
              { header: 'Keyword', key: 'keyword' },
              { header: 'Match Type', key: 'match_type' },
              { header: 'Template Key', key: 'reply_template_key' },
              { header: 'Active', accessor: (r) => (r.is_active ? 'Yes' : 'No') },
            ]}
            rows={filteredRules}
            summaryPairs={[{ label: 'Rules', value: filteredRules.length }]}
          />
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#14532D] text-white rounded-lg hover:bg-[#14532D]/90 text-sm font-medium transition shadow-sm w-fit"
          >
            <Plus className="w-4 h-4" />
            Add Bot Rule
          </button>
        </div>
      </div>

      {/* Live Auto-Reply Simulator */}
      <div className="bg-white rounded-xl border border-[#CFE0D5] p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-[#14532D] uppercase tracking-wider">
            <Sparkles className="w-4 h-4 text-emerald-600" />
            <span>Bot Trigger Simulator (Test Exact / Contains / Regex)</span>
          </div>
        </div>
        <form onSubmit={runBotSimulator} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={testInput}
            onChange={(e) => setTestInput(e.target.value)}
            placeholder="Type sample customer message (e.g. 'Hi, send denim price catalog' or 'TRACK')"
            className="flex-1 px-3 py-2 text-xs rounded-lg border border-[#CFE0D5] bg-[#F0F7F2]/40 focus:outline-none focus:ring-1 focus:ring-[#14532D]"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold hover:bg-[#14532D]/90 transition cursor-pointer shrink-0"
          >
            Test Match
          </button>
        </form>

        {testResult && (
          <div
            className={`p-3 rounded-lg border text-xs ${
              testResult.matched
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-[#F0F7F2] border-[#CFE0D5] text-slate-800'
            }`}
          >
            {testResult.matched && testResult.rule ? (
              <div className="space-y-1.5">
                <div className="font-bold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>
                    Matched Rule: &quot;{testResult.rule.keyword}&quot; ({testResult.rule.match_type.toUpperCase()})
                  </span>
                </div>
                <pre className="text-[11px] font-mono bg-white/80 p-2 rounded border border-emerald-200/70 whitespace-pre-wrap text-slate-700">
                  {testResult.previewBody}
                </pre>
              </div>
            ) : (
              <div className="space-y-1">
                <div className="font-semibold flex items-center gap-2 text-[#14532D]">
                  <Sparkles className="w-4 h-4 text-[#14532D] shrink-0" />
                  <span>No exact keyword rule matched this message.</span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pl-6">
                  <strong>Live WhatsApp Behavior:</strong> Live chat me yeh message drop nahi hoga — yeh automatic <strong>Gemini AI Natural Assistant</strong> ko trigger karega jo customer ka live order context aur product details dekh kar reply bhejega.
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Rules Table */}
      <div className="bg-white rounded-xl border border-[#CFE0D5] shadow-sm overflow-hidden">
        <div className="p-4 border-b border-[#CFE0D5] flex items-center justify-between gap-4">
          <div className="relative w-full max-w-sm">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search keyword trigger..."
              className="w-full pl-9 pr-3.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-[#F0F7F2]/40 focus:outline-none focus:ring-1 focus:ring-[#14532D]"
            />
          </div>
          <span className="text-xs font-semibold text-gray-500">
            {filteredRules.length} Active Bot Triggers
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F0F7F2]/60 text-gray-600 font-semibold border-b border-[#CFE0D5]">
              <tr>
                <th className="py-3 px-4">Keyword Trigger</th>
                <th className="py-3 px-4">Matching Logic</th>
                <th className="py-3 px-4">Automated Response Template</th>
                <th className="py-3 px-4">Bot Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredRules.map((rule) => {
                const matchColors: Record<string, string> = {
                  exact: 'bg-emerald-100 text-emerald-800',
                  contains: 'bg-[#F0F7F2] text-[#14532D] border border-[#CFE0D5]',
                  regex: 'bg-slate-100 text-slate-700 border border-slate-200',
                };

                return (
                  <tr key={rule.id} className="hover:bg-gray-50/70 transition">
                    <td className="py-3.5 px-4 font-mono font-bold text-gray-900 text-xs">
                      &quot;{rule.keyword}&quot;
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-full uppercase ${
                          matchColors[rule.match_type] || 'bg-gray-100 text-gray-700'
                        }`}
                      >
                        {rule.match_type}
                      </span>
                    </td>

                    <td className="py-3.5 px-4">
                      {rule.reply_template_key ? (
                        <span className="inline-flex items-center gap-1 font-mono text-[#14532D] text-xs font-bold">
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                          #{rule.reply_template_key}
                        </span>
                      ) : (
                        <span className="text-gray-400 italic">Default greeting</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <button
                        onClick={() => handleToggleActive(rule)}
                        disabled={togglingId === rule.id}
                        className={`inline-flex items-center gap-1 text-[11px] font-semibold transition ${
                          rule.is_active ? 'text-emerald-700 hover:text-emerald-800' : 'text-gray-400 hover:text-gray-600'
                        }`}
                      >
                        {togglingId === rule.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : rule.is_active ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5" />
                        )}
                        {rule.is_active ? 'Active' : 'Disabled'}
                      </button>
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(rule)}
                          className="p-1.5 text-gray-500 hover:text-[#14532D] transition rounded-lg hover:bg-[#F0F7F2] cursor-pointer"
                          title="Edit Rule"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(rule.id)}
                          disabled={deletingId === rule.id}
                          className="p-1.5 text-gray-400 hover:text-rose-600 transition rounded-lg hover:bg-gray-50 cursor-pointer"
                          title="Delete Rule"
                        >
                          {deletingId === rule.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* CREATE / EDIT RULE MODAL */}
      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          <span className="inline-flex items-center gap-2">
            <Bot className="w-4 h-4 text-[#14532D]" />
            <span>{editingRule ? 'Edit Auto-Reply Bot Rule' : 'Add Auto-Reply Bot Rule'}</span>
          </span>
        }
        subtitle="Keyword triggers respond automatically 24/7 before falling back to Gemini AI"
        maxWidthClass="max-w-md"
      >
        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSaveSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Trigger Keyword / Phrase *
            </label>
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="e.g. CATALOG, PRICE, SAMPLE, TRACK"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#CFE0D5] focus:outline-none focus:ring-1 focus:ring-[#14532D] font-mono"
              required
            />
            <p className="text-[11px] text-gray-500 mt-1 flex items-start gap-1">
              <Info className="w-3.5 h-3.5 text-[#14532D] shrink-0 mt-0.5" />
              <span>
                <strong>Tip:</strong> Multiple words comma se separate karke likh sakte hain (e.g. <code className="bg-slate-100 px-1 py-0.5 rounded text-slate-800">hi, hello, hye, good morning</code>)
              </span>
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Match Type</label>
            <select
              value={matchType}
              onChange={(e) => setMatchType(e.target.value as any)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#CFE0D5] focus:outline-none focus:ring-1 focus:ring-[#14532D]"
            >
              <option value="exact">Exact Match (Message equals keyword)</option>
              <option value="contains">Contains (Keyword appears anywhere in message)</option>
              <option value="regex">Regular Expression</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Response Template</label>
            <select
              value={templateKey}
              onChange={(e) => setTemplateKey(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#CFE0D5] focus:outline-none focus:ring-1 focus:ring-[#14532D]"
            >
              <option value="">Default Friendly Greeting</option>
              {templates.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.name} (#{t.key})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              id="activeRule"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-[#CFE0D5] text-[#14532D] focus:ring-[#14532D]"
            />
            <label htmlFor="activeRule" className="text-xs text-gray-700 font-medium cursor-pointer">
              Rule is active and will respond automatically
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#CFE0D5]">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-gray-700 hover:bg-gray-100 rounded-lg transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#14532D] text-white rounded-lg hover:bg-[#14532D]/90 text-xs font-medium transition disabled:opacity-50 cursor-pointer"
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {editingRule ? 'Update Bot Rule' : 'Save Bot Rule'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
