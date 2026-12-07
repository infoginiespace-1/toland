import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { deleteRowsWithCascade } from '@/lib/cascade-delete';
import { verifyApiPermission, triggerBridgeEndpoint } from '@/lib/admin-auth';
import { postAccountingVoucher } from '@/lib/accounting';
import { logUserActivity } from '@/lib/activity-logger';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await verifyApiPermission(['erp_invoices', 'erp_wholesale', 'orders']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;

    const [
      { data: transporters, error: tErr },
      { data: bilties, error: bErr },
      { data: invoices, error: iErr },
    ] = await Promise.all([
      supabase.from('erp_transporters').select('*').order('name', { ascending: true }),
      supabase
        .from('erp_shipment_bilty')
        .select(`
          *,
          transporter:erp_transporters(id, name, phone, tracking_url),
          invoice:erp_b2b_invoices(id, invoice_no, grand_total)
        `)
        .order('created_at', { ascending: false })
        .limit(200),
      supabase.from('erp_b2b_invoices').select('id, invoice_no, party_name, grand_total, party_state').order('created_at', { ascending: false }).limit(100),
    ]);

    if (tErr) throw tErr;
    if (bErr) throw bErr;
    if (iErr) throw iErr;

    return NextResponse.json({
      success: true,
      transporters: transporters || [],
      bilties: bilties || [],
      invoices: invoices || [],
    });
  } catch (err: any) {
    console.error('[Admin ERP Transporters GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_invoices', 'erp_wholesale', 'orders']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const body = await request.json();

    // 1. Create Transporter
    if (body.action === 'create_transporter') {
      const { name, gstin, contact_person, phone, booking_office_address, city = 'Patna', tracking_url } = body;
      if (!name) return NextResponse.json({ error: 'Transporter name is required' }, { status: 400 });

      const { data, error } = await supabase
        .from('erp_transporters')
        .insert({
          name,
          gstin: gstin ? gstin.toUpperCase() : null,
          contact_person: contact_person || null,
          phone: phone || null,
          booking_office_address: booking_office_address || null,
          city,
          tracking_url: tracking_url || null,
        })
        .select()
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, transporter: data });
    }

    // 2. Book Bilty / LR Shipment
    if (body.action === 'create_bilty') {
      const {
        bilty_no,
        transporter_id,
        invoice_id,
        party_name,
        destination_city,
        booking_date = new Date().toISOString().split('T')[0],
        freight_mode = 'to_pay',
        freight_amount = 0,
        bales_cartons_count = 1,
        gross_weight_kg,
        vehicle_no,
        eway_bill_no,
        receiver_phone,
        notes,
        send_whatsapp = false,
      } = body;

      if (!bilty_no || !party_name || !destination_city) {
        return NextResponse.json(
          { error: 'Bilty No, Party Name, and Destination City are required' },
          { status: 400 }
        );
      }

      const { data: bilty, error } = await supabase
        .from('erp_shipment_bilty')
        .insert({
          bilty_no,
          transporter_id: transporter_id || null,
          invoice_id: invoice_id || null,
          party_name,
          destination_city,
          booking_date,
          freight_mode,
          freight_amount: Number(freight_amount) || 0,
          bales_cartons_count: Number(bales_cartons_count) || 1,
          gross_weight_kg: gross_weight_kg ? Number(gross_weight_kg) : null,
          vehicle_no: vehicle_no || null,
          eway_bill_no: eway_bill_no || null,
          status: 'dispatched',
          receiver_phone: receiver_phone || null,
          notes: notes || null,
        })
        .select(`*, transporter:erp_transporters(id, name, phone, tracking_url)`)
        .single();

      if (error) throw error;

      // Auto-post freight expense when freight_mode is 'paid'
      if (freight_mode === 'paid' && Number(freight_amount) > 0) {
        await postAccountingVoucher(supabase, {
          voucher_type: 'expense',
          voucher_date: booking_date,
          account_id: body.account_id || null,
          party_type: 'transporter',
          party_name: bilty.transporter?.name || 'Transporter Freight',
          taxable_amount: Number(freight_amount),
          total_amount: Number(freight_amount),
          payment_mode: body.payment_mode || 'cash',
          utr_ref: bilty_no,
          source_module: 'erp_transporters',
          source_id: bilty.id,
          notes: `Freight paid for Bilty ${bilty_no} (${destination_city})`,
        });
      }

      // Optional instant WhatsApp Bilty Dispatch Alert
      if (send_whatsapp && receiver_phone) {
        const digits = String(receiver_phone).replace(/\D/g, '');
        const normalizedPhone = digits.length === 10 ? `91${digits}` : digits;

        const waText =
          `*TOLAND - DISPATCH & BILTY (LR) ADVICE* 🚛\n\n` +
          `Dear *${party_name}*,\n` +
          `Aapka wholesale denim shipment dispatch kar diya gaya hai:\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `📦 *Bilty (LR) No:* ${bilty_no}\n` +
          `🚚 *Transporter:* ${bilty.transporter?.name || 'Road Transport'}\n` +
          `📍 *Destination:* ${destination_city}\n` +
          `📦 *Packages:* ${bales_cartons_count} Bales / Cartons\n` +
          `⚖️ *Gross Weight:* ${gross_weight_kg || 'N/A'} kg\n` +
          `💵 *Freight Mode:* ${String(freight_mode).toUpperCase().replace('_', ' ')}\n` +
          (eway_bill_no ? `📑 *E-Way Bill:* ${eway_bill_no}\n` : '') +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `Transport delivery station par bilty dikha kar delivery claim karein. Dhanyawad! 🤝`;

        const adminDb = createAdminClient();
        await (adminDb.from('wa_messages') as any).insert({
          direction: 'outbound',
          phone: normalizedPhone,
          body: waText,
          priority: 1,
          status: 'queued',
        });
        await triggerBridgeEndpoint('/trigger-queue');
      }

      await logUserActivity({
        user: auth.user,
        entityType: 'shipment_bilty',
        entityId: bilty.id,
        action: 'bilty_created',
        description: `Created Bilty ${bilty_no} for ${party_name} (${destination_city}, ${bales_cartons_count} bales)`,
        metadata: body.proof_doc?.path
          ? {
              proof_path: body.proof_doc.path,
              proof_name: body.proof_doc.fileName,
              proof_type: body.proof_doc.contentType,
            }
          : undefined,
      });

      return NextResponse.json({ success: true, bilty });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    console.error('[Admin ERP Transporters POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_invoices', 'erp_wholesale', 'orders']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const body = await request.json();

    const { id, status, notes } = body;
    if (!id || !status) {
      return NextResponse.json({ error: 'Bilty ID and status required' }, { status: 400 });
    }

    const updates: any = { status };
    if (notes !== undefined) updates.notes = notes;

    const { data, error } = await supabase
      .from('erp_shipment_bilty')
      .update(updates)
      .eq('id', id)
      .select(`*, transporter:erp_transporters(id, name, phone, tracking_url)`)
      .single();

    if (error) throw error;
    return NextResponse.json({ success: true, bilty: data });
  } catch (err: any) {
    console.error('[Admin ERP Transporters PUT Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}


export async function DELETE(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_transporters', 'erp_invoices']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const adminDb = createAdminClient() as any;
    const { searchParams } = new URL(request.url);
    const target = searchParams.get('target') || 'bilty';
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Record ID required' }, { status: 400 });

    const table = target === 'transporter' ? 'erp_transporters' : 'erp_shipment_bilty';
    await deleteRowsWithCascade(adminDb, table, [id]);
    return NextResponse.json({ success: true, message: 'Record deleted' });
  } catch (err: any) {
    console.error('[Admin ERP Transporters DELETE Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
