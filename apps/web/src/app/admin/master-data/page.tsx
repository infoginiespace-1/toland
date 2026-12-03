import React from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isPrimarySuperAdmin } from '@/lib/rbac';
import { MasterDataStudio } from '@/components/admin/master-data-studio';

export const dynamic = 'force-dynamic';

export default async function AdminMasterDataPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !isPrimarySuperAdmin(user)) {
    redirect('/admin');
  }

  return <MasterDataStudio />;
}
