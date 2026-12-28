import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import { getDirectorForUser, isDirectorUser, isProtectedOwner } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_tech_packs', 'erp_production']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');
    const stage = searchParams.get('stage');

    let query = supabase
      .from('erp_tech_packs')
      .select(`
        *,
        product:products (id, name, slug),
        wash_recipe:erp_washing_recipes (id, recipe_name, wash_type, liquor_ratio)
      `)
      .order('created_at', { ascending: false });

    if (status && status !== 'all') {
      query = query.eq('approval_status', status);
    }
    if (stage && stage !== 'all') {
      query = query.eq('sample_stage', stage);
    }

    const { data: techPacks, error } = await query;
    if (error) throw error;

    // Fetch products for linking
    const { data: products } = await supabase
      .from('products')
      .select('id, name, slug')
      .eq('is_active', true)
      .order('name');

    // Fetch washing recipes for linking
    const { data: washRecipes } = await supabase
      .from('erp_washing_recipes')
      .select('id, recipe_name, wash_type')
      .order('recipe_name');

    return NextResponse.json({
      success: true,
      techPacks: techPacks || [],
      products: products || [],
      washRecipes: washRecipes || [],
    });
  } catch (err: any) {
    console.error('[Admin Tech Packs GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_tech_packs', 'erp_production']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;

    const body = await request.json();
    const { action } = body;

    // -------------------------------------------------------------
    // ACTION 1: Create New Tech Pack
    // -------------------------------------------------------------
    if (action === 'create_tech_pack') {
      const {
        style_code,
        style_name,
        product_id,
        season = 'AW-2026',
        fit_type = 'Slim Straight',
        fabric_details,
        wash_recipe_id,
        wash_type = 'Vintage Stone Wash',
        thread_specs,
        hardware_specs,
        sample_stage = 'proto_sample',
        shrinkage_warp_pct = 3.0,
        shrinkage_weft_pct = 2.0,
        comments,
      } = body;

      if (!style_code || !style_name) {
        return NextResponse.json({ error: 'style_code and style_name are required' }, { status: 400 });
      }

      // Default Standard Denim Graded POM Measurement Matrix
      const defaultGradedSpecs = [
        { pom_code: 'POM-01', name: 'Waist (Straight Across Top)', tol_cm: 1.0, s28: 76.0, s30: 81.0, s32: 86.0, s34: 91.0, s36: 96.0, s38: 101.0 },
        { pom_code: 'POM-02', name: 'Low Hip / Seat (7in below waistband)', tol_cm: 1.5, s28: 94.0, s30: 99.0, s32: 104.0, s34: 109.0, s36: 114.0, s38: 119.0 },
        { pom_code: 'POM-03', name: 'Front Rise (incl. waistband)', tol_cm: 0.5, s28: 25.0, s30: 26.0, s32: 27.0, s34: 28.0, s36: 29.0, s38: 30.0 },
        { pom_code: 'POM-04', name: 'Back Rise (incl. waistband)', tol_cm: 0.8, s28: 36.0, s30: 37.0, s32: 38.0, s34: 39.0, s36: 40.0, s38: 41.0 },
        { pom_code: 'POM-05', name: 'Thigh Width (1in below crotch)', tol_cm: 0.8, s28: 28.0, s30: 29.5, s32: 31.0, s34: 32.5, s36: 34.0, s38: 35.5 },
        { pom_code: 'POM-06', name: 'Knee Width (14in below crotch)', tol_cm: 0.6, s28: 19.5, s30: 20.5, s32: 21.5, s34: 22.5, s36: 23.5, s38: 24.5 },
        { pom_code: 'POM-07', name: 'Leg Opening / Bottom Hem', tol_cm: 0.5, s28: 17.0, s30: 17.5, s32: 18.0, s34: 18.5, s36: 19.0, s38: 19.5 },
        { pom_code: 'POM-08', name: 'Inseam Length (Crotch to Hem)', tol_cm: 1.0, s28: 81.0, s30: 81.0, s32: 82.0, s34: 82.0, s36: 83.0, s38: 83.0 },
        { pom_code: 'POM-09', name: 'Waistband Height', tol_cm: 0.3, s28: 4.0, s30: 4.0, s32: 4.0, s34: 4.0, s36: 4.0, s38: 4.0 },
        { pom_code: 'POM-10', name: 'Zipper Fly Length', tol_cm: 0.5, s28: 14.0, s30: 14.5, s32: 15.0, s34: 15.5, s36: 16.0, s38: 16.5 }
      ];

      const { data: created, error } = await supabase
        .from('erp_tech_packs')
        .insert({
          style_code: style_code.trim().toUpperCase(),
          style_name: style_name.trim(),
          product_id: product_id || null,
          season,
          fit_type,
          fabric_details: fabric_details || '14.5oz Indigo Denim, 100% Cotton, 3/1 Twill',
          wash_recipe_id: wash_recipe_id || null,
          wash_type,
          thread_specs: thread_specs || 'Tex 80 Gold contrast topstitch, 8-9 SPI',
          hardware_specs: hardware_specs || '27mm Brass shank button, 9mm copper rivets',
          sample_stage,
          approval_status: 'draft',
          graded_specs: defaultGradedSpecs,
          sample_measurements: {},
          shrinkage_warp_pct: Number(shrinkage_warp_pct || 3.0),
          shrinkage_weft_pct: Number(shrinkage_weft_pct || 2.0),
          comments: comments || null,
        })
        .select('*')
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, techPack: created });
    }

    // -------------------------------------------------------------
    // ACTION 2: Update Graded Specs Table
    // -------------------------------------------------------------
    if (action === 'update_graded_specs') {
      const { tech_pack_id, graded_specs } = body;
      if (!tech_pack_id || !Array.isArray(graded_specs)) {
        return NextResponse.json({ error: 'tech_pack_id and graded_specs array required' }, { status: 400 });
      }

      const { data: updated, error } = await supabase
        .from('erp_tech_packs')
        .update({
          graded_specs,
          updated_at: new Date().toISOString(),
        })
        .eq('id', tech_pack_id)
        .select('*')
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, techPack: updated });
    }

    // -------------------------------------------------------------
    // ACTION 3: Log Sample Measurement & Verification
    // -------------------------------------------------------------
    if (action === 'log_sample_measurement') {
      const {
        tech_pack_id,
        sample_size = '32',
        measured_by,
        measurements, // Key-value map e.g. { "POM-01": 86.2, "POM-02": 104.5 ... }
        notes,
      } = body;

      if (!tech_pack_id || !measurements) {
        return NextResponse.json({ error: 'tech_pack_id and measurements required' }, { status: 400 });
      }

      const { data: tp, error: tpErr } = await supabase
        .from('erp_tech_packs')
        .select('*')
        .eq('id', tech_pack_id)
        .single();

      if (tpErr || !tp) {
        return NextResponse.json({ error: 'Tech pack not found' }, { status: 404 });
      }

      // Check variances against graded spec
      const sizeKey = `s${sample_size}`;
      const gradedList = Array.isArray(tp.graded_specs) ? tp.graded_specs : [];
      const variances: Array<{ pom_code: string; name: string; target: number; actual: number; diff: number; passed: boolean }> = [];
      let allPassed = true;

      for (const spec of gradedList) {
        const targetVal = Number(spec[sizeKey] || 0);
        const actualVal = Number(measurements[spec.pom_code] ?? measurements[spec.name]);
        if (!isNaN(actualVal) && targetVal > 0) {
          const diff = Math.round((actualVal - targetVal) * 10) / 10;
          const tol = Number(spec.tol_cm || 1.0);
          const passed = Math.abs(diff) <= tol;
          if (!passed) allPassed = false;
          variances.push({
            pom_code: spec.pom_code,
            name: spec.name,
            target: targetVal,
            actual: actualVal,
            diff,
            passed,
          });
        }
      }

      const sampleRecord = {
        sample_size,
        measured_by: measured_by || 'Masterji Inspector',
        inspection_date: new Date().toISOString().split('T')[0],
        measurements,
        variances,
        result: allPassed ? 'Passed Spec Tolerance' : 'Variance Exceeded Tolerance',
        notes: notes || null,
      };

      const { data: updated, error: updErr } = await supabase
        .from('erp_tech_packs')
        .update({
          sample_measurements: sampleRecord,
          approval_status: allPassed ? 'approved_gold_seal' : 'rejected_alteration',
          updated_at: new Date().toISOString(),
        })
        .eq('id', tech_pack_id)
        .select('*')
        .single();

      if (updErr) throw updErr;

      return NextResponse.json({
        success: true,
        message: allPassed
          ? 'Sample measurements passed all tolerance limits! Gold seal approved.'
          : 'Measurements logged. Some points of measure exceeded tolerance limits.',
        sampleRecord,
        techPack: updated,
      });
    }

    // -------------------------------------------------------------
    // ACTION 4: Approval Status Change (Gold Seal Approval)
    // -------------------------------------------------------------
    if (action === 'update_approval') {
      const { tech_pack_id, approval_status, sample_stage, approved_by, comments } = body;

      if (!tech_pack_id || !approval_status) {
        return NextResponse.json({ error: 'tech_pack_id and approval_status required' }, { status: 400 });
      }

      const isFinalDecision =
        approval_status === 'approved_gold_seal' || approval_status === 'rejected_alteration';
      const canFinalApprove =
        isDirectorUser(auth.user) || isProtectedOwner(auth.user?.email, auth.user?.phone);
      if (isFinalDecision && !canFinalApprove) {
        return NextResponse.json(
          {
            error:
              'Sirf Directors (Sonu, Shubhjeet, Abhay) ya Super Admin (Md Dawood) hi Final Cutting Approve kar sakte hain. Cutting Master Naap Chart aur Sample Check save kar sakte hain.',
          },
          { status: 403 }
        );
      }

      const director = getDirectorForUser(auth.user);
      const approverName =
        approved_by ||
        director?.name ||
        (isProtectedOwner(auth.user?.email, auth.user?.phone) ? 'Md Dawood (Super Admin)' : undefined);

      const updatePayload: any = {
        approval_status,
        updated_at: new Date().toISOString(),
      };
      if (sample_stage) updatePayload.sample_stage = sample_stage;
      if (approverName) updatePayload.approved_by = approverName;
      if (approval_status === 'approved_gold_seal') {
        updatePayload.approved_at = new Date().toISOString();
      }
      if (comments !== undefined) updatePayload.comments = comments;

      const { data: updated, error } = await supabase
        .from('erp_tech_packs')
        .update(updatePayload)
        .eq('id', tech_pack_id)
        .select('*')
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, techPack: updated });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    console.error('[Admin Tech Packs POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('erp_tech_packs');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const body = await request.json();
    const { id, ...updates } = body;
    if (!id) return NextResponse.json({ error: 'Tech Pack ID required' }, { status: 400 });

    delete updates.created_at;
    updates.updated_at = new Date().toISOString();

    const { data, error } = await supabase
      .from('erp_tech_packs')
      .update(updates)
      .eq('id', id)
      .select('*')
      .single();

    if (error) throw error;
    return NextResponse.json({ success: true, techPack: data });
  } catch (err: any) {
    console.error('[Admin Tech Packs PUT Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('erp_tech_packs');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Tech Pack ID required' }, { status: 400 });

    const { error } = await supabase.from('erp_tech_packs').delete().eq('id', id);
    if (error) throw error;
    return NextResponse.json({ success: true, message: 'Tech Pack deleted' });
  } catch (err: any) {
    console.error('[Admin Tech Packs DELETE Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
