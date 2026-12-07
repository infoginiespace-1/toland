import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import { resolveActorName } from '@/lib/activity-logger';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('crm_activities');
    if (!auth.allowed) {
      return NextResponse.json({ error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' }, { status: auth.status });
    }
    const supabase = createClient();

    const { data: activities, error } = await supabase
      .from('activities')
      .select(`
        *,
        customer:customers_crm (id, name, phone, stage),
        lead:leads (id, name, phone, stage)
      `)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) throw error;

    return NextResponse.json({ success: true, activities: activities || [] });
  } catch (err: any) {
    console.error('[Admin Activities GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('crm_activities');
    if (!auth.allowed) {
      return NextResponse.json({ error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' }, { status: auth.status });
    }
    const supabase = createClient();

    const body = await request.json();
    const { customer_id, lead_id, activity_type = 'note', description, metadata = {} } = body;

    if (!description || !description.trim()) {
      return NextResponse.json({ error: 'Activity description is required' }, { status: 400 });
    }

    const { data: activity, error } = await (supabase.from('activities') as any)
      .insert({
        customer_id: customer_id || null,
        lead_id: lead_id || null,
        activity_type,
        description,
        metadata,
      })
      .select('*')
      .single();

    if (error) throw error;

    return NextResponse.json({ success: true, activity });
  } catch (err: any) {
    console.error('[Admin Activities POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}


export async function PUT(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('crm_activities');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const body = await request.json();
    const { id, activity_type, description, metadata } = body;
    if (!id) return NextResponse.json({ error: 'Activity ID required' }, { status: 400 });

    const updates: Record<string, any> = {};
    if (activity_type !== undefined) updates.activity_type = activity_type;
    if (description !== undefined) updates.description = description;
    if (metadata !== undefined) updates.metadata = metadata;

    const { data, error } = await supabase
      .from('activities')
      .update(updates)
      .eq('id', id)
      .select('*')
      .single();

    if (error) throw error;
    return NextResponse.json({ success: true, activity: data });
  } catch (err: any) {
    console.error('[Admin Activities PUT Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('crm_activities');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Activity ID required' }, { status: 400 });

    const { error } = await supabase.from('activities').delete().eq('id', id);
    if (error) throw error;
    return NextResponse.json({ success: true, message: 'Activity deleted' });
  } catch (err: any) {
    console.error('[Admin Activities DELETE Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
