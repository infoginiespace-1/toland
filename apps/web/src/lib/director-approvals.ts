import { createAdminClient } from '@/lib/supabase/admin';
import { COMPANY_DIRECTORS, CompanyDirector } from '@/lib/rbac';

export interface ApprovalRule {
  rule_key: string;
  label: string;
  module: string;
  threshold_amount: number;
  required_count: 1 | 2 | 3;
  is_active: boolean;
}

export interface DirectorVote {
  director_key: CompanyDirector['key'];
  director_name: string;
  phone10: string;
  decision: 'approved' | 'rejected';
  comment?: string;
  decided_at: string;
  decided_by_user_id?: string;
}

export interface DirectorApprovalRequest {
  id: string;
  rule_key: string;
  module: string;
  entity_type?: string | null;
  entity_id?: string | null;
  title: string;
  description?: string | null;
  amount: number;
  required_count: 1 | 2 | 3;
  status: 'pending' | 'approved' | 'rejected';
  requested_by_id?: string | null;
  requested_by_name?: string | null;
  votes: DirectorVote[];
  metadata?: Record<string, any>;
  created_at: string;
  updated_at: string;
}

export const DEFAULT_APPROVAL_RULES: ApprovalRule[] = [
  {
    rule_key: 'purchase_order_high',
    label: 'Purchase Order >= ₹25,000',
    module: 'Purchase Orders',
    threshold_amount: 25000,
    required_count: 2,
    is_active: true,
  },
  {
    rule_key: 'expense_high',
    label: 'Daily Expense >= ₹5,000',
    module: 'Daily Expenses',
    threshold_amount: 5000,
    required_count: 2,
    is_active: true,
  },
  {
    rule_key: 'cash_payout_high',
    label: 'Cash / Bank Payout >= ₹10,000',
    module: 'Cash, Galla & Bank',
    threshold_amount: 10000,
    required_count: 2,
    is_active: true,
  },
  {
    rule_key: 'production_qc_override',
    label: 'Production QC / Shortfall Override',
    module: 'Production & QC',
    threshold_amount: 0,
    required_count: 1,
    is_active: true,
  },
  {
    rule_key: 'payroll_release',
    label: 'Monthly Payroll & Salary Release',
    module: 'HR & Payroll',
    threshold_amount: 0,
    required_count: 3,
    is_active: true,
  },
  {
    rule_key: 'wholesale_credit',
    label: 'Wholesale Credit / Discount Override',
    module: 'Sales Order (B2B)',
    threshold_amount: 0,
    required_count: 2,
    is_active: true,
  },
  {
    rule_key: 'rate_master_change',
    label: 'Rate Master & Net Costing Change',
    module: 'Piece Costing',
    threshold_amount: 0,
    required_count: 2,
    is_active: true,
  },
  {
    rule_key: 'storefront_publish',
    label: 'Storefront Live Publish / Offer >= 15%',
    module: 'Storefront',
    threshold_amount: 0,
    required_count: 1,
    is_active: true,
  },
];

export function evaluateApprovalVotes(
  votes: DirectorVote[],
  requiredCount: number
): 'pending' | 'approved' | 'rejected' {
  const safeReq = Math.max(1, Math.min(3, Number(requiredCount || 2)));
  const hasRejection = votes.some((v) => v.decision === 'rejected');
  if (hasRejection) return 'rejected';
  const approvedCount = votes.filter((v) => v.decision === 'approved').length;
  if (approvedCount >= safeReq) return 'approved';
  return 'pending';
}

const ACTIVITY_TYPE_REQ = 'director_approval';
const ACTIVITY_TYPE_RULE = 'director_approval_rule';

export async function listApprovalRules(): Promise<ApprovalRule[]> {
  const adminDb = createAdminClient() as any;
  const { data, error } = await adminDb
    .from('erp_approval_rules')
    .select('*')
    .order('rule_key', { ascending: true });

  if (!error && Array.isArray(data) && data.length > 0) {
    return data as ApprovalRule[];
  }

  // Fallback to activities table if migration not yet applied
  const { data: actRows } = await adminDb
    .from('activities')
    .select('metadata')
    .eq('activity_type', ACTIVITY_TYPE_RULE)
    .order('created_at', { ascending: false })
    .limit(50);

  const overrideMap = new Map<string, ApprovalRule>();
  for (const row of actRows || []) {
    const r = row?.metadata as ApprovalRule | undefined;
    if (r?.rule_key && !overrideMap.has(r.rule_key)) {
      overrideMap.set(r.rule_key, r);
    }
  }

  return DEFAULT_APPROVAL_RULES.map((def) => overrideMap.get(def.rule_key) || def);
}

export async function saveApprovalRule(rule: ApprovalRule): Promise<ApprovalRule> {
  const adminDb = createAdminClient() as any;
  const { data, error } = await adminDb
    .from('erp_approval_rules')
    .upsert(
      {
        ...rule,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'rule_key' }
    )
    .select('*')
    .single();

  if (!error && data) return data as ApprovalRule;

  await adminDb.from('activities').insert({
    activity_type: ACTIVITY_TYPE_RULE,
    description: `Approval rule updated: ${rule.label}`,
    metadata: rule,
  });
  return rule;
}

