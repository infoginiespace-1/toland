'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { COMPANY_DETAILS } from '@toland/shared';
import { isTeamRole, normalizeRoleValue } from '@/lib/rbac';
import {
  MessageSquare,
  ArrowRight,
  ShieldCheck,
  RefreshCw,
  AlertCircle,
  Phone,
  KeyRound,
  CheckCircle2,
  UserPlus,
  LogIn,
  User,
} from 'lucide-react';

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTo = searchParams.get('redirectTo') || '/';

  // Mode: 'login' (existing users) vs 'signup' (new customer registration)
  const [authTab, setAuthTab] = useState<'login' | 'signup'>(() =>
    searchParams.get('mode') === 'signup' || searchParams.get('tab') === 'signup'
      ? 'signup'
      : 'login'
  );

  // WhatsApp OTP states
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<'form' | 'otp'>('form');
  const [countdown, setCountdown] = useState(0);

  // Status states
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(searchParams.get('error'));
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const supabase = createClient();

  useEffect(() => {
    if (countdown > 0) {
      const timer = setTimeout(() => setCountdown(countdown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [countdown]);

  const formatPhoneNumber = (input: string) => {
    const cleaned = input.replace(/\D/g, '');
    if (cleaned.length === 10) {
      return `+91${cleaned}`;
    }
    if (cleaned.startsWith('91') && cleaned.length === 12) {
      return `+${cleaned}`;
    }
    return `+91${cleaned.slice(-10)}`;
  };

  const switchTab = (next: 'login' | 'signup') => {
    setAuthTab(next);
    setStep('form');
    setOtp('');
    setError(null);
    setErrorCode(null);
    setSuccessMsg(null);
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorCode(null);
    setSuccessMsg(null);

    if (authTab === 'signup' && fullName.trim().length < 2) {
      setError('Please enter your full name (minimum 2 characters).');
      return;
    }

    const formattedPhone = formatPhoneNumber(phone);
    if (!/^\+91[6-9]\d{9}$/.test(formattedPhone)) {
      setError('Please enter a valid 10-digit Indian WhatsApp mobile number.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: formattedPhone,
          mode: authTab,
          ...(authTab === 'signup' ? { name: fullName.trim() } : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorCode(data.code || null);
        throw new Error(data.error || 'Failed to send WhatsApp verification code.');
      }

      setPhone(formattedPhone);
      setStep('otp');
      setCountdown(60);
      setOtp('');
      setSuccessMsg(
        authTab === 'signup'
          ? `6-digit Sign Up verification OTP sent to WhatsApp ${formattedPhone}.`
          : `6-digit Login OTP sent to WhatsApp ${formattedPhone}.`
      );
    } catch (err: any) {
      console.error('Send OTP Error:', err);
      setError(err.message || 'Failed to send OTP. Please check your WhatsApp number.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorCode(null);
    setSuccessMsg(null);

    if (otp.length !== 6) {
      setError('Please enter the 6-digit code received on WhatsApp.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone,
          otp,
          mode: authTab,
          ...(authTab === 'signup' ? { name: fullName.trim() } : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorCode(data.code || null);
        throw new Error(data.error || 'Invalid or expired OTP code.');
      }

      const { error: sessionError } = await supabase.auth.verifyOtp({
        token_hash: data.token_hash,
        type: 'magiclink',
      });

      if (sessionError) {
        throw sessionError;
      }

      if (isTeamRole(normalizeRoleValue(data.role))) {
        router.push(data.redirectTo || '/admin');
      } else {
        router.push(redirectTo);
      }
      router.refresh();
    } catch (err: any) {
      console.error('Verify OTP Error:', err);
      setError(err.message || 'Invalid or expired OTP. Please check and re-enter.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-surface-alt py-8 px-4 sm:px-10 shadow-sm border border-border rounded-xl">
      {/* Strict WhatsApp Sign In vs Sign Up Tabs */}
      <div className="flex rounded-lg bg-surface p-1 border border-border mb-6">
        <button
          type="button"
          onClick={() => switchTab('login')}
          className={`flex-1 flex items-center justify-center gap-2 py-2.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
            authTab === 'login'
              ? 'bg-primary text-surface shadow-sm'
              : 'text-muted hover:text-text'
          }`}
        >
          <LogIn className="w-3.5 h-3.5" />
          <span>WhatsApp Sign In</span>
        </button>
        <button
          type="button"
          onClick={() => switchTab('signup')}
          className={`flex-1 flex items-center justify-center gap-2 py-2.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
            authTab === 'signup'
              ? 'bg-primary text-surface shadow-sm'
              : 'text-muted hover:text-text'
          }`}
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span>New User Sign Up</span>
        </button>
      </div>

      {/* Notifications */}
      {error && (
        <div className="mb-6 p-4 rounded-lg bg-danger/10 border border-danger/30 text-danger text-sm space-y-2">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
          {errorCode === 'NOT_REGISTERED' && (
            <button
              type="button"
              onClick={() => switchTab('signup')}
              className="ml-8 inline-flex items-center gap-1 text-xs font-bold text-primary underline cursor-pointer"
            >
              <span>Create New Account with this WhatsApp Number &rarr;</span>
            </button>
          )}
          {errorCode === 'ALREADY_REGISTERED' && (
            <button
              type="button"
              onClick={() => switchTab('login')}
              className="ml-8 inline-flex items-center gap-1 text-xs font-bold text-primary underline cursor-pointer"
            >
              <span>Sign In to existing account &rarr;</span>
            </button>
          )}
        </div>
      )}

      {successMsg && (
        <div className="mb-6 p-4 rounded-lg bg-accent/10 border border-accent/30 text-accent text-sm flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {step === 'form' ? (
        <form onSubmit={handleSendOtp} className="space-y-5">
          {authTab === 'signup' && (
            <div>
              <label htmlFor="fullName" className="block text-sm font-semibold text-text mb-2">
                Full Name
              </label>
              <div className="relative rounded-md shadow-sm">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-muted">
                  <User className="h-4 w-4" />
                </div>
                <input
                  id="fullName"
                  type="text"
                  placeholder="e.g. Rahul Sharma"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                  minLength={2}
                  className="block w-full pl-10 pr-4 py-3 rounded-lg border border-border bg-surface text-text placeholder-muted focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent text-sm"
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="phone" className="block text-sm font-semibold text-text mb-2">
              WhatsApp Mobile Number
            </label>
            <div className="relative rounded-md shadow-sm">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-muted">
                <Phone className="h-4 w-4" />
                <span className="ml-1.5 text-sm font-semibold">+91</span>
              </div>
              <input
                id="phone"
                type="tel"
                placeholder="98765 43210"
                value={phone.replace(/^\+91/, '')}
                onChange={(e) => setPhone(e.target.value)}
                required
                className="block w-full pl-16 pr-4 py-3 rounded-lg border border-border bg-surface text-text placeholder-muted focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent text-sm font-medium"
              />
            </div>
          </div>

          <div className="p-3 bg-surface rounded-lg border border-border flex items-start gap-3 text-xs text-muted">
            <MessageSquare className="w-4 h-4 text-accent flex-shrink-0 mt-0.5" />
            <span>
              {authTab === 'signup'
                ? 'New accounts are registered strictly via WhatsApp OTP with default Customer role. One WhatsApp number can only be registered once.'
                : 'Enter your registered WhatsApp number to receive a 6-digit login code. New users must Sign Up first.'}
            </span>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-lg bg-primary hover:bg-primary-hover text-surface font-semibold shadow-sm transition-colors disabled:opacity-50 text-sm cursor-pointer"
          >
            {loading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Sending WhatsApp OTP...</span>
              </>
            ) : (
              <>
                <span>
                  {authTab === 'signup' ? 'Send Sign Up OTP on WhatsApp' : 'Send Login OTP on WhatsApp'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="space-y-6">
          <div className="p-3 bg-accent/10 border border-accent/20 rounded-lg flex items-center gap-2.5 text-xs text-text">
            <MessageSquare className="w-4 h-4 text-accent shrink-0" />
            <span>
              6-digit {authTab === 'signup' ? 'Sign Up' : 'Login'} code sent to WhatsApp on{' '}
              <strong className="font-mono text-primary font-bold">{phone}</strong>.
            </span>
          </div>

          <div>
            <label htmlFor="otp" className="block text-sm font-semibold text-text mb-2">
              Enter 6-Digit WhatsApp Code
            </label>
            <div className="relative rounded-md shadow-sm">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-muted">
                <KeyRound className="h-4 w-4" />
              </div>
              <input
                id="otp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="123456"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                autoFocus
                required
                className="block w-full pl-10 pr-4 py-3 rounded-lg border border-border bg-surface text-text tracking-widest text-center text-xl font-bold placeholder-muted focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent font-mono"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-lg bg-primary hover:bg-primary-hover text-surface font-semibold shadow-sm transition-colors disabled:opacity-50 text-sm cursor-pointer"
          >
            {loading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>{authTab === 'signup' ? 'Creating Account...' : 'Verifying Code...'}</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {authTab === 'signup' ? 'Verify OTP & Create Account' : 'Verify & Sign In'}
                </span>
              </>
            )}
          </button>

          <div className="flex items-center justify-between text-xs pt-2">
            <button
              type="button"
              onClick={() => {
                setStep('form');
                setOtp('');
                setError(null);
                setSuccessMsg(null);
              }}
              className="text-muted hover:text-primary transition-colors cursor-pointer"
            >
              Change phone number
            </button>
            {countdown > 0 ? (
              <span className="text-muted">Resend in {countdown}s</span>
            ) : (
              <button
                type="button"
                onClick={handleSendOtp}
                disabled={loading}
                className="font-semibold text-primary hover:text-primary-hover transition-colors cursor-pointer"
              >
                Resend Code
              </button>
            )}
          </div>
        </form>
      )}

      {/* Footer Details */}
      <div className="mt-8 pt-6 border-t border-border text-center text-xs text-muted">
        <p>WhatsApp-verified accounts get instant order updates and storefront access.</p>
        <p className="mt-1 font-medium">{COMPANY_DETAILS.address.fullFormatted}</p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="min-h-screen bg-surface flex flex-col justify-center py-12 sm:px-6 lg:px-8 px-4">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <Link href="/" className="inline-block text-3xl font-black tracking-tight text-primary">
          TOLAND
        </Link>
        <p className="mt-1 text-xs text-muted font-medium uppercase tracking-wider">
          Denim Jeans &amp; Casuals Manufacturer
        </p>
        <h2 className="mt-6 text-2xl font-bold tracking-tight text-text">
          WhatsApp Account Access
        </h2>
        <p className="mt-2 text-sm text-muted">
          Sign in or register securely with your WhatsApp number
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <Suspense
          fallback={
            <div className="bg-surface-alt p-8 rounded-xl border border-border text-center text-muted text-sm">
              Loading WhatsApp authentication...
            </div>
          }
        >
          <LoginFormContent />
        </Suspense>
      </div>
    </div>
  );
}
