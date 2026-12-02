import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  checkIdentityAvailability,
  findVerifiedUserByPhone,
  normalizeIndianPhone,
} from '@/lib/auth-helpers';
import {
  SOLE_SUPER_ADMIN_LAST10,
  getFirstAllowedAdminPath,
  isTeamRole,
  normalizeRoleValue,
} from '@/lib/rbac';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const rawPhone = String(body.phone || '').trim();
    const otp = String(body.otp || '').trim();
    const authMode = body.mode === 'signup' ? 'signup' : 'login';
    const rawName = String(body.name || '').trim();

    if (!rawPhone || !otp) {
      return NextResponse.json(
        { error: 'WhatsApp number and 6-digit OTP are required' },
        { status: 400 }
      );
    }

    const phoneInfo = normalizeIndianPhone(rawPhone);
    if (!phoneInfo.valid) {
      return NextResponse.json(
        { error: 'Please enter a valid 10-digit Indian mobile number' },
        { status: 400 }
      );
    }

    const formattedPhone = phoneInfo.canonical;
    const last10 = phoneInfo.last10;
    const isOwner8797 = last10 === SOLE_SUPER_ADMIN_LAST10;
    const supabaseAdmin = createAdminClient();

    // 1. Verify OTP from phone_otps table
    const { data: otpRecords } = await (supabaseAdmin as any)
      .from('phone_otps')
      .select('*')
      .eq('phone', formattedPhone)
      .eq('otp', otp)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(1);

    const isValidOtp = Boolean(otpRecords && otpRecords.length > 0);
    if (!isValidOtp) {
      return NextResponse.json(
        { error: 'Invalid or expired 6-digit OTP code. Please check and try again.' },
        { status: 401 }
      );
    }

    await (supabaseAdmin as any).from('phone_otps').delete().eq('id', otpRecords[0].id);

    // 2. Check existing account & enforce strict Sign Up vs Login boundary
    const [existingUser, avail] = await Promise.all([
      findVerifiedUserByPhone(formattedPhone),
      checkIdentityAvailability('', formattedPhone),
    ]);

    let targetUser = existingUser;
    let targetEmail = targetUser?.email || `${last10}@phone.toland.in`;
    let assignedRole = isOwner8797 ? 'admin' : 'customer';

    if (authMode === 'signup') {
      if (targetUser || avail.phone_taken) {
        return NextResponse.json(
          {
            error: 'This WhatsApp number is already registered. Please Sign In instead.',
            code: 'ALREADY_REGISTERED',
          },
          { status: 409 }
        );
      }

      const displayName = rawName.length >= 2 ? rawName : isOwner8797 ? 'TOLAND Super Admin' : '';
      if (!displayName) {
        return NextResponse.json(
          { error: 'Please enter your full name (minimum 2 characters).' },
          { status: 400 }
        );
      }

      if (avail.unconfirmed_user_id) {
        await supabaseAdmin.auth.admin.deleteUser(avail.unconfirmed_user_id).catch(() => {});
      }

      // Every new signup starts strictly as 'customer' (except sole owner 8797186001)
      assignedRole = isOwner8797 ? 'admin' : 'customer';
      targetEmail = `${last10}@phone.toland.in`;

      const { data: newUser, error: createErr } = await supabaseAdmin.auth.admin.createUser({
        email: targetEmail,
        phone: formattedPhone,
        email_confirm: true,
        phone_confirm: true,
        user_metadata: {
          name: displayName,
          phone: formattedPhone,
          role: assignedRole,
        },
        app_metadata: { role: assignedRole },
      });

      if (createErr || !newUser?.user) {
        console.error('Error creating WhatsApp signup user:', createErr);
        throw createErr || new Error('Failed to create account');
      }

      targetUser = {
        id: newUser.user.id,
        email: targetEmail,
        phone: formattedPhone,
        role: assignedRole,
        name: displayName,
      };

      await (supabaseAdmin as any)
        .from('profiles')
        .upsert(
          {
            id: targetUser.id,
            phone: formattedPhone,
            name: displayName,
            email: targetEmail,
            role: assignedRole,
            permissions: null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        );
    } else {
      // LOGIN MODE: do NOT auto-create non-existent users (only allow 8797186001 owner bootstrap if missing)
      if (!targetUser) {
        if (!isOwner8797) {
          return NextResponse.json(
            {
              error: 'No account found for this WhatsApp number. Please Sign Up first.',
              code: 'NOT_REGISTERED',
            },
            { status: 404 }
          );
        }

        targetEmail = `${last10}@phone.toland.in`;
        const { data: ownerUser, error: ownerErr } = await supabaseAdmin.auth.admin.createUser({
          email: targetEmail,
          phone: formattedPhone,
          email_confirm: true,
          phone_confirm: true,
          user_metadata: {
            name: 'TOLAND Super Admin',
            phone: formattedPhone,
            role: 'admin',
          },
          app_metadata: { role: 'admin' },
        });
        if (ownerErr || !ownerUser?.user) {
          throw ownerErr || new Error('Failed to initialize Super Admin account');
        }
        targetUser = {
          id: ownerUser.user.id,
          email: targetEmail,
          phone: formattedPhone,
          role: 'admin',
          name: 'TOLAND Super Admin',
        };
      }

      // Enforce sole Super Admin lock for 8797186001; preserve assigned role & custom permissions
      assignedRole = isOwner8797 ? 'admin' : normalizeRoleValue(targetUser.role);
      const { data: existingProf } = await (supabaseAdmin as any)
        .from('profiles')
        .select('permissions')
        .eq('id', targetUser.id)
        .maybeSingle();

      const nextAppMeta: Record<string, any> = { role: assignedRole };
      if (!isOwner8797 && Array.isArray(existingProf?.permissions)) {
        nextAppMeta.permissions = existingProf.permissions;
      }

      await supabaseAdmin.auth.admin.updateUserById(targetUser.id, {
        phone: formattedPhone,
        phone_confirm: true,
        app_metadata: nextAppMeta,
        user_metadata: {
          name: targetUser.name,
          phone: formattedPhone,
          role: assignedRole,
        },
      });

      await (supabaseAdmin as any)
        .from('profiles')
        .upsert(
          {
            id: targetUser.id,
            phone: formattedPhone,
            name: targetUser.name,
            email: targetEmail,
            role: assignedRole,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        );
    }

    // 3. Generate magiclink token hash to establish authenticated Supabase session
    const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
      type: 'magiclink',
      email: targetEmail,
    });

    if (linkErr || !linkData?.properties?.hashed_token) {
      console.error('Error generating auth link:', linkErr);
      throw new Error(linkErr?.message || 'Failed to generate authentication token');
    }

    const { data: finalProf } = await (supabaseAdmin as any)
      .from('profiles')
      .select('permissions')
      .eq('id', targetUser.id)
      .maybeSingle();

    const firstAdminPath = getFirstAllowedAdminPath(
      {
        email: targetEmail,
        phone: formattedPhone,
        app_metadata: { role: assignedRole, permissions: finalProf?.permissions },
      },
      finalProf?.permissions
    );

    return NextResponse.json({
      success: true,
      token_hash: linkData.properties.hashed_token,
      role: assignedRole,
      redirectTo:
        isTeamRole(normalizeRoleValue(assignedRole)) && firstAdminPath ? firstAdminPath : '/',
    });
  } catch (err: any) {
    console.error('Error in /api/auth/verify-otp:', err);
    return NextResponse.json(
      { error: err.message || 'Internal server error verifying OTP' },
      { status: 500 }
    );
  }
}
