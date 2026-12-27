import { config } from '../config';
import { query } from '../db/pool';
import { WhatsAppProvider, SendResult } from './types';

function normalizePhone(phone: string): string {
  const clean = String(phone || '').replace(/[^0-9]/g, '');
  if (clean.length === 10) return `91${clean}`;
  return clean;
}

export class EvolutionApiProvider implements WhatsAppProvider {
  public name = 'evolution';
  private connected = false;
  private lastQr: string | null = null;
  private connectedPhone: string | null = null;
  private statusPollTimer: NodeJS.Timeout | null = null;
  private processedIds = new Set<string>();

  private get baseUrl(): string {
    return (config.EVOLUTION_API_URL || '').replace(/\/+$/, '');
  }

  private get instanceName(): string {
    return config.EVOLUTION_INSTANCE_NAME || 'toland';
  }

  private get apiKey(): string {
    return config.EVOLUTION_API_KEY || '';
  }

  private isConfigured(): boolean {
    return Boolean(this.baseUrl && this.apiKey && this.instanceName);
  }

  public isConnected(): boolean {
    return this.isConfigured() && this.connected;
  }

  private headers(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      apikey: this.apiKey,
    };
  }

  private async request(
    path: string,
    options: RequestInit = {},
    timeoutMs = 20000
  ): Promise<{ ok: boolean; status: number; data: any }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        ...options,
        headers: {
          ...this.headers(),
          ...(options.headers || {}),
        },
        signal: controller.signal,
      });
      const text = await res.text();
      let data: any = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = text;
      }
      return { ok: res.ok, status: res.status, data };
    } finally {
      clearTimeout(timer);
    }
  }

  private async updateSession(data: {
    status: 'disconnected' | 'connecting' | 'connected' | 'qr_ready';
    qr?: string | null;
    connected_phone?: string | null;
  }): Promise<void> {
    try {
      await query(
        `INSERT INTO public.wa_sessions (id, status, qr, connected_phone, last_seen, updated_at)
         VALUES (
           '00000000-0000-0000-0000-000000000001',
           $1,
           $2,
           $3,
           NOW(),
           NOW()
         )
         ON CONFLICT (id) DO UPDATE SET
           status = EXCLUDED.status,
           qr = EXCLUDED.qr,
           connected_phone = COALESCE(EXCLUDED.connected_phone, public.wa_sessions.connected_phone),
           last_seen = NOW(),
           updated_at = NOW()`,
        [data.status, data.qr ?? null, data.connected_phone ?? null]
      );
    } catch (err) {
      console.error('[Evolution] Error updating wa_sessions:', err);
    }
  }

  public async ensureInstance(): Promise<void> {
    if (!this.isConfigured()) {
      console.warn('[Evolution] Missing EVOLUTION_API_URL or EVOLUTION_API_KEY');
      return;
    }

    const stateRes = await this.request(`/instance/connectionState/${this.instanceName}`);
    if (stateRes.status === 404 || (stateRes.status === 400 && JSON.stringify(stateRes.data || '').includes('does not exist'))) {
      console.log(`[Evolution] Creating instance "${this.instanceName}"...`);
      const webhookUrl = `${config.SELF_URL.replace(/\/+$/, '')}/webhooks/evolution`;
      const createRes = await this.request('/instance/create', {
        method: 'POST',
        body: JSON.stringify({
          instanceName: this.instanceName,
          integration: 'WHATSAPP-BAILEYS',
          qrcode: true,
          rejectCall: false,
          groupsIgnore: true,
          alwaysOnline: true,
          readMessages: false,
          readStatus: false,
          syncFullHistory: false,
          webhook: {
            url: webhookUrl,
            byEvents: false,
            base64: false,
            events: ['CONNECTION_UPDATE', 'QRCODE_UPDATED', 'MESSAGES_UPSERT'],
          },
        }),
      });
      if (!createRes.ok) {
        console.warn(`[Evolution] Instance create returned ${createRes.status}:`, createRes.data);
      } else {
        const qr = createRes.data?.qrcode?.base64 || null;
        if (qr) {
          this.lastQr = qr;
          await this.updateSession({ status: 'qr_ready', qr });
        }
        console.log(`[Evolution] Instance "${this.instanceName}" created.`);
      }
      return;
    }

    await this.configureWebhook();
  }

  public async configureWebhook(): Promise<void> {
    if (!this.isConfigured()) return;
    const webhookUrl = `${config.SELF_URL.replace(/\/+$/, '')}/webhooks/evolution`;
    const res = await this.request(`/webhook/set/${this.instanceName}`, {
      method: 'POST',
      body: JSON.stringify({
        webhook: {
          enabled: true,
          url: webhookUrl,
          byEvents: false,
          base64: false,
          events: ['CONNECTION_UPDATE', 'QRCODE_UPDATED', 'MESSAGES_UPSERT'],
        },
      }),
    });
    if (!res.ok) {
      console.warn(`[Evolution] Webhook setup warning (${res.status}):`, res.data);
    }
  }

  public async syncStatus(): Promise<{
    status: 'disconnected' | 'connecting' | 'connected' | 'qr_ready';
    connected_phone: string | null;
    qr: string | null;
  }> {
    if (!this.isConfigured()) {
      return { status: 'disconnected', connected_phone: null, qr: null };
    }

    try {
      const stateRes = await this.request(`/instance/connectionState/${this.instanceName}`, {}, 10000);
      const state = String(
        stateRes.data?.instance?.state || stateRes.data?.state || 'close'
      ).toLowerCase();

      if (state === 'open') {
        this.connected = true;
        this.lastQr = null;
        // Fetch owner phone if not cached
        if (!this.connectedPhone) {
          try {
            const infoRes = await this.request(`/instance/fetchInstances?instanceName=${this.instanceName}`, {}, 10000);
            const list = Array.isArray(infoRes.data) ? infoRes.data : [];
            const inst = list.find((i: any) => i?.name === this.instanceName || i?.instance?.instanceName === this.instanceName);
            const ownerJid = inst?.ownerJid || inst?.instance?.owner || null;
            if (ownerJid) {
              this.connectedPhone = String(ownerJid).split('@')[0].split(':')[0];
            }
          } catch {
            // non-fatal
          }
        }
        await this.updateSession({ status: 'connected', qr: null, connected_phone: this.connectedPhone });
        return { status: 'connected', connected_phone: this.connectedPhone, qr: null };
      }

      this.connected = false;
      if (state === 'connecting') {
        await this.updateSession({ status: this.lastQr ? 'qr_ready' : 'connecting', qr: this.lastQr });
        return { status: this.lastQr ? 'qr_ready' : 'connecting', connected_phone: this.connectedPhone, qr: this.lastQr };
      }

      await this.updateSession({ status: this.lastQr ? 'qr_ready' : 'disconnected', qr: this.lastQr });
      return { status: this.lastQr ? 'qr_ready' : 'disconnected', connected_phone: this.connectedPhone, qr: this.lastQr };
    } catch (err) {
      console.warn('[Evolution] syncStatus error:', (err as any)?.message || err);
      return {
        status: this.connected ? 'connected' : 'disconnected',
        connected_phone: this.connectedPhone,
        qr: this.lastQr,
      };
    }
  }

  public async start(): Promise<void> {
    if (!this.isConfigured()) {
      console.error('[Evolution] Cannot start: EVOLUTION_API_URL or EVOLUTION_API_KEY not configured');
      return;
    }
    console.log(`[Evolution] Starting provider for instance "${this.instanceName}" at ${this.baseUrl}`);
    await this.updateSession({ status: 'connecting' });
    try {
      await this.ensureInstance();
      await this.syncStatus();
    } catch (err) {
      console.warn('[Evolution] Startup initialization warning:', (err as any)?.message || err);
    }

    if (this.statusPollTimer) clearInterval(this.statusPollTimer);
    this.statusPollTimer = setInterval(() => {
      void this.syncStatus();
    }, 60 * 1000);
  }

  public async getQr(): Promise<{ status: string; qr: string | null }> {
    if (!this.isConfigured()) {
      return { status: 'disconnected', qr: null };
    }

    const current = await this.syncStatus();
    if (current.status === 'connected') {
      return { status: 'connected', qr: null };
    }

    const res = await this.request(`/instance/connect/${this.instanceName}`, {}, 15000);
    const qr = res.data?.base64 || res.data?.qrcode?.base64 || this.lastQr;
    if (qr) {
      this.lastQr = qr;
      await this.updateSession({ status: 'qr_ready', qr });
      return { status: 'qr_ready', qr };
    }

    return { status: current.status, qr: null };
  }

  public async requestPairingCode(phone: string): Promise<string> {
    if (!this.isConfigured()) {
      throw new Error('Evolution API is not configured');
    }
    const number = normalizePhone(phone);
    await this.ensureInstance();
    const res = await this.request(
      `/instance/connect/${this.instanceName}?number=${encodeURIComponent(number)}`,
      {},
      20000
    );
    const code = res.data?.pairingCode || res.data?.code;
    if (!code) {
      throw new Error(res.data?.message || 'Evolution API did not return a pairing code');
    }
    await this.updateSession({ status: 'connecting', qr: null });
    return String(code);
  }

  public async reconnect(): Promise<void> {
    if (!this.isConfigured()) {
      throw new Error('Evolution API is not configured');
    }
    await this.request(`/instance/logout/${this.instanceName}`, { method: 'DELETE' }).catch(() => {});
    this.connected = false;
    this.lastQr = null;
    this.connectedPhone = null;
    await this.updateSession({ status: 'connecting', qr: null, connected_phone: null });
    await this.ensureInstance();
    await this.getQr();
  }

  public async logout(): Promise<void> {
    if (!this.isConfigured()) return;
    await this.request(`/instance/logout/${this.instanceName}`, { method: 'DELETE' }).catch(() => {});
    this.connected = false;
    this.lastQr = null;
    this.connectedPhone = null;
    await this.updateSession({ status: 'disconnected', qr: null, connected_phone: null });
    console.log(`[Evolution] Instance "${this.instanceName}" logged out.`);
  }

  public async sendMessage(phone: string, text: string): Promise<SendResult> {
    if (!this.isConfigured()) {
      return { success: false, error: 'Evolution API is not configured' };
    }

    const number = normalizePhone(phone);
    try {
      const res = await this.request(
        `/message/sendText/${this.instanceName}`,
        {
          method: 'POST',
          body: JSON.stringify({
            number,
            text,
            delay: 500,
          }),
        },
        25000
      );

      if (!res.ok) {
        const errMsg =
          (typeof res.data === 'object' && (res.data?.response?.message || res.data?.message || res.data?.error)) ||
          `Evolution API HTTP ${res.status}`;
        return {
          success: false,
          error: typeof errMsg === 'string' ? errMsg : JSON.stringify(errMsg),
        };
      }

      const msgId = res.data?.key?.id || res.data?.id || undefined;
      void this.updateSession({ status: 'connected', qr: null, connected_phone: this.connectedPhone });
      return {
        success: true,
        messageId: msgId,
        rawMessage: res.data?.message || undefined,
      };
    } catch (err: any) {
      console.error(`[Evolution] sendMessage error to ${number}:`, err);
      return {
        success: false,
        error: err?.message || 'Evolution API send error',
      };
    }
  }

  public async sendDocument(
    phone: string,
    documentBuffer: Buffer,
    fileName: string,
    mimetype: string,
    caption?: string
  ): Promise<SendResult> {
    if (!this.isConfigured()) {
      return { success: false, error: 'Evolution API is not configured' };
    }

    const number = normalizePhone(phone);
    try {
      const res = await this.request(
        `/message/sendMedia/${this.instanceName}`,
        {
          method: 'POST',
          body: JSON.stringify({
            number,
            mediatype: 'document',
            mimetype,
            caption: caption || '',
            media: documentBuffer.toString('base64'),
            fileName,
          }),
        },
        30000
      );

      if (!res.ok) {
        return {
          success: false,
          error: res.data?.message || `Evolution API HTTP ${res.status}`,
        };
      }

      return {
        success: true,
        messageId: res.data?.key?.id || undefined,
        rawMessage: res.data?.message || undefined,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Evolution API sendDocument error',
      };
    }
  }

  public async sendImage(phone: string, media: string, caption?: string): Promise<SendResult> {
    if (!this.isConfigured()) {
      return { success: false, error: 'Evolution API is not configured' };
    }
    const number = normalizePhone(phone);
    try {
      const res = await this.request(
        `/message/sendMedia/${this.instanceName}`,
        {
          method: 'POST',
          body: JSON.stringify({
            number,
            mediatype: 'image',
            caption: caption || '',
            media,
          }),
        },
        30000
      );
      if (!res.ok) {
        return { success: false, error: res.data?.message || `Evolution API HTTP ${res.status}` };
      }
      return {
        success: true,
        messageId: res.data?.key?.id || undefined,
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Evolution API sendImage error' };
    }
  }

  public async sendPresence(
    phone: string,
    presence: 'composing' | 'paused' | 'available' | 'unavailable'
  ): Promise<void> {
    if (!this.isConfigured() || !this.connected) return;
    const number = normalizePhone(phone);
    await this.request(
      `/chat/sendPresence/${this.instanceName}`,
      {
        method: 'POST',
        body: JSON.stringify({ number, presence, delay: 1000 }),
      },
      5000
    ).catch(() => {});
  }

  public async handleWebhook(payload: any): Promise<void> {
    const event = String(payload?.event || '').toUpperCase().replace(/\./g, '_');
    const data = payload?.data;

    if (event === 'CONNECTION_UPDATE') {
      const state = String(data?.state || '').toLowerCase();
      if (state === 'open') {
        this.connected = true;
        this.lastQr = null;
        await this.syncStatus();
      } else if (state === 'close') {
        this.connected = false;
        await this.updateSession({ status: 'disconnected', qr: null });
      } else if (state === 'connecting') {
        this.connected = false;
        await this.updateSession({ status: this.lastQr ? 'qr_ready' : 'connecting', qr: this.lastQr });
      }
      return;
    }

    if (event === 'QRCODE_UPDATED') {
      const qr = data?.qrcode?.base64 || data?.base64 || null;
      if (qr) {
        this.lastQr = qr;
        this.connected = false;
        await this.updateSession({ status: 'qr_ready', qr });
      }
      return;
    }

    if (event === 'MESSAGES_UPSERT') {
      const msg = Array.isArray(data) ? data[0] : data;
      if (!msg) return;
      const msgId = String(msg?.key?.id || '');
      if (msgId) {
        if (this.processedIds.has(msgId)) return;
        this.processedIds.add(msgId);
        if (this.processedIds.size > 500) {
          const first = this.processedIds.values().next().value;
          if (first) this.processedIds.delete(first);
        }
      }

      const remoteJid = String(msg?.key?.remoteJid || '');
      if (remoteJid.endsWith('@g.us') || remoteJid === 'status@broadcast') return;

      const pnJid = String(
        msg?.key?.senderPn || msg?.key?.participantPn || msg?.key?.remoteJidAlt || ''
      );
      const preferredJid = pnJid.includes('@s.whatsapp.net') ? pnJid : remoteJid;
      const rawDigits = preferredJid.replace(/\D/g, '');
      const senderLast10 = rawDigits.length >= 10 ? rawDigits.slice(-10) : rawDigits;
      const replyNumber = rawDigits.length >= 10 ? rawDigits : remoteJid.split('@')[0];

      const text = (
        msg?.message?.conversation ||
        msg?.message?.extendedTextMessage?.text ||
        msg?.message?.imageMessage?.caption ||
        ''
      ).trim();
      if (!senderLast10 || !text) return;

      // Anti-loop guard for bot's own outgoing Copilot messages
      if (text.startsWith('🤖 *TOLAND Admin Copilot*')) return;

      const authorizedCopilotPhones = new Set([
        ...config.SUPER_ADMIN_LAST10.split(',')
          .map((s) => s.replace(/\D/g, '').slice(-10))
          .filter(Boolean),
        '8797186001',
        '9798380676',
        '7061525545',
        '9162068721',
      ]);

      const isAuthorizedCopilot = authorizedCopilotPhones.has(senderLast10);

      const connectedLast10 = String(this.connectedPhone || '').replace(/\D/g, '').slice(-10);
      const isSelfChat = Boolean(msg?.key?.fromMe && connectedLast10 && senderLast10 === connectedLast10);

      // Ignore regular outbound messages; allow fromMe only if self-chat on authorized number
      if (msg?.key?.fromMe && !(isAuthorizedCopilot && isSelfChat)) return;

      if (isAuthorizedCopilot) {
        console.log(`[Evolution Copilot] Query from ${senderLast10}: "${text.slice(0, 60)}"`);
        await this.processSuperAdminCopilot(replyNumber, senderLast10, text);
        return;
      }

      if (msg?.key?.fromMe) return;

      await query(
        `INSERT INTO public.wa_messages (direction, phone, body, priority, status, metadata, created_at)
         VALUES ('inbound', $1, $2, 2, 'received', $3::jsonb, NOW())`,
        [
          replyNumber,
          text,
          JSON.stringify({
            provider: 'evolution',
            provider_message_id: msg?.key?.id || null,
            push_name: msg?.pushName || null,
          }),
        ]
      ).catch((err) => console.error('[Evolution Webhook] Failed to log inbound message:', err));
    }
  }

  private async processSuperAdminCopilot(
    replyPhone: string,
    senderLast10: string,
    text: string
  ): Promise<void> {
    try {
      await this.sendPresence(replyPhone, 'composing');
      const apiUrl = `${config.WEB_APP_URL.replace(/\/$/, '')}/api/admin/whatsapp/super-admin-copilot`;
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-bridge-secret': config.WHATSAPP_BRIDGE_SECRET,
        },
        body: JSON.stringify({
          sender_phone: senderLast10,
          message: text,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as any;
      console.log(
        `[Evolution Copilot] status=${res.status} engine=${data?.engine || 'unknown'} model=${data?.gemini_model || 'none'}`
      );
      const replyBody =
        res.ok && data?.reply
          ? String(data.reply)
          : `🤖 *TOLAND Admin Copilot*\n\nLive data fetch error: ${data?.error || `HTTP ${res.status}`}`;

      await this.sendMessage(replyPhone, replyBody);

      if (res.ok && Array.isArray(data?.media_images)) {
        for (const img of data.media_images.slice(0, 3)) {
          if (img?.url) {
            await this.sendImage(replyPhone, String(img.url), img.caption ? String(img.caption) : undefined);
          }
        }
      }

      if (res.ok && Array.isArray(data?.media_documents)) {
        for (const doc of data.media_documents.slice(0, 3)) {
          if (!doc?.base64 || !doc?.fileName) continue;
          const mime = String(doc.mimetype || 'application/octet-stream');
          const caption = doc.caption ? String(doc.caption) : undefined;
          if (mime.startsWith('image/')) {
            await this.sendImage(replyPhone, String(doc.base64), caption);
          } else {
            const buf = Buffer.from(String(doc.base64), 'base64');
            await this.sendDocument(replyPhone, buf, String(doc.fileName), mime, caption);
          }
        }
      }
    } catch (err: any) {
      console.error('[Evolution Copilot] Error:', err);
      await this.sendMessage(
        replyPhone,
        `🤖 *TOLAND Admin Copilot*\n\nError processing query: ${err?.message || 'Unknown error'}`
      );
    }
  }
}

export const evolutionProvider = new EvolutionApiProvider();
