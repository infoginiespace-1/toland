'use client';

import React, { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Clock,
  Plus,
  X,
  Loader2,
  Sliders,
  Users,
} from 'lucide-react';
import { CompanyDirector } from '@/lib/rbac';
import {
  ApprovalRule,
  DirectorApprovalRequest,
} from '@/lib/director-approvals';
import { showAppToast } from '@/components/ui/toast-confirm-provider';

export function DirectorApprovalsHub({
  initialRequests,
  initialRules,
  directors,
  currentDirector,
  isSuperAdmin,
}: {
  initialRequests: DirectorApprovalRequest[];
  initialRules: ApprovalRule[];
  directors: CompanyDirector[];
  currentDirector: CompanyDirector | null;
  isSuperAdmin: boolean;
}) {
  const router = useRouter();
  const [requests, setRequests] = useState<DirectorApprovalRequest[]>(initialRequests);
  const [rules, setRules] = useState<ApprovalRule[]>(initialRules);
  const [tab, setTab] = useState<'pending' | 'approved' | 'rejected' | 'all' | 'rules'>('pending');
  const [createOpen, setCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [votingId, setVotingId] = useState<string | null>(null);
  const [superAdminVoteAs, setSuperAdminVoteAs] = useState<CompanyDirector['key']>(
    directors[0]?.key || 'shubhjeet'
  );
  const [commentMap, setCommentMap] = useState<Record<string, string>>({});

  // Create Request Form
  const [reqRuleKey, setReqRuleKey] = useState(initialRules[0]?.rule_key || 'purchase_order_high');
  const [reqTitle, setReqTitle] = useState('');
  const [reqDesc, setReqDesc] = useState('');
  const [reqAmount, setReqAmount] = useState('');
  const [reqRequiredCount, setReqRequiredCount] = useState<'1' | '2' | '3'>('2');

  const canVote = Boolean(currentDirector || isSuperAdmin);

  const counts = useMemo(
    () => ({
      pending: requests.filter((r) => r.status === 'pending').length,
      approved: requests.filter((r) => r.status === 'approved').length,
      rejected: requests.filter((r) => r.status === 'rejected').length,
      all: requests.length,
    }),
    [requests]
  );

  const filteredRequests = useMemo(() => {
    if (tab === 'all' || tab === 'rules') return requests;
    return requests.filter((r) => r.status === tab);
  }, [requests, tab]);

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqTitle.trim()) return;
    setSubmitting(true);
    try {
      const matchedRule = rules.find((r) => r.rule_key === reqRuleKey);
      const res = await fetch('/api/admin/approvals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rule_key: reqRuleKey,
          module: matchedRule?.module || 'General',
          title: reqTitle.trim(),
          description: reqDesc.trim() || null,
          amount: Number(reqAmount || 0),
          required_count: Number(reqRequiredCount),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to create approval request');
      setRequests((prev) => [json.request, ...prev]);
      setCreateOpen(false);
      setReqTitle('');
      setReqDesc('');
      setReqAmount('');
      showAppToast('Director Approval request sent!', 'success');
      router.refresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Error creating request', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVote = async (
    requestId: string,
    decision: 'approved' | 'rejected'
  ) => {
    setVotingId(requestId);
    try {
      const res = await fetch('/api/admin/approvals', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request_id: requestId,
          decision,
          comment: commentMap[requestId] || '',
          ...(!currentDirector && isSuperAdmin ? { director_key: superAdminVoteAs } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Vote failed');
      setRequests((prev) =>
        prev.map((r) => (r.id === requestId ? json.request : r))
      );
      showAppToast(
        decision === 'approved' ? 'Sehmati (Approval) recorded!' : 'Request rejected.',
        decision === 'approved' ? 'success' : 'error'
      );
      router.refresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Failed to record vote', 'error');
    } finally {
      setVotingId(null);
    }
  };

  const handleRuleUpdate = async (rule: ApprovalRule) => {
    try {
      const res = await fetch('/api/admin/approvals', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update_rule', ...rule }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to update rule');
      setRules((prev) =>
        prev.map((r) => (r.rule_key === rule.rule_key ? json.rule : r))
      );
      showAppToast(`Rule updated: ${rule.label}`, 'success');
    } catch (err: any) {
      showAppToast(err?.message || 'Rule update failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-[#CFE0D5] shadow-sm">
        <div className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-xl bg-[#14532D]/10 text-[#14532D] flex items-center justify-center">
            <ShieldCheck className="w-6 h-6" />
          </span>
          <div>
            <h1 className="text-xl font-black text-slate-900">
              Director Approvals &amp; Sehmati Hub
            </h1>
            <p className="text-xs text-gray-500">
              3-Director Governance Board: Shubhjeet Kumar • Abhay Sharma • Sonu Kumar
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!currentDirector && isSuperAdmin && (
            <div className="flex items-center gap-1.5 bg-[#F0F7F2] px-3 py-1.5 rounded-xl border border-[#CFE0D5] text-xs">
              <span className="text-muted font-bold">Vote as:</span>
              <select
                value={superAdminVoteAs}
                onChange={(e) => setSuperAdminVoteAs(e.target.value as any)}
                className="bg-transparent font-bold text-primary focus:outline-none"
              >
                {directors.map((d) => (
                  <option key={d.key} value={d.key}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary text-white text-xs font-black uppercase tracking-wider hover:bg-primary-hover shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Request Approval</span>
          </button>
        </div>
      </div>

      {/* 3 Directors Banner */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {directors.map((d) => {
          const isMe = currentDirector?.key === d.key;
          return (
            <div
              key={d.key}
              className={`p-4 rounded-2xl border flex items-center justify-between ${
                isMe
                  ? 'bg-[#F0F7F2] border-primary shadow-sm'
                  : 'bg-white border-[#CFE0D5]'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-full bg-primary/10 text-primary flex items-center justify-center font-black text-sm">
                  {d.name.charAt(0)}
                </span>
                <div>
                  <p className="text-sm font-black text-text flex items-center gap-1.5">
                    {d.name}
                    {isMe && (
                      <span className="px-1.5 py-0.5 rounded bg-primary text-white text-[10px] font-bold">
                        YOU
                      </span>
                    )}
                  </p>
                  <p className="text-3xs font-mono text-muted">{d.phone}</p>
                </div>
              </div>
              <span className="text-3xs font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                Director
              </span>
            </div>
          );
        })}
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-[#CFE0D5]">
          <span className="text-3xs font-bold uppercase text-muted block">Pending Sehmati</span>
          <p className="text-2xl font-black text-amber-600 mt-1">{counts.pending}</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#CFE0D5]">
          <span className="text-3xs font-bold uppercase text-muted block">Approved</span>
          <p className="text-2xl font-black text-emerald-700 mt-1">{counts.approved}</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#CFE0D5]">
          <span className="text-3xs font-bold uppercase text-muted block">Rejected</span>
          <p className="text-2xl font-black text-rose-600 mt-1">{counts.rejected}</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#CFE0D5]">
          <span className="text-3xs font-bold uppercase text-muted block">Active Rules</span>
          <p className="text-2xl font-black text-primary mt-1">
            {rules.filter((r) => r.is_active).length}
          </p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: 'pending', label: `Pending (${counts.pending})` },
          { key: 'approved', label: `Approved (${counts.approved})` },
          { key: 'rejected', label: `Rejected (${counts.rejected})` },
          { key: 'all', label: `All (${counts.all})` },
          { key: 'rules', label: `Approval Rules (${rules.length})` },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key as any)}
            className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              tab === t.key
                ? 'bg-primary text-white shadow-sm'
                : 'bg-white border border-[#CFE0D5] text-muted hover:text-text'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'rules' ? (
        <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-hidden">
          <div className="p-4 bg-[#F0F7F2] border-b border-[#CFE0D5] flex items-center gap-2">
            <Sliders className="w-4 h-4 text-primary" />
            <span className="text-xs font-black text-primary uppercase tracking-wider">
              Configure Thresholds &amp; Required Director Votes (1/3, 2/3, or 3/3)
            </span>
          </div>
          <div className="divide-y divide-[#CFE0D5]">
            {rules.map((rule) => (
              <div
                key={rule.rule_key}
                className="p-4 flex flex-wrap items-center justify-between gap-4 text-xs"
              >
                <div>
                  <p className="font-black text-text">{rule.label}</p>
                  <p className="text-3xs text-muted">Module: {rule.module}</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    <span className="text-3xs font-bold text-muted">Min ₹:</span>
                    <input
                      type="number"
                      min="0"
                      value={rule.threshold_amount}
                      onChange={(e) =>
                        setRules((prev) =>
                          prev.map((x) =>
                            x.rule_key === rule.rule_key
                              ? { ...x, threshold_amount: Number(e.target.value || 0) }
                              : x
                          )
                        )
                      }
                      disabled={!canVote}
                      className="w-24 px-2 py-1 rounded-lg border border-[#CFE0D5] font-mono text-xs"
                    />
                  </div>
                  <select
                    value={rule.required_count}
                    onChange={(e) =>
                      setRules((prev) =>
                        prev.map((x) =>
                          x.rule_key === rule.rule_key
                            ? { ...x, required_count: Number(e.target.value) as 1 | 2 | 3 }
                            : x
                        )
                      )
                    }
                    disabled={!canVote}
                    className="px-2.5 py-1 rounded-lg border border-[#CFE0D5] font-bold text-primary bg-[#F7FAF8]"
                  >
                    <option value={1}>1 of 3 Directors</option>
                    <option value={2}>2 of 3 Majority</option>
                    <option value={3}>3 of 3 Unanimous</option>
                  </select>
                  <label className="flex items-center gap-1.5 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rule.is_active}
                      onChange={(e) =>
                        setRules((prev) =>
                          prev.map((x) =>
                            x.rule_key === rule.rule_key
                              ? { ...x, is_active: e.target.checked }
                              : x
                          )
                        )
                      }
                      disabled={!canVote}
                      className="rounded text-primary"
                    />
                    <span>Active</span>
                  </label>
                  {canVote && (
                    <button
                      type="button"
                      onClick={() => handleRuleUpdate(rule)}
                      className="px-3 py-1 rounded-lg bg-primary text-white font-bold hover:bg-primary-hover cursor-pointer"
                    >
                      Save
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredRequests.length > 0 ? (
            filteredRequests.map((req) => {
              const approvedVotes = req.votes.filter((v) => v.decision === 'approved').length;
              return (
                <div
                  key={req.id}
                  className="bg-white rounded-2xl border border-[#CFE0D5] p-5 space-y-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-full bg-[#F0F7F2] text-primary text-3xs font-bold uppercase">
                          {req.module}
                        </span>
                        <span className="text-3xs font-mono text-muted">
                          Requires {req.required_count} of 3 Directors ({approvedVotes}/{req.required_count})
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-3xs font-black uppercase ${
                            req.status === 'approved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : req.status === 'rejected'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {req.status}
                        </span>
                      </div>
                      <h3 className="text-base font-black text-text">{req.title}</h3>
                      {req.description && (
                        <p className="text-xs text-muted">{req.description}</p>
                      )}
                      <p className="text-3xs text-muted">
                        Requested by <strong>{req.requested_by_name || 'Staff'}</strong> •{' '}
                        {new Date(req.created_at).toLocaleString('en-IN')}
                      </p>
                    </div>
                    {Number(req.amount || 0) > 0 && (
                      <div className="text-right">
                        <span className="text-3xs font-bold uppercase text-muted block">Amount</span>
                        <span className="text-xl font-black font-mono text-primary">
                          ₹{Number(req.amount).toLocaleString('en-IN')}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* 3 Directors Vote Tracker */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-[#CFE0D5]">
                    {directors.map((d) => {
                      const vote = req.votes.find((v) => v.director_key === d.key);
                      return (
                        <div
                          key={d.key}
                          className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
                            vote?.decision === 'approved'
                              ? 'bg-emerald-50 border-emerald-200'
                              : vote?.decision === 'rejected'
                              ? 'bg-rose-50 border-rose-200'
                              : 'bg-[#F7FAF8] border-[#CFE0D5]'
                          }`}
                        >
                          <div>
                            <p className="font-bold text-text">{d.name}</p>
                            {vote?.comment ? (
                              <p className="text-3xs text-muted italic truncate max-w-[160px]">
                                &ldquo;{vote.comment}&rdquo;
                              </p>
                            ) : (
                              <p className="text-3xs text-muted">
                                {vote
                                  ? new Date(vote.decided_at).toLocaleDateString('en-IN')
                                  : 'Awaiting decision'}
                              </p>
                            )}
                          </div>
                          {vote?.decision === 'approved' ? (
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                          ) : vote?.decision === 'rejected' ? (
                            <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                          ) : (
                            <Clock className="w-4 h-4 text-amber-500 shrink-0" />
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Director Action Controls */}
                  {canVote && req.status === 'pending' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#CFE0D5]/70">
                      <input
                        type="text"
                        value={commentMap[req.id] || ''}
                        onChange={(e) =>
                          setCommentMap((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        placeholder="Optional remark / note for approval or rejection..."
                        className="flex-1 min-w-[200px] px-3 py-1.5 text-xs rounded-xl border border-[#CFE0D5] bg-[#F7FAF8]"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={votingId === req.id}
                          onClick={() => handleVote(req.id, 'rejected')}
                          className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl border border-rose-300 text-rose-700 text-xs font-bold hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                        <button
                          type="button"
                          disabled={votingId === req.id}
                          onClick={() => handleVote(req.id, 'approved')}
                          className="inline-flex items-center gap-1 px-4 py-1.5 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary-hover cursor-pointer disabled:opacity-50"
                        >
                          {votingId === req.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          <span>Approve (Sehmati)</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <div className="bg-white rounded-2xl border border-[#CFE0D5] py-12 text-center text-muted text-xs">
              <Users className="w-8 h-8 mx-auto mb-2 opacity-40" />
              No {tab === 'all' ? '' : tab} Director Approval requests right now.
            </div>
          )}
        </div>
      )}

      {/* Request Approval Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-[#CFE0D5] space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#CFE0D5]">
              <h2 className="text-base font-black text-text">New Director Approval Request</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1 text-muted hover:text-text"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateRequest} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-text mb-1">Approval Category / Rule</label>
                <select
                  value={reqRuleKey}
                  onChange={(e) => {
                    const rk = e.target.value;
                    setReqRuleKey(rk);
                    const found = rules.find((r) => r.rule_key === rk);
                    if (found) setReqRequiredCount(String(found.required_count) as any);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5] bg-[#F7FAF8]"
                >
                  {rules.map((r) => (
                    <option key={r.rule_key} value={r.rule_key}>
                      {r.label} ({r.module})
                    </option>
                  ))}
                  <option value="custom">Other / General Decision</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-text mb-1">Title / Subject *</label>
                <input
                  type="text"
                  required
                  value={reqTitle}
                  onChange={(e) => setReqTitle(e.target.value)}
                  placeholder="e.g. Vijay Fab PO #24 Fabric Purchase"
                  className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-text mb-1">Amount (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={reqAmount}
                    onChange={(e) => setReqAmount(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-text mb-1">Required Sehmati</label>
                  <select
                    value={reqRequiredCount}
                    onChange={(e) => setReqRequiredCount(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5]"
                  >
                    <option value="1">1 of 3 Directors</option>
                    <option value="2">2 of 3 Majority</option>
                    <option value="3">3 of 3 Unanimous</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold text-text mb-1">Details / Reason</label>
                <textarea
                  rows={3}
                  value={reqDesc}
                  onChange={(e) => setReqDesc(e.target.value)}
                  placeholder="Full context for Shubhjeet Kumar, Abhay Sharma & Sonu Kumar..."
                  className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5]"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#CFE0D5]">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-xl text-muted font-bold hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-white font-bold hover:bg-primary-hover disabled:opacity-50"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Send to Directors</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
