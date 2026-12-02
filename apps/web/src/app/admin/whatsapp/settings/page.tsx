import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { SettingsManager } from '@/components/admin/whatsapp/settings-manager';
import { WhatsAppSubNav } from '@/components/admin/whatsapp/whatsapp-subnav';

export const dynamic = 'force-dynamic';

export default async function AdminWhatsAppSettingsPage() {
  let supabase: any;
  try {
    supabase = createAdminClient();
  } catch {
    supabase = createClient();
  }

  const { data: settings } = await supabase
    .from('wa_settings')
    .select('*')
    .limit(1)
    .single();

  return (
    <div className="space-y-6 pb-12">
      <WhatsAppSubNav />
      <SettingsManager settings={(settings || null) as any} />
    </div>
  );
}
