import makeWASocket, {
  BufferJSON,
  CacheStore,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  proto,
  WASocket,
  Browsers,
} from '@whiskeysockets/baileys';
import QRCode from 'qrcode';
import pino from 'pino';
import { query } from '../db/pool';
import { usePostgresAuthState } from '../db/auth-state';
import { config } from '../config';
import { WhatsAppProvider, SendResult } from '../providers/types';

const socketLogger = pino({ level: 'warn' });

/**
 * Bounded in-memory TTL store implementing Baileys CacheStore interface
 * for msgRetryCounterCache and userDevicesCache without extra native deps.
 */
class MemoryCacheStore implements CacheStore {
  private map = new Map<string, { value: unknown; expiresAt: number }>();

  constructor(private readonly ttlMs: number, private readonly maxSize = 2000) {}

  get<T>(key: string): T | undefined {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.map.delete(key);
      return undefined;
    }
    return entry.value as T;
  }

  set<T>(key: string, value: T): void {
    if (this.map.size >= this.maxSize) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey) this.map.delete(oldestKey);
    }
    this.map.set(key, { value, expiresAt: Date.now() + this.ttlMs });
  }

  del(key: string): void {
    this.map.delete(key);
  }

  flushAll(): void {
    this.map.clear();
  }
}

// Deep recursive unwrapper for modern WhatsApp messages (ephemeral, viewOnce, interactive buttons)
export function extractMessageContent(rawMessage: proto.IMessage | null | undefined): string {
  if (!rawMessage) return '';

  let message: any = rawMessage;

  // Recursively unwrap ephemeral, viewOnce, documentWithCaption, etc.
  for (let i = 0; i < 5; i++) {
    if (message?.ephemeralMessage?.message) {
      message = message.ephemeralMessage.message;
    } else if (message?.viewOnceMessage?.message) {
      message = message.viewOnceMessage.message;
    } else if (message?.viewOnceMessageV2?.message) {
      message = message.viewOnceMessageV2.message;
    } else if (message?.documentWithCaptionMessage?.message) {
      message = message.documentWithCaptionMessage.message;
    } else {
      break;
    }
  }

  return (
    message.conversation ||
    message.extendedTextMessage?.text ||
    message.imageMessage?.caption ||
    message.videoMessage?.caption ||
    message.documentMessage?.caption ||
    message.buttonsResponseMessage?.selectedDisplayText ||
    message.buttonsResponseMessage?.selectedButtonId ||
    message.listResponseMessage?.title ||
    message.listResponseMessage?.singleSelectReply?.selectedRowId ||
    message.templateButtonReplyMessage?.selectedDisplayText ||
    message.templateButtonReplyMessage?.selectedId ||
    ''
  ).trim();
}

export class BaileysWhatsAppService implements WhatsAppProvider {
  public name = 'baileys';
  private sock: WASocket | null = null;
  private isConnecting = false;
  private reconnectAttempts = 0;
  private clearCredsFn: (() => Promise<void>) | null = null;
  private messageStore = new Map<string, proto.IMessage>();
  private msgRetryCounterCache = new MemoryCacheStore(60 * 60 * 1000, 2000);
  private userDevicesCache = new MemoryCacheStore(5 * 60 * 1000, 1000);
  private lastAutoReplyMap = new Map<string, number>();
  private sentBotMessageIds = new MemoryCacheStore(10 * 60 * 1000, 1000);

  constructor() {}

  public isConnected(): boolean {
    return this.sock !== null && !this.isConnecting;
  }

  // Format phone to WhatsApp JID: 919876543210 -> 919876543210@s.whatsapp.net (preserve @lid or @s.whatsapp.net if present)
  public formatJid(phone: string): string {
    if (phone.includes('@')) {
      return phone;
    }
    const clean = phone.replace(/[^0-9]/g, '');
    const normalized = clean.length === 10 ? `91${clean}` : clean;
    return `${normalized}@s.whatsapp.net`;
  }

  // Request 8-digit Pairing Code alternative to QR
  public async requestPairingCode(phone: string): Promise<string> {
    if (!this.sock) {
      console.log('[Baileys] Socket was null on requestPairingCode. Initializing fresh socket...');
      this.isConnecting = false;
      await this.start();
      // Wait up to 10 seconds for this.sock to be instantiated
      for (let i = 0; i < 20; i++) {
        if (this.sock) break;
        await new Promise((r) => setTimeout(r, 500));
      }
    }
    if (!this.sock) {
      throw new Error('WhatsApp service is starting up. Please click again in a few seconds.');
    }
    let clean = phone.replace(/[^0-9]/g, '');
    if (clean.length === 10) {
      clean = `91${clean}`;
    }
    const code = await this.sock.requestPairingCode(clean);
    return code;
  }

  private cleanupSocket(): void {
    if (this.sock) {
      try {
        this.sock.ev.removeAllListeners('connection.update');
        this.sock.ev.removeAllListeners('creds.update');
        this.sock.ev.removeAllListeners('messages.upsert');
        this.sock.end(undefined);
      } catch (err) {
        console.error('[Baileys] Error ending socket:', err);
      }
      this.sock = null;
    }
  }

