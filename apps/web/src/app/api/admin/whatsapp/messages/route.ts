import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyApiPermission, triggerBridgeEndpoint } from '@/lib/admin-auth';
import { ALL_GRANULAR_PERMISSIONS } from '@/lib/rbac';
import { getEvolutionConfig, sendWhatsAppText } from '@/lib/whatsapp-provider';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['wa_inbox', 'crm_customers', 'crm_leads']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const adminDb = createAdminClient();
    const { searchParams } = new URL(request.url);
    const phone = searchParams.get('phone');

    let query = adminDb
      .from('wa_messages')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(150);

    if (phone) {
      const cleanPhone = phone.replace(/\D/g, '').slice(-10);
      query = query.like('phone', `%${cleanPhone}%`);
    }

    const { data: messages, error } = await query;
    if (error) throw error;

    return NextResponse.json({ success: true, messages: messages || [] });
  } catch (err: any) {
    console.error('[Admin WhatsApp Messages GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    // Allow any authenticated Admin/ERP/CRM user to send reports or messages on WhatsApp
    const auth = await verifyApiPermission([
      ...ALL_GRANULAR_PERMISSIONS,
      'wa_inbox',
      'crm_customers',
      'crm_leads',
    ]);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const body = await request.json();
    const { phone, message, template_key, priority = 2, attachment } = body;

    if (!phone || !message) {
      return NextResponse.json(
        { error: 'Recipient phone number and message body are required' },
        { status: 400 }
      );
    }

    const digits = String(phone).replace(/\D/g, '');
    if (digits.length < 10) {
      return NextResponse.json({ error: 'Enter a valid 10-digit WhatsApp number' }, { status: 400 });
    }
    const normalizedPhone = digits.length === 10 ? `91${digits}` : digits;

    const metadataPayload: Record<string, any> = {};
    if (
      attachment &&
      typeof attachment.base64 === 'string' &&
      typeof attachment.fileName === 'string' &&
      typeof attachment.mimetype === 'string'
    ) {
      // Bound payload size to ~4 MB base64 for safe queue insertion
      if (attachment.base64.length > 5_500_000) {
        return NextResponse.json(
          { error: 'Attachment file is too large for WhatsApp queue (max ~4MB).' },
          { status: 400 }
        );
      }
      metadataPayload.attachment = {
        fileName: attachment.fileName,
        mimetype: attachment.mimetype,
        base64: attachment.base64,
      };
    }

    const evo = getEvolutionConfig();
    let initialStatus = 'queued';
    if (evo.enabled && Object.keys(metadataPayload).length === 0) {
      const sentOk = await sendWhatsAppText(normalizedPhone, String(message));
      initialStatus = sentOk ? 'sent' : 'failed';
    }

    const adminDb = createAdminClient();
    const { data: queuedMsg, error } = await (adminDb.from('wa_messages') as any)
      .insert({
        direction: 'outbound',
        phone: normalizedPhone,
        body: message,
        priority: Number(priority) || 2,
        template_key: template_key || null,
        status: initialStatus,
        ...(Object.keys(metadataPayload).length > 0 ? { metadata: metadataPayload } : {}),
      })
      .select('*')
      .single();

    if (error) throw error;

    if (initialStatus === 'queued') {
      // Wake bridge worker if Evolution API wasn't used
      await triggerBridgeEndpoint('/trigger-queue');
    }

    return NextResponse.json({ success: true, message: queuedMsg });
  } catch (err: any) {
    console.error('[Admin WhatsApp Messages POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
