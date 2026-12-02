import React from 'react';
import { createClient } from '@/lib/supabase/server';
import {
  isPrimarySuperAdmin,
  resolveUserPermissions,
  resolveUserRole,
} from '@/lib/rbac';
import { CrmOverviewClient } from '@/components/admin/crm/crm-overview-client';

export const dynamic = 'force-dynamic';

export default async function AdminCrmOverviewPage() {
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
  const permSet = new Set(permissions);
  const can = (k: any) => isSuperAdmin || permSet.has(k);

  const [leadsRes, customersRes, followupsRes, activitiesRes] = await Promise.all([
    can('crm_leads')
      ? supabase.from('leads').select('*').order('created_at', { ascending: false })
      : Promise.resolve({ data: [] }),
    can('crm_customers')
      ? supabase.from('customers_crm').select('*').order('created_at', { ascending: false })
      : Promise.resolve({ data: [] }),
    can('crm_followups')
      ? supabase
          .from('followups')
          .select('*, lead:leads(id,name,phone), customer:customers_crm(id,name,phone)')
          .order('due_at', { ascending: true })
      : Promise.resolve({ data: [] }),
    can('crm_activities')
      ? supabase
          .from('activities')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(30)
      : Promise.resolve({ data: [] }),
  ]);

  return (
    <CrmOverviewClient
      leads={(leadsRes?.data || []) as any[]}
      customers={(customersRes?.data || []) as any[]}
      followups={(followupsRes?.data || []) as any[]}
      activities={(activitiesRes?.data || []) as any[]}
      permissions={permissions}
      isSuperAdmin={isSuperAdmin}
    />
  );
}