  // Force manual reconnect & fresh QR generation
  public async reconnect(): Promise<void> {
    console.log('[Baileys] Manual reconnect triggered');
    this.cleanupSocket();
    this.isConnecting = false;
    this.reconnectAttempts = 0;
    if (this.clearCredsFn) {
      try {
        await this.clearCredsFn();
      } catch (e) {
        console.error('[Baileys] Error clearing creds on reconnect:', e);
      }
    }
    await this.updateSession({ status: 'connecting', qr: null, connected_phone: null });
    await this.start();
  }

  // Update session record in Postgres for admin panel Realtime visibility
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
      console.error('[WhatsAppService] Error updating wa_sessions in DB:', err);
    }
  }

  // Initialize and start Baileys connection
  public async start(): Promise<void> {
    if (this.isConnecting) return;
    this.isConnecting = true;

    // Ensure any previously lingering socket or event listeners are destroyed before making a new socket
    this.cleanupSocket();

    try {
      await this.updateSession({ status: 'connecting' });
      const { state, saveCreds, clearCreds } = await usePostgresAuthState(config.WHATSAPP_SESSION_ID);
      this.clearCredsFn = clearCreds;

      const { version, isLatest } = await fetchLatestBaileysVersion();
      console.log(`[Baileys] Using WhatsApp Web version v${version.join('.')}, isLatest: ${isLatest}`);

      this.sock = makeWASocket({
        version,
        logger: socketLogger as any,
        printQRInTerminal: false,
        auth: {
          creds: state.creds,
          keys: makeCacheableSignalKeyStore(state.keys, socketLogger as any),
        },
        browser: Browsers.ubuntu('Chrome'),
        syncFullHistory: false,
        connectTimeoutMs: 60000,
        keepAliveIntervalMs: 25000,
        defaultQueryTimeoutMs: 60000,
        retryRequestDelayMs: 350,
        maxMsgRetryCount: 5,
        msgRetryCounterCache: this.msgRetryCounterCache,
        userDevicesCache: this.userDevicesCache,
        markOnlineOnConnect: true,
        // Crucial: getMessage enables Baileys to re-encrypt and answer retry requests,
        // permanently solving "Waiting for this message. This may take a while."
        getMessage: async (key: proto.IMessageKey): Promise<proto.IMessage | undefined> => {
          if (key.id && this.messageStore.has(key.id)) {
            console.log(`[Baileys] Served retry message ${key.id} from in-memory cache`);
            return this.messageStore.get(key.id);
          }
          if (key.id) {
            try {
              const res = await query(
                `SELECT body, metadata FROM public.wa_messages 
                 WHERE metadata->>'provider_message_id' = $1 OR id::text = $1 
                 LIMIT 1`,
                [key.id]
              );
              const row = res.rows[0];
              if (row) {
                if (row.metadata?.raw_message && Object.keys(row.metadata.raw_message).length > 0) {
                  console.log(`[Baileys] Served retry message ${key.id} from DB raw_message proto`);
                  return JSON.parse(
                    JSON.stringify(row.metadata.raw_message),
                    BufferJSON.reviver
                  ) as proto.IMessage;
                }
                if (row.body) {
                  console.log(`[Baileys] Served retry message ${key.id} from DB fallback text`);
                  return {
                    conversation: String(row.body),
                  } as proto.IMessage;
                }
              }
            } catch (err) {
              console.error('[Baileys] Error looking up retry message from DB:', err);
            }
          }
          return undefined;
        },
      });

      // Handle credentials update (token rotation, new keys)
      this.sock.ev.on('creds.update', saveCreds);

      // Handle connection updates
      this.sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          console.log('[Baileys] New QR generated, converting to data URL...');
          try {
            const qrDataUrl = await QRCode.toDataURL(qr);
            await this.updateSession({ status: 'qr_ready', qr: qrDataUrl });
          } catch (e) {
            console.error('[Baileys] Error converting QR to data URL:', e);
          }
        }

        if (connection === 'close') {
          const statusCode = (lastDisconnect?.error as any)?.output?.statusCode;
          console.warn(`[Baileys] Connection closed. StatusCode: ${statusCode}`);

          this.cleanupSocket();
          this.isConnecting = false;

          if (statusCode === DisconnectReason.loggedOut) {
            console.warn('[Baileys] Device logged out or QR session timed out (401). Clearing credentials & restarting fresh session in 3s...');
            if (this.clearCredsFn) {
              try {
                await this.clearCredsFn();
              } catch (e) {
                console.error('[Baileys] Error clearing creds:', e);
              }
            }
            await this.updateSession({ status: 'connecting', qr: null, connected_phone: null });
            this.reconnectAttempts = 0;
            setTimeout(() => this.start(), 3000);
          } else if (statusCode === DisconnectReason.restartRequired || statusCode === 515) {
            console.log('[Baileys] Restart required (515) after pairing sync. Restarting immediately...');
            this.reconnectAttempts = 0;
            setTimeout(() => this.start(), 1000);
          } else if (statusCode === DisconnectReason.connectionReplaced || statusCode === 440) {
            console.warn('[Baileys] Connection replaced (440). Waiting 15s to let dominant session settle...');
            this.reconnectAttempts = 0;
            setTimeout(() => {
              if (!this.sock && !this.isConnecting) {
                this.start();
              }
            }, 15000);
          } else {
            this.reconnectAttempts++;
            const delayMs = Math.min(3000 * Math.pow(1.5, this.reconnectAttempts), 30000);
            console.log(`[Baileys] Reconnecting in ${delayMs / 1000}s (attempt ${this.reconnectAttempts})...`);
            await this.updateSession({ status: 'connecting', qr: null });
            setTimeout(() => this.start(), delayMs);
          }
        } else if (connection === 'open') {
          this.isConnecting = false;
          this.reconnectAttempts = 0;
          const phoneJid =
            this.sock?.user?.id ||
            (this.sock?.authState?.creds?.me as any)?.id ||
            '';
          const phone = phoneJid.split(':')[0].replace(/[^0-9]/g, '');
          console.log(`[Baileys] Successfully connected! Account phone: ${phone}`);
          await this.updateSession({
            status: 'connected',
            qr: null,
            connected_phone: phone || null,
          });
        }
      });

      // Handle inbound & outbound message upserts to populate messageStore for retry decryption
      this.sock.ev.on('messages.upsert', async ({ messages, type }) => {
        for (const msg of messages) {
          if (msg.key?.id && msg.message) {
            this.messageStore.set(msg.key.id, msg.message);
            if (this.messageStore.size > 1000) {
              const firstKey = this.messageStore.keys().next().value;
              if (firstKey) this.messageStore.delete(firstKey);
            }
          }
        }

        // Allow 'notify' and fresh unhandled messages from 'append' (within 90s)
        if (type !== 'notify' && type !== 'append') return;

        for (const msg of messages) {
          if (!msg.message || msg.key.fromMe) continue;

          // Anti-loop guard: never process messages sent by this bridge itself
          if (msg.key?.id && this.sentBotMessageIds.get(msg.key.id)) continue;

          // If 'append', only process newly arrived fresh messages, skip old history
          if (type === 'append') {
            const msgTimestamp = Number(msg.messageTimestamp || 0) * 1000;
            if (msgTimestamp > 0 && Date.now() - msgTimestamp > 90000) continue;
          }

          const remoteJid = msg.key.remoteJid || '';
          if (remoteJid.includes('@g.us') || remoteJid.includes('broadcast') || remoteJid === 'status@broadcast') continue;

          // Resolve actual phone for CRM/DB attribution, while keeping replyTarget on the inbound JID channel
          // so Signal E2EE session (@lid or @s.whatsapp.net) stays consistent without session split.
          const keyAny = msg.key as any;
          const pnJid =
            keyAny.senderPn ||
            keyAny.participantPn ||
            keyAny.remoteJidAlt ||
            '';
          let preferredJid = pnJid.includes('@s.whatsapp.net') ? pnJid : remoteJid;
          if (!pnJid.includes('@s.whatsapp.net') && remoteJid.endsWith('@lid')) {
            try {
              const lidMap = (this.sock as any)?.signalRepository?.lidMapping;
              if (lidMap && typeof lidMap.getPNForLID === 'function') {
                const mappedPn = await lidMap.getPNForLID(remoteJid);
                if (mappedPn) preferredJid = String(mappedPn);
              }
            } catch {
              // Non-fatal fallback
            }
          }
          const cleanDigits = preferredJid.replace(/[^0-9]/g, '');
          const senderPhone = cleanDigits.length >= 10 ? cleanDigits.slice(-10) : cleanDigits;
          const replyTarget = remoteJid;

          // Extract text using deep recursive unwrapper (handles ephemeral, viewOnce, interactive buttons)
          const text = extractMessageContent(msg.message);
          if (!text) continue;

          // Extra anti-loop guard for bot replies
          if (text.trim().startsWith('🤖 *TOLAND Admin Copilot*')) continue;

          // Route inbound messages from authorized Super Admin Copilot numbers to Realtime Business Copilot
          const authorizedCopilotPhones = new Set([
            ...config.SUPER_ADMIN_LAST10.split(',')
              .map((s) => s.replace(/\D/g, '').slice(-10))
              .filter(Boolean),
            '8797186001',
            '9798380676',
            '7061525545',
            '9162068721',
          ]);
          if (authorizedCopilotPhones.has(senderPhone)) {
            console.log(`[Baileys] Super Admin Copilot query from ${senderPhone} (${replyTarget}): "${text}"`);
            await this.processSuperAdminCopilot(replyTarget, senderPhone, text, msg);
            continue;
          }

          const pushName = msg.pushName || undefined;
          console.log(`[Baileys] Inbound message from ${senderPhone} (${replyTarget}): "${text}"`);

          // 1. Record inbound message in database
          try {
            await query(
              `INSERT INTO public.wa_messages (direction, phone, body, status, created_at)
               VALUES ('inbound', $1, $2, 'delivered', NOW())`,
              [senderPhone, text]
            );
          } catch (e) {
            console.error('[Baileys] Error saving inbound message:', e);
          }

          // 2. Anti-Ban Opt-out & Opt-in commands
          const cleanText = text.trim().toUpperCase();
          if (cleanText === 'STOP' || cleanText === 'UNSUBSCRIBE' || cleanText === 'बंद') {
            await query(
              `INSERT INTO public.wa_optouts (phone, reason, created_at)
               VALUES ($1, 'user_reply_stop', NOW())
               ON CONFLICT (phone) DO NOTHING`,
              [senderPhone]
            );
            await this.sendMessage(
              replyTarget,
              'You have successfully unsubscribed from TOLAND promotional updates. Reply START or शुरू to opt in again.'
            );
            continue;
          }

          if (cleanText === 'START' || cleanText === 'शुरू') {
            await query('DELETE FROM public.wa_optouts WHERE phone = $1', [senderPhone]);
            await this.sendMessage(
              replyTarget,
              'Welcome back! You have resubscribed to TOLAND updates and offers.'
            );
            continue;
          }

          // 3. Auto-reply rules evaluation & Gemini AI Fallback
          await this.processAutoReply(replyTarget, senderPhone, text, pushName, msg);
        }
      });
    } catch (err) {
      console.error('[Baileys] Failed to initialize socket:', err);
      this.isConnecting = false;
      await this.updateSession({ status: 'disconnected' });
      setTimeout(() => this.start(), 10000);
    }
  }

  // Super Admin WhatsApp Copilot (Self-Chat & Owner Direct Queries -> Live App Snapshot)
  private async processSuperAdminCopilot(
    replyTarget: string,
    senderPhone: string,
    text: string,
    incomingMsg?: proto.IWebMessageInfo
  ): Promise<void> {
    try {
      await this.sendPresence(replyTarget, 'composing');
      const apiUrl = `${config.WEB_APP_URL.replace(/\/$/, '')}/api/admin/whatsapp/super-admin-copilot`;
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-bridge-secret': config.WHATSAPP_BRIDGE_SECRET,
        },
        body: JSON.stringify({
          sender_phone: senderPhone,
          message: text,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as any;
      console.log(
        `[Baileys Super Admin Copilot] status=${res.status} engine=${data?.engine || 'unknown'} model=${data?.gemini_model || 'none'} err=${data?.gemini_error || 'none'}`
      );
      const replyBody =
        res.ok && data?.reply
          ? String(data.reply)
          : `🤖 *TOLAND Admin Copilot*\n\nLive data fetch error: ${data?.error || `HTTP ${res.status}`}`;

      await this.sendMessage(replyTarget, replyBody, incomingMsg);

      if (res.ok && Array.isArray(data?.media_images)) {
        for (const img of data.media_images.slice(0, 3)) {
          if (img?.url) {
            await this.sendImage(replyTarget, String(img.url), img.caption ? String(img.caption) : undefined, incomingMsg);
          }
        }
      }

      if (res.ok && Array.isArray(data?.media_documents)) {
        for (const doc of data.media_documents.slice(0, 3)) {
          if (!doc?.base64 || !doc?.fileName) continue;
          const fileBuf = Buffer.from(String(doc.base64), 'base64');
          const mime = String(doc.mimetype || 'application/octet-stream');
          const caption = doc.caption ? String(doc.caption) : undefined;
          if (mime.startsWith('image/')) {
            const imgRes = await this.sendImageBuffer(replyTarget, fileBuf, caption, incomingMsg);
            console.log(`[Baileys Super Admin Copilot] sendImageBuffer(${doc.fileName}):`, imgRes);
          } else {
            const docRes = await this.sendDocument(replyTarget, fileBuf, String(doc.fileName), mime, caption, incomingMsg);
            console.log(`[Baileys Super Admin Copilot] sendDocument(${doc.fileName}):`, docRes);
          }
        }
      }
    } catch (err: any) {
      console.error('[Baileys Super Admin Copilot Error]:', err);
      await this.sendMessage(
        replyTarget,
        `🤖 *TOLAND Admin Copilot*\n\nCould not reach live API right now (${err?.message || 'network error'}).`,
        incomingMsg
      );
    }
  }

  // Auto-reply processor matching keywords against wa_autoreply_rules with Gemini AI fallback
  private async processAutoReply(
    replyTarget: string,
    senderPhone: string,
    text: string,
    pushName?: string,
    incomingMsg?: proto.IWebMessageInfo
  ): Promise<void> {
    try {
      const settingsRes = await query('SELECT autoreply_enabled FROM public.wa_settings LIMIT 1');
      const isEnabled = settingsRes.rows[0]?.autoreply_enabled ?? true;
      if (!isEnabled) {
        console.log('[Baileys AutoReply] Skipped: autoreply_enabled is false in wa_settings.');
        return;
      }

      // Anti-spam cooldown: max 1 auto-reply per phone every 20 seconds
      const now = Date.now();
      const lastSent = this.lastAutoReplyMap.get(senderPhone) || 0;
      if (now - lastSent < 20000) {
        console.log(`[Baileys AutoReply] Cooldown active for ${senderPhone}. Skipping duplicate trigger.`);
        return;
      }

      const rulesRes = await query(
        `SELECT r.keyword, r.match_type, r.reply_template_key, t.body
         FROM public.wa_autoreply_rules r
         LEFT JOIN public.wa_templates t ON r.reply_template_key = t.key
         WHERE r.is_active = true
         ORDER BY r.created_at ASC`
      );

      const normalizedText = text.toLowerCase().trim();
      let matched = false;

      for (const rule of rulesRes.rows) {
        const keyword = (rule.keyword || '').trim();
        if (!keyword) continue;

        // Support comma-separated synonyms (e.g. "HI , HELLO , HYE , GOOD MORNING")
        const tokens = keyword
          .split(',')
          .map((k: string) => k.trim().toLowerCase())
          .filter(Boolean);

        let matches = false;
        if (rule.match_type === 'exact') {
          matches = tokens.some((token: string) => normalizedText === token);
        } else if (rule.match_type === 'regex') {
          try {
            matches = tokens.some((token: string) => new RegExp(token, 'i').test(text));
          } catch (regexErr) {
            console.warn(`[Baileys] Invalid regex in auto-reply rule "${keyword}":`, regexErr);
          }
        } else {
          // 'contains'
          matches = tokens.some((token: string) => normalizedText.includes(token));
        }

        if (matches) {
          matched = true;
          this.lastAutoReplyMap.set(senderPhone, now);

          // Resolve buyer name from CRM or WhatsApp pushName
          let buyerName = pushName || 'Valued Customer';
          try {
            const last10 = senderPhone.replace(/\D/g, '').slice(-10);
            if (last10.length === 10) {
              const crmRes = await query(
                `SELECT name FROM public.customers_crm WHERE phone LIKE $1 LIMIT 1`,
                [`%${last10}`]
              );
              if (crmRes.rows[0]?.name) {
                buyerName = crmRes.rows[0].name;
              }
            }
          } catch {}

          const defaultGreeting =
            `Namaste {{name}}! Welcome to *TOLAND Denim Pvt. Ltd.* (Nalanda, Bihar).\n\n` +
            `• Shop Factory-Direct Denim: https://toland-web.vercel.app/products\n` +
            `• Track Your Order: https://toland-web.vercel.app/track-order\n` +
            `• Bulk Wholesale Rates (50+ pcs): https://toland-web.vercel.app/b2b\n\n` +
            `Our factory desk team will assist you shortly!`;

          const rawBody = rule.body || defaultGreeting;
          const resolvedBody = rawBody
            .replace(/\{\{\s*name\s*\}\}/gi, buyerName)
            .replace(/\{\{\s*customer_name\s*\}\}/gi, buyerName)
            .replace(/\{\{\s*1\s*\}\}/g, buyerName)
            .replace(/\{\{\s*phone\s*\}\}/gi, senderPhone);

          console.log(`[Baileys AutoReply] Rule matched (${rule.match_type}: "${rule.keyword}") for ${senderPhone}`);

          if (this.isConnected()) {
            await this.sendPresence(replyTarget, 'composing');
            await new Promise((r) => setTimeout(r, 1200));
            const sendRes = await this.sendMessage(replyTarget, resolvedBody, incomingMsg);

            await query(
              `INSERT INTO public.wa_messages (direction, phone, body, priority, template_key, status, sent_at, metadata, created_at)
               VALUES ('outbound', $1, $2, 2, NULL, $3, $4, $5::jsonb, NOW())`,
              [
                senderPhone,
                resolvedBody,
                sendRes.success ? 'sent' : 'queued',
                sendRes.success ? new Date() : null,
                JSON.stringify({
                  auto_reply_rule: rule.keyword,
                  provider_message_id: sendRes.messageId || null,
                  raw_message: sendRes.rawMessage || null,
                }),
              ]
            );
          } else {
            // Queue auto-reply so queueWorker dispatches as soon as socket connects
            await query(
              `INSERT INTO public.wa_messages (direction, phone, body, priority, template_key, status, metadata, created_at)
               VALUES ('outbound', $1, $2, 2, NULL, 'queued', $3::jsonb, NOW())`,
              [
                senderPhone,
                resolvedBody,
                JSON.stringify({ auto_reply_rule: rule.keyword }),
              ]
            );
          }
          break;
        }
      }

      // If no explicit keyword rule matched, trigger Gemini AI Natural Assistant!
      if (!matched) {
        this.lastAutoReplyMap.set(senderPhone, now);
        await this.processGeminiAiAutoReply(replyTarget, senderPhone, text, pushName, incomingMsg);
      }
    } catch (err) {
      console.error('[Baileys] Error processing auto-reply:', err);
    }
  }

  // Natural Gemini AI Auto-Reply fallback using live order & catalog context
  private async processGeminiAiAutoReply(
    replyTarget: string,
    senderPhone: string,
    text: string,
    pushName?: string,
    incomingMsg?: proto.IWebMessageInfo
  ): Promise<void> {
    try {
      let buyerName = pushName || 'Valued Customer';
      let orderContext = 'No recent order found.';
      const last10 = senderPhone.replace(/\D/g, '').slice(-10);

      if (last10.length === 10) {
        try {
          const crmRes = await query(
            `SELECT name FROM public.customers_crm WHERE phone LIKE $1 LIMIT 1`,
            [`%${last10}`]
          );
          if (crmRes.rows[0]?.name) buyerName = crmRes.rows[0].name;

          const orderRes = await query(
            `SELECT order_no, status, total, payment_method, address_snapshot->>'city' as city, notes 
             FROM public.orders 
             WHERE address_snapshot->>'phone' LIKE $1 
             ORDER BY created_at DESC 
             LIMIT 1`,
            [`%${last10}`]
          );
          const o = orderRes.rows[0];
          if (o) {
            orderContext = `Latest Order: #${o.order_no}, Status: ${o.status}, Total: ₹${o.total} (${o.payment_method}), City: ${o.city || 'N/A'}. Notes: ${o.notes || 'None'}.`;
          }
        } catch (dbErr) {
          console.warn('[Baileys AutoReply] DB context lookup warning:', dbErr);
        }
      }

      const geminiKey =
        config.GEMINI_API_KEY ||
        process.env.GEMINI_API_KEY ||
        process.env.GOOGLE_API_KEY ||
        '';

      let aiReplyText = '';

      if (geminiKey) {
        const systemPrompt = `
You are the official WhatsApp AI Concierge for "TOLAND DENIM & APPAREL", an authentic direct-to-consumer and wholesale denim manufacturing brand located in Nalanda, Bihar, India.

Key Brand Facts:
- We manufacture premium jeans in-house at our Nalanda factory.
- Fits: Slim Fit, Regular Straight, Relaxed Comfort.
- Washes: Raw Indigo, Mid-Blue Whiskered, Vintage Tint, Deep Black.
- Pricing: Direct factory pricing ₹699 - ₹999 (MRP ₹1,499+).
- Free delivery over ₹999 across India. Dispatched within 24 hours.
- 7-day easy doorstep return & size exchange.
- Store Link: https://toland-web.vercel.app/products
- Track Order: https://toland-web.vercel.app/track-order
- Wholesale (50+ pcs): https://toland-web.vercel.app/b2b

Customer Details:
- Name: ${buyerName}
- Phone: ${senderPhone}
- Context: ${orderContext}

Instructions:
- Reply in polite, warm, natural Hinglish (conversational Hindi + English).
- Keep it concise (2-4 lines max), suitable for a WhatsApp message.
- If asking about order status or delivery, use the provided order context accurately.
- If asking about sizes, styles, prices, or orders, help them guide with links.
- If wholesale inquiry, share https://toland-web.vercel.app/b2b.
- Do not use markdown headers (###), just friendly emojis and bullet points.
`;

        const models = ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-flash-latest'];
        for (const m of models) {
          try {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${geminiKey}`;
            const gRes = await fetch(url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ parts: [{ text: systemPrompt }, { text: `Customer says: "${text}"` }] }],
                generationConfig: { temperature: 0.2, maxOutputTokens: 250 },
              }),
            });
            if (gRes.ok) {
              const gData = await gRes.json();
              const candidate = gData?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
              if (candidate) {
                aiReplyText = candidate;
                break;
              }
            }
          } catch (e) {
            console.warn(`[Baileys AutoReply] Gemini error on model ${m}:`, e);
          }
        }
      }

      if (!aiReplyText) {
        aiReplyText =
          `Namaste ${buyerName}! 🙏\n\n` +
          `Welcome to *TOLAND Denim* (Nalanda Manufacturing Unit).\n\n` +
          `• Shop Factory-Direct Jeans: https://toland-web.vercel.app/products\n` +
          `• Track Your Order: https://toland-web.vercel.app/track-order\n` +
          `• Bulk Wholesale Rates (50+ pcs): https://toland-web.vercel.app/b2b\n\n` +
          `Hamari factory support team aapke message ka review kar rahi hai aur jald reply karegi!`;
      }

      if (this.isConnected()) {
        await this.sendPresence(replyTarget, 'composing');
        await new Promise((r) => setTimeout(r, 1200));
        const sendRes = await this.sendMessage(replyTarget, aiReplyText, incomingMsg);

        await query(
          `INSERT INTO public.wa_messages (direction, phone, body, priority, template_key, status, sent_at, metadata, created_at)
           VALUES ('outbound', $1, $2, 2, NULL, $3, $4, $5::jsonb, NOW())`,
          [
            senderPhone,
            aiReplyText,
            sendRes.success ? 'sent' : 'queued',
            sendRes.success ? new Date() : null,
            JSON.stringify({
              auto_reply_type: 'gemini_ai_fallback',
              inbound_message: text,
              provider_message_id: sendRes.messageId || null,
              raw_message: sendRes.rawMessage || null,
            }),
          ]
        );
        console.log(`[Baileys AutoReply] Gemini AI auto-reply sent to ${senderPhone}`);
      } else {
        await query(
          `INSERT INTO public.wa_messages (direction, phone, body, priority, template_key, status, metadata, created_at)
           VALUES ('outbound', $1, $2, 2, NULL, 'queued', $3::jsonb, NOW())`,
          [
            senderPhone,
            aiReplyText,
            JSON.stringify({ auto_reply_type: 'gemini_ai_fallback', inbound_message: text }),
          ]
        );
      }
    } catch (err) {
      console.error('[Baileys] Error in processGeminiAiAutoReply:', err);
    }
  }

  private isSessionBadRequestError(err: any): boolean {
    const msg = String(err?.message || '').toLowerCase();
    const code = Number(err?.data ?? err?.output?.statusCode ?? 0);
    return (
      msg.includes('bad-request') ||
      msg.includes('not-acceptable') ||
      msg.includes('precondition') ||
      msg.includes('session') ||
      code === 400
    );
  }

  private async resolveAndRefreshSession(phone: string, jid: string): Promise<{ jid: string; exists: boolean }> {
    if (!this.sock) return { jid, exists: false };
    const bareUser = jid.split('@')[0];
    try {
      this.userDevicesCache.del(bareUser);
      this.userDevicesCache.del(jid);
    } catch {
      // ignore cache eviction errors
    }

    let resolvedJid = jid;
    try {
      const checkPhone = phone.includes('@') ? bareUser : phone.replace(/[^0-9]/g, '');
      const normalized = checkPhone.length === 10 ? `91${checkPhone}` : checkPhone;
      const onWa = await this.sock.onWhatsApp(normalized);
      if (Array.isArray(onWa) && onWa.length > 0) {
        if (!onWa[0].exists) {
          return { jid: resolvedJid, exists: false };
        }
        if (onWa[0].jid) {
          resolvedJid = onWa[0].jid;
        }
      }
    } catch (e) {
      console.warn(`[Baileys] onWhatsApp lookup warning for ${phone}:`, e);
    }

    try {
      await this.sock.assertSessions([resolvedJid], true);
      console.log(`[Baileys] Force-refreshed Signal session for ${resolvedJid}`);
    } catch (e) {
      console.warn(`[Baileys] assertSessions refresh warning for ${resolvedJid}:`, e);
    }

    return { jid: resolvedJid, exists: true };
  }

  // Send message implementation with optional quoted message for @lid context
  // and automatic Signal session recovery on Baileys assertSessions bad-request (400)
  public async sendMessage(
    phone: string,
    text: string,
    quoted?: proto.IWebMessageInfo
  ): Promise<SendResult> {
    if (!this.sock) {
      return { success: false, error: 'WhatsApp service not connected' };
    }

    const jid = this.formatJid(phone);
    const safeQuoted = quoted?.key?.remoteJid === jid ? { quoted } : undefined;

    try {
      const res = await this.sock.sendMessage(jid, { text }, safeQuoted);

      if (res?.key?.id) {
        this.sentBotMessageIds.set(res.key.id, true);
      }
      if (res?.key?.id && res.message) {
        this.messageStore.set(res.key.id, res.message);
        if (this.messageStore.size > 1000) {
          const firstKey = this.messageStore.keys().next().value;
          if (firstKey) this.messageStore.delete(firstKey);
        }
      }

      const serializableRaw = res?.message
        ? JSON.parse(JSON.stringify(res.message, BufferJSON.replacer))
        : undefined;

      void query(`UPDATE public.wa_sessions SET last_seen = NOW(), updated_at = NOW() WHERE id = '00000000-0000-0000-0000-000000000001'`).catch(() => {});

      return {
        success: true,
        messageId: res?.key?.id ?? undefined,
        rawMessage: serializableRaw,
      };
    } catch (err: any) {
      console.error(`[Baileys] Error sending message to ${phone}:`, err);

      if (this.isSessionBadRequestError(err) && this.sock) {
        console.warn(`[Baileys] Attempting session refresh & retry for ${phone} after bad-request...`);
        try {
          const { jid: refreshedJid, exists } = await this.resolveAndRefreshSession(phone, jid);
          if (!exists) {
            return {
              success: false,
              error: `Phone number ${phone} is not registered on WhatsApp`,
            };
          }
          const retryQuoted = quoted?.key?.remoteJid === refreshedJid ? { quoted } : undefined;
          const retryRes = await this.sock.sendMessage(refreshedJid, { text }, retryQuoted);

          if (retryRes?.key?.id) {
            this.sentBotMessageIds.set(retryRes.key.id, true);
          }
          if (retryRes?.key?.id && retryRes.message) {
            this.messageStore.set(retryRes.key.id, retryRes.message);
            if (this.messageStore.size > 1000) {
              const firstKey = this.messageStore.keys().next().value;
              if (firstKey) this.messageStore.delete(firstKey);
            }
          }

          const retryRaw = retryRes?.message
            ? JSON.parse(JSON.stringify(retryRes.message, BufferJSON.replacer))
            : undefined;

          void query(`UPDATE public.wa_sessions SET last_seen = NOW(), updated_at = NOW() WHERE id = '00000000-0000-0000-0000-000000000001'`).catch(() => {});
          console.log(`[Baileys] Retry succeeded after session refresh for ${refreshedJid}`);

          return {
            success: true,
            messageId: retryRes?.key?.id ?? undefined,
            rawMessage: retryRaw,
          };
        } catch (retryErr: any) {
          console.error(`[Baileys] Retry failed for ${phone}:`, retryErr);
          return {
            success: false,
            error: retryErr?.message || err?.message || 'Unknown send error after retry',
          };
        }
      }

      return {
        success: false,
        error: err?.message || 'Unknown send error',
      };
    }
  }

  // Send image attachment via URL with optional caption
  public async sendImage(
    phone: string,
    imageUrl: string,
    caption?: string,
    quoted?: proto.IWebMessageInfo
  ): Promise<SendResult> {
    if (!this.sock) {
      return { success: false, error: 'WhatsApp service not connected' };
    }

    try {
      const jid = this.formatJid(phone);
      const safeQuoted = quoted?.key?.remoteJid === jid ? { quoted } : undefined;
      const res = await this.sock.sendMessage(
        jid,
        { image: { url: imageUrl }, caption },
        safeQuoted
      );

      if (res?.key?.id) {
        this.sentBotMessageIds.set(res.key.id, true);
      }
      return {
        success: true,
        messageId: res?.key?.id ?? undefined,
      };
    } catch (err: any) {
      console.error(`[Baileys] Error sending image to ${phone}:`, err);
      return {
        success: false,
        error: err?.message || 'Unknown sendImage error',
      };
    }
  }

  // Send image attachment from Buffer with optional caption
  public async sendImageBuffer(
    phone: string,
    imageBuffer: Buffer,
    caption?: string,
    quoted?: proto.IWebMessageInfo
  ): Promise<SendResult> {
    if (!this.sock) {
      return { success: false, error: 'WhatsApp service not connected' };
    }

    try {
      const jid = this.formatJid(phone);
      const safeQuoted = quoted?.key?.remoteJid === jid ? { quoted } : undefined;
      const res = await this.sock.sendMessage(
        jid,
        { image: imageBuffer, caption },
        safeQuoted
      );

      if (res?.key?.id) {
        this.sentBotMessageIds.set(res.key.id, true);
      }
      return {
        success: true,
        messageId: res?.key?.id ?? undefined,
      };
    } catch (err: any) {
      console.error(`[Baileys] Error sending image buffer to ${phone}:`, err);
      return {
        success: false,
        error: err?.message || 'Unknown sendImageBuffer error',
      };
    }
  }

  // Send PDF, XLSX, or CSV document attachment with optional caption
  public async sendDocument(
    phone: string,
    documentBuffer: Buffer,
    fileName: string,
    mimetype: string,
    caption?: string,
    quoted?: proto.IWebMessageInfo
  ): Promise<SendResult> {
    if (!this.sock) {
      return { success: false, error: 'WhatsApp service not connected' };
    }

    try {
      const jid = this.formatJid(phone);
      const safeQuoted = quoted?.key?.remoteJid === jid ? { quoted } : undefined;
      const res = await this.sock.sendMessage(
        jid,
        {
          document: documentBuffer,
          fileName,
          mimetype,
          caption: caption || undefined,
        },
        safeQuoted
      );

      if (res?.key?.id) {
        this.sentBotMessageIds.set(res.key.id, true);
      }
      if (res?.key?.id && res.message) {
        this.messageStore.set(res.key.id, res.message);
        if (this.messageStore.size > 1000) {
          const firstKey = this.messageStore.keys().next().value;
          if (firstKey) this.messageStore.delete(firstKey);
        }
      }

      const serializableRaw = res?.message
        ? JSON.parse(JSON.stringify(res.message, BufferJSON.replacer))
        : undefined;

      return {
        success: true,
        messageId: res?.key?.id ?? undefined,
        rawMessage: serializableRaw,
      };
    } catch (err: any) {
      console.error(`[Baileys] Error sending document ${fileName} to ${phone}:`, err);
      return {
        success: false,
        error: err?.message || 'Unknown document send error',
      };
    }
  }

  // Send typing/presence indicator
  public async sendPresence(
    phone: string,
    presence: 'composing' | 'paused' | 'available' | 'unavailable'
  ): Promise<void> {
    if (!this.sock) return;
    try {
      const jid = this.formatJid(phone);
      await this.sock.sendPresenceUpdate(presence, jid);
    } catch (err) {
      // Ignore presence update errors silently
    }
  }

  // Logout device
  public async logout(): Promise<void> {
    try {
      if (this.sock) {
        await this.sock.logout();
        this.sock = null;
      }
      if (this.clearCredsFn) {
        await this.clearCredsFn();
      }
      await this.updateSession({ status: 'disconnected', qr: null, connected_phone: null });
      console.log('[Baileys] Device successfully logged out');
    } catch (err) {
      console.error('[Baileys] Error logging out:', err);
    }
  }
}

export const whatsappService = new BaileysWhatsAppService();