export async function listDirectorApprovals(): Promise<DirectorApprovalRequest[]> {
  const adminDb = createAdminClient() as any;
  const { data, error } = await adminDb
    .from('erp_director_approvals')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);

  if (!error && Array.isArray(data)) {
    return data as DirectorApprovalRequest[];
  }

  const { data: actRows } = await adminDb
    .from('activities')
    .select('id, description, metadata, created_by, created_at')
    .eq('activity_type', ACTIVITY_TYPE_REQ)
    .order('created_at', { ascending: false })
    .limit(200);

  return (actRows || []).map((r: any) => {
    const m = r.metadata || {};
    return {
      id: r.id,
      rule_key: m.rule_key || 'custom',
      module: m.module || 'General',
      entity_type: m.entity_type || null,
      entity_id: m.entity_id || null,
      title: m.title || r.description || 'Director Approval Request',
      description: m.description || null,
      amount: Number(m.amount || 0),
      required_count: (m.required_count || 2) as 1 | 2 | 3,
      status: (m.status || 'pending') as 'pending' | 'approved' | 'rejected',
      requested_by_id: m.requested_by_id || r.created_by || null,
      requested_by_name: m.requested_by_name || null,
      votes: Array.isArray(m.votes) ? m.votes : [],
      metadata: m.extra || {},
      created_at: r.created_at,
      updated_at: m.updated_at || r.created_at,
    };
  });
}

export async function createDirectorApprovalRequest(input: {
  rule_key: string;
  module: string;
  entity_type?: string | null;
  entity_id?: string | null;
  title: string;
  description?: string | null;
  amount?: number;
  required_count?: 1 | 2 | 3;
  requested_by_id?: string | null;
  requested_by_name?: string | null;
  initial_director?: CompanyDirector | null;
  metadata?: Record<string, any>;
}): Promise<DirectorApprovalRequest> {
  const adminDb = createAdminClient() as any;
  const rules = await listApprovalRules();
  const matchedRule = rules.find((r) => r.rule_key === input.rule_key);
  const requiredCount = (input.required_count ||
    matchedRule?.required_count ||
    2) as 1 | 2 | 3;

  const nowIso = new Date().toISOString();
  const initialVotes: DirectorVote[] = input.initial_director
    ? [
        {
          director_key: input.initial_director.key,
          director_name: input.initial_director.name,
          phone10: input.initial_director.phone10,
          decision: 'approved',
          comment: 'Auto-approved by initiating Director',
          decided_at: nowIso,
          decided_by_user_id: input.requested_by_id || undefined,
        },
      ]
    : [];

  const status = evaluateApprovalVotes(initialVotes, requiredCount);

  const payload = {
    rule_key: input.rule_key,
    module: input.module,
    entity_type: input.entity_type || null,
    entity_id: input.entity_id || null,
    title: input.title,
    description: input.description || null,
    amount: Number(input.amount || 0),
    required_count: requiredCount,
    status,
    requested_by_id: input.requested_by_id || null,
    requested_by_name: input.requested_by_name || null,
    votes: initialVotes,
    metadata: input.metadata || {},
    updated_at: nowIso,
  };

  const { data, error } = await adminDb
    .from('erp_director_approvals')
    .insert(payload)
    .select('*')
    .single();

  if (!error && data) {
    if (status === 'pending') {
      await notifyDirectorsWhatsApp(data as DirectorApprovalRequest);
    }
    return data as DirectorApprovalRequest;
  }

  const { data: actRow, error: actErr } = await adminDb
    .from('activities')
    .insert({
      activity_type: ACTIVITY_TYPE_REQ,
      description: input.title,
      created_by: input.requested_by_id || null,
      metadata: {
        ...payload,
        extra: input.metadata || {},
      },
    })
    .select('id, created_at')
    .single();

  if (actErr) throw actErr;

  const createdReq: DirectorApprovalRequest = {
    id: actRow.id,
    ...payload,
    created_at: actRow.created_at,
  };
  if (status === 'pending') {
    await notifyDirectorsWhatsApp(createdReq);
  }
  return createdReq;
}

export async function notifyDirectorsWhatsApp(req: DirectorApprovalRequest) {
  try {
    const adminDb = createAdminClient() as any;
    const votedPhones = new Set(req.votes.map((v) => v.phone10));
    const pendingDirectors = COMPANY_DIRECTORS.filter((d) => !votedPhones.has(d.phone10));
    if (pendingDirectors.length === 0) return;

    const amtLine =
      Number(req.amount || 0) > 0
        ? `\nAmount: ₹${Number(req.amount).toLocaleString('en-IN')}`
        : '';
    const msgBody =
      `🔔 *TOLAND DIRECTOR SEHMATI REQUIRED*\n` +
      `Module: ${req.module}\n` +
      `Request: ${req.title}${amtLine}\n` +
      `Requested by: ${req.requested_by_name || 'Staff'}\n` +
      `Required: ${req.required_count} of 3 Directors\n\n` +
      `Open /admin/approvals to Approve or Reject.`;

    const rows = pendingDirectors.map((d) => ({
      direction: 'outbound',
      phone: d.phone,
      body: msgBody,
      status: 'queued',
    }));
    await adminDb.from('wa_messages').insert(rows);
  } catch {
    // Best-effort non-blocking WhatsApp notification
  }
}

