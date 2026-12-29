import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  FlaskConical,
  Loader2,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';

interface ForgotVerifyState {
  channel?: 'email' | 'mobile';
  deliveryMode?: string;
  smsSent?: boolean;
  demoOtp?: string;
  identifier?: string;
  expiresInSeconds?: number;
  resendCooldownSeconds?: number;
  message?: string;
}

function loadStoredSession(): ForgotVerifyState {
  try {
    const raw = sessionStorage.getItem('hb_fp_session');
    if (raw) return JSON.parse(raw) as ForgotVerifyState;
  } catch {
    // ignore storage errors
  }
  return {};
}

export const ForgotPasswordVerifyPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const routeState = (location.state as ForgotVerifyState | null) ?? {};
  const stored = loadStoredSession();

  const channel: 'email' | 'mobile' =
    routeState.channel ?? stored.channel ?? 'email';
  const [deliveryMode, setDeliveryMode] = useState<string>(
    routeState.deliveryMode ??
      stored.deliveryMode ??
      (channel === 'email' ? 'resend' : 'demo'),
  );
  const [demoOtp, setDemoOtp] = useState<string | undefined>(
    routeState.demoOtp ?? stored.demoOtp,
  );
  const [identifier, setIdentifier] = useState<string>(
    routeState.identifier ?? stored.identifier ?? '',
  );
  const [otp, setOtp] = useState('');
  const [expiresRemaining, setExpiresRemaining] = useState<number>(
    routeState.expiresInSeconds ?? stored.expiresInSeconds ?? 300,
  );
  const [resendCooldown, setResendCooldown] = useState<number>(
    routeState.resendCooldownSeconds ?? stored.resendCooldownSeconds ?? 60,
  );
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(
    routeState.message ?? stored.message ?? null,
  );

  const isDemoMobile = channel === 'mobile' && deliveryMode === 'demo';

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

    if (!identifier.trim()) {
      setError(
        channel === 'email'
          ? 'Please enter your registered email address.'
          : 'Please enter your registered mobile number with country code.',
      );
      return;
    }

    if (!/^\d{6}$/.test(otp.trim())) {
      setError('Please enter the 6-digit verification code.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          channel,
          identifier: identifier.trim(),
          otp: otp.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error || 'Verification failed. Please check the code and try again.',
        );
      }

      try {
        sessionStorage.setItem(
          'hb_fp_reset_token',
          JSON.stringify({
            resetToken: data.resetToken,
            channel,
          }),
        );
      } catch {
        // ignore storage error
      }

      navigate('/reset-password', {
        state: {
          resetToken: data.resetToken,
          channel,
        },
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Verification failed. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (resendCooldown > 0 || resending || !identifier.trim()) return;
    setError(null);
    setSuccessMsg(null);
    setResending(true);
    try {
      const res = await fetch('/api/auth/forgot-password/resend', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          channel,
          identifier: identifier.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Unable to resend verification OTP.');
      }

      const nextDeliveryMode =
        data.deliveryMode || (channel === 'email' ? 'resend' : 'demo');
      const nextDemoOtp =
        typeof data.demoOtp === 'string' ? data.demoOtp : undefined;

      setDeliveryMode(nextDeliveryMode);
      setDemoOtp(nextDemoOtp);
      setExpiresRemaining(data.expiresInSeconds ?? 300);
      setResendCooldown(data.resendCooldownSeconds ?? 60);
      setOtp('');
      setSuccessMsg(
        data.message ||
          (nextDeliveryMode === 'demo'
            ? 'New demo verification code generated (no SMS was sent).'
            : 'If an account matches those details, a new 6-digit OTP has been sent.'),
      );

      try {
        sessionStorage.setItem(
          'hb_fp_session',
          JSON.stringify({
            channel,
            deliveryMode: nextDeliveryMode,
            smsSent: Boolean(data.smsSent),
            demoOtp: nextDemoOtp,
            identifier: identifier.trim(),
            expiresInSeconds: data.expiresInSeconds ?? 300,
            resendCooldownSeconds: data.resendCooldownSeconds ?? 60,
            message: data.message,
          }),
        );
      } catch {
        // ignore storage error
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to resend verification OTP.',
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
            {isDemoMobile ? (
              <FlaskConical className="h-5 w-5" />
            ) : channel === 'mobile' ? (
              <Smartphone className="h-5 w-5" />
            ) : (
              <MailCheck className="h-5 w-5" />
            )}
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {isDemoMobile ? 'Demo Mobile Verification' : 'Enter Verification OTP'}
          </h1>
          <p className="text-sm text-slate-600">
            {isDemoMobile ? (
              <>
                No SMS was sent to{' '}
                <span className="font-semibold text-slate-900">
                  {identifier || 'your mobile number'}
                </span>
                . Real SMS requires Twilio; enter the demo code below to verify.
              </>
            ) : (
              <>
                Enter the 6-digit code sent to{' '}
                <span className="font-semibold text-slate-900">
                  {identifier ||
                    (channel === 'mobile'
                      ? 'your mobile number'
                      : 'your email address')}
                </span>
                .
              </>
            )}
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

        {isDemoMobile ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-amber-900">
              <span>Development / Demo Mode — No SMS Sent</span>
              <span className="text-[11px] font-medium text-amber-700">
                5-min expiry
              </span>
            </div>
            <p className="text-[11px] text-amber-800">
              This code is shown for zero-cost demo testing only and was not
              transmitted via SMS.
            </p>
            {demoOtp && (
              <div className="rounded-lg border border-amber-300 bg-white px-4 py-2.5 text-center">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Demo Verification Code
                </div>
                <div className="font-mono text-2xl font-bold tracking-[0.35em] text-indigo-700 tabular-nums">
                  {demoOtp}
                </div>
              </div>
            )}
          </div>
        ) : (
          successMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )
        )}

        <form onSubmit={(e) => void handleVerify(e)} className="space-y-4">
          {!routeState.identifier && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {channel === 'mobile'
                  ? 'Registered Mobile Number (with country code)'
                  : 'Registered Email Address'}
              </label>
              <input
                type={channel === 'mobile' ? 'tel' : 'email'}
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={
                  channel === 'mobile' ? '+91 98765 43210' : 'you@example.com'
                }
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
                  : 'OTP expired'}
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
            Verify OTP
          </button>
        </form>

        <div className="flex items-center justify-between border-t border-slate-100 pt-4 text-xs">
          <Link
            to="/forgot-password"
            className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Change Method
          </Link>

          <button
            type="button"
            disabled={resendCooldown > 0 || resending || !identifier.trim()}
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
