import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type') as any;
  const next = searchParams.get('next') || '/';

  const supabase = createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
    // External email apps (e.g. Gmail in-app browser) lack PKCE code_verifier even after email confirmation succeeds
    return NextResponse.redirect(
      `${origin}/auth/login?mode=email&verified=link_clicked&redirectTo=${encodeURIComponent(next)}`
    );
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    });
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  return NextResponse.redirect(
    `${origin}/auth/login?mode=email&error=${encodeURIComponent('Email verification link expired or invalid. Please sign in or request a new verification email.')}`
  );
}
