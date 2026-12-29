import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  MailCheck,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

interface VerifyLocationState {
  email?: string;
  expiresInSeconds?: number;
  resendCooldownSeconds?: number;
  nextPath?: string | null;
  message?: string;
}

export const VerifyEmailPage: React.FC = () => {
  const { verifyRegistrationOtp, resendRegistrationOtp } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const state = (location.state as VerifyLocationState | null) ?? {};

  const [email, setEmail] = useState<string>(() => {
    if (state.email) return state.email;
    try {
      return sessionStorage.getItem('hb_pending_otp_email') || '';
    } catch {
      return '';
    }
  });
  const nextPath = (() => {
    if (state.nextPath) return state.nextPath;
    try {
      return sessionStorage.getItem('hb_pending_next_path');
    } catch {
      return null;
    }
  })();

  const [otp, setOtp] = useState('');
  const [expiresRemaining, setExpiresRemaining] = useState<number>(
    state.expiresInSeconds ?? 300,
  );
  const [resendCooldown, setResendCooldown] = useState<number>(
    state.resendCooldownSeconds ?? 60,
  );
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(
    state.message || null,
  );

  useEffect(() => {
    if (email) {
      try {
        sessionStorage.setItem('hb_pending_otp_email', email);
      } catch {
        // ignore storage error
      }
    }
    if (state.nextPath) {
      try {
        sessionStorage.setItem('hb_pending_next_path', state.nextPath);
      } catch {
        // ignore storage error
      }
    }
  }, [email, state.nextPath]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setExpiresRemaining((prev) => (prev > 0 ? prev - 1 : 0));
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const formatCountdown = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!email.trim()) {
      setError('Please enter the email address you registered with.');
      return;
    }
    if (!/^\d{6}$/.test(otp.trim())) {
      setError('Please enter the 6-digit verification code from your email.');
      return;
    }

    setLoading(true);
    try {
      const profile = await verifyRegistrationOtp({
        email: email.trim().toLowerCase(),
        otp: otp.trim(),
      });
      try {
        sessionStorage.removeItem('hb_pending_otp_email');
        sessionStorage.removeItem('hb_pending_next_path');
      } catch {
        // ignore
      }
      setSuccessMsg('Email verified! Redirecting...');
      if (
        nextPath &&
        nextPath.startsWith('/') &&
        !nextPath.startsWith('//') &&
        !nextPath.startsWith('/admin')
      ) {
        navigate(nextPath, { replace: true });
      } else {
        navigate(
          profile.role === 'admin'
            ? '/admin'
            : profile.role === 'organisation'
              ? '/organisation'
              : '/dashboard',
          { replace: true },
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Verification failed. Please check the code and try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (resendCooldown > 0 || resending || !email.trim()) return;
    setError(null);
    setSuccessMsg(null);
    setResending(true);
    try {
      const result = await resendRegistrationOtp(email.trim().toLowerCase());
      setExpiresRemaining(result.expiresInSeconds);
      setResendCooldown(result.resendCooldownSeconds);
      setOtp('');
      setSuccessMsg(result.message);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to resend verification code.',
      );
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14 sm:px-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm space-y-6">
        <div className="space-y-2">
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100">
            <MailCheck className="h-5 w-5" />
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Verify Your Email
          </h1>
          <p className="text-sm text-slate-600">
            Enter the 6-digit verification code sent to{' '}
            <span className="font-semibold text-slate-900">
              {email || 'your email address'}
            </span>
            . Your account will be activated immediately after verification.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"
          >
            {error}
          </div>
        )}
        {successMsg && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleVerify(e)} className="space-y-4">
          {!state.email && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Registered Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-medium text-slate-700">
                6-Digit OTP Code
              </label>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {expiresRemaining > 0
                  ? `Expires in ${formatCountdown(expiresRemaining)}`
                  : 'Code expired'}
              </span>
            </div>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              autoFocus
              value={otp}
              onChange={(e) =>
                setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
              }
              placeholder="000000"
              className="w-full rounded-xl border border-slate-200 px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.35em] text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <button
            type="submit"
            disabled={loading || otp.length !== 6}
            className="w-full rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 py-3 text-sm font-semibold text-white hover:from-blue-700 hover:to-violet-700 disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ShieldCheck className="h-4 w-4" />
            )}
            Verify &amp; Activate Account
          </button>
        </form>

        <div className="flex items-center justify-between border-t border-slate-100 pt-4 text-xs">
          <Link
            to="/register"
            className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Register
          </Link>

          <button
            type="button"
            disabled={resendCooldown > 0 || resending || !email.trim()}
            onClick={() => void handleResend()}
            className="inline-flex items-center gap-1.5 font-semibold text-indigo-600 hover:text-indigo-700 disabled:text-slate-400 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${resending ? 'animate-spin' : ''}`}
            />
            {resendCooldown > 0
              ? `Resend OTP in ${resendCooldown}s`
              : 'Resend OTP'}
          </button>
        </div>
      </div>
    </div>
  );
};
