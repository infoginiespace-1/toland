import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  checkIdentityAvailability,
  findVerifiedUserByPhone,
  normalizeIndianPhone,
} from '@/lib/auth-helpers';
import { SOLE_SUPER_ADMIN_LAST10 } from '@/lib/rbac';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const rawPhone = String(body.phone || '').trim();
    const authMode = body.mode === 'signup' ? 'signup' : 'login';
    const rawName = String(body.name || '').trim();

    if (!rawPhone) {
      return NextResponse.json({ error: 'WhatsApp mobile number is required' }, { status: 400 });
    }

    const phoneInfo = normalizeIndianPhone(rawPhone);
    if (!phoneInfo.valid) {
      return NextResponse.json(
        { error: 'Please enter a valid 10-digit Indian WhatsApp number' },
        { status: 400 }
      );
    }

    const formattedPhone = phoneInfo.canonical;
    const isOwner8797 = phoneInfo.last10 === SOLE_SUPER_ADMIN_LAST10;

    // Verify account existence strictly before generating or dispatching OTP
    const [existingUser, avail] = await Promise.all([
      findVerifiedUserByPhone(formattedPhone),
      checkIdentityAvailability('', formattedPhone),
    ]);
    const isRegistered = Boolean(existingUser || avail.phone_taken);

    if (authMode === 'signup') {
      if (rawName.length < 2) {
        return NextResponse.json(
          { error: 'Please enter your full name (minimum 2 characters).' },
          { status: 400 }
        );
      }
      if (isRegistered) {
        return NextResponse.json(
          {
            error: 'This WhatsApp number is already registered. Please Sign In instead.',
            code: 'ALREADY_REGISTERED',
          },
          { status: 409 }
        );
      }
    } else {
      // Login mode: block unregistered numbers unless it's initial sole Super Admin recovery
      if (!isRegistered && !isOwner8797) {
        return NextResponse.json(
          {
            error: 'No account found for this WhatsApp number. Please Sign Up first.',
            code: 'NOT_REGISTERED',
          },
          { status: 404 }
        );
      }
    }

    // Generate secure 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const supabaseAdmin = createAdminClient();

    // Clear previous pending OTPs for this number so only the newest code is active
    await (supabaseAdmin as any)
      .from('phone_otps')
      .delete()
      .in('phone', [formattedPhone, phoneInfo.last10, phoneInfo.authDigits]);

    const { error: dbError } = await (supabaseAdmin as any).from('phone_otps').insert({
      phone: formattedPhone,
      otp,
      expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    });

    if (dbError) {
      console.error('Failed to store OTP in database:', dbError);
      throw new Error('Could not generate OTP. Please try again.');
    }

    // Deliver directly via WhatsApp Bridge
    const bridgeUrl = process.env.WHATSAPP_BRIDGE_URL || 'https://toland-whatsapp-bridge.onrender.com';
    let bridgeDelivered = false;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      const bridgeRes = await fetch(`${bridgeUrl}/send-otp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-bridge-secret': process.env.WHATSAPP_BRIDGE_SECRET || 'toland_bridge_secret_dev',
        },
        body: JSON.stringify({ phone: formattedPhone, otp }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (bridgeRes.ok) {
        bridgeDelivered = true;
      }
    } catch (e) {
      console.log('[send-otp] Bridge push error, falling back to database queue:', (e as any)?.message);
    }

    // Fallback queue in wa_messages if bridge was offline
    if (!bridgeDelivered) {
      const messageBody = `Your TOLAND verification code is *${otp}*.\nValid for 5 minutes. Do not share this code with anyone.`;
      await (supabaseAdmin as any).from('wa_messages').insert({
        direction: 'outbound',
        phone: formattedPhone,
        body: messageBody,
        priority: 1,
        status: 'queued',
        metadata: { type: 'otp', code: otp, mode: authMode },
      });
    }

    return NextResponse.json({
      success: true,
      mode: authMode,
      message:
        authMode === 'signup'
          ? '6-digit verification code sent to your WhatsApp number to complete Sign Up.'
          : '6-digit login code sent to your registered WhatsApp number.',
      phone: formattedPhone,
    });
  } catch (err: any) {
    console.error('Error in /api/auth/send-otp:', err);
    return NextResponse.json(
      { error: err.message || 'Internal server error sending WhatsApp OTP' },
      { status: 500 }
    );
  }
}
