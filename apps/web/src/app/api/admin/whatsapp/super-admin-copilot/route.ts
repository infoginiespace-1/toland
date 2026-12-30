import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isPrimarySuperAdmin, isCopilotAuthorizedPhone } from '@/lib/rbac';
import { getMediaUrl } from '@/lib/media';
import { generateRequestedDocuments } from '@/lib/copilot-report-generator';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function extractLast10(phone: string | null | undefined): string {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function formatInr(amount: number): string {
  return `₹${Math.round(amount || 0).toLocaleString('en-IN')}`;
}

async function safeQuery<T = any>(
  label: string,
  promise: Promise<{ data: T[] | null; error: any }>
): Promise<T[]> {
  try {
    const { data, error } = await promise;
    if (error) {
      console.warn(`[Storefront Copilot DB Warning] ${label}: ${error.message || JSON.stringify(error)}`);
      return [];
    }
    return Array.isArray(data) ? data : [];
  } catch (err: any) {
    console.warn(`[Storefront Copilot DB Exception] ${label}: ${err?.message || err}`);
    return [];
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const messageText = String(body.message || '').trim();
    const senderLast10 = extractLast10(body.sender_phone);

    const bridgeSecret = request.headers.get('x-bridge-secret') || '';
    const expectedSecret = process.env.WHATSAPP_BRIDGE_SECRET || 'toland_bridge_secret_dev';
    const isBridgeVerified =
      Boolean(bridgeSecret) &&
      bridgeSecret === expectedSecret &&
      isCopilotAuthorizedPhone(senderLast10);

    if (!isBridgeVerified) {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || !isPrimarySuperAdmin(user)) {
        return NextResponse.json(
          { error: 'Forbidden: Restricted to Primary Super Admin' },
          { status: user ? 403 : 401 }
        );
      }
    }

    if (!messageText) {
      return NextResponse.json({ error: 'Message text is required' }, { status: 400 });
    }

    const adminDb = createAdminClient() as any;
    const todayIso = new Date().toISOString().split('T')[0];
    const monthPrefix = todayIso.slice(0, 7);

    // Fast Storefront-only realtime queries
    const [d2cOrders, products, variants, coupons, returnsList, reviews] = await Promise.all([
      safeQuery(
        'orders',
        adminDb
          .from('orders')
          .select('id, order_no, total, status, payment_method, payment_status, address_snapshot, created_at')
          .order('created_at', { ascending: false })
          .limit(300)
      ),
      safeQuery(
        'products',
        adminDb
          .from('products')
          .select('id, name, slug, base_price, mrp, is_active, images:product_images(path, sort)')
          .order('created_at', { ascending: false })
          .limit(200)
      ),
      safeQuery(
        'product_variants',
        adminDb
          .from('product_variants')
          .select('id, product_id, sku, size, color, price, stock_qty')
          .limit(1000)
      ),
      safeQuery(
        'coupons',
        adminDb
          .from('coupons')
          .select('code, discount_type, discount_value, is_active, used_count')
          .limit(50)
      ),
      safeQuery(
        'order_returns',
        adminDb
          .from('order_returns')
          .select('id, order_id, status, reason, created_at')
          .order('created_at', { ascending: false })
          .limit(100)
      ),
      safeQuery(
        'reviews',
        adminDb
          .from('reviews')
          .select('id, rating, status')
          .limit(200)
      ),
    ]);

    const activeOrders = d2cOrders.filter((o: any) => o.status !== 'cancelled');
    const todayOrders = activeOrders.filter((o: any) => String(o.created_at || '').startsWith(todayIso));
    const monthOrders = activeOrders.filter((o: any) => String(o.created_at || '').startsWith(monthPrefix));

    const totalFinishedPcs = variants.reduce((s: number, v: any) => s + Math.max(0, Number(v.stock_qty || 0)), 0);
    const lowStockVariants = variants
      .filter((v: any) => Number(v.stock_qty || 0) <= 5)
      .slice(0, 20)
      .map((v: any) => ({ sku: v.sku, size: v.size, color: v.color, stock_qty: v.stock_qty }));

    // Customer aggregation from orders
    const customerMap = new Map<string, { name: string; phone: string; orders: number; spend: number }>();
    for (const o of activeOrders) {
      const phone = extractLast10(o.address_snapshot?.phone);
      const key = phone || String(o.address_snapshot?.name || o.order_no);
      const prev = customerMap.get(key) || {
        name: String(o.address_snapshot?.name || 'Customer'),
        phone: phone || '-',
        orders: 0,
        spend: 0,
      };
      prev.orders += 1;
      prev.spend += Number(o.total || 0);
      customerMap.set(key, prev);
    }

    const qLower = messageText.toLowerCase();
    const mediaImages: Array<{ url: string; caption?: string }> = [];
    if (/\b(image|photo|pic|pics|img)\b/i.test(qLower)) {
      const matchedProducts = products
        .filter((p: any) => qLower.includes(String(p.name || '').toLowerCase().split(' ')[0]))
        .slice(0, 4);
      for (const p of matchedProducts) {
        const path = p.images?.[0]?.path;
        if (path) {
          mediaImages.push({
            url: getMediaUrl(path),
            caption: `${p.name} — ₹${p.base_price}`,
          });
        }
      }
    }

    const liveSnapshot = {
      orders_d2c: {
        today_count: todayOrders.length,
        today_revenue: todayOrders.reduce((s: number, o: any) => s + Number(o.total || 0), 0),
        month_count: monthOrders.length,
        month_revenue: monthOrders.reduce((s: number, o: any) => s + Number(o.total || 0), 0),
        total_active_orders: activeOrders.length,
        pending_count: d2cOrders.filter((o: any) => o.status === 'pending').length,
        recent_orders: d2cOrders.slice(0, 10).map((o: any) => ({
          order_no: o.order_no,
          total: o.total,
          status: o.status,
          payment: `${o.payment_method}/${o.payment_status}`,
          customer: o.address_snapshot?.name || '-',
        })),
      },
      inventory: {
        active_products: products.filter((p: any) => p.is_active !== false).length,
        total_skus: variants.length,
        total_finished_pcs: totalFinishedPcs,
        low_stock_skus: lowStockVariants,
      },
      customers: {
        unique_buyers: customerMap.size,
        top_buyers: Array.from(customerMap.values())
          .sort((a, b) => b.spend - a.spend)
          .slice(0, 10),
      },
      returns_and_reviews: {
        pending_returns: returnsList.filter((r: any) => String(r.status || '').endsWith('_requested')).length,
        pending_reviews: reviews.filter((r: any) => r.status === 'pending').length,
        active_coupons: coupons.filter((c: any) => c.is_active !== false).map((c: any) => c.code),
      },
      media_images_found: mediaImages.length,
    };

    const mediaDocuments = generateRequestedDocuments(
      messageText,
      {
        orders: d2cOrders,
        b2bInvoices: [],
        wholesaleOrders: [],
        products,
        variants,
        rawMaterials: [],
        fabricRolls: [],
        productionOrders: [],
        qcInspections: [],
        karigars: [],
        karigarChallans: [],
        employees: [],
        todayAtt: [],
        salarySlips: [],
        fieldVisits: [],
        collections: [],
        expenses: [],
        accounts: [],
        purchaseOrders: [],
        suppliers: [],
        coupons,
        shipments: [],
        customersCrm: [],
        leads: [],
        partyLedger: [],
        mktOrders: [],
        mktSettlements: [],
      },
      todayIso
    );

    const geminiKey = (
      process.env.GEMINI_API_KEY ||
      process.env.OCR_API_KEY ||
      process.env.GOOGLE_API_KEY ||
      ''
    ).trim();

    let replyText = '';
    let engine: 'gemini' | 'fallback' = 'fallback';
    let usedModel: string | null = null;
    let geminiErrorReason = geminiKey ? '' : 'missing_gemini_api_key';

    if (geminiKey) {
      const prompt = `
You are "TOLAND Storefront Copilot", the private realtime business AI assistant for TOLAND Denim's owner.
Answer accurately using ONLY the verified LIVE STOREFRONT SNAPSHOT below. Never invent numbers or names.
Format cleanly for WhatsApp (short *bold* headings, bullet points, ₹ Indian currency format, Hinglish/English matching the user's tone).
Always start with: 🤖 *TOLAND Storefront Copilot*

OWNER MESSAGE:
"${messageText}"

LIVE STOREFRONT SNAPSHOT (${todayIso}):
${JSON.stringify(liveSnapshot, null, 2)}
`;

      for (const model of ['gemini-flash-lite-latest', 'gemini-flash-latest']) {
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: { temperature: 0.15, maxOutputTokens: 2000 },
              }),
            }
          );
          if (res.ok) {
            const json = await res.json();
            const candidate = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
            if (candidate) {
              usedModel = model;
              engine = 'gemini';
              const base = candidate.startsWith('🤖') ? candidate : `🤖 *TOLAND Storefront Copilot*\n\n${candidate}`;
              replyText = `${base}\n\n_⚡ Toland AI_`;
              break;
            }
          } else {
            geminiErrorReason = `${model}:http_${res.status}`;
          }
        } catch (err: any) {
          geminiErrorReason = `${model}:${err?.message || 'fetch_error'}`;
        }
      }
    }

    if (!replyText) {
      replyText =
        `🤖 *TOLAND Storefront Copilot* (${todayIso})\n\n` +
        `🛒 *D2C Orders:* Today ${liveSnapshot.orders_d2c.today_count} (${formatInr(liveSnapshot.orders_d2c.today_revenue)}) | Month: ${liveSnapshot.orders_d2c.month_count} (${formatInr(liveSnapshot.orders_d2c.month_revenue)})\n` +
        `📦 *Storefront Stock:* ${totalFinishedPcs.toLocaleString('en-IN')} pcs across ${variants.length} SKUs (Low stock: ${lowStockVariants.length})\n` +
        `👥 *Customers:* ${customerMap.size} buyers | Pending Returns: ${liveSnapshot.returns_and_reviews.pending_returns}\n\n` +
        `_⚠️ Toland AI Fallback (${geminiErrorReason || 'unavailable'})_`;
    }

    return NextResponse.json({
      success: true,
      engine,
      gemini_model: usedModel,
      gemini_error: engine === 'fallback' ? geminiErrorReason : null,
      reply: replyText,
      media_images: mediaImages,
      media_documents: mediaDocuments,
      snapshot: liveSnapshot,
    });
  } catch (err: any) {
    console.error('[Storefront Copilot Error]:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to run Storefront Copilot' },
      { status: 500 }
    );
  }
}
