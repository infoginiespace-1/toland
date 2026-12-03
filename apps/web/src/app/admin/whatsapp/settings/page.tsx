import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isPrimarySuperAdmin } from '@/lib/rbac';
import { SettingsManager } from '@/components/admin/whatsapp/settings-manager';
import { WhatsAppSubNav } from '@/components/admin/whatsapp/whatsapp-subnav';
import { SuperAdminCopilotCard } from '@/components/admin/whatsapp/super-admin-copilot-card';

export const dynamic = 'force-dynamic';

export default async function AdminWhatsAppSettingsPage() {
  const sessionClient = createClient();
  const {
    data: { user },
  } = await sessionClient.auth.getUser();
  const showCopilot = isPrimarySuperAdmin(user);

  let supabase: any;
  try {
    supabase = createAdminClient();
  } catch {
    supabase = sessionClient;
  }

  const { data: settings } = await supabase
    .from('wa_settings')
    .select('*')
    .limit(1)
    .single();

  return (
    <div className="space-y-6 pb-12">
      <WhatsAppSubNav />
      {showCopilot && <SuperAdminCopilotCard />}
      <SettingsManager settings={(settings || null) as any} />
    </div>
  );
}
