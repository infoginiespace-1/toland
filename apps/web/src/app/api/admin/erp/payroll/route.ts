import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyApiPermission, triggerBridgeEndpoint } from '@/lib/admin-auth';
import { generateAccountingDocNo, postAccountingVoucher } from '@/lib/accounting';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await verifyApiPermission(['erp_payroll', 'erp_job_work']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;

    const [
      { data: karigars, error: kErr },
      { data: rates, error: rErr },
      { data: attendance, error: aErr },
      { data: wages, error: wErr },
    ] = await Promise.all([
      supabase.from('erp_karigars').select('*').order('name', { ascending: true }),
      supabase.from('erp_karigar_rates').select('*').order('category', { ascending: true }),
      supabase
        .from('erp_karigar_attendance')
        .select(`
          *,
          karigar:erp_karigars(id, name, phone, department)
        `)
        .order('date', { ascending: false })
        .limit(200),
      supabase
        .from('erp_karigar_wages')
        .select(`
          *,
          karigar:erp_karigars(id, name, phone, department)
        `)
        .order('created_at', { ascending: false })
        .limit(200),
    ]);

    if (kErr) throw kErr;
    if (rErr) throw rErr;
    if (aErr) throw aErr;
    if (wErr) throw wErr;

    return NextResponse.json({
      success: true,
      karigars: karigars || [],
      rates: rates || [],
      attendance: attendance || [],
      wages: wages || [],
    });
  } catch (err: any) {
    console.error('[Admin ERP Payroll GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_payroll', 'erp_job_work']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const body = await request.json();

    // 1. Log or Upsert Daily Attendance
    if (body.action === 'log_attendance') {
      const { karigar_id, date, status = 'present', overtime_hours = 0, notes } = body;
      if (!karigar_id || !date) {
        return NextResponse.json({ error: 'Karigar and date are required' }, { status: 400 });
      }

      const { data, error } = await supabase
        .from('erp_karigar_attendance')
        .upsert(
          {
            karigar_id,
            date,
            status,
            overtime_hours: Number(overtime_hours) || 0,
            notes: notes || null,
          },
          { onConflict: 'karigar_id, date' }
        )
        .select(`*, karigar:erp_karigars(id, name, phone, department)`)
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, attendance: data });
    }

    // 2. Log Piece-Rate Wages Entry
    if (body.action === 'log_wages') {
      const {
        karigar_id,
        week_start_date,
        week_end_date,
        pieces_completed,
        operation_code,
        rate_per_piece,
        advance_deducted = 0,
        notes,
      } = body;

      if (!karigar_id || !week_start_date || !week_end_date) {
        return NextResponse.json(
          { error: 'Karigar and payroll week dates are required' },
          { status: 400 }
        );
      }

      const pieces = Number(pieces_completed) || 0;
      const rate = Number(rate_per_piece) || 0;
      const gross = Math.round(pieces * rate * 100) / 100;
      const advance = Number(advance_deducted) || 0;
      const net = Math.max(0, gross - advance);

      const { data, error } = await supabase
        .from('erp_karigar_wages')
        .insert({
          karigar_id,
          week_start_date,
          week_end_date,
          pieces_completed: pieces,
          operation_code: operation_code || 'STITCH_ASSEMBLY',
          gross_amount: gross,
          advance_deducted: advance,
          net_payable: net,
          payment_status: 'pending',
          notes: notes || null,
        })
        .select(`*, karigar:erp_karigars(id, name, phone, department)`)
        .single();

      if (error) throw error;

      // Record advance deduction inside Karigar Advance Khata (best-effort)
      if (advance > 0) {
        try {
          const entryNo = await generateAccountingDocNo(supabase, 'ADV', 'TLD-ADV');
          await supabase.from('erp_karigar_advances').insert({
            entry_no: entryNo,
            karigar_id,
            entry_date: week_end_date,
            entry_type: 'wage_deduction',
            amount: advance,
            payment_mode: 'payroll_deduction',
            wage_id: data.id,
            notes: `Deducted in weekly wage (${week_start_date} to ${week_end_date})`,
          });
        } catch {
          // Non-blocking
        }
      }

      return NextResponse.json({ success: true, wage: data });
    }

    // 3. Create or update operation rate
    if (body.action === 'create_rate') {
      const { operation_name, operation_code, category, rate_per_piece, unit = 'piece' } = body;
      if (!operation_name || !operation_code) {
        return NextResponse.json({ error: 'Operation name and code are required' }, { status: 400 });
      }

      const { data, error } = await supabase
        .from('erp_karigar_rates')
        .insert({
          operation_name,
          operation_code,
          category: category || 'stitching',
          rate_per_piece: Number(rate_per_piece) || 0,
          unit,
        })
        .select()
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, rate: data });
    }

    // 4. Send WhatsApp Wage Slip to Karigar
    if (body.action === 'send_whatsapp_slip') {
      const { wage_id, override_phone } = body;
      if (!wage_id) {
        return NextResponse.json({ error: 'Wage ID required' }, { status: 400 });
      }

      const { data: wage, error: wErr } = await supabase
        .from('erp_karigar_wages')
        .select(`*, karigar:erp_karigars(id, name, phone, department)`)
        .eq('id', wage_id)
        .single();

      if (wErr || !wage) {
        return NextResponse.json({ error: 'Wage record not found' }, { status: 404 });
      }

      const targetPhone = override_phone || wage.karigar?.phone;
      if (!targetPhone) {
        return NextResponse.json(
          { error: 'Karigar does not have a registered phone number. Please enter one.' },
          { status: 400 }
        );
      }

      const digits = String(targetPhone).replace(/\D/g, '');
      const normalizedPhone = digits.length === 10 ? `91${digits}` : digits;

      const slipText = `*TOLAND - KARIGAR WAGE SLIP* 🧾\n\n` +
        `Namaste *${wage.karigar?.name || 'Karigar'}* ji,\n` +
        `Aapka workshop hisaab tafseel:\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `🗓 *Period:* ${wage.week_start_date} se ${wage.week_end_date}\n` +
        `🧵 *Operation:* ${wage.operation_code}\n` +
        `📦 *Pieces Done:* ${wage.pieces_completed} pcs\n` +
        `💰 *Gross Earnings:* ₹${Number(wage.gross_amount).toFixed(2)}\n` +
        `🔻 *Advance Deducted:* -₹${Number(wage.advance_deducted).toFixed(2)}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `✅ *NET PAYABLE: ₹${Number(wage.net_payable).toFixed(2)}*\n` +
        `📌 *Status:* ${String(wage.payment_status).toUpperCase()}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `TOLAND, Nalanda, Bihar. 🙏`;

      const adminDb = createAdminClient();
      await (adminDb.from('wa_messages') as any).insert({
        direction: 'outbound',
        phone: normalizedPhone,
        body: slipText,
        priority: 1,
        status: 'queued',
      });

      await triggerBridgeEndpoint('/trigger-queue');
      return NextResponse.json({ success: true, phone: normalizedPhone });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    console.error('[Admin ERP Payroll POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_payroll', 'erp_job_work']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const body = await request.json();

    // 1. Update wage payout status
    if (body.action === 'update_wage_status') {
      const { id, payment_status, notes } = body;
      if (!id || !payment_status) {
        return NextResponse.json({ error: 'Wage ID and status required' }, { status: 400 });
      }

      const updateData: any = {
        payment_status,
        payment_date: payment_status === 'paid' ? new Date().toISOString() : null,
      };
      if (notes !== undefined) updateData.notes = notes;

      const { data, error } = await supabase
        .from('erp_karigar_wages')
        .update(updateData)
        .eq('id', id)
        .select(`*, karigar:erp_karigars(id, name, phone, department)`)
        .single();

      if (error) throw error;

      if (payment_status === 'paid' && Number(data?.net_payable || 0) > 0) {
        await postAccountingVoucher(supabase, {
          voucher_type: 'payroll',
          account_id: body.account_id || null,
          party_type: 'karigar',
          party_id: data.karigar_id,
          party_name: data.karigar?.name || 'Karigar',
          taxable_amount: Number(data.net_payable),
          total_amount: Number(data.net_payable),
          payment_mode: body.payment_mode || 'cash',
          utr_ref: body.utr_ref || data.operation_code,
          source_module: 'erp_payroll',
          source_id: data.id,
          notes: `Karigar wage payout (${data.week_start_date} to ${data.week_end_date})`,
        });
      }

      return NextResponse.json({ success: true, wage: data });
    }

    // 2. Update operation rate
    if (body.action === 'update_rate') {
      const { id, rate_per_piece, operation_name, category } = body;
      if (!id) {
        return NextResponse.json({ error: 'Rate ID required' }, { status: 400 });
      }

      const updateData: any = {};
      if (rate_per_piece !== undefined) updateData.rate_per_piece = Number(rate_per_piece);
      if (operation_name) updateData.operation_name = operation_name;
      if (category) updateData.category = category;

      const { data, error } = await supabase
        .from('erp_karigar_rates')
        .update(updateData)
        .eq('id', id)
        .select()
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, rate: data });
    }

    // 4. Send WhatsApp Wage Slip to Karigar
    if (body.action === 'send_whatsapp_slip') {
      const { wage_id, override_phone } = body;
      if (!wage_id) {
        return NextResponse.json({ error: 'Wage ID required' }, { status: 400 });
      }

      const { data: wage, error: wErr } = await supabase
        .from('erp_karigar_wages')
        .select(`*, karigar:erp_karigars(id, name, phone, department)`)
        .eq('id', wage_id)
        .single();

      if (wErr || !wage) {
        return NextResponse.json({ error: 'Wage record not found' }, { status: 404 });
      }

      const targetPhone = override_phone || wage.karigar?.phone;
      if (!targetPhone) {
        return NextResponse.json(
          { error: 'Karigar does not have a registered phone number. Please enter one.' },
          { status: 400 }
        );
      }

      const digits = String(targetPhone).replace(/\D/g, '');
      const normalizedPhone = digits.length === 10 ? `91${digits}` : digits;

      const slipText = `*TOLAND - KARIGAR WAGE SLIP* 🧾\n\n` +
        `Namaste *${wage.karigar?.name || 'Karigar'}* ji,\n` +
        `Aapka workshop hisaab tafseel:\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `🗓 *Period:* ${wage.week_start_date} se ${wage.week_end_date}\n` +
        `🧵 *Operation:* ${wage.operation_code}\n` +
        `📦 *Pieces Done:* ${wage.pieces_completed} pcs\n` +
        `💰 *Gross Earnings:* ₹${Number(wage.gross_amount).toFixed(2)}\n` +
        `🔻 *Advance Deducted:* -₹${Number(wage.advance_deducted).toFixed(2)}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `✅ *NET PAYABLE: ₹${Number(wage.net_payable).toFixed(2)}*\n` +
        `📌 *Status:* ${String(wage.payment_status).toUpperCase()}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `TOLAND, Nalanda, Bihar. 🙏`;

      const adminDb = createAdminClient();
      await (adminDb.from('wa_messages') as any).insert({
        direction: 'outbound',
        phone: normalizedPhone,
        body: slipText,
        priority: 1,
        status: 'queued',
      });

      await triggerBridgeEndpoint('/trigger-queue');
      return NextResponse.json({ success: true, phone: normalizedPhone });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    console.error('[Admin ERP Payroll PUT Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}


export async function DELETE(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_payroll', 'erp_job_work']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const { searchParams } = new URL(request.url);
    const target = searchParams.get('target') || 'karigar';
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Record ID required' }, { status: 400 });

    const table = target === 'payout' ? 'erp_karigar_payouts' : 'erp_karigars';
    const { error } = await supabase.from(table).delete().eq('id', id);
    if (error) throw error;
    return NextResponse.json({ success: true, message: 'Payroll record deleted' });
  } catch (err: any) {
    console.error('[Admin Payroll DELETE Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
