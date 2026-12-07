import { NextResponse } from 'next/server';
import { verifyApiPermission } from '@/lib/admin-auth';

export async function POST() {
  try {
    const auth = await verifyApiPermission('wa_settings');
    if (!auth.allowed) {
      return NextResponse.json({ error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' }, { status: auth.status });
    }

    const bridgeUrl = process.env.WHATSAPP_BRIDGE_URL || 'https://toland-whatsapp-bridge.onrender.com';
    const secret = process.env.WHATSAPP_BRIDGE_SECRET || 'toland_bridge_secret_dev';

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    const res = await fetch(`${bridgeUrl}/reconnect`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bridge-secret': secret,
      },
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timeout);

    const rawText = await res.text();
    let data: any = {};
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      data = { error: 'WhatsApp bridge is waking up from sleep. Please retry in a few seconds.' };
    }

    if (!res.ok) {
      return NextResponse.json(
        { error: data.error || 'Failed to reconnect bridge' },
        { status: res.status }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Bridge reconnected. Generating fresh QR code...',
    });
  } catch (err: any) {
    console.error('Error in /api/admin/whatsapp/reconnect:', err);
    return NextResponse.json(
      { error: 'Failed to contact WhatsApp bridge. Please check Render service status.' },
      { status: 503 }
    );
  }
}
