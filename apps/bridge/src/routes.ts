import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { query } from './db/pool';
import { getActiveWhatsAppService, isEvolutionMode } from './services/active-provider';
import { evolutionProvider } from './providers/evolution';
import { queueWorker } from './services/queue';

export const router = Router();

// 1. GET /health (unauthenticated health check for Docker/VPS monitoring)
router.get('/health', (req: Request, res: Response) => {
  res.status(200).json({
    status: 'ok',
    provider: isEvolutionMode() ? 'evolution' : 'baileys',
    uptime: process.uptime(),
  });
});

// 2. GET /status (Bridge & WhatsApp Connection status)
router.get('/status', async (req: Request, res: Response) => {
  try {
    if (isEvolutionMode()) {
      await evolutionProvider.syncStatus();
    }
    const sessionRes = await query('SELECT * FROM public.wa_sessions LIMIT 1');
    const settingsRes = await query('SELECT * FROM public.wa_settings LIMIT 1');
    const queueStatsRes = await query(`
      SELECT
        COUNT(*) FILTER (WHERE status = 'queued') as queued_count,
        COUNT(*) FILTER (WHERE status = 'sent' AND (sent_at AT TIME ZONE 'Asia/Kolkata')::date = (NOW() AT TIME ZONE 'Asia/Kolkata')::date) as sent_today
      FROM public.wa_messages
    `);

    const session = sessionRes.rows[0] || {};
    const settings = settingsRes.rows[0] || {};
    const stats = queueStatsRes.rows[0] || {};

    res.json({
      provider: isEvolutionMode() ? 'evolution' : 'baileys',
      status: session.status || 'disconnected',
      connected_phone: session.connected_phone || null,
      last_seen: session.last_seen || null,
      queue: {
        paused: settings.queue_paused || false,
        failure_streak: settings.failure_streak || 0,
        queued_count: parseInt(stats.queued_count || '0', 10),
        sent_today: parseInt(stats.sent_today || '0', 10),
        daily_cap: settings.daily_cap || 500,
        hourly_cap: settings.hourly_cap || 60,
      },
      uptime: process.uptime(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to fetch status' });
  }
});

// 3. GET /qr (Current QR code data URL for pairing)
router.get('/qr', async (req: Request, res: Response) => {
  try {
    if (isEvolutionMode()) {
      const evoQr = await evolutionProvider.getQr();
      if (!evoQr.qr) {
        return res.json({
          status: evoQr.status,
          qr: null,
          message: evoQr.status === 'connected' ? 'Already connected' : 'No QR code available at this moment',
        });
      }
      return res.json({
        status: evoQr.status,
        qr: evoQr.qr,
      });
    }

    const resDb = await query('SELECT status, qr FROM public.wa_sessions LIMIT 1');
    const row = resDb.rows[0];

    if (!row || !row.qr) {
      return res.json({
        status: row?.status || 'disconnected',
        qr: null,
        message: 'No QR code available at this moment',
      });
    }

    res.json({
      status: row.status,
      qr: row.qr,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to fetch QR' });
  }
});

// 3.1. POST /pair-code (Request 8-digit Pairing Code for phone linking)
router.post('/pair-code', async (req: Request, res: Response) => {
  try {
    const { phone } = req.body;
    if (!phone) {
      return res.status(400).json({ error: 'Phone number is required' });
    }
    const code = await (getActiveWhatsAppService() as any).requestPairingCode(phone);
    res.json({ success: true, code });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to request pairing code' });
  }
});

// 3.2. POST /reconnect (Force fresh QR generation & socket reload)
router.post('/reconnect', async (req: Request, res: Response) => {
  try {
    await (getActiveWhatsAppService() as any).reconnect();
    res.json({ success: true, message: 'WhatsApp bridge reconnecting with fresh QR' });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to reconnect bridge' });
  }
});

// 3.3. POST /webhooks/evolution (Evolution API v2 event webhook)
router.post('/webhooks/evolution', async (req: Request, res: Response) => {
  try {
    await evolutionProvider.handleWebhook(req.body);
    res.status(200).json({ received: true });
  } catch (err: any) {
    console.error('[Webhook] Evolution webhook error:', err);
    res.status(200).json({ received: true });
  }
});

// 4. POST /send-otp (Called by send-sms-hook Edge Function)
const sendOtpSchema = z.object({
  phone: z.string().min(10, 'Valid phone number required'),
  otp: z.string().min(4, 'OTP must be at least 4 digits'),
});

router.post('/send-otp', async (req: Request, res: Response) => {
  try {
    const parsed = sendOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.format() });
    }

    const { phone, otp } = parsed.data;
    const cleanPhone = phone.replace(/[^0-9]/g, '');
    const body = `Your TOLAND verification code is *${otp}*.\nValid for 5 minutes. Do not share this code with anyone.`;

    // If WhatsApp bridge socket is connected, deliver directly and instantly!
    let status = 'queued';
    let sentAt: Date | null = null;
    let providerMsgId: string | null = null;
    let rawMsg: any = null;
    let lastError: string | null = null;

    const activeService = getActiveWhatsAppService();
    if (activeService.isConnected()) {
      try {
        const sendResult = await activeService.sendMessage(cleanPhone, body);
        if (sendResult.success) {
          status = 'sent';
          sentAt = new Date();
          providerMsgId = sendResult.messageId || null;
          rawMsg = sendResult.rawMessage || null;
          console.log(`[Bridge API] Instant OTP delivered to ${cleanPhone} via WhatsApp socket!`);
        } else {
          lastError = sendResult.error || 'Direct OTP send failed';
          console.warn(`[Bridge API] Direct OTP send failed for ${cleanPhone}: ${lastError} — falling back to queue worker`);
        }
      } catch (err: any) {
        lastError = err?.message || String(err);
        console.warn('[Bridge API] Direct OTP send error, falling back to queue worker:', err);
      }
    } else {
      lastError = 'WhatsApp socket not connected';
    }

    // Insert with Priority 1 (OTP - Highest Priority), template_key = NULL to avoid FK constraint
    const metadataJson = JSON.stringify({
      provider_message_id: providerMsgId,
      raw_message: rawMsg,
      type: 'otp',
      direct_error: lastError,
    });
    const insertRes = await query(
      `INSERT INTO public.wa_messages (direction, phone, body, priority, template_key, status, sent_at, error, metadata, created_at)
       VALUES ('outbound', $1, $2, 1, NULL, $3, $4, $5, $6::jsonb, NOW())
       RETURNING id`,
      [cleanPhone, body, status, sentAt, lastError, metadataJson]
    );

    const messageId = insertRes.rows[0]?.id;
    console.log(`[Bridge API] Handled OTP verification for ${cleanPhone} (Message ID: ${messageId}, Status: ${status}${lastError ? `, Error: ${lastError}` : ''})`);

    // Trigger immediate queue worker processing if still queued
    if (status === 'queued') {
      queueWorker.triggerImmediate();
    }

    res.json({
      success: true,
      delivered_instantly: status === 'sent',
      status,
      error: lastError,
      message_id: messageId,
      message:
        status === 'sent'
          ? `OTP delivered to WhatsApp for ${phone}`
          : `OTP queued for WhatsApp delivery to ${phone}`,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to queue OTP' });
  }
});

// 5. POST /send (Queue generic or transactional message)
const sendMessageSchema = z.object({
  phone: z.string().min(10),
  body: z.string().min(1),
  template_key: z.string().optional(),
  priority: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(2),
  scheduled_at: z.string().datetime().optional(),
});

router.post('/send', async (req: Request, res: Response) => {
  try {
    const parsed = sendMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.format() });
    }

    const { phone, body, template_key, priority, scheduled_at } = parsed.data;

    const scheduledDate = scheduled_at ? new Date(scheduled_at) : new Date();

    const insertRes = await query(
      `INSERT INTO public.wa_messages (direction, phone, body, priority, template_key, scheduled_at, status, created_at)
       VALUES ('outbound', $1, $2, $3, $4, $5, 'queued', NOW())
       RETURNING id`,
      [phone, body, priority, template_key || null, scheduledDate]
    );

    const messageId = insertRes.rows[0]?.id;
    queueWorker.triggerImmediate();

    res.json({
      success: true,
      message_id: messageId,
      message: `Message queued for ${phone}`,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to queue message' });
  }
});

// 6. POST /logout (Disconnect session and clear credentials)
router.post('/logout', async (req: Request, res: Response) => {
  try {
    await getActiveWhatsAppService().logout();
    res.json({ success: true, message: 'Logged out successfully' });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to logout' });
  }
});

// 7. POST /pause (Manually pause message queue)
router.post('/pause', async (req: Request, res: Response) => {
  try {
    await query('UPDATE public.wa_settings SET queue_paused = true');
    console.log('[Bridge API] WhatsApp queue paused manually.');
    res.json({ success: true, message: 'WhatsApp message queue paused' });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to pause queue' });
  }
});

// 8. POST /resume (Resume message queue and reset failure streak)
router.post('/resume', async (req: Request, res: Response) => {
  try {
    await query('UPDATE public.wa_settings SET queue_paused = false, failure_streak = 0');
    console.log('[Bridge API] WhatsApp queue resumed.');
    queueWorker.triggerImmediate();
    res.json({ success: true, message: 'WhatsApp message queue resumed' });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to resume queue' });
  }
});

// 9. POST /trigger-queue (Immediate wakeup after web panel inserts message/campaign)
router.post('/trigger-queue', (_req: Request, res: Response) => {
  queueWorker.triggerImmediate();
  res.json({ success: true, message: 'Queue worker triggered immediately' });
});
