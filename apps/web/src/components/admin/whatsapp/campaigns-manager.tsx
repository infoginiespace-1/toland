'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Radio,
  Plus,
  Play,
  Pause,
  CheckCircle2,
  Clock,
  Users,
  Search,
  AlertTriangle,
  Loader2,
  FileSpreadsheet,
  Send,
  Trash2,
} from 'lucide-react';
import { ModuleExportBar } from '@/components/admin/module-export-bar';
import { ModalDialog } from '@/components/ui/modal-dialog';
import { askAppConfirm, showAppToast } from '@/components/ui/toast-confirm-provider';
import { sortByPriorityAndLatest, CAMPAIGN_STATUS_PRIORITY } from '@/lib/admin-sort';

interface CampaignItem {
  id: string;
  name: string;
  template_key?: string | null;
  segment_filter: any;
  status: 'draft' | 'scheduled' | 'running' | 'completed' | 'paused' | 'cancelled';
  scheduled_at?: string | null;
  created_at: string;
}

interface TemplateOption {
  key: string;
  name: string;
  category: string;
}

interface CampaignsManagerProps {
  campaigns: CampaignItem[];
  templates: TemplateOption[];
  statsByCampaign?: Record<string, { total: number; sent: number; queued: number; failed: number }>;
}

export function CampaignsManager({ campaigns, templates, statsByCampaign = {} }: CampaignsManagerProps) {
  const router = useRouter();

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [templateKey, setTemplateKey] = useState('');
  const [targetAudience, setTargetAudience] = useState('vip');
  const [scheduleTime, setScheduleTime] = useState('');
  const [loading, setLoading] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [cartRecoverLoading, setCartRecoverLoading] = useState(false);

  const handleRecoverAbandonedCarts = async () => {
    try {
      setCartRecoverLoading(true);
      setError(null);
      const res = await fetch('/api/admin/whatsapp/campaigns/abandoned-cart', {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to trigger abandoned cart recovery');

      setBannerMsg(data.message || `Queued ${data.queued_count || 0} abandoned cart recovery messages!`);
      router.refresh();
    } catch (err: any) {
      setError(err?.message || 'Error triggering abandoned cart recovery');
    } finally {
      setCartRecoverLoading(false);
    }
  };

  const openCreateModal = () => {
    setName('');
    setTemplateKey(templates[0]?.key || '');
    setTargetAudience('vip');
    setScheduleTime('');
    setError(null);
    setModalOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !templateKey) {
      setError('Campaign name and template are required');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const res = await fetch('/api/admin/whatsapp/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          template_key: templateKey,
          segment_filter: { audience: targetAudience },
          scheduled_at: scheduleTime ? new Date(scheduleTime).toISOString() : null,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create campaign');

      setModalOpen(false);
      if (typeof data.queuedCount === 'number' && data.queuedCount > 0) {
        setBannerMsg(`Campaign "${name}" launched! Queued ${data.queuedCount} personalized WhatsApp messages.`);
      } else {
        setBannerMsg(`Campaign "${name}" scheduled/saved successfully.`);
      }
      router.refresh();
    } catch (err: any) {
      setError(err?.message || 'Error launching campaign');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateStatus = async (id: string, newStatus: string) => {
    try {
      setUpdatingId(id);
      const res = await fetch('/api/admin/whatsapp/campaigns', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status: newStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update status');
      if (typeof data.queuedCount === 'number' && data.queuedCount > 0) {
        setBannerMsg(`Queued ${data.queuedCount} campaign messages into WhatsApp Anti-Ban queue!`);
      }
      router.refresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Error updating campaign', 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeleteCampaign = async (id: string, campaignName: string) => {
    const confirmed = await askAppConfirm({
      title: 'Delete Campaign',
      message: `Delete campaign "${campaignName}"? Any unsent queued messages for this campaign will also be removed.`,
      confirmLabel: 'Delete Campaign',
      danger: true,
    });
    if (!confirmed) return;

    try {
      setDeletingId(id);
      const res = await fetch(`/api/admin/whatsapp/campaigns?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete campaign');
      showAppToast(`Campaign "${campaignName}" deleted.`, 'success');
      router.refresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Error deleting campaign', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const filteredCampaigns = sortByPriorityAndLatest(
    campaigns.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        const matchName = c.name.toLowerCase().includes(q);
        const matchTpl = c.template_key?.toLowerCase().includes(q);
        if (!matchName && !matchTpl) return false;
      }
      return true;
    }),
    {
      getStatus: (c) => c.status,
      priorityMap: CAMPAIGN_STATUS_PRIORITY,
    }
  );

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold text-[#14532D]">WhatsApp Broadcast Campaigns</h1>
          <p className="text-sm text-gray-600 mt-1">
            Bulk outreach engine for seasonal product drops, festive booking drives, and VIP customer retention.
          </p>
        </div>
        <div className="flex flex-wrap md:flex-nowrap items-center gap-2.5 shrink-0">
          <ModuleExportBar
            moduleTitle="WhatsApp Broadcast Campaigns"
            filePrefix="TOLAND-WA-Campaigns"
            columns={[
              { header: 'Campaign', key: 'name' },
              { header: 'Template', key: 'template_key' },
              { header: 'Audience', accessor: (c) => c.segment_filter?.audience || 'all' },
              { header: 'Status', key: 'status' },
              { header: 'Created', accessor: (c) => new Date(c.created_at).toLocaleDateString('en-IN') },
            ]}
            rows={filteredCampaigns}
            summaryPairs={[{ label: 'Campaigns', value: filteredCampaigns.length }]}
          />
          <button
            type="button"
            onClick={handleRecoverAbandonedCarts}
            disabled={cartRecoverLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F0F7F2] border border-[#CFE0D5] text-[#14532D] rounded-lg hover:bg-[#E3EFE7] text-xs font-bold transition shadow-sm cursor-pointer disabled:opacity-50"
            title="Send 5% discount recovery message to non-ordered recent leads"
          >
            {cartRecoverLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5 text-[#14532D]" />
            )}
            <span>Recover Abandoned Carts</span>
          </button>

          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#14532D] text-white rounded-lg hover:bg-[#14532D]/90 text-sm font-medium transition shadow-sm w-fit cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Launch Campaign</span>
          </button>
        </div>
      </div>

      {/* Banner Notification + Search Bar */}
      {bannerMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{bannerMsg}</span>
          </span>
          <button type="button" onClick={() => setBannerMsg(null)} className="text-emerald-700 hover:underline">
            Dismiss
          </button>
        </div>
      )}

      <div className="bg-white p-3.5 rounded-xl border border-[#CFE0D5] shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { key: 'all', label: `All (${campaigns.length})` },
              { key: 'running', label: 'Running' },
              { key: 'scheduled', label: 'Scheduled' },
              { key: 'paused', label: 'Paused' },
              { key: 'draft', label: 'Draft' },
              { key: 'completed', label: 'Completed' },
              { key: 'cancelled', label: 'Cancelled' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                statusFilter === tab.key
                  ? 'bg-[#14532D] text-white shadow-sm'
                  : 'bg-[#F0F7F2] text-gray-700 hover:bg-[#E3EFE7]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative max-w-sm w-full sm:w-64">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search campaign title or template..."
            className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-[#F0F7F2]/40 focus:outline-none focus:ring-1 focus:ring-[#14532D]"
          />
        </div>
      </div>

      {/* Campaigns List */}
      <div className="space-y-4">
        {filteredCampaigns.length === 0 && (
          <div className="bg-white p-10 rounded-xl border border-[#CFE0D5] text-center text-xs text-gray-500">
            No broadcast campaigns created yet. Click &quot;Launch Campaign&quot; to message VIP or Wholesale buyers.
          </div>
        )}
        {filteredCampaigns.map((camp) => {
          const campStats = statsByCampaign[camp.id];
          const statusColors: Record<string, string> = {
            running: 'bg-emerald-100 text-emerald-800 border-emerald-300',
            scheduled: 'bg-[#F0F7F2] text-[#14532D] border-[#CFE0D5]',
            completed: 'bg-gray-100 text-gray-800 border-gray-300',
            paused: 'bg-slate-100 text-slate-700 border-slate-300',
            cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
          };

          const audienceLabel = camp.segment_filter?.audience === 'all'
            ? 'All Opted-In Customers'
            : camp.segment_filter?.audience === 'vip'
            ? 'VIP Denim Club Only'
            : camp.segment_filter?.audience === 'wholesale'
            ? 'Wholesale Distributors & Stockists'
            : 'Custom Segment';

          return (
            <div
              key={camp.id}
              className="bg-white p-5 rounded-xl border border-[#CFE0D5] shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-gray-900">{camp.name}</h3>
                  <span
                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border capitalize ${
                      statusColors[camp.status] || 'bg-gray-100 text-gray-700'
                    }`}
                  >
                    {camp.status}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600">
                  <span className="flex items-center gap-1 text-gray-700 font-medium">
                    <Users className="w-3.5 h-3.5 text-gray-400" />
                    Target: {audienceLabel}
                  </span>
                  {camp.template_key && (
                    <span className="flex items-center gap-1 font-mono text-[#14532D]">
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      #{camp.template_key}
                    </span>
                  )}
                  {camp.scheduled_at && (
                    <span className="flex items-center gap-1 text-gray-500">
                      <Clock className="w-3.5 h-3.5" />
                      {new Date(camp.scheduled_at).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                  )}
                  {campStats && (
                    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] bg-[#F0F7F2] text-[#14532D] px-2 py-0.5 rounded border border-[#CFE0D5]">
                      Sent: {campStats.sent}/{campStats.total} · Queued: {campStats.queued}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {camp.status === 'running' && (
                  <button
                    onClick={() => handleUpdateStatus(camp.id, 'paused')}
                    disabled={updatingId === camp.id}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold transition cursor-pointer"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    Pause
                  </button>
                )}

                {camp.status === 'paused' && (
                  <button
                    onClick={() => handleUpdateStatus(camp.id, 'running')}
                    disabled={updatingId === camp.id}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 text-xs font-semibold transition cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Resume
                  </button>
                )}

                {camp.status === 'scheduled' && (
                  <button
                    onClick={() => handleUpdateStatus(camp.id, 'running')}
                    disabled={updatingId === camp.id}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#14532D] text-white hover:bg-[#14532D]/90 text-xs font-semibold transition shadow-sm cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Broadcast Now
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleDeleteCampaign(camp.id, camp.name)}
                  disabled={deletingId === camp.id}
                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer disabled:opacity-40"
                  title="Delete Campaign"
                >
                  {deletingId === camp.id ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Trash2 className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* LAUNCH CAMPAIGN MODAL */}
      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          <span className="inline-flex items-center gap-2">
            <Radio className="w-4 h-4 text-[#14532D]" />
            <span>Launch Broadcast Campaign</span>
          </span>
        }
        subtitle="Select an approved template, audience segment, and optional dispatch schedule"
        maxWidthClass="max-w-md"
      >
        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Campaign Title *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Winter Selvedge Denim Launch 2026"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#CFE0D5] focus:outline-none focus:ring-1 focus:ring-[#14532D]"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Target Audience</label>
            <select
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#CFE0D5] focus:outline-none focus:ring-1 focus:ring-[#14532D]"
            >
              <option value="vip">VIP Denim Club Members</option>
              <option value="wholesale">Wholesale Distributors & Stockists</option>
              <option value="all">All Opted-in WhatsApp Customers</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Approved Message Template *</label>
            <select
              value={templateKey}
              onChange={(e) => setTemplateKey(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#CFE0D5] focus:outline-none focus:ring-1 focus:ring-[#14532D]"
              required
            >
              {templates.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.name} (#{t.key})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Schedule Broadcast Time (Leave blank for immediate dispatch)
            </label>
            <input
              type="datetime-local"
              value={scheduleTime}
              onChange={(e) => setScheduleTime(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#CFE0D5] focus:outline-none focus:ring-1 focus:ring-[#14532D]"
            />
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
              Confirm Campaign
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
