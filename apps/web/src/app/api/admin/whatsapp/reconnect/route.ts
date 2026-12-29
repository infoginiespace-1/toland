import { NextResponse } from 'next/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import { reconnectWhatsApp } from '@/lib/whatsapp-provider';

export async function POST() {
  try {
    const auth = await verifyApiPermission('wa_settings');
    if (!auth.allowed) {
      return NextResponse.json({ error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' }, { status: auth.status });
    }

    const result = await reconnectWhatsApp();
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error || 'Failed to reconnect WhatsApp' },
        { status: result.status || 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'WhatsApp reconnected. Generating fresh QR code...',
    });
  } catch (err: any) {
    console.error('Error in /api/admin/whatsapp/reconnect:', err);
    return NextResponse.json(
      { error: 'Failed to contact WhatsApp bridge. Please check Render service status.' },
      { status: 503 }
    );
  }
}
