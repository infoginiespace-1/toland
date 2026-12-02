import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { triggerBridgeEndpoint, verifyApiPermission } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['wa_inbox', 'wa_autoreplies']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const body = await request.json();
    const { phone, message, sender_name } = body;

    if (!phone || !message) {
      return NextResponse.json(
        { error: 'Phone and incoming message text are required' },
        { status: 400 }
      );
    }

    const cleanPhone = String(phone).replace(/\D/g, '').slice(-10);
    if (cleanPhone.length < 10) {
      return NextResponse.json({ error: 'Valid 10-digit phone number is required' }, { status: 400 });
    }
    const normalizedPhone = `91${cleanPhone}`;

    const supabase = createAdminClient();

    // 1. Fetch live customer context (CRM profile + Latest Order via address_snapshot JSONB)
    const [{ data: crmContact }, { data: latestOrder }] = (await Promise.all([
      (supabase.from('customers_crm') as any)
        .select('name, stage')
        .ilike('phone', `%${cleanPhone}%`)
        .limit(1)
        .maybeSingle(),
      (supabase.from('orders') as any)
        .select('order_no, status, total, payment_method, notes, created_at, address_snapshot')
        .filter('address_snapshot->>phone', 'ilike', `%${cleanPhone}%`)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ])) as any[];

    const cleanSenderName =
      sender_name && !String(sender_name).startsWith('+') ? String(sender_name).trim() : '';
    const buyerName = crmContact?.name || cleanSenderName || 'Customer';

    let orderContextText = crmContact?.stage
      ? `CRM Segment: ${String(crmContact.stage).toUpperCase()}. No recent D2C order found.`
      : 'No recent order found for this phone number.';
    if (latestOrder) {
      const snap = latestOrder.address_snapshot || {};
      const city = snap.city || snap.state || 'India';
      orderContextText = `Latest Order: #${latestOrder.order_no}, Status: ${latestOrder.status}, Total: ₹${latestOrder.total} (${latestOrder.payment_method}), Delivery City: ${city}. Notes: ${latestOrder.notes || 'None'}.`;
    }

    // 2. Prepare Gemini Prompt
    const geminiKey =
      process.env.GEMINI_API_KEY ||
      process.env.GOOGLE_API_KEY ||
      '';

    let aiReplyText = '';

    if (geminiKey) {
      const systemInstruction = `
You are the official AI WhatsApp Concierge for "TOLAND DENIM & APPAREL", an authentic direct-to-consumer and wholesale denim manufacturing brand located in Nalanda, Bihar, India.

Key Brand Facts:
- We manufacture high-quality jeans in-house at our Nalanda, Bihar factory.
- Fits: Slim Fit, Regular Straight, Relaxed Comfort.
- Washes: Raw Indigo, Mid-Blue Whiskered, Vintage Tint, Deep Black.
- Pricing: Direct factory pricing starting ₹699 - ₹999 (MRP ₹1,499+).
- Shipping: Free delivery over ₹999. Dispatches within 24 hours from Nalanda.
- Return/Exchange: 7-day easy doorstep return and size exchange across India.
- Store Link: https://toland-web.vercel.app/products
- Track Link: https://toland-web.vercel.app/track-order

Customer Details:
- Name: ${buyerName}
- Phone: ${normalizedPhone}
- Context: ${orderContextText}

Instructions:
- Reply in polite, warm, natural Hinglish (conversational Hindi + English).
- Keep it concise (2-4 lines max), suitable for a WhatsApp message.
- If they ask about their order status, use the provided order context accurately.
- If they ask about sizes or fits, give helpful guidance.
- If they want wholesale (50+ pcs), share https://toland-web.vercel.app/b2b.
- Do not use markdown headers (###), just clean emojis and bullet points.
`;

      const modelsToTry = [
        'gemini-2.5-flash-lite',
        'gemini-2.5-flash',
        'gemini-flash-latest',
      ];

      for (const m of modelsToTry) {
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${geminiKey}`;
          const gRes = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: systemInstruction },
                    { text: `Customer says: "${message}"` },
                  ],
                },
              ],
              generationConfig: {
                temperature: 0.2,
                maxOutputTokens: 300,
              },
            }),
          });

          if (gRes.ok) {
            const gData = await gRes.json();
            const textResult = gData?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
            if (textResult) {
              aiReplyText = textResult;
              break;
            }
          }
        } catch (e) {
          console.warn(`[Gemini AI Auto-Reply Error with ${m}]:`, e);
        }
      }
    }

    // Fallback if AI key is missing or failed
    if (!aiReplyText) {
      aiReplyText =
        `Namaste ${buyerName}! 🙏\n\n` +
        `Welcome to *TOLAND Denim* (Nalanda Manufacturing Unit).\n` +
        `Hamari team aapke message ka review kar rahi hai aur jaldi hi reply karegi.\n\n` +
        `• Products dekhein: https://toland-web.vercel.app/products\n` +
        `• Order track karein: https://toland-web.vercel.app/track-order\n` +
        `• Wholesale inquiries (50+ pcs): https://toland-web.vercel.app/b2b`;
    }

    // 3. If auto_send is requested (e.g. from an automated webhook rule), queue the message
    const { auto_send = false } = body;
    let messageId: string | null = null;

    if (auto_send) {
      const { data: queuedMsg, error: insertErr } = await (supabase.from('wa_messages') as any)
        .insert({
          direction: 'outbound',
          phone: normalizedPhone,
          body: aiReplyText,
          priority: 1,
          status: 'queued',
          template_key: null,
          metadata: {
            inbound_query: message,
            has_order_context: Boolean(latestOrder),
            order_no: latestOrder?.order_no || null,
            ai_generated: true,
          },
        })
        .select('id')
        .single();

      if (insertErr) throw insertErr;
      messageId = queuedMsg?.id || null;

      // Wake bridge worker to deliver reply immediately
      await triggerBridgeEndpoint('/trigger-queue');
    }

    return NextResponse.json({
      success: true,
      reply: aiReplyText,
      message_id: messageId,
    });
  } catch (err: any) {
    console.error('[AI WhatsApp Auto-Reply Route Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