export async function recordDirectorVote(params: {
  requestId: string;
  director: CompanyDirector;
  userId: string;
  decision: 'approved' | 'rejected';
  comment?: string;
}): Promise<DirectorApprovalRequest> {
  const adminDb = createAdminClient() as any;
  const nowIso = new Date().toISOString();

  // Check primary table first
  const { data: existingRow, error: fetchErr } = await adminDb
    .from('erp_director_approvals')
    .select('*')
    .eq('id', params.requestId)
    .single();

  const applyVote = (votes: DirectorVote[], reqCount: number) => {
    const filtered = votes.filter((v) => v.director_key !== params.director.key);
    const nextVotes: DirectorVote[] = [
      ...filtered,
      {
        director_key: params.director.key,
        director_name: params.director.name,
        phone10: params.director.phone10,
        decision: params.decision,
        comment: params.comment?.trim() || undefined,
        decided_at: nowIso,
        decided_by_user_id: params.userId,
      },
    ];
    const nextStatus = evaluateApprovalVotes(nextVotes, reqCount);
    return { nextVotes, nextStatus };
  };

  if (!fetchErr && existingRow) {
    const { nextVotes, nextStatus } = applyVote(
      Array.isArray(existingRow.votes) ? existingRow.votes : [],
      Number(existingRow.required_count || 2)
    );
    const { data: updated, error: updErr } = await adminDb
      .from('erp_director_approvals')
      .update({
        votes: nextVotes,
        status: nextStatus,
        updated_at: nowIso,
      })
      .eq('id', params.requestId)
      .select('*')
      .single();
    if (updErr) throw updErr;
    return updated as DirectorApprovalRequest;
  }

  // Fallback to activities row
  const { data: actRow, error: actFetchErr } = await adminDb
    .from('activities')
    .select('id, description, metadata, created_by, created_at')
    .eq('id', params.requestId)
    .eq('activity_type', ACTIVITY_TYPE_REQ)
    .single();

  if (actFetchErr || !actRow) {
    throw new Error('Approval request not found');
  }

  const m = actRow.metadata || {};
  const { nextVotes, nextStatus } = applyVote(
    Array.isArray(m.votes) ? m.votes : [],
    Number(m.required_count || 2)
  );
  const nextMeta = {
    ...m,
    votes: nextVotes,
    status: nextStatus,
    updated_at: nowIso,
  };

  const { error: actUpdErr } = await adminDb
    .from('activities')
    .update({ metadata: nextMeta })
    .eq('id', params.requestId);

  if (actUpdErr) throw actUpdErr;

  return {
    id: actRow.id,
    rule_key: nextMeta.rule_key || 'custom',
    module: nextMeta.module || 'General',
    entity_type: nextMeta.entity_type || null,
    entity_id: nextMeta.entity_id || null,
    title: nextMeta.title || actRow.description,
    description: nextMeta.description || null,
    amount: Number(nextMeta.amount || 0),
    required_count: (nextMeta.required_count || 2) as 1 | 2 | 3,
    status: nextStatus,
    requested_by_id: nextMeta.requested_by_id || actRow.created_by || null,
    requested_by_name: nextMeta.requested_by_name || null,
    votes: nextVotes,
    metadata: nextMeta.extra || {},
    created_at: actRow.created_at,
    updated_at: nowIso,
  };
}

export async function maybeTriggerThresholdApproval(params: {
  ruleKey: string;
  amount: number;
  title: string;
  description?: string;
  entityType: string;
  entityId: string;
  userId?: string | null;
  userName?: string | null;
  director?: CompanyDirector | null;
  forceTrigger?: boolean;
}): Promise<DirectorApprovalRequest | null> {
  const rules = await listApprovalRules();
  const rule = rules.find((r) => r.rule_key === params.ruleKey);
  if (!rule || !rule.is_active) return null;
  if (!params.forceTrigger && Number(params.amount || 0) < Number(rule.threshold_amount || 0)) {
    return null;
  }

  return createDirectorApprovalRequest({
    rule_key: rule.rule_key,
    module: rule.module,
    entity_type: params.entityType,
    entity_id: params.entityId,
    title: params.title,
    description: params.description,
    amount: params.amount,
    required_count: rule.required_count,
    requested_by_id: params.userId,
    requested_by_name: params.userName,
    initial_director: params.director || null,
  });
}

export { COMPANY_DIRECTORS };
