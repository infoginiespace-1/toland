import React from 'react';
import { createClient } from '@/lib/supabase/server';
import {
  COMPANY_DIRECTORS,
  getDirectorForUser,
  isPrimarySuperAdmin,
} from '@/lib/rbac';
import {
  listApprovalRules,
  listDirectorApprovals,
} from '@/lib/director-approvals';
import { DirectorApprovalsHub } from '@/components/admin/director-approvals-hub';

export const dynamic = 'force-dynamic';

export default async function AdminApprovalsPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [requests, rules] = await Promise.all([
    listDirectorApprovals(),
    listApprovalRules(),
  ]);

  return (
    <div className="space-y-6">
      <DirectorApprovalsHub
        initialRequests={requests}
        initialRules={rules}
        directors={COMPANY_DIRECTORS}
        currentDirector={getDirectorForUser(user)}
        isSuperAdmin={isPrimarySuperAdmin(user)}
      />
    </div>
  );
}
