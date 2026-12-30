import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { verifyApiPermission } from '@/lib/admin-auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { DEFAULT_STORE_SETTINGS, getStoreSettings } from '@/lib/store-settings';

export const dynamic = 'force-dynamic';

export async function GET() {
  const settings = await getStoreSettings();
  return NextResponse.json({ ok: true, settings });
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['dashboard', 'wa_settings']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden' },
        { status: auth.status }
      );
    }

    const body = await request.json().catch(() => ({}));
    const current = await getStoreSettings();

    const nextSettings = {
      ...DEFAULT_STORE_SETTINGS,
      ...current,
      announcement_text:
        typeof body.announcement_text === 'string'
          ? body.announcement_text.trim()
          : current.announcement_text,
      free_shipping_threshold:
        body.free_shipping_threshold !== undefined
          ? Math.max(0, Number(body.free_shipping_threshold || 0))
          : current.free_shipping_threshold,
      shipping_charge:
        body.shipping_charge !== undefined
          ? Math.max(0, Number(body.shipping_charge || 0))
          : current.shipping_charge,
      cod_enabled:
        typeof body.cod_enabled === 'boolean' ? body.cod_enabled : current.cod_enabled,
      support_whatsapp:
        typeof body.support_whatsapp === 'string'
          ? body.support_whatsapp.replace(/\D/g, '') || current.support_whatsapp
          : current.support_whatsapp,
      show_discount_badge:
        typeof body.show_discount_badge === 'boolean'
          ? body.show_discount_badge
          : current.show_discount_badge,
    };

    const adminDb = createAdminClient() as any;
    const { error } = await adminDb.from('erp_dynamic_modules').upsert(
      {
        module_key: 'store_settings',
        data: nextSettings,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'module_key' }
    );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    revalidatePath('/');
    revalidatePath('/products');
    revalidatePath('/admin/settings');

    return NextResponse.json({ ok: true, settings: nextSettings });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to save store settings' },
      { status: 500 }
    );
  }
}
