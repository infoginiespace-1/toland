export interface WhatsAppStatusResult {
  source: 'evolution_live' | 'bridge_live';
  status: 'connected' | 'qr_ready' | 'disconnected';
  connected_phone: string | null;
  qr?: string | null;
  last_seen?: string;
  queue?: any;
  uptime?: number;
}

export function getEvolutionConfig() {
  const url = String(process.env.EVOLUTION_API_URL || '').trim().replace(/\/+$/, '');
  const apiKey = String(
    process.env.EVOLUTION_API_KEY || process.env.WHATSAPP_BRIDGE_SECRET || 'toland_bridge_secret_dev'
  ).trim();
  const instance = String(process.env.EVOLUTION_INSTANCE || '').trim();
  return { url, apiKey, instance, enabled: Boolean(url) };
}

async function resolveEvolutionInstance(url: string, apiKey: string, preferred: string): Promise<string> {
  if (preferred) return preferred;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(`${url}/instance/fetchInstances`, {
      headers: { apikey: apiKey },
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timer);
    if (res.ok) {
      const list = await res.json();
      if (Array.isArray(list) && list.length > 0) {
        const openInst = list.find((i: any) => i?.connectionStatus === 'open');
        return String((openInst || list[0])?.name || 'toland');
      }
    }
  } catch {
    // fallback
  }
  return 'toland';
}

export function normalizeDigitsForWhatsApp(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.startsWith('91') && digits.length === 12) return digits;
  return digits.length >= 10 ? `91${digits.slice(-10)}` : digits;
}

export async function sendWhatsAppOtpDetailed(
  phone: string,
  otp: string
): Promise<{ ok: boolean; mode: 'evolution' | 'bridge'; error?: string }> {
  const evo = getEvolutionConfig();
  const digits = normalizeDigitsForWhatsApp(phone);
  const otpText = `Your TOLAND verification code is *${otp}*.\nValid for 5 minutes. Do not share this code with anyone.`;

  if (evo.enabled) {
    const inst = await resolveEvolutionInstance(evo.url, evo.apiKey, evo.instance);
    let lastErr = 'Evolution API unreachable';

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 25000);
        const res = await fetch(
          `${evo.url}/message/sendText/${encodeURIComponent(inst)}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              apikey: evo.apiKey,
            },
            body: JSON.stringify({ number: digits, text: otpText }),
            signal: controller.signal,
            cache: 'no-store',
          }
        );
        clearTimeout(timeout);
        if (res.ok) {
          return { ok: true, mode: 'evolution' };
        }
        const errBody = await res.json().catch(() => ({}));
        lastErr =
          errBody?.response?.message?.[0] ||
          errBody?.message ||
          errBody?.error ||
          `Evolution API returned HTTP ${res.status}`;
        if (res.status < 500 && res.status !== 408) break;
      } catch (e: any) {
        lastErr = e?.message || 'Evolution API timeout';
      }
    }

    return {
      ok: false,
      mode: 'evolution',
      error: `WhatsApp OTP could not be delivered (${lastErr}). Please ensure Evolution instance "${inst}" is connected.`,
    };
  }

  const bridgeUrl = process.env.WHATSAPP_BRIDGE_URL || 'https://toland-whatsapp-bridge.onrender.com';
  const secret = process.env.WHATSAPP_BRIDGE_SECRET || 'toland_bridge_secret_dev';
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(`${bridgeUrl}/send-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bridge-secret': secret,
      },
      body: JSON.stringify({ phone, otp }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    return { ok: res.ok, mode: 'bridge' };
  } catch {
    return { ok: false, mode: 'bridge' };
  }
}

export async function sendWhatsAppOtp(phone: string, otp: string): Promise<boolean> {
  const res = await sendWhatsAppOtpDetailed(phone, otp);
  return res.ok;
}

export async function sendWhatsAppText(phone: string, text: string): Promise<boolean> {
  const evo = getEvolutionConfig();
  const digits = normalizeDigitsForWhatsApp(phone);
  if (!evo.enabled || !digits) return false;

  try {
    const inst = await resolveEvolutionInstance(evo.url, evo.apiKey, evo.instance);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    const res = await fetch(
      `${evo.url}/message/sendText/${encodeURIComponent(inst)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: evo.apiKey,
        },
        body: JSON.stringify({ number: digits, text }),
        signal: controller.signal,
        cache: 'no-store',
      }
    );
    clearTimeout(timeout);
    return res.ok;
  } catch {
    return false;
  }
}

export async function sendWhatsAppMedia(
  phone: string,
  options: {
    mediatype: 'image' | 'document';
    mimetype: string;
    media: string;
    fileName?: string;
    caption?: string;
  }
): Promise<boolean> {
  const evo = getEvolutionConfig();
  const digits = normalizeDigitsForWhatsApp(phone);
  if (!evo.enabled || !digits || !options.media) return false;

  try {
    const inst = await resolveEvolutionInstance(evo.url, evo.apiKey, evo.instance);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);
    const res = await fetch(
      `${evo.url}/message/sendMedia/${encodeURIComponent(inst)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: evo.apiKey,
        },
        body: JSON.stringify({
          number: digits,
          mediatype: options.mediatype,
          mimetype: options.mimetype,
          caption: options.caption || '',
          media: options.media,
          ...(options.fileName ? { fileName: options.fileName } : {}),
        }),
        signal: controller.signal,
        cache: 'no-store',
      }
    );
    clearTimeout(timeout);
    return res.ok;
  } catch {
    return false;
  }
}

