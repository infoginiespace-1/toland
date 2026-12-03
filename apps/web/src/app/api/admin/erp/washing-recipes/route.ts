import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { verifyApiPermission } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await verifyApiPermission(['erp_qc', 'erp_production']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;

    const { data: recipes, error } = await supabase
      .from('erp_washing_recipes')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;

    return NextResponse.json({ success: true, recipes: recipes || [] });
  } catch (err: any) {
    console.error('[Admin ERP Washing Recipes GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_qc', 'erp_production']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const body = await request.json();

    const {
      recipe_code,
      recipe_name,
      style_or_fit = 'Relaxed Fit Jeans',
      wash_type = 'stone_wash',
      liquor_ratio = '1:7',
      enzyme_grams_per_piece = 15,
      pumice_stone_kg_per_100pcs = 25,
      cycle_duration_mins = 45,
      water_temperature_c = 55,
      softener_type = 'Cationic Silicon Softener',
      target_shade,
      estimated_cost_per_piece = 42,
      technician_notes,
    } = body;

    if (!recipe_code || !recipe_name) {
      return NextResponse.json({ error: 'Recipe Code and Name are required' }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('erp_washing_recipes')
      .insert({
        recipe_code,
        recipe_name,
        style_or_fit,
        wash_type,
        liquor_ratio,
        enzyme_grams_per_piece: Number(enzyme_grams_per_piece) || 15,
        pumice_stone_kg_per_100pcs: Number(pumice_stone_kg_per_100pcs) || 25,
        cycle_duration_mins: Number(cycle_duration_mins) || 45,
        water_temperature_c: Number(water_temperature_c) || 55,
        softener_type,
        target_shade: target_shade || null,
        estimated_cost_per_piece: Number(estimated_cost_per_piece) || 42,
        technician_notes: technician_notes || null,
      })
      .select()
      .single();

    if (error) throw error;
    return NextResponse.json({ success: true, recipe: data });
  } catch (err: any) {
    console.error('[Admin ERP Washing Recipes POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_qc', 'erp_production']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const body = await request.json();

    const { id, ...updates } = body;
    if (!id) return NextResponse.json({ error: 'Recipe ID is required' }, { status: 400 });

    const { data, error } = await supabase
      .from('erp_washing_recipes')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    return NextResponse.json({ success: true, recipe: data });
  } catch (err: any) {
    console.error('[Admin ERP Washing Recipes PUT Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}


export async function DELETE(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_qc', 'erp_production']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Recipe ID required' }, { status: 400 });

    const { error } = await supabase.from('erp_washing_recipes').delete().eq('id', id);
    if (error) throw error;
    return NextResponse.json({ success: true, message: 'Washing recipe deleted' });
  } catch (err: any) {
    console.error('[Admin ERP Washing Recipes DELETE Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
