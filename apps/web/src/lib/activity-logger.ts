import { User } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * Resolves a human-readable User / Employee display name from Supabase Auth User,
 * profiles table, or erp_employees table.
 */
export async function resolveActorName(user: User | null | undefined): Promise<string> {
  if (!user) return 'System';

  const metaName = String(
    user.user_metadata?.full_name || user.user_metadata?.name || ''
  ).trim();
  if (metaName) return metaName;

  try {
    const adminDb = createAdminClient() as any;
    const { data: profile } = await adminDb
      .from('profiles')
      .select('full_name, phone')
      .eq('id', user.id)
      .maybeSingle();

    if (profile?.full_name && String(profile.full_name).trim()) {
      return String(profile.full_name).trim();
    }

    const rawPhone = String(user.phone || profile?.phone || '').replace(/\D/g, '');
    const emailPhone = String(user.email || '').match(/^(\d{10})@phone\.toland\.in$/i)?.[1] || '';
    const last10 = (rawPhone.length >= 10 ? rawPhone.slice(-10) : emailPhone) || '';

    if (last10) {
      const { data: emp } = await adminDb
        .from('erp_employees')
        .select('name')
        .ilike('phone', `%${last10}%`)
        .limit(1)
        .maybeSingle();
      if (emp?.name) return String(emp.name).trim();
    }
  } catch {
    // Non-fatal fallback below
  }

  if (user.email) {
    const cleanEmail = user.email.replace('@phone.toland.in', '');
    return cleanEmail;
  }
  if (user.phone) return user.phone;
  return 'Admin Staff';
}

/**
 * Non-blocking global audit/activity logger.
 * Records which user/employee performed what data entry or update across all modules.
 */
export async function logUserActivity(params: {
  user: User | null | undefined;
  entityType: string;
  entityId?: string | null;
  action: string;
  description: string;
  activityType?: string;
  metadata?: Record<string, any>;
}): Promise<void> {
  try {
    const actorName = await resolveActorName(params.user);
    const adminDb = createAdminClient() as any;

    await adminDb.from('activities').insert({
      entity_type: params.entityType,
      entity_id: params.entityId || null,
      action: params.action,
      actor_name: actorName,
      activity_type: params.activityType || 'audit',
      description: params.description,
      metadata: {
        ...(params.metadata || {}),
        actor_user_id: params.user?.id || null,
        actor_email: params.user?.email || null,
      },
    });
  } catch (err) {
    console.warn('[Activity Logger Warning]:', (err as any)?.message || err);
  }
}
