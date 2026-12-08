import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { triggerBridgeEndpoint, verifyApiPermission } from '@/lib/admin-auth';
import { isPrimarySuperAdmin, resolveUserRole } from '@/lib/rbac';
import { postAccountingVoucher } from '@/lib/accounting';

export const dynamic = 'force-dynamic';

function makeDocNo(prefix: string): string {
  const year = new Date().getFullYear();
  const tail = String(Date.now()).slice(-4) + String(Math.floor(10 + Math.random() * 89));
  return `TLD-${prefix}-${year}-${tail}`;
}

async function resolveActorContext(supabase: any, user: any) {
  const { data: profile } = await supabase
    .from('profiles')
    .select('id, name, phone, role, permissions')
    .eq('id', user.id)
    .maybeSingle();

  const effectiveAuth = {
    email: user.email,
    phone: user.phone,
    app_metadata: {
      ...(user.app_metadata || {}),
      ...(profile?.role ? { role: profile.role } : {}),
      ...(profile && profile.permissions !== undefined
        ? { permissions: profile.permissions }
        : {}),
    },
    user_metadata: user.user_metadata,
  };

  const isSuper = isPrimarySuperAdmin(user);
  const role = resolveUserRole(effectiveAuth);
  const isManager = isSuper || (role !== 'field_sales' && role !== 'customer');
  const displayName =
    profile?.name ||
    user.user_metadata?.name ||
    (isSuper ? 'Super Admin' : 'Field Sales Rep');
  const displayPhone = profile?.phone || user.phone || '';

  return { isSuper, role, isManager, displayName, displayPhone };
}

