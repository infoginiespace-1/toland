import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyApiPermission } from '@/lib/admin-auth';
import { getWhatsAppLiveStatus } from '@/lib/whatsapp-provider';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await verifyApiPermission(['wa_inbox', 'wa_settings']);
  if (!auth.allowed) {
    return NextResponse.json({ error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' }, { status: auth.status });
  }

  // 1. Try querying Evolution API or Bridge directly (live status)
  let bridgeWaking = false;
  const liveStatus = await getWhatsAppLiveStatus(8000);
  if (liveStatus) {
    return NextResponse.json({
      success: true,
      source: liveStatus.source,
      bridge_waking: false,
      status: liveStatus.status,
      connected_phone: liveStatus.connected_phone,
      last_seen: liveStatus.last_seen,
      queue: liveStatus.queue,
      uptime: liveStatus.uptime,
    });
  }
  bridgeWaking = true;

  // 2. Fallback: Query wa_sessions, wa_settings & queue counters from Supabase with admin privileges
  try {
    const supabaseAdmin = createAdminClient();
    const istOffsetMs = 5.5 * 60 * 60 * 1000;
    const istNow = new Date(Date.now() + istOffsetMs);
    const istMidnightUtc = new Date(
      Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate()) - istOffsetMs
    ).toISOString();

    const [
      { data: session },
      { data: settings },
      { count: queuedCount },
      { count: sentTodayCount },
    ] = await Promise.all([
      supabaseAdmin
        .from('wa_sessions')
        .select('*')
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabaseAdmin.from('wa_settings').select('*').limit(1).maybeSingle(),
      supabaseAdmin
        .from('wa_messages')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'queued'),
      supabaseAdmin
        .from('wa_messages')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'sent')
        .gte('sent_at', istMidnightUtc),
    ]);

    return NextResponse.json({
      success: true,
      source: 'database_fallback',
      bridge_waking: bridgeWaking,
      status: (session as any)?.status || 'disconnected',
      connected_phone: (session as any)?.connected_phone || null,
      qr: (session as any)?.qr || null,
      updated_at: (session as any)?.updated_at || null,
      queue: {
        paused: (settings as any)?.queue_paused || false,
        failure_streak: (settings as any)?.failure_streak || 0,
        queued_count: queuedCount || 0,
        sent_today: sentTodayCount || 0,
        daily_cap: (settings as any)?.daily_cap || 500,
        hourly_cap: (settings as any)?.hourly_cap || 60,
      },
    });
  } catch (dbErr: any) {
    return NextResponse.json({
      success: false,
      status: 'disconnected',
      error: dbErr?.message || 'Failed to determine bridge status',
    });
  }
}
