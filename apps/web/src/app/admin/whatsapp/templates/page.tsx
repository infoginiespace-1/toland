import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { TemplatesManager } from '@/components/admin/whatsapp/templates-manager';
import { WhatsAppSubNav } from '@/components/admin/whatsapp/whatsapp-subnav';

export const dynamic = 'force-dynamic';

export default async function AdminWhatsAppTemplatesPage() {
  let supabase: any;
  try {
    supabase = createAdminClient();
  } catch {
    supabase = createClient();
  }

  const { data: templates } = await supabase
    .from('wa_templates')
    .select('*')
    .order('created_at', { ascending: false });

  const templateList = (templates || []) as any[];

  return (
    <div className="space-y-6 pb-12">
      <WhatsAppSubNav templatesCount={templateList.length} />
      <TemplatesManager templates={templateList} />
    </div>
  );
}
