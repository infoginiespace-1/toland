import { NextRequest, NextResponse } from 'next/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import {
  COMPANY_DIRECTORS,
  getDirectorForUser,
  isPrimarySuperAdmin,
} from '@/lib/rbac';
import {
  createDirectorApprovalRequest,
  listApprovalRules,
  listDirectorApprovals,
  recordDirectorVote,
  saveApprovalRule,
} from '@/lib/director-approvals';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await verifyApiPermission('dashboard');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden' },
        { status: auth.status }
      );
    }

    const [requests, rules] = await Promise.all([
      listDirectorApprovals(),
      listApprovalRules(),
    ]);

    return NextResponse.json({
      success: true,
      requests,
      rules,
      directors: COMPANY_DIRECTORS,
      currentDirector: getDirectorForUser(auth.user),
      isSuperAdmin: isPrimarySuperAdmin(auth.user),
    });
  } catch (err: any) {
    console.error('[Director Approvals GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('dashboard');
    if (!auth.allowed || !auth.user) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden' },
        { status: auth.status }
      );
    }

    const body = await request.json();
    const {
      rule_key = 'custom',
      module = 'General',
      entity_type = null,
      entity_id = null,
      title,
      description = null,
      amount = 0,
      required_count,
    } = body;

    if (!title || !String(title).trim()) {
      return NextResponse.json({ error: 'Approval title is required' }, { status: 400 });
    }

    const currentDirector = getDirectorForUser(auth.user);
    const requesterName =
      currentDirector?.name ||
      (auth.user.user_metadata as any)?.name ||
      auth.user.phone ||
      auth.user.email ||
      'Team Member';

    const created = await createDirectorApprovalRequest({
      rule_key: String(rule_key),
      module: String(module),
      entity_type,
      entity_id,
      title: String(title).trim(),
      description: description ? String(description).trim() : null,
      amount: Number(amount || 0),
      required_count: required_count ? (Number(required_count) as 1 | 2 | 3) : undefined,
      requested_by_id: auth.user.id,
      requested_by_name: requesterName,
      initial_director: currentDirector,
    });

    return NextResponse.json({ success: true, request: created });
  } catch (err: any) {
    console.error('[Director Approvals POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('dashboard');
    if (!auth.allowed || !auth.user) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden' },
        { status: auth.status }
      );
    }

    const currentDirector = getDirectorForUser(auth.user);
    const isSuper = isPrimarySuperAdmin(auth.user);

    if (!currentDirector && !isSuper) {
      return NextResponse.json(
        {
          error:
            'Only Company Directors (Shubhjeet Kumar, Abhay Sharma, Sonu Kumar) can approve or configure rules.',
        },
        { status: 403 }
      );
    }

    const body = await request.json();

    if (body.action === 'update_rule') {
      const { rule_key, label, module, threshold_amount, required_count, is_active } = body;
      if (!rule_key) {
        return NextResponse.json({ error: 'rule_key is required' }, { status: 400 });
      }
      const updatedRule = await saveApprovalRule({
        rule_key: String(rule_key),
        label: String(label || rule_key),
        module: String(module || 'General'),
        threshold_amount: Math.max(0, Number(threshold_amount || 0)),
        required_count: Math.max(1, Math.min(3, Number(required_count || 2))) as 1 | 2 | 3,
        is_active: Boolean(is_active),
      });
      return NextResponse.json({ success: true, rule: updatedRule });
    }

    const { request_id, decision, comment, director_key } = body;
    if (!request_id || (decision !== 'approved' && decision !== 'rejected')) {
      return NextResponse.json(
        { error: 'request_id and decision (approved/rejected) are required' },
        { status: 400 }
      );
    }

    const votingDirector =
      currentDirector ||
      (isSuper && director_key
        ? COMPANY_DIRECTORS.find((d) => d.key === director_key)
        : null);

    if (!votingDirector) {
      return NextResponse.json(
        { error: 'Select which Director is casting this approval vote.' },
        { status: 400 }
      );
    }

    const updated = await recordDirectorVote({
      requestId: String(request_id),
      director: votingDirector,
      userId: auth.user.id,
      decision,
      comment,
    });

    return NextResponse.json({ success: true, request: updated });
  } catch (err: any) {
    console.error('[Director Approvals PATCH Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
