import React from 'react';
import { createClient } from '@/lib/supabase/server';
import {
  isPrimarySuperAdmin,
  resolveUserPermissions,
} from '@/lib/rbac';
import { ErpWorkflowStepper } from '@/components/admin/erp/erp-workflow-stepper';

export const dynamic = 'force-dynamic';

export default async function AdminErpLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profileRow } = user
    ? await (supabase as any)
        .from('profiles')
        .select('role, permissions')
        .eq('id', user.id)
        .maybeSingle()
    : { data: null };

  const effectiveAuth = user
    ? {
        email: user.email,
        phone: user.phone,
        app_metadata: {
          ...(user.app_metadata || {}),
          ...(profileRow?.role ? { role: profileRow.role } : {}),
          ...(profileRow && profileRow.permissions !== undefined
            ? { permissions: profileRow.permissions }
            : {}),
        },
        user_metadata: user.user_metadata,
      }
    : null;

  const isSuperAdmin = isPrimarySuperAdmin(user);
  const permissions = resolveUserPermissions(effectiveAuth);

  return (
    <div className="space-y-5">
      <ErpWorkflowStepper
        permissions={permissions}
        isSuperAdmin={isSuperAdmin}
      />
      {children}
    </div>
  );
}
