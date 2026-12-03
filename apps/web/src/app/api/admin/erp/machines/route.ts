import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { verifyApiPermission } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await verifyApiPermission(['erp_production', 'erp_job_work']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;

    const [
      { data: machines, error: mErr },
      { data: downtimes, error: dErr },
      { data: karigars, error: kErr },
    ] = await Promise.all([
      supabase
        .from('erp_machines')
        .select(`
          *,
          assigned_karigar:erp_karigars(id, name, phone, department)
        `)
        .order('created_at', { ascending: false }),
      supabase
        .from('erp_machine_downtime')
        .select(`
          *,
          machine:erp_machines(id, machine_code, machine_type, brand)
        `)
        .order('created_at', { ascending: false })
        .limit(100),
      supabase.from('erp_karigars').select('id, name, department').order('name', { ascending: true }),
    ]);

    if (mErr) throw mErr;
    if (dErr) throw dErr;
    if (kErr) throw kErr;

    return NextResponse.json({
      success: true,
      machines: machines || [],
      downtimes: downtimes || [],
      karigars: karigars || [],
    });
  } catch (err: any) {
    console.error('[Admin ERP Machines GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_production', 'erp_job_work']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const body = await request.json();

    // 1. Create Machine Asset
    if (body.action === 'create_machine') {
      const {
        machine_code,
        machine_type,
        brand = 'Juki',
        model_no,
        serial_no,
        line_number = 'Line 1',
        assigned_karigar_id,
        next_service_due,
      } = body;

      if (!machine_code || !machine_type) {
        return NextResponse.json({ error: 'Machine code and type are required' }, { status: 400 });
      }

      const { data, error } = await supabase
        .from('erp_machines')
        .insert({
          machine_code,
          machine_type,
          brand,
          model_no: model_no || null,
          serial_no: serial_no || null,
          line_number,
          assigned_karigar_id: assigned_karigar_id || null,
          status: 'running',
          last_serviced_date: new Date().toISOString().split('T')[0],
          next_service_due: next_service_due || new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().split('T')[0],
        })
        .select(`*, assigned_karigar:erp_karigars(id, name)`)
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, machine: data });
    }

    // 2. Log Breakdown Downtime
    if (body.action === 'log_downtime') {
      const { machine_id, issue_description, mechanic_name, parts_replaced } = body;
      if (!machine_id || !issue_description) {
        return NextResponse.json({ error: 'Machine and issue description required' }, { status: 400 });
      }

      const { data: downtime, error: dErr } = await supabase
        .from('erp_machine_downtime')
        .insert({
          machine_id,
          breakdown_date: new Date().toISOString().split('T')[0],
          down_start_time: new Date().toISOString(),
          issue_description,
          mechanic_name: mechanic_name || null,
          parts_replaced: parts_replaced || null,
        })
        .select(`*, machine:erp_machines(id, machine_code, machine_type)`)
        .single();

      if (dErr) throw dErr;

      // Mark machine as breakdown
      await supabase.from('erp_machines').update({ status: 'breakdown' }).eq('id', machine_id);

      return NextResponse.json({ success: true, downtime });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    console.error('[Admin ERP Machines POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_production', 'erp_job_work']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const body = await request.json();

    // 1. Resolve Downtime & Restore Machine
    if (body.action === 'resolve_downtime') {
      const { downtime_id, machine_id, parts_replaced, mechanic_name } = body;
      if (!downtime_id || !machine_id) {
        return NextResponse.json({ error: 'Downtime ID and machine ID required' }, { status: 400 });
      }

      const now = new Date();
      const { data: dt } = await supabase
        .from('erp_machine_downtime')
        .select('down_start_time')
        .eq('id', downtime_id)
        .single();

      let durationMins = 30;
      if (dt?.down_start_time) {
        durationMins = Math.round((now.getTime() - new Date(dt.down_start_time).getTime()) / 60000);
      }

      await supabase
        .from('erp_machine_downtime')
        .update({
          down_end_time: now.toISOString(),
          duration_minutes: durationMins,
          parts_replaced: parts_replaced || null,
          mechanic_name: mechanic_name || null,
        })
        .eq('id', downtime_id);

      await supabase.from('erp_machines').update({ status: 'running' }).eq('id', machine_id);

      return NextResponse.json({ success: true, durationMins });
    }

    // 2. Service Machine (Preventive Maintenance)
    if (body.action === 'service_machine') {
      const { machine_id } = body;
      if (!machine_id) return NextResponse.json({ error: 'Machine ID required' }, { status: 400 });

      const today = new Date().toISOString().split('T')[0];
      const nextDue = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().split('T')[0];

      const { data, error } = await supabase
        .from('erp_machines')
        .update({
          last_serviced_date: today,
          next_service_due: nextDue,
          status: 'running',
        })
        .eq('id', machine_id)
        .select()
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, machine: data });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    console.error('[Admin ERP Machines PUT Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}


export async function DELETE(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_production', 'erp_job_work']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const { searchParams } = new URL(request.url);
    const target = searchParams.get('target') || 'machine';
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Record ID required' }, { status: 400 });

    const table = target === 'downtime' ? 'erp_machine_downtime' : 'erp_machines';
    const { error } = await supabase.from(table).delete().eq('id', id);
    if (error) throw error;
    return NextResponse.json({ success: true, message: 'Record deleted' });
  } catch (err: any) {
    console.error('[Admin ERP Machines DELETE Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
