import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isPrimarySuperAdmin, isTeamRole, resolveUserRole } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

async function verifyTeamSession() {
  const supabase = createClient() as any;
  const adminDb = createAdminClient() as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false as const, status: 401 as const };

  const { data: prof } = await adminDb
    .from('profiles')
    .select('id, role')
    .eq('id', user.id)
    .maybeSingle();

  const effectiveAuth = {
    email: user.email,
    phone: user.phone,
    app_metadata: {
      ...(user.app_metadata || {}),
      ...(prof?.role ? { role: prof.role } : {}),
    },
    user_metadata: user.user_metadata,
  };

  const allowed = isPrimarySuperAdmin(user) || isTeamRole(resolveUserRole(effectiveAuth));
  if (!allowed) return { ok: false as const, status: 403 as const };

  return { ok: true as const, user, adminDb };
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyTeamSession();
    if (!auth.ok) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden' },
        { status: auth.status }
      );
    }

    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const kind = String(formData.get('kind') || 'check_in').replace(/[^a-z_]/g, '');

    if (!file) {
      return NextResponse.json({ error: 'Selfie image file is required.' }, { status: 400 });
    }

    if (file.size > 3 * 1024 * 1024) {
      return NextResponse.json({ error: 'Selfie file too large (max 3 MB).' }, { status: 400 });
    }

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    const contentType = allowedTypes.includes(file.type) ? file.type : 'image/jpeg';
    const ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg';

    const prefix = kind === 'field_visit' ? 'field-visits' : 'selfies';
    const storagePath = `${prefix}/${auth.user.id}/${Date.now()}-${kind}.${ext}`;
    const arrayBuffer = await file.arrayBuffer();

    const { error: uploadErr } = await auth.adminDb.storage
      .from('uploads')
      .upload(storagePath, arrayBuffer, {
        contentType,
        upsert: false,
      });

    if (uploadErr) throw uploadErr;

    return NextResponse.json({ success: true, path: storagePath });
  } catch (err: any) {
    console.error('[Selfie Upload POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Failed to upload selfie' }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyTeamSession();
    if (!auth.ok) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden' },
        { status: auth.status }
      );
    }

    const { searchParams } = new URL(request.url);
    const rawPath = (searchParams.get('path') || '').trim();
    if (
      !rawPath ||
      rawPath.includes('..') ||
      (!rawPath.startsWith('selfies/') && !rawPath.startsWith('field-visits/'))
    ) {
      return NextResponse.json({ error: 'Invalid selfie path.' }, { status: 400 });
    }

    const { data, error } = await auth.adminDb.storage
      .from('uploads')
      .createSignedUrl(rawPath, 3600);

    if (error || !data?.signedUrl) {
      return NextResponse.json({ error: 'Selfie not found.' }, { status: 404 });
    }

    if (searchParams.get('json') === '1') {
      return NextResponse.json({ success: true, signedUrl: data.signedUrl });
    }

    return NextResponse.redirect(data.signedUrl, {
      status: 302,
      headers: { 'Cache-Control': 'private, max-age=300' },
    });
  } catch (err: any) {
    console.error('[Selfie Signed GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
