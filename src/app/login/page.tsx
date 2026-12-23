'use client';

import { Suspense, useState, useSyncExternalStore, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { BrandMark } from '@/components/BrandMark';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

const emptySubscribe = () => () => {};

function LoginForm() {
  const searchParams = useSearchParams();
  const callbackError = searchParams.get('error');
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const isLanHttp = useSyncExternalStore(
    emptySubscribe,
    () =>
      window.location.protocol === 'http:' &&
      window.location.hostname !== 'localhost' &&
      window.location.hostname !== '127.0.0.1',
    () => false,
  );

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(callbackError);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [isResetting, setIsResetting] = useState(false);
  const [isMagicSending, setIsMagicSending] = useState(false);
  const [isEmailLoading, setIsEmailLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  const handleGoogleLogin = async () => {
    setError(null);
    if (isLanHttp) {
      setError(
        'Google sign-in only works on http://localhost:3000 or live HTTPS. Use Email + Password on this phone Wi-Fi link.',
      );
      return;
    }
    setIsGoogleLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (oauthError) {
        setError(oauthError.message);
        setIsGoogleLoading(false);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to start Google sign-in.',
      );
      setIsGoogleLoading(false);
    }
  };

  const handleMagicLink = async () => {
    setError(null);
    setResetNotice(null);
    if (!email.trim()) {
      setError('Enter your email address first for a 1-tap sign-in link.');
      return;
    }
    setIsMagicSending(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const targetOrigin = isLanHttp
        ? 'http://localhost:3000'
        : window.location.origin;
      const { error: otpErr } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          shouldCreateUser: false,
          emailRedirectTo: `${targetOrigin}/auth/callback`,
        },
      });
      if (otpErr) {
        setError(otpErr.message);
      } else {
        setResetNotice(
          `1-tap sign-in link sent to ${email.trim()}. Open the email to sign in without a password.`,
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to send magic link.',
      );
    } finally {
      setIsMagicSending(false);
    }
  };

  const handlePasswordReset = async () => {
    setError(null);
    setResetNotice(null);
    if (!email.trim()) {
      setError('Enter your email address first to receive a password reset link.');
      return;
    }
    setIsResetting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const targetOrigin = isLanHttp
        ? 'http://localhost:3000'
        : window.location.origin;
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        {
          redirectTo: `${targetOrigin}/auth/callback?next=/settings`,
        },
      );
      if (resetErr) {
        setError(resetErr.message);
      } else {
        setResetNotice(
          `Password reset link sent to ${email.trim()}. Open it on this device to set a new password in Settings.`,
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to send reset email.',
      );
    } finally {
      setIsResetting(false);
    }
  };

  const handleEmailSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setResetNotice(null);

    if (!email.trim() || !password) {
      setError('Enter both your email and password.');
      return;
    }

    setIsEmailLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      });
      const json = (await res.json()) as { error?: string };

      if (!res.ok) {
        setError(json.error ?? 'Invalid login credentials.');
        setIsEmailLoading(false);
        return;
      }

      window.location.assign(window.location.origin);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
      setIsEmailLoading(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[360px] flex flex-col gap-10">
      <div className="flex flex-col items-center text-center gap-4">
        <BrandMark size={116} />
        <div className="flex flex-col gap-1.5">
          <h1 className="font-heading text-[34px] font-semibold tracking-[4px] leading-tight">
            WRESUME
          </h1>
          <p className="text-[16px] text-[#5F5E5A]">
            Your career, kept in one place.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={isGoogleLoading || isEmailLoading}
          className="h-[52px] w-full rounded-[14px] border border-[#D8D4CA] bg-[#FFFFFF] text-[#1C1C1E] text-[15px] font-semibold flex items-center justify-center gap-2.5 hover:border-[#1C1C1E] disabled:opacity-60 transition-colors cursor-pointer"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.52 12.27c0-.85-.08-1.68-.22-2.47H12v4.67h6.45a5.52 5.52 0 0 1-2.39 3.62v3.01h3.87c2.26-2.08 3.59-5.15 3.59-8.83z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.87-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.38-2.29V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1z"
            />
            <path
              fill="#EA4335"
              d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1C6.23 6.87 8.88 4.76 12 4.76z"
            />
          </svg>
          <span>
            {isGoogleLoading ? 'Redirecting to Google...' : 'Continue with Google'}
          </span>
        </button>

        <div className="flex items-center gap-3">
          <div className="h-px flex-1 bg-[#E4E0D7]" />
          <span className="text-[12px] text-[#5F5E5A]">or</span>
          <div className="h-px flex-1 bg-[#E4E0D7]" />
        </div>

        <form onSubmit={handleEmailSubmit} className="flex flex-col gap-3.5" noValidate>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="login-email" className="text-[13px] text-[#5F5E5A]">
              Email
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="h-[52px] w-full rounded-[14px] border border-[#D8D4CA] bg-[#FFFFFF] px-4 text-[16px] text-[#1C1C1E] placeholder:text-[#5F5E5A]/60 focus:outline-none focus:border-[#1C1C1E]"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="login-password"
              className="text-[13px] text-[#5F5E5A]"
            >
              Password
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              className="h-[52px] w-full rounded-[14px] border border-[#D8D4CA] bg-[#FFFFFF] px-4 text-[16px] text-[#1C1C1E] placeholder:text-[#5F5E5A]/60 focus:outline-none focus:border-[#1C1C1E]"
            />
          </div>

          {error ? (
            <p role="alert" className="text-[13px] text-[#B7341F]">
              {error}
            </p>
          ) : null}

          {resetNotice ? (
            <p role="status" className="text-[13px] text-[#3D6B45]">
              {resetNotice}
            </p>
          ) : null}

          <button
            type={isHydrated ? 'submit' : 'button'}
            disabled={!isHydrated || isEmailLoading || isGoogleLoading}
            className="mt-1 h-[52px] w-full rounded-[14px] bg-[#1C1C1E] text-[#F7F5F0] text-[16px] font-semibold flex items-center justify-center hover:bg-[#1C1C1E]/90 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {!isHydrated
              ? 'Loading...'
              : isEmailLoading
                ? 'Signing in...'
                : 'Sign in'}
          </button>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              disabled={!isHydrated || isMagicSending}
              onClick={handleMagicLink}
              className="min-h-[36px] text-[13px] font-semibold text-[#B7341F] hover:underline cursor-pointer"
            >
              {isMagicSending ? 'Sending link...' : 'Email 1-tap login link'}
            </button>
            <button
              type="button"
              disabled={!isHydrated || isResetting}
              onClick={handlePasswordReset}
              className="min-h-[36px] text-[13px] font-medium text-[#5F5E5A] hover:text-[#1C1C1E] cursor-pointer"
            >
              {isResetting ? 'Sending reset link...' : 'Reset password'}
            </button>
          </div>

          <p className="text-center text-[13px] text-[#5F5E5A]">
            Private. Only your account can sign in.{' '}
            <a
              href="/welcome"
              className="text-[#B7341F] font-semibold hover:underline"
            >
              Explore WRESUME →
            </a>
          </p>
        </form>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="min-h-dvh bg-[#F7F5F0] text-[#1C1C1E] flex flex-col justify-center px-6 py-12">
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
