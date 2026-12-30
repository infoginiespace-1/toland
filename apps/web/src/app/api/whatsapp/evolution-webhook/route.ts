import { NextRequest, NextResponse } from 'next/server';
import { isCopilotAuthorizedPhone } from '@/lib/rbac';
import { sendWhatsAppMedia, sendWhatsAppText } from '@/lib/whatsapp-provider';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function extractPhoneDigitsFromRecord(record: any): string {
  const candidates = [
    record?.key?.remoteJidAlt,
    record?.key?.senderPn,
    record?.senderPn,
    record?.key?.participantAlt,
    record?.key?.participant,
    record?.key?.remoteJid,
  ];
  for (const raw of candidates) {
    if (!raw || typeof raw !== 'string') continue;
    if (raw.endsWith('@g.us') || raw === 'status@broadcast') continue;
    const digits = raw.split('@')[0].replace(/\D/g, '');
    if (digits.length >= 10) return digits;
  }
  return '';
}

function extractMessageText(messageObj: any): string {
  if (!messageObj || typeof messageObj !== 'object') return '';
  return String(
    messageObj.conversation ||
      messageObj.extendedTextMessage?.text ||
      messageObj.imageMessage?.caption ||
      messageObj.documentMessage?.caption ||
      messageObj.videoMessage?.caption ||
      ''
  ).trim();
}

/**
 * Evolution API webhook receiver for incoming WhatsApp messages (MESSAGES_UPSERT).
 * Routes authorized Super Admin / Director queries to /api/admin/whatsapp/super-admin-copilot
 * and delivers text, product images, and PDF/Excel/PNG reports back via Evolution API.
 */
export async function POST(request: NextRequest) {
  try {
    const expectedSecret =
      process.env.WHATSAPP_BRIDGE_SECRET ||
      process.env.EVOLUTION_API_KEY ||
      'toland_bridge_secret_dev';

    const providedSecret =
      request.headers.get('x-bridge-secret') ||
      request.headers.get('apikey') ||
      request.nextUrl.searchParams.get('secret') ||
      '';

    if (providedSecret !== expectedSecret) {
      return NextResponse.json({ error: 'Unauthorized webhook request' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const eventName = String(body?.event || '').toLowerCase();
    if (eventName && eventName !== 'messages.upsert') {
      return NextResponse.json({ ok: true, ignored: true, event: eventName });
    }

    const records: any[] = Array.isArray(body?.data)
      ? body.data
      : body?.data
      ? [body.data]
      : [];

    if (records.length === 0) {
      return NextResponse.json({ ok: true, ignored: true, reason: 'no_records' });
    }

    const internalPort = process.env.PORT || '10000';
    const localBaseUrl = `http://127.0.0.1:${internalPort}`;
    const copilotSecret = process.env.WHATSAPP_BRIDGE_SECRET || 'toland_bridge_secret_dev';

    let processed = 0;

    for (const record of records) {
      if (record?.key?.fromMe === true) continue;
      const remoteJid = String(record?.key?.remoteJid || '');
      if (!remoteJid || remoteJid.endsWith('@g.us') || remoteJid === 'status@broadcast') {
        continue;
      }

      const text = extractMessageText(record?.message);
      if (!text) continue;

      const phoneDigits = extractPhoneDigitsFromRecord(record);
      if (!isCopilotAuthorizedPhone(phoneDigits)) {
        continue;
      }

      processed++;

      const copilotRes = await fetch(
        `${localBaseUrl}/api/admin/whatsapp/super-admin-copilot`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-bridge-secret': copilotSecret,
          },
          body: JSON.stringify({
            message: text,
            sender_phone: phoneDigits,
          }),
          cache: 'no-store',
        }
      );

      if (!copilotRes.ok) {
        const errText = await copilotRes.text().catch(() => '');
        console.error('[Evolution Webhook] Copilot error:', copilotRes.status, errText.slice(0, 200));
        await sendWhatsAppText(
          phoneDigits,
          '⚠️ *TOLAND Admin Copilot* abhi respond nahi kar paya. Kripya thodi der baad dubara try karein.'
        );
        continue;
      }

      const data = await copilotRes.json();
      if (data?.reply) {
        await sendWhatsAppText(phoneDigits, String(data.reply));
      }

      if (Array.isArray(data?.media_images)) {
        for (const img of data.media_images.slice(0, 5)) {
          if (!img?.url) continue;
          await sendWhatsAppMedia(phoneDigits, {
            mediatype: 'image',
            mimetype: 'image/jpeg',
            media: String(img.url),
            caption: img.caption ? String(img.caption) : undefined,
          });
        }
      }

      if (Array.isArray(data?.media_documents)) {
        for (const doc of data.media_documents.slice(0, 3)) {
          if (!doc?.base64 || !doc?.mimetype) continue;
          await sendWhatsAppMedia(phoneDigits, {
            mediatype: doc.format === 'image' ? 'image' : 'document',
            mimetype: String(doc.mimetype),
            media: String(doc.base64),
            fileName: doc.fileName ? String(doc.fileName) : 'toland-report',
            caption: doc.caption ? String(doc.caption) : undefined,
          });
        }
      }
    }

    return NextResponse.json({ ok: true, processed });
  } catch (err: any) {
    console.error('[Evolution Webhook Error]:', err);
    return NextResponse.json(
      { error: err?.message || 'Evolution webhook processing failed' },
      { status: 500 }
    );
  }
}
