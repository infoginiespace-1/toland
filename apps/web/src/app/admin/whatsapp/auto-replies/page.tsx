import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { AutoReplyManager } from '@/components/admin/whatsapp/autoreply-manager';
import { WhatsAppSubNav } from '@/components/admin/whatsapp/whatsapp-subnav';

export const dynamic = 'force-dynamic';

export default async function AdminWhatsAppAutoRepliesPage() {
  let supabase: any;
  try {
    supabase = createAdminClient();
  } catch {
    supabase = createClient();
  }

  const [{ data: rules }, { data: templates }] = await Promise.all([
    supabase
      .from('wa_autoreply_rules')
      .select('*')
      .order('created_at', { ascending: false }),
    supabase
      .from('wa_templates')
      .select('key, name, body')
      .eq('is_active', true)
      .order('name', { ascending: true }),
  ]);

  return (
    <div className="space-y-6 pb-12">
      <WhatsAppSubNav templatesCount={(templates || []).length} />
      <AutoReplyManager
        rules={(rules || []) as any[]}
        templates={(templates || []) as any[]}
      />
    </div>
  );
}