export async function getWhatsAppLiveStatus(timeoutMs = 8000): Promise<WhatsAppStatusResult | null> {
  const evo = getEvolutionConfig();
  if (evo.enabled) {
    try {
      const inst = await resolveEvolutionInstance(evo.url, evo.apiKey, evo.instance);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(
        `${evo.url}/instance/connectionState/${encodeURIComponent(inst)}`,
        {
          headers: { apikey: evo.apiKey },
          signal: controller.signal,
          cache: 'no-store',
        }
      );
      clearTimeout(timeout);
      if (!res.ok) return null;
      const data = await res.json();
      const state = String(data?.instance?.state || '').toLowerCase();
      const mappedStatus: WhatsAppStatusResult['status'] =
        state === 'open'
          ? 'connected'
          : state === 'connecting'
          ? 'qr_ready'
          : 'disconnected';
      return {
        source: 'evolution_live',
        status: mappedStatus,
        connected_phone: data?.instance?.ownerJid
          ? String(data.instance.ownerJid).split('@')[0]
          : null,
        last_seen: new Date().toISOString(),
      };
    } catch {
      return null;
    }
  }

  const bridgeUrl = process.env.WHATSAPP_BRIDGE_URL || 'https://toland-whatsapp-bridge.onrender.com';
  const secret = process.env.WHATSAPP_BRIDGE_SECRET || 'toland_bridge_secret_dev';
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(`${bridgeUrl}/status`, {
      headers: { 'x-bridge-secret': secret },
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const data = await res.json();
    return {
      source: 'bridge_live',
      status: data.status || 'disconnected',
      connected_phone: data.connected_phone || null,
      last_seen: data.last_seen,
      queue: data.queue,
      uptime: data.uptime,
    };
  } catch {
    return null;
  }
}

export async function requestWhatsAppPairCode(
  phoneDigits: string
): Promise<{ ok: boolean; code?: string; error?: string; status?: number }> {
  const evo = getEvolutionConfig();
  const digits = normalizeDigitsForWhatsApp(phoneDigits);

  if (evo.enabled) {
    try {
      const inst = await resolveEvolutionInstance(evo.url, evo.apiKey, evo.instance);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 45000);
      const res = await fetch(
        `${evo.url}/instance/connect/${encodeURIComponent(inst)}?number=${encodeURIComponent(digits)}`,
        {
          headers: { apikey: evo.apiKey },
          signal: controller.signal,
          cache: 'no-store',
        }
      );
      clearTimeout(timeout);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data?.message || data?.error || 'Failed to get pairing code', status: res.status };
      }
      const code = data?.pairingCode || data?.code;
      if (!code) {
        return { ok: false, error: 'Evolution API did not return a pairing code', status: 500 };
      }
      return { ok: true, code: String(code) };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Evolution API timeout', status: 504 };
    }
  }

  const bridgeUrl = process.env.WHATSAPP_BRIDGE_URL || 'https://toland-whatsapp-bridge.onrender.com';
  const secret = process.env.WHATSAPP_BRIDGE_SECRET || 'toland_bridge_secret_dev';
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    const res = await fetch(`${bridgeUrl}/pair-code`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bridge-secret': secret,
      },
      body: JSON.stringify({ phone: digits }),
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timeout);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: data?.error || 'Failed to request pairing code', status: res.status };
    }
    return { ok: true, code: data.code };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'WhatsApp bridge timeout', status: 504 };
  }
}

export async function reconnectWhatsApp(): Promise<{ ok: boolean; error?: string; status?: number }> {
  const evo = getEvolutionConfig();
  if (evo.enabled) {
    try {
      const inst = await resolveEvolutionInstance(evo.url, evo.apiKey, evo.instance);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 45000);
      let res = await fetch(
        `${evo.url}/instance/connect/${encodeURIComponent(inst)}`,
        {
          headers: { apikey: evo.apiKey },
          signal: controller.signal,
          cache: 'no-store',
        }
      );
      if (res.status === 404) {
        res = await fetch(`${evo.url}/instance/create`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: evo.apiKey,
          },
          body: JSON.stringify({
            instanceName: inst,
            integration: 'WHATSAPP-BAILEYS',
            qrcode: true,
          }),
          signal: controller.signal,
          cache: 'no-store',
        });
      }
      clearTimeout(timeout);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        return { ok: false, error: data?.message || data?.error || 'Failed to connect Evolution instance', status: res.status };
      }
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Evolution API timeout', status: 504 };
    }
  }

  const bridgeUrl = process.env.WHATSAPP_BRIDGE_URL || 'https://toland-whatsapp-bridge.onrender.com';
  const secret = process.env.WHATSAPP_BRIDGE_SECRET || 'toland_bridge_secret_dev';
  try {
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
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return { ok: false, error: data?.error || 'Failed to reconnect bridge', status: res.status };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'WhatsApp bridge timeout', status: 504 };
  }
}
