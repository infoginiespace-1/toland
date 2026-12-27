'use client';

import React from 'react';
import Link from 'next/link';
import {
  Contact,
  Users,
  CalendarClock,
  Activity,
  TrendingUp,
  ArrowRight,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Plus,
  PhoneCall,
  MapPin,
} from 'lucide-react';
import type { AdminModule } from '@/lib/rbac';

interface CrmOverviewProps {
  leads: any[];
  customers: any[];
  followups: any[];
  activities: any[];
  permissions: AdminModule[];
  isSuperAdmin: boolean;
}

export function CrmOverviewClient({
  leads,
  customers,
  followups,
  activities,
  permissions,
  isSuperAdmin,
}: CrmOverviewProps) {
  const permSet = new Set(permissions);
  const can = (m: AdminModule) => isSuperAdmin || permSet.has(m);

  const activeLeads = leads.filter((l) => l.stage !== 'lost' && l.stage !== 'converted');
  const wonLeads = leads.filter((l) => l.stage === 'converted');
  const pipelineValue = activeLeads.reduce((s, l) => s + Number(l.value || 0), 0);

  const stageCounts = [
    { key: 'new', label: 'New Inquiry', count: leads.filter((l) => l.stage === 'new').length, bar: 'bg-blue-500' },
    { key: 'contacted', label: 'Contacted', count: leads.filter((l) => l.stage === 'contacted').length, bar: 'bg-purple-500' },
    { key: 'sample_sent', label: 'Samples Sent', count: leads.filter((l) => l.stage === 'sample_sent').length, bar: 'bg-amber-500' },
    { key: 'negotiation', label: 'Negotiation', count: leads.filter((l) => l.stage === 'negotiation').length, bar: 'bg-orange-500' },
    { key: 'converted', label: 'Converted (Won)', count: wonLeads.length, bar: 'bg-emerald-500' },
  ];
  const maxStageCount = Math.max(1, ...stageCounts.map((s) => s.count));

  const pendingFollowups = followups.filter((f) => !f.done);
  const now = new Date();
  const overdueFollowups = pendingFollowups.filter(
    (f) => f.due_at && new Date(f.due_at).getTime() < now.getTime()
  );

  const vipCustomers = customers.filter((c) => c.stage === 'vip' || c.stage === 'wholesale');

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="min-w-0 flex-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 mb-1.5">
            <Contact className="w-3.5 h-3.5" />
            <span>CRM &amp; B2B Wholesale Pipeline</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            CRM Command Overview
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time wholesale inquiries, scheduled buyer follow-ups, customer LTV &amp; team activity pulse.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {can('crm_leads') && (
            <Link
              href="/admin/crm/leads"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#14532D]/90 transition shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>B2B Leads Pipeline</span>
            </Link>
          )}
          {can('crm_field_sales') && (
            <Link
              href="/admin/crm/field-sales"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F0F7F2] border border-[#CFE0D5] text-xs font-bold text-[#14532D] hover:bg-[#E3EFE7] transition"
            >
              <MapPin className="w-4 h-4" />
              <span>Field Sales &amp; Beats</span>
            </Link>
          )}
          {can('crm_followups') && (
            <Link
              href="/admin/crm/followups"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-800 hover:border-slate-400 transition"
            >
              <CalendarClock className="w-4 h-4" />
              <span>Follow-up Tasks</span>
            </Link>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {can('crm_leads') && (
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Active Pipeline Value
              </span>
              <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
            <p className="text-2xl font-black text-slate-900 font-mono">
              ₹{pipelineValue.toLocaleString('en-IN')}
            </p>
            <span className="text-xs text-emerald-700 font-semibold block">
              {activeLeads.length} open · {wonLeads.length} won deals
            </span>
          </div>
        )}

        {can('crm_followups') && (
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Pending Follow-ups
              </span>
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                  overdueFollowups.length > 0
                    ? 'bg-rose-50 text-rose-600'
                    : 'bg-amber-50 text-amber-600'
                }`}
              >
                <CalendarClock className="w-4 h-4" />
              </div>
            </div>
            <p className="text-2xl font-black text-slate-900">{pendingFollowups.length}</p>
            <span
              className={`text-xs font-semibold block ${
                overdueFollowups.length > 0 ? 'text-rose-600' : 'text-slate-500'
              }`}
            >
              {overdueFollowups.length} overdue tasks
            </span>
          </div>
        )}

        {can('crm_customers') && (
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Customer Directory
              </span>
              <div className="w-8 h-8 rounded-xl bg-[#F0F7F2] text-[#14532D] flex items-center justify-center">
                <Users className="w-4 h-4" />
              </div>
            </div>
            <p className="text-2xl font-black text-slate-900">{customers.length}</p>
            <span className="text-xs text-[#14532D] font-semibold block">
              {vipCustomers.length} VIP / Wholesale buyers
            </span>
          </div>
        )}

        {can('crm_activities') && (
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Sales Activities
              </span>
              <div className="w-8 h-8 rounded-xl bg-[#F0F7F2] text-[#14532D] flex items-center justify-center">
                <Activity className="w-4 h-4" />
              </div>
            </div>
            <p className="text-2xl font-black text-slate-900">{activities.length}</p>
            <span className="text-xs text-slate-500 block">Recent logged interactions</span>
          </div>
        )}
      </div>

      {/* Funnel + Due Follow-ups + Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {can('crm_leads') && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-sm font-bold text-slate-900">Lead Conversion Funnel</h2>
              <Link
                href="/admin/crm/leads"
                className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
              >
                <span>Open Board</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="space-y-3">
              {stageCounts.map((st) => (
                <div key={st.key} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-slate-700">{st.label}</span>
                    <span className="font-mono font-bold text-slate-900">{st.count}</span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${st.bar}`}
                      style={{ width: `${Math.round((st.count / maxStageCount) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {can('crm_followups') && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-sm font-bold text-slate-900">Upcoming &amp; Overdue Calls</h2>
              <Link
                href="/admin/crm/followups"
                className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
              >
                <span>View All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="space-y-2.5">
              {pendingFollowups.slice(0, 5).map((f: any) => {
                const isOverdue = f.due_at && new Date(f.due_at).getTime() < now.getTime();
                const targetName = f.lead?.name || f.customer?.name || 'CRM Contact';
                const targetPhone = f.lead?.phone || f.customer?.phone || '';
                return (
                  <div
                    key={f.id}
                    className={`p-3 rounded-xl border text-xs space-y-1 ${
                      isOverdue
                        ? 'bg-rose-50/70 border-rose-200'
                        : 'bg-slate-50 border-slate-200/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 truncate">
                        {f.title || targetName}
                      </span>
                      <span
                        className={`text-[11px] px-1.5 py-0.5 rounded font-bold uppercase shrink-0 ${
                          isOverdue
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {isOverdue ? 'Overdue' : 'Scheduled'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="flex items-center gap-1 truncate">
                        <PhoneCall className="w-3 h-3 shrink-0" />
                        {targetName} {targetPhone ? `(${targetPhone})` : ''}
                      </span>
                      {f.due_at && (
                        <span className="font-mono shrink-0">
                          {new Date(f.due_at).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                          })}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
              {pendingFollowups.length === 0 && (
                <div className="py-8 text-center text-xs text-slate-400">
                  <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-1.5" />
                  All scheduled follow-ups are cleared!
                </div>
              )}
            </div>
          </div>
        )}

        {can('crm_activities') && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-sm font-bold text-slate-900">Recent Team Activities</h2>
              <Link
                href="/admin/crm/activities"
                className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
              >
                <span>Audit Log</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="space-y-2.5">
              {activities.slice(0, 6).map((act: any) => (
                <div
                  key={act.id}
                  className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-800 capitalize">
                      {act.type || 'Note'}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      {new Date(act.created_at).toLocaleDateString('en-IN')}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 line-clamp-2">
                    {act.summary || act.note || 'Interaction logged'}
                  </p>
                </div>
              ))}
              {activities.length === 0 && (
                <div className="py-8 text-center text-xs text-slate-400">
                  No recent CRM activities recorded yet.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