export async function GET() {
  try {
    const auth = await verifyApiPermission('crm_field_sales');
    if (!auth.allowed || !auth.user) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const actor = await resolveActorContext(supabase, auth.user);

    const buildScoped = (table: string, orderCol = 'created_at') => {
      let q = supabase.from(table).select('*').order(orderCol, { ascending: false }).limit(200);
      if (!actor.isManager) {
        q = q.eq('rep_id', auth.user!.id);
      }
      return q;
    };

    const [
      visitsRes,
      collectionsRes,
      kitsRes,
      expensesRes,
      wholesaleRes,
      productsRes,
      variantsRes,
      tiersRes,
      repsRes,
    ] = await Promise.all([
      buildScoped('field_visits', 'visited_at'),
      buildScoped('field_collections', 'collected_at'),
      buildScoped('field_sample_kits', 'issued_at'),
      buildScoped('field_expenses', 'created_at'),
      supabase
        .from('erp_wholesale_orders')
        .select('id, quote_no, buyer_name, buyer_company, buyer_phone, total_amount, paid_amount, payment_status, status, created_at')
        .neq('status', 'cancelled')
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('products')
        .select('id, name, slug, base_price, mrp, gst_percent, is_active')
        .eq('is_active', true)
        .order('name', { ascending: true }),
      supabase
        .from('product_variants')
        .select('id, product_id, size, sku, price, stock_qty')
        .order('size', { ascending: true }),
      supabase.from('b2b_price_tiers').select('*').order('min_qty', { ascending: true }),
      actor.isManager
        ? supabase
            .from('profiles')
            .select('id, name, phone, role')
            .in('role', ['field_sales', 'sales_crm', 'staff', 'admin'])
            .order('name', { ascending: true })
        : Promise.resolve({ data: [] }),
    ]);

    return NextResponse.json({
      success: true,
      isManager: actor.isManager,
      role: actor.role,
      visits: visitsRes.data || [],
      collections: collectionsRes.data || [],
      kits: kitsRes.data || [],
      expenses: expensesRes.data || [],
      wholesaleOrders: wholesaleRes.data || [],
      products: productsRes.data || [],
      variants: variantsRes.data || [],
      tiers: tiersRes.data || [],
      reps: repsRes.data || [],
    });
  } catch (err: any) {
    console.error('[Field Sales GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('crm_field_sales');
    if (!auth.allowed || !auth.user) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const adminDb = createAdminClient() as any;
    const actor = await resolveActorContext(supabase, auth.user);
    const body = await request.json();
    const { action } = body;

    const assignedRepId = actor.isManager && body.rep_id ? body.rep_id : auth.user.id;
    let assignedRepName = actor.displayName;
    let assignedRepPhone = actor.displayPhone;

    if (actor.isManager && body.rep_id && body.rep_id !== auth.user.id) {
      const { data: targetRep } = await supabase
        .from('profiles')
        .select('id, name, phone')
        .eq('id', body.rep_id)
        .maybeSingle();
      if (targetRep) {
        assignedRepName = targetRep.name || body.rep_name || 'Field Sales Rep';
        assignedRepPhone = targetRep.phone || '';
      }
    } else if (body.rep_name && actor.isManager) {
      assignedRepName = String(body.rep_name).trim();
    }

    // -------------------------------------------------------------
    // 1. LOG MARKET VISIT & AUTO-SYNC CRM LEAD / FOLLOW-UP / WA
    // -------------------------------------------------------------
    if (action === 'create_visit') {
      const {
        beat_city,
        market_area,
        shop_name,
        owner_name,
        shop_phone,
        outcome = 'interested',
        sample_pcs_carried = 0,
        sample_pcs_left = 0,
        gps_lat,
        gps_lng,
        gps_accuracy,
        photo_url,
        next_followup_at,
        notes,
        estimated_value = 0,
        sync_to_lead = true,
        send_whatsapp = false,
      } = body;

      if (!beat_city || !shop_name || !shop_phone) {
        return NextResponse.json(
          { error: 'Beat city, shop name, and 10-digit shop phone are required.' },
          { status: 400 }
        );
      }

      const digits = String(shop_phone).replace(/\D/g, '').slice(-10);
      const cleanPhone = digits.length === 10 ? `+91${digits}` : String(shop_phone).trim();

      let linkedLeadId: string | null = null;

      if (sync_to_lead && digits.length === 10) {
        const { data: existingLead } = await adminDb
          .from('leads')
          .select('id, stage, value')
          .or(`phone.eq.+91${digits},phone.eq.${digits},phone.eq.91${digits}`)
          .limit(1)
          .maybeSingle();

        const mappedStage =
          outcome === 'order_booked'
            ? 'converted'
            : outcome === 'sample_shown'
            ? 'sample_sent'
            : outcome === 'not_interested'
            ? 'lost'
            : 'contacted';

        if (existingLead?.id) {
          linkedLeadId = existingLead.id;
          await adminDb
            .from('leads')
            .update({
              stage: existingLead.stage === 'converted' ? 'converted' : mappedStage,
              value: Math.max(Number(existingLead.value || 0), Number(estimated_value || 0)),
              next_followup_at: next_followup_at || null,
              updated_at: new Date().toISOString(),
            })
            .eq('id', existingLead.id);
        } else {
          const { data: newLead } = await adminDb
            .from('leads')
            .insert({
              name: owner_name
                ? `${String(shop_name).trim()} (${String(owner_name).trim()})`
                : String(shop_name).trim(),
              phone: cleanPhone,
              source: `field_visit:${String(beat_city).trim()}`,
              stage: mappedStage,
              value: Math.max(0, Number(estimated_value || 0)),
              next_followup_at: next_followup_at || null,
            })
            .select('id')
            .single();
          linkedLeadId = newLead?.id || null;
        }

        if (next_followup_at && linkedLeadId) {
          await adminDb.from('followups').insert({
            lead_id: linkedLeadId,
            due_at: next_followup_at,
            note: `[Field Visit - ${String(beat_city).trim()}] ${String(shop_name).trim()}: ${
              notes ? String(notes).trim() : outcome
            }`,
            done: false,
          });
        }
      }

      const visitNo = makeDocNo('VST');
      const { data: visit, error } = await supabase
        .from('field_visits')
        .insert({
          visit_no: visitNo,
          rep_id: assignedRepId,
          rep_name: assignedRepName,
          rep_phone: assignedRepPhone || null,
          beat_city: String(beat_city).trim(),
          market_area: market_area ? String(market_area).trim() : null,
          shop_name: String(shop_name).trim(),
          owner_name: owner_name ? String(owner_name).trim() : null,
          shop_phone: cleanPhone,
          outcome,
          sample_pcs_carried: Math.max(0, Math.round(Number(sample_pcs_carried || 0))),
          sample_pcs_left: Math.max(0, Math.round(Number(sample_pcs_left || 0))),
          gps_lat: gps_lat !== undefined && gps_lat !== null ? Number(gps_lat) : null,
          gps_lng: gps_lng !== undefined && gps_lng !== null ? Number(gps_lng) : null,
          gps_accuracy: gps_accuracy ? Number(gps_accuracy) : null,
          photo_url: photo_url ? String(photo_url).trim() : null,
          lead_id: linkedLeadId,
          next_followup_at: next_followup_at || null,
          notes: notes ? String(notes).trim() : null,
        })
        .select('*')
        .single();

      if (error) throw error;

      await adminDb.from('activities').insert({
        entity_type: 'field_visit',
        entity_id: visit.id,
        action: 'visit_logged',
        actor_name: assignedRepName,
        description: `${assignedRepName} visited ${visit.shop_name} (${visit.beat_city}) — Outcome: ${outcome}`,
      });

      if (send_whatsapp && digits.length === 10) {
        const waBody =
          `Namaste ${owner_name ? String(owner_name).trim() : String(shop_name).trim()} 🙏\n\n` +
          `TOLAND Denim Factory (Nalanda, Bihar) se *${assignedRepName}* aapki shop par visit karne ke baad ye digital wholesale catalog share kar rahe hain:\n\n` +
          `👖 *100% Direct-from-Mill Factory Rates & B2B MOQ Tiers:*\n` +
          `https://toland-web.vercel.app/b2b\n\n` +
          `Kisi bhi sample ya bulk order ke liye isi number par reply karein!`;

        await adminDb.from('wa_messages').insert({
          direction: 'outbound',
          phone: `91${digits}`,
          body: waBody,
          priority: 1,
          template_key: 'field_visit_intro',
          status: 'queued',
          metadata: { visit_id: visit.id, beat_city: visit.beat_city },
        });
        await triggerBridgeEndpoint('/trigger-queue');
      }

      return NextResponse.json({ success: true, visit });
    }

    // -------------------------------------------------------------
    // 2. ON-SPOT B2B QUICK ORDER -> INSERTS INTO erp_wholesale_orders
    // -------------------------------------------------------------
    if (action === 'create_quick_order') {
      const {
        buyer_name,
        buyer_company,
        buyer_phone,
        buyer_gst,
        buyer_address,
        beat_city,
        items,
        gst_percent = 12,
        payment_terms = 'Net 15 Days',
        notes,
        send_whatsapp = true,
      } = body;

      if (!buyer_name || !buyer_phone || !Array.isArray(items) || items.length === 0) {
        return NextResponse.json(
          { error: 'Shop/Buyer name, 10-digit phone, and at least one item are required.' },
          { status: 400 }
        );
      }

      const normalizedItems = items.map((it: any) => {
        const qty = Math.max(1, Math.round(Number(it.qty || 1)));
        const unitPrice = Math.max(0, Number(it.unit_price || 0));
        return {
          product_id: it.product_id,
          product_name: String(it.product_name || 'TOLAND Denim'),
          variant_id: it.variant_id || null,
          size: String(it.size || 'Assorted Ratio'),
          sku: String(it.sku || ''),
          qty,
          unit_price: unitPrice,
          tier_applied: it.tier_applied || 'Field B2B',
          line_total: Math.round(qty * unitPrice * 100) / 100,
        };
      });

      const subtotal = normalizedItems.reduce((s: number, it: any) => s + it.line_total, 0);
      const gstPct = Math.max(0, Number(gst_percent || 0));
      const gstAmount = Math.round(((subtotal * gstPct) / 100) * 100) / 100;
      const totalAmount = Math.round((subtotal + gstAmount) * 100) / 100;

      const digits = String(buyer_phone).replace(/\D/g, '').slice(-10);
      const cleanPhone = digits.length === 10 ? `+91${digits}` : String(buyer_phone).trim();

      let crmId: string | null = null;
      if (digits.length === 10) {
        const { data: crm } = await adminDb
          .from('customers_crm')
          .select('id')
          .or(`phone.eq.+91${digits},phone.eq.${digits}`)
          .limit(1)
          .maybeSingle();
        if (crm?.id) crmId = crm.id;
      }

      let quoteNo = '';
      const { data: seqNo } = await (supabase.rpc as any)('next_erp_doc_no', { doc_type: 'B2B' });
      quoteNo = seqNo ? String(seqNo) : makeDocNo('B2B');

      const combinedNotes = `[Field Booking by ${assignedRepName}${beat_city ? ` · ${beat_city}` : ''}]${
        notes ? ` ${String(notes).trim()}` : ''
      }`;

      const { data: order, error: ordErr } = await adminDb
        .from('erp_wholesale_orders')
        .insert({
          quote_no: quoteNo,
          buyer_name: String(buyer_name).trim(),
          buyer_company: buyer_company ? String(buyer_company).trim() : null,
          buyer_phone: cleanPhone,
          buyer_gst: buyer_gst ? String(buyer_gst).trim().toUpperCase() : null,
          buyer_address: buyer_address ? String(buyer_address).trim() : null,
          customer_crm_id: crmId,
          items: normalizedItems,
          subtotal,
          gst_percent: gstPct,
          gst_amount: gstAmount,
          total_amount: totalAmount,
          paid_amount: 0,
          credit_limit: 0,
          payment_terms: String(payment_terms || 'Net 15 Days'),
          payment_status: 'unpaid',
          status: 'quote',
          stock_deducted: false,
          notes: combinedNotes,
        })
        .select('*')
        .single();

      if (ordErr) throw ordErr;

      // Also record a linked field visit entry automatically
      const totalPcs = normalizedItems.reduce((s: number, it: any) => s + it.qty, 0);
      await supabase.from('field_visits').insert({
        visit_no: makeDocNo('VST'),
        rep_id: assignedRepId,
        rep_name: assignedRepName,
        rep_phone: assignedRepPhone || null,
        beat_city: String(beat_city || 'Market Beat').trim(),
        shop_name: String(buyer_company || buyer_name).trim(),
        owner_name: String(buyer_name).trim(),
        shop_phone: cleanPhone,
        outcome: 'order_booked',
        wholesale_order_id: order.id,
        notes: `Booked ${quoteNo} (${totalPcs} pcs · ₹${totalAmount.toLocaleString('en-IN')})`,
      });

      await adminDb.from('activities').insert({
        entity_type: 'wholesale_order',
        entity_id: order.id,
        action: 'field_order_booked',
        actor_name: assignedRepName,
        description: `Field Rep ${assignedRepName} booked B2B order ${quoteNo} for ${buyer_company || buyer_name} (₹${totalAmount.toLocaleString('en-IN')})`,
      });

      if (send_whatsapp && digits.length === 10) {
        const waBody =
          `✅ *B2B ORDER BOOKED — TOLAND DENIM*\n\n` +
          `Namaste *${String(buyer_name).trim()}*,\n` +
          `Aapka wholesale order booking factory desk par receive ho gaya hai:\n` +
          `📄 Quote #: *${quoteNo}*\n` +
          `📦 Total Pieces: *${totalPcs} pcs*\n` +
          `💰 Total Payable (incl. GST): *₹${totalAmount.toLocaleString('en-IN')}*\n` +
          `🤝 Field Rep: ${assignedRepName}\n\n` +
          `Factory dispatch & LR bilty updates aapko isi WhatsApp par milenge!`;

        await adminDb.from('wa_messages').insert({
          direction: 'outbound',
          phone: `91${digits}`,
          body: waBody,
          priority: 1,
          template_key: 'field_order_booked',
          status: 'queued',
          metadata: { wholesale_order_id: order.id, quote_no: quoteNo },
        });
        await triggerBridgeEndpoint('/trigger-queue');
      }

      return NextResponse.json({ success: true, order });
    }

    // -------------------------------------------------------------
    // 3. LOG FIELD VASOOLI (PENDING ADMIN VERIFICATION)
    // -------------------------------------------------------------
    if (action === 'create_collection') {
      const {
        shop_name,
        shop_phone,
        wholesale_order_id,
        amount,
        payment_mode = 'upi',
        reference_no,
        notes,
      } = body;

      if (!shop_name || !amount || Number(amount) <= 0) {
        return NextResponse.json(
          { error: 'Shop name and positive collection amount are required.' },
          { status: 400 }
        );
      }

      const { data: collection, error } = await supabase
        .from('field_collections')
        .insert({
          receipt_no: makeDocNo('VAS'),
          rep_id: assignedRepId,
          rep_name: assignedRepName,
          rep_phone: assignedRepPhone || null,
          shop_name: String(shop_name).trim(),
          shop_phone: shop_phone ? String(shop_phone).trim() : null,
          wholesale_order_id: wholesale_order_id || null,
          amount: Math.round(Number(amount) * 100) / 100,
          payment_mode,
          reference_no: reference_no ? String(reference_no).trim() : null,
          status: 'pending_verification',
          notes: notes ? String(notes).trim() : null,
        })
        .select('*')
        .single();

      if (error) throw error;

      await adminDb.from('activities').insert({
        entity_type: 'field_collection',
        entity_id: collection.id,
        action: 'vasooli_logged',
        actor_name: assignedRepName,
        description: `${assignedRepName} logged ₹${Number(amount).toLocaleString('en-IN')} (${payment_mode.toUpperCase()}) vasooli from ${shop_name} [Pending Verification]`,
      });

      return NextResponse.json({ success: true, collection });
    }

    // -------------------------------------------------------------
    // 4. ISSUE SAMPLE KIT / GADDI
    // -------------------------------------------------------------
    if (action === 'issue_sample_kit') {
      const { product_names, issued_qty, notes } = body;
      if (!product_names || !issued_qty || Number(issued_qty) <= 0) {
        return NextResponse.json(
          { error: 'Sample styles and positive piece count are required.' },
          { status: 400 }
        );
      }

      const { data: kit, error } = await supabase
        .from('field_sample_kits')
        .insert({
          kit_no: makeDocNo('KIT'),
          rep_id: assignedRepId,
          rep_name: assignedRepName,
          rep_phone: assignedRepPhone || null,
          product_names: String(product_names).trim(),
          issued_qty: Math.round(Number(issued_qty)),
          returned_qty: 0,
          left_with_shops_qty: 0,
          status: 'issued',
          notes: notes ? String(notes).trim() : null,
        })
        .select('*')
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, kit });
    }

    // -------------------------------------------------------------
    // 5. LOG FIELD TA/DA EXPENSE CLAIM
    // -------------------------------------------------------------
    if (action === 'create_expense') {
      const { expense_type = 'travel', beat_city, amount, expense_date, notes } = body;
      if (!amount || Number(amount) <= 0) {
        return NextResponse.json(
          { error: 'Positive TA/DA expense amount is required.' },
          { status: 400 }
        );
      }

      const { data: expense, error } = await supabase
        .from('field_expenses')
        .insert({
          claim_no: makeDocNo('TDA'),
          rep_id: assignedRepId,
          rep_name: assignedRepName,
          rep_phone: assignedRepPhone || null,
          expense_type,
          beat_city: beat_city ? String(beat_city).trim() : null,
          amount: Math.round(Number(amount) * 100) / 100,
          status: 'pending',
          expense_date: expense_date || new Date().toISOString().split('T')[0],
          notes: notes ? String(notes).trim() : null,
        })
        .select('*')
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, expense });
    }

    return NextResponse.json({ error: 'Invalid field sales action' }, { status: 400 });
  } catch (err: any) {
    console.error('[Field Sales POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('crm_field_sales');
    if (!auth.allowed || !auth.user) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const adminDb = createAdminClient() as any;
    const actor = await resolveActorContext(supabase, auth.user);
    const body = await request.json();
    const { action, id } = body;

    if (!id) {
      return NextResponse.json({ error: 'Record ID is required' }, { status: 400 });
    }

    // Only managers/admins can verify money or approve TA/DA claims
    const managerOnlyActions = [
      'verify_collection',
      'reject_collection',
      'approve_expense',
      'reject_expense',
      'mark_expense_paid',
    ];
    if (managerOnlyActions.includes(action) && !actor.isManager) {
      return NextResponse.json(
        { error: 'Forbidden: Only Admin / Sales Manager can approve or verify financials.' },
        { status: 403 }
      );
    }

    if (action === 'verify_collection' || action === 'reject_collection') {
      const { data: existing } = await adminDb
        .from('field_collections')
        .select('*')
        .eq('id', id)
        .single();

      if (!existing) {
        return NextResponse.json({ error: 'Collection receipt not found' }, { status: 404 });
      }
      if (existing.status === 'verified') {
        return NextResponse.json(
          { error: 'Collection is already verified and credited.' },
          { status: 400 }
        );
      }

      const nextStatus = action === 'verify_collection' ? 'verified' : 'rejected';
      const { data: updated, error } = await adminDb
        .from('field_collections')
        .update({
          status: nextStatus,
          verified_by: auth.user.id,
          verified_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error) throw error;

      // Sync to linked B2B wholesale Khata if applicable
      if (nextStatus === 'verified' && existing.wholesale_order_id) {
        const { data: wsOrder } = await adminDb
          .from('erp_wholesale_orders')
          .select('id, quote_no, total_amount, paid_amount')
          .eq('id', existing.wholesale_order_id)
          .single();

        if (wsOrder) {
          const nextPaid = Math.round(
            (Number(wsOrder.paid_amount || 0) + Number(existing.amount || 0)) * 100
          ) / 100;
          const total = Number(wsOrder.total_amount || 0);
          const nextPaymentStatus =
            nextPaid >= total && total > 0 ? 'paid' : nextPaid > 0 ? 'partial' : 'unpaid';

          await adminDb
            .from('erp_wholesale_orders')
            .update({
              paid_amount: nextPaid,
              payment_status: nextPaymentStatus,
              updated_at: new Date().toISOString(),
            })
            .eq('id', wsOrder.id);
        }
      }

      if (nextStatus === 'verified' && Number(existing.amount || 0) > 0) {
        await postAccountingVoucher(adminDb, {
          voucher_type: 'receipt',
          voucher_date: new Date().toISOString().split('T')[0],
          party_name: existing.party_name || 'B2B Shop',
          payment_mode: (existing.payment_mode || 'cash') as any,
          utr_ref: existing.utr_ref || existing.receipt_no,
          total_amount: Number(existing.amount || 0),
          source_module: 'field_sales',
          source_id: id,
          notes: `Field Vasooli ${existing.receipt_no || ''} (${existing.rep_name || 'Rep'})`.trim(),
        });
      }

      await adminDb.from('activities').insert({
        entity_type: 'field_collection',
        entity_id: id,
        action: nextStatus === 'verified' ? 'vasooli_verified' : 'vasooli_rejected',
        actor_name: actor.displayName,
        description: `${actor.displayName} marked Vasooli ${existing.receipt_no} (₹${Number(existing.amount).toLocaleString('en-IN')}) as ${nextStatus.toUpperCase()}`,
      });

      return NextResponse.json({ success: true, collection: updated });
    }

    if (action === 'update_sample_kit') {
      const { returned_qty, left_with_shops_qty, status, notes } = body;
      const { data: kit } = await supabase
        .from('field_sample_kits')
        .select('*')
        .eq('id', id)
        .single();

      if (!kit) return NextResponse.json({ error: 'Sample kit not found' }, { status: 404 });

      const retQty = Math.max(0, Math.round(Number(returned_qty ?? kit.returned_qty ?? 0)));
      const leftQty = Math.max(
        0,
        Math.round(Number(left_with_shops_qty ?? kit.left_with_shops_qty ?? 0))
      );
      const autoStatus =
        status ||
        (retQty + leftQty >= Number(kit.issued_qty || 0)
          ? 'returned'
          : retQty > 0 || leftQty > 0
          ? 'partial_returned'
          : 'issued');

      const { data: updated, error } = await supabase
        .from('field_sample_kits')
        .update({
          returned_qty: retQty,
          left_with_shops_qty: leftQty,
          status: autoStatus,
          returned_at: autoStatus === 'returned' || autoStatus === 'closed' ? new Date().toISOString() : null,
          notes: notes !== undefined ? notes : kit.notes,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, kit: updated });
    }

    if (action === 'approve_expense' || action === 'reject_expense' || action === 'mark_expense_paid') {
      const nextStatus =
        action === 'approve_expense'
          ? 'approved'
          : action === 'mark_expense_paid'
          ? 'paid'
          : 'rejected';

      const { data: updated, error } = await adminDb
        .from('field_expenses')
        .update({
          status: nextStatus,
          approved_by: auth.user.id,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error) throw error;

      if (nextStatus === 'paid' && Number(updated.amount || 0) > 0) {
        await postAccountingVoucher(adminDb, {
          voucher_type: 'expense',
          voucher_date: new Date().toISOString().split('T')[0],
          party_name: updated.rep_name || 'Field Rep',
          payment_mode: (body.payment_mode || 'cash') as any,
          total_amount: Number(updated.amount || 0),
          source_module: 'field_sales',
          source_id: id,
          notes: `Field TA/DA Paid (${updated.expense_type || 'travel'}${updated.beat_city ? ` · ${updated.beat_city}` : ''})`,
        });
      }

      return NextResponse.json({ success: true, expense: updated });
    }

    return NextResponse.json({ error: 'Invalid field sales update action' }, { status: 400 });
  } catch (err: any) {
    console.error('[Field Sales PUT Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}


export async function DELETE(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('crm_field_sales');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const { searchParams } = new URL(request.url);
    const target = searchParams.get('target') || 'visit';
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Record ID required' }, { status: 400 });

    const tableMap: Record<string, string> = {
      visit: 'field_visits',
      collection: 'field_collections',
      kit: 'field_sample_kits',
      expense: 'field_expenses',
    };
    const table = tableMap[target];
    if (!table) return NextResponse.json({ error: 'Invalid target' }, { status: 400 });

    const { error } = await supabase.from(table).delete().eq('id', id);
    if (error) throw error;
    return NextResponse.json({ success: true, message: 'Field sales record deleted' });
  } catch (err: any) {
    console.error('[Admin Field Sales DELETE Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
