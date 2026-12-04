import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import { postAccountingVoucher, round2 } from '@/lib/accounting';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function parseJsonSafe(rawText: string): any {
  const clean = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return JSON.parse(clean);
}

function norm(s: unknown): string {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function extractLastTwoDigits(code: string): string {
  const digits = String(code || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 1) return `0${digits}`;
  return digits.slice(-2);
}

function extractLotNumber(text: string): string {
  // Matches e.g. "Lot DM044", "Lot LN05", "Lot TPL060", "Lot 62"
  const m = String(text || '').match(/lot\s+([a-z0-9-]+)/i);
  return m ? m[1].toUpperCase() : '';
}

function normalizeDateIso(raw: unknown): string {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return new Date().toISOString().split('T')[0];
}

function getFallbackLastTwo(last2: string): string[] {
  if (!last2 || last2.length !== 2) return [];
  const swaps: Record<string, string[]> = { '9': ['4'], '4': ['9'], '8': ['3'], '3': ['8'], '7': ['1'], '1': ['7'] };
  const out = new Set<string>();
  const [a, b] = [last2[0], last2[1]];
  for (const altA of swaps[a] || []) out.add(altA + b);
  for (const altB of swaps[b] || []) out.add(a + altB);
  return Array.from(out);
}

function matchColorScore(slipColor: string, variantColor: string): number {
  const a = norm(slipColor);
  const b = norm(variantColor);
  if (!a || !b) return 0;
  if (a === b) return 100;
  // Common shorthand aliases on handwritten slips
  const aliases: Array<[string, string]> = [
    ['dgrey', 'darkgrey'],
    ['dgray', 'darkgrey'],
    ['dblue', 'darkblue'],
    ['sbbrown', 'brown'],
    ['sbbu', 'skyblue'],
    ['sb', 'skyblue'],
    ['ltblue', 'lightblue'],
    ['lblue', 'lightblue'],
    ['mblue', 'midblue'],
  ];
  for (const [shortForm, fullForm] of aliases) {
    if ((a.includes(shortForm) && b.includes(fullForm)) || (b.includes(shortForm) && a.includes(fullForm))) {
      return 85;
    }
  }
  if (b.includes(a) || a.includes(b)) return 75;
  return 0;
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('erp_wholesale');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const contentType = request.headers.get('content-type') || '';

    // -------------------------------------------------------------------------
    // MODE 1: Confirm & Sync reviewed Order Slip data across modules
    // -------------------------------------------------------------------------
    if (contentType.includes('application/json')) {
      const body = await request.json();
      if (body.action !== 'confirm_sync') {
        return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
      }

      const { customer = {}, order = {}, payments = {}, followup = {} } = body;
      const buyerName = String(customer.name || '').trim();
      const buyerPhone = String(customer.phone || '').trim();
      const rawItems = Array.isArray(order.items) ? order.items : [];

      if (!buyerName || !buyerPhone || rawItems.length === 0) {
        return NextResponse.json(
          { error: 'Customer name, mobile number, and at least one order item are required' },
          { status: 400 }
        );
      }

      const syncSummary: Record<string, any> = {
        customer: null,
        wholesale_order: null,
        stock_deducted_count: 0,
        vouchers_posted: 0,
        followup_created: false,
      };

      // 1. Upsert / Link CRM Customer
      const digits = buyerPhone.replace(/\D/g, '').slice(-10);
      const formattedPhone = digits.length === 10 ? `+91${digits}` : buyerPhone;
      let customerCrmId: string | null = null;

      if (digits.length === 10) {
        const { data: existingCust } = await supabase
          .from('customers_crm')
          .select('id, name, tags')
          .or(`phone.eq.+91${digits},phone.eq.${digits}`)
          .limit(1)
          .maybeSingle();

        if (existingCust?.id) {
          customerCrmId = existingCust.id;
          syncSummary.customer = { id: existingCust.id, action: 'linked_existing' };
        }
      }

      if (!customerCrmId) {
        const tags = [
          customer.customer_type || 'Retailer',
          customer.city ? String(customer.city).trim() : null,
          'order_slip_import',
        ].filter(Boolean);

        const custNotes = [
          customer.company ? `Shop/Firm: ${customer.company}` : null,
          customer.city ? `City: ${customer.city}` : null,
          order.sales_executive ? `Sales Exec: ${order.sales_executive}` : null,
        ]
          .filter(Boolean)
          .join(' | ');

        const { data: createdCust, error: custErr } = await supabase
          .from('customers_crm')
          .insert({
            phone: formattedPhone,
            name: buyerName,
            source: 'order_book_slip',
            tags,
            stage: 'customer',
            notes: custNotes || null,
            opt_in_whatsapp: true,
          })
          .select('id')
          .single();

        if (!custErr && createdCust?.id) {
          customerCrmId = createdCust.id;
          syncSummary.customer = { id: createdCust.id, action: 'created' };
          await supabase.from('activities').insert({
            customer_id: createdCust.id,
            activity_type: 'note',
            description: `Customer created via Order Book Slip Import (${customer.company || buyerName})`,
          });
        }
      }

      // 2. Build & Insert Wholesale Order
      const normalizedItems = rawItems
        .filter((it: any) => it.selected !== false && Number(it.qty || 0) > 0)
        .map((it: any) => {
          const qty = Math.max(1, Math.round(Number(it.qty || 1)));
          const unitPrice = Math.max(0, Number(it.unit_price || 0));
          return {
            product_id: it.product_id || null,
            product_name: String(it.product_name || it.code || 'Denim Style'),
            variant_id: it.variant_id || null,
            size: String(it.size || 'Assorted'),
            sku: String(it.sku || it.code || ''),
            qty,
            unit_price: unitPrice,
            tier_applied: it.lot_no ? `Lot ${it.lot_no}` : null,
            line_total: round2(qty * unitPrice),
          };
        });

      if (normalizedItems.length === 0) {
        return NextResponse.json({ error: 'Select at least one valid line item' }, { status: 400 });
      }

      const subtotal = round2(normalizedItems.reduce((s: number, it: any) => s + it.line_total, 0));
      const gstPct = Math.max(0, Number(order.gst_percent ?? 5));
      const gstAmount = round2((subtotal * gstPct) / 100);
      const totalAmount = round2(subtotal + gstAmount);

      const advanceAmount = round2(Math.max(0, Number(payments.advance_amount || 0)));
      const oldPaymentCleared = round2(Math.max(0, Number(payments.old_payment_cleared || 0)));
      const paymentStatus =
        totalAmount > 0 && advanceAmount >= totalAmount
          ? 'paid'
          : advanceAmount > 0
            ? 'partial'
            : 'unpaid';

      let quoteNo = '';
      const { data: seqNo } = await supabase.rpc('next_erp_doc_no', { doc_type: 'B2B' });
      quoteNo = seqNo
        ? String(seqNo)
        : `TLD-B2B-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

      const orderStatus = order.status || 'confirmed';
      const deductStock = Boolean(order.deduct_stock);

      const orderNotesParts = [
        order.order_date ? `Slip Date: ${order.order_date}` : null,
        order.sales_executive ? `Sales Exec: ${order.sales_executive}` : null,
        oldPaymentCleared > 0 ? `Old Payment Cleared: ₹${oldPaymentCleared}` : null,
        advanceAmount > 0 ? `Advance Received: ₹${advanceAmount}` : null,
        order.notes ? String(order.notes).trim() : null,
      ].filter(Boolean);

      const { data: createdOrder, error: orderErr } = await supabase
        .from('erp_wholesale_orders')
        .insert({
          quote_no: quoteNo,
          buyer_name: buyerName,
          buyer_company: customer.company ? String(customer.company).trim() : null,
          buyer_phone: formattedPhone,
          buyer_gst: customer.gstin ? String(customer.gstin).trim().toUpperCase() : null,
          buyer_address: [customer.address, customer.city].filter(Boolean).join(', ') || null,
          customer_crm_id: customerCrmId,
          items: normalizedItems,
          subtotal,
          gst_percent: gstPct,
          gst_amount: gstAmount,
          total_amount: totalAmount,
          paid_amount: advanceAmount,
          credit_limit: 0,
          payment_terms: String(order.payment_terms || 'Daily / Running'),
          payment_status: paymentStatus,
          status: orderStatus,
          stock_deducted: false,
          notes: orderNotesParts.join(' | ') || null,
        })
        .select('*')
        .single();

      if (orderErr) throw orderErr;
      syncSummary.wholesale_order = { id: createdOrder.id, quote_no: createdOrder.quote_no };

      // 3. Deduct Stock & Log in stock_ledger (for matched variant_ids)
      if (deductStock) {
        let deducted = 0;
        for (const item of normalizedItems) {
          if (!item.variant_id || item.qty <= 0) continue;
          const { data: variant } = await supabase
            .from('product_variants')
            .select('stock_qty')
            .eq('id', item.variant_id)
            .maybeSingle();

          if (variant) {
            const nextStock = Math.max(0, Number(variant.stock_qty || 0) - Number(item.qty));
            await supabase
              .from('product_variants')
              .update({ stock_qty: nextStock, updated_at: new Date().toISOString() })
              .eq('id', item.variant_id);

            await supabase.from('stock_ledger').insert({
              item_type: 'finished_variant',
              item_id: item.variant_id,
              change: -Number(item.qty),
              reason: 'b2b_wholesale_dispatch',
              ref_id: createdOrder.id,
            });
            deducted++;
          }
        }
        if (deducted > 0) {
          await supabase
            .from('erp_wholesale_orders')
            .update({ stock_deducted: true, updated_at: new Date().toISOString() })
            .eq('id', createdOrder.id);
        }
        syncSummary.stock_deducted_count = deducted;
      }

      // 4. Post Accounting Vouchers (Cash & Bank / Accounts)
      if (payments.sync_accounting !== false) {
        const payMode = String(payments.payment_mode || 'cash');
        const voucherDate = order.order_date || new Date().toISOString().split('T')[0];

        if (oldPaymentCleared > 0) {
          const resOld = await postAccountingVoucher(supabase, {
            voucher_date: voucherDate,
            voucher_type: 'receipt',
            party_type: 'customer',
            party_id: customerCrmId,
            party_name: customer.company ? `${buyerName} (${customer.company})` : buyerName,
            total_amount: oldPaymentCleared,
            payment_mode: payMode,
            source_module: 'order_slip_old_dues',
            source_id: createdOrder.id,
            notes: `Old payment cleared via Order Slip (${quoteNo})`,
          });
          if (resOld.success) syncSummary.vouchers_posted++;
        }

        if (advanceAmount > 0) {
          const resAdv = await postAccountingVoucher(supabase, {
            voucher_date: voucherDate,
            voucher_type: 'receipt',
            party_type: 'customer',
            party_id: customerCrmId,
            party_name: customer.company ? `${buyerName} (${customer.company})` : buyerName,
            total_amount: advanceAmount,
            payment_mode: payMode,
            source_module: 'order_slip_advance',
            source_id: createdOrder.id,
            notes: `Advance received for Order ${quoteNo}`,
          });
          if (resAdv.success) syncSummary.vouchers_posted++;
        }
      }

      // 5. Create CRM Follow-up if requested
      if (followup.create_followup && followup.note && customerCrmId) {
        const dueAt =
          followup.due_at || new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
        const { error: fuErr } = await supabase.from('followups').insert({
          customer_id: customerCrmId,
          due_at: dueAt,
          note: String(followup.note).trim(),
          done: false,
        });
        if (!fuErr) {
          syncSummary.followup_created = true;
          await supabase.from('activities').insert({
            customer_id: customerCrmId,
            activity_type: 'note',
            description: `Order Slip Follow-up: "${String(followup.note).trim()}"`,
          });
        }
      }

      return NextResponse.json({ success: true, syncSummary });
    }

    // -------------------------------------------------------------------------
    // MODE 2: Multipart Image/PDF -> Gemini Vision OCR + Last-2-Digit Lot Match
    // -------------------------------------------------------------------------
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'Order slip image or PDF is required' }, { status: 400 });
    }

    const apiKey =
      process.env.GEMINI_API_KEY || process.env.OCR_API_KEY || process.env.GOOGLE_API_KEY || '';
    if (!apiKey) {
      return NextResponse.json(
        { error: 'GEMINI_API_KEY is not configured on the server' },
        { status: 500 }
      );
    }

    const bytes = await file.arrayBuffer();
    const base64Data = Buffer.from(bytes).toString('base64');
    const mimeType = file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');

    const prompt = `You are an expert OCR parser for TOLAND PRIVATE LIMITED handwritten Wholesale / Retail Order Book slips.
Extract ALL structured details from this order book slip image/PDF and return ONLY valid JSON (no markdown fences).

CRITICAL RULES:
1. Resolve ditto marks (") using the value from the row directly above it (e.g., if Row 8 has "Denim" and Row 9 has ", output "Denim").
2. If a row lists multiple colors with one total qty (e.g. "Blue / D. Grey" with Size "28" and Qty "2"), either split into individual rows with qty 1 each or keep accurate color & qty.
3. Read diagonal/margin handwritten payment notes carefully (e.g. "old payment - 10803 cleared", "Advance - 9197 payment for current order").
4. Read Hindi/Devanagari or Hinglish text in "Special Instructions" accurately (e.g. "Daily payment करना चाहते है।").
5. Format order_date as YYYY-MM-DD if visible (e.g. 03/12/2026 -> 2026-12-03).

Return JSON with this exact schema:
{
  "order_no": "string",
  "order_date": "YYYY-MM-DD or empty string",
  "customer_name": "string",
  "shop_name": "string",
  "customer_type": "Wholesale or Retailer",
  "mobile": "10-digit digits only if possible",
  "city": "string",
  "state": "string",
  "gstin": "string",
  "sales_executive": "string",
  "old_payment_cleared": 0,
  "advance_amount": 0,
  "payment_mode": "cash | upi | bank_transfer",
  "special_instructions": "string",
  "items": [
    {
      "sno": 1,
      "code": "exact product/lot code like TPL0044",
      "fabric_or_fit": "e.g. Denim, Linen, Regular, Narrow, Baggy",
      "color": "e.g. Mid blue, Black, Cream",
      "size": "e.g. 28, 30, 32, 34 or empty string if blank",
      "qty": 1,
      "rate": 0
    }
  ]
}`;

    const models = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'];
    let parsed: any = null;
    let lastErr = '';

    for (const model of models) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: mimeType, data: base64Data } },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 4096,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (!res.ok) {
        lastErr = await res.text();
        continue;
      }

      const data = await res.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (rawText) {
        try {
          parsed = parseJsonSafe(rawText);
          break;
        } catch (e: any) {
          lastErr = e?.message || 'JSON parse failed';
        }
      }
    }

    if (!parsed) {
      return NextResponse.json(
        { error: `AI extraction failed: ${lastErr || 'No response from Gemini'}` },
        { status: 500 }
      );
    }

    // Load live Products + Variants to match by Last 2 Digits of Lot No
    const [{ data: products }, { data: variants }] = await Promise.all([
      supabase.from('products').select('id, name, base_price, mrp'),
      supabase.from('product_variants').select('id, product_id, sku, size, color, price, stock_qty'),
    ]);

    const prodList: any[] = products || [];
    const varList: any[] = variants || [];
    const varsByProd = new Map<string, any[]>();
    for (const v of varList) {
      if (!varsByProd.has(v.product_id)) varsByProd.set(v.product_id, []);
      varsByProd.get(v.product_id)!.push(v);
    }

    // Filter out empty separator rows and merge continuation color/fit lines
    const cleanedRawItems: any[] = [];
    for (const item of Array.isArray(parsed.items) ? parsed.items : []) {
      const hasCode = Boolean(String(item.code || '').trim());
      const hasQty = Number(item.qty || 0) > 0;
      const hasColorOrFit = Boolean(String(item.color || '').trim() || String(item.fabric_or_fit || '').trim());
      if (!hasCode && !hasQty) {
        if (hasColorOrFit && cleanedRawItems.length > 0) {
          const prev = cleanedRawItems[cleanedRawItems.length - 1];
          if (item.color) prev.color = [prev.color, item.color].filter(Boolean).join(', ');
          if (item.fabric_or_fit) prev.fabric_or_fit = [prev.fabric_or_fit, item.fabric_or_fit].filter(Boolean).join(' / ');
        }
        continue;
      }
      cleanedRawItems.push({ ...item });
    }

    const enrichedItems = cleanedRawItems.map(
      (item: any, idx: number) => {
        const code = String(item.code || '').trim();
        const last2 = extractLastTwoDigits(code);
        const fabricHint = norm(item.fabric_or_fit);
        const colorHint = String(item.color || '').trim();
        const sizeHint = String(item.size || '').trim();

        const findProdsByLast2 = (suffix: string) =>
          suffix
            ? prodList.filter((p) => {
                const lot = extractLotNumber(p.name);
                const lotDigits = lot.replace(/\D/g, '');
                const pVars = varsByProd.get(p.id) || [];
                return (
                  lotDigits.endsWith(suffix) ||
                  lot.endsWith(suffix) ||
                  pVars.some((v) => String(v.sku || '').toUpperCase().endsWith(suffix))
                );
              })
            : [];

        // Find candidate products whose Lot No ends with last2 (with handwriting digit fallback if 0)
        let candidateProds = findProdsByLast2(last2);
        let usedDigitFallback = false;
        if (candidateProds.length === 0 && last2) {
          for (const alt of getFallbackLastTwo(last2)) {
            const altProds = findProdsByLast2(alt);
            if (altProds.length > 0) {
              candidateProds.push(...altProds);
              usedDigitFallback = true;
            }
          }
        }

        // Score candidate products by fabric hint (e.g. Linen -> LN05, Denim -> DM*)
        candidateProds.sort((a, b) => {
          const scoreProd = (p: any) => {
            const lot = extractLotNumber(p.name);
            let s = 0;
            if (fabricHint.includes('linen') && lot.startsWith('LN')) s += 50;
            if (fabricHint.includes('cotton') && lot.startsWith('COT')) s += 50;
            if (fabricHint.includes('denim') && lot.startsWith('DM')) s += 40;
            if (!lot.includes('DAMAGE')) s += 10;
            return s;
          };
          return scoreProd(b) - scoreProd(a);
        });

        const matchedProd = candidateProds[0] || null;
        const prodVars = matchedProd ? varsByProd.get(matchedProd.id) || [] : [];

        // Score variants by Size + Color
        let matchedVar: any = null;
        let bestScore = -1;
        for (const v of prodVars) {
          let score = 0;
          if (sizeHint && norm(v.size) === norm(sizeHint)) score += 60;
          if (colorHint) score += matchColorScore(colorHint, v.color || '') * 0.5;
          if (Number(v.stock_qty || 0) > 0) score += 10;
          if (score > bestScore) {
            bestScore = score;
            matchedVar = v;
          }
        }

        // Only auto-select variant if size matched or there's a clear color match
        const hasExactSize = Boolean(sizeHint && matchedVar && norm(matchedVar.size) === norm(sizeHint));
        const matchStatus: 'exact' | 'partial' | 'unmatched' = !matchedProd
          ? 'unmatched'
          : !usedDigitFallback && hasExactSize && bestScore >= 60
            ? 'exact'
            : 'partial';

        const rateFromSlip = Number(item.rate || 0);
        const defaultPrice =
          rateFromSlip > 0
            ? rateFromSlip
            : Number(matchedVar?.price || matchedProd?.base_price || 0);

        return {
          row_id: idx + 1,
          selected: true,
          code,
          last2,
          lot_no: matchedProd ? extractLotNumber(matchedProd.name) : '',
          fabric_or_fit: String(item.fabric_or_fit || ''),
          color: colorHint,
          size: sizeHint || (matchedVar?.size || ''),
          qty: Math.max(1, Math.round(Number(item.qty || 1))),
          unit_price: defaultPrice,
          product_id: matchedProd?.id || '',
          product_name: matchedProd?.name || code || 'Unmatched Item',
          variant_id: matchedVar?.id || '',
          sku: matchedVar?.sku || code,
          available_stock: matchedVar ? Number(matchedVar.stock_qty || 0) : 0,
          match_status: matchStatus,
          candidate_variants: prodVars.map((v) => ({
            id: v.id,
            sku: v.sku,
            color: v.color || '',
            size: v.size || '',
            stock_qty: Number(v.stock_qty || 0),
            price: Number(v.price || matchedProd?.base_price || 0),
          })),
        };
      }
    );

    return NextResponse.json({
      success: true,
      extracted: {
        order_no: parsed.order_no || '',
        order_date: normalizeDateIso(parsed.order_date),
        customer_name: parsed.customer_name || '',
        shop_name: parsed.shop_name || '',
        customer_type: parsed.customer_type || 'Retailer',
        mobile: String(parsed.mobile || '').replace(/\D/g, '').slice(-10),
        city: parsed.city || '',
        state: parsed.state || '',
        gstin: parsed.gstin || '',
        sales_executive: parsed.sales_executive || '',
        old_payment_cleared: Number(parsed.old_payment_cleared || 0),
        advance_amount: Number(parsed.advance_amount || 0),
        payment_mode: parsed.payment_mode || 'cash',
        special_instructions: parsed.special_instructions || '',
        items: enrichedItems,
      },
    });
  } catch (err: any) {
    console.error('[Wholesale Import Slip Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
