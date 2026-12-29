import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Info,
  KeyRound,
  Loader2,
  Mail,
  Smartphone,
} from 'lucide-react';

type ResetChannel = 'email' | 'mobile';
type MobileMode = 'twilio' | 'demo' | 'disabled';

interface AuthCapabilities {
  emailProviderConfigured: boolean;
  emailProvider: string;
  mobileVerificationMode: MobileMode;
  twilioConfigured: boolean;
}

export const ForgotPasswordPage: React.FC = () => {
  const navigate = useNavigate();
  const [channel, setChannel] = useState<ResetChannel>('email');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<AuthCapabilities>({
    emailProviderConfigured: true,
    emailProvider: 'resend',
    mobileVerificationMode: 'demo',
    twilioConfigured: false,
  });

  useEffect(() => {
    let active = true;
    fetch('/api/auth/capabilities')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AuthCapabilities | null) => {
        if (active && data) setCapabilities(data);
      })
      .catch(() => {
        // Keep safe defaults
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const identifier = channel === 'email' ? email.trim() : phone.trim();
    if (!identifier) {
      setError(
        channel === 'email'
          ? 'Please enter your registered email address.'
          : 'Please enter your registered mobile number including country code.',
      );
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password/initiate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ channel, identifier }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Unable to generate verification OTP.');
      }

      const nextState = {
        channel,
        deliveryMode: data.deliveryMode || (channel === 'email' ? 'resend' : 'demo'),
        smsSent: Boolean(data.smsSent),
        demoOtp: typeof data.demoOtp === 'string' ? data.demoOtp : undefined,
        identifier: data.identifier || identifier,
        expiresInSeconds: data.expiresInSeconds ?? 300,
        resendCooldownSeconds: data.resendCooldownSeconds ?? 60,
        message: data.message,
      };
      try {
        sessionStorage.setItem('hb_fp_session', JSON.stringify(nextState));
      } catch {
        // ignore storage error
      }
      navigate('/forgot-password/verify', { state: nextState });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not start password reset. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  const isMobileDemo = capabilities.mobileVerificationMode === 'demo';
  const isTwilioLive = capabilities.mobileVerificationMode === 'twilio';

  return (
    <div className="mx-auto max-w-md px-4 py-14 sm:px-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm space-y-6">
        <div className="space-y-2">
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100">
            <KeyRound className="h-5 w-5" />
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Forgot Password
          </h1>
          <p className="text-sm text-slate-600">
            Select how you want to verify your account with a 6-digit one-time
            code to reset your password.
          </p>
        </div>

        {/* Two Channel Options */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              setChannel('email');
              setError(null);
            }}
            className={`flex flex-col items-start gap-1.5 rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
              channel === 'email'
                ? 'border-indigo-500 bg-indigo-50/70 text-indigo-950 shadow-sm'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Mail
              className={`h-4 w-4 ${
                channel === 'email' ? 'text-indigo-600' : 'text-slate-400'
              }`}
            />
            <span className="text-xs font-semibold">Reset using Email</span>
            <span className="text-[11px] text-slate-500">
              Real OTP via Resend free tier
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setChannel('mobile');
              setError(null);
            }}
            className={`flex flex-col items-start gap-1.5 rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
              channel === 'mobile'
                ? 'border-indigo-500 bg-indigo-50/70 text-indigo-950 shadow-sm'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Smartphone
              className={`h-4 w-4 ${
                channel === 'mobile' ? 'text-indigo-600' : 'text-slate-400'
              }`}
            />
            <span className="text-xs font-semibold">
              Reset using Mobile Number
            </span>
            <span className="text-[11px] text-slate-500">
              {isTwilioLive
                ? '6-digit code via Twilio SMS'
                : isMobileDemo
                  ? 'Demo Mode (No SMS sent)'
                  : 'Requires Twilio SMS setup'}
            </span>
          </button>
        </div>

        {channel === 'mobile' && isMobileDemo && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
            <Info className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold">
                Development / Demo Verification Mode (No SMS Sent)
              </div>
              <p className="text-[11px] leading-relaxed text-amber-800">
                Real SMS delivery requires a paid SMS provider such as Twilio
                and is not active in zero-cost mode. Your OTP is generated with
                standard 5-minute expiration for demo verification without sending
                an SMS.
              </p>
            </div>
          </div>
        )}

        {channel === 'email' && !capabilities.emailProviderConfigured && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
            <Info className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold">
                Resend Free Tier Key Needed for Real Emails
              </div>
              <p className="text-[11px] leading-relaxed text-amber-800">
                Add a free-tier <code className="font-mono">RESEND_API_KEY</code>{' '}
                in Settings &rarr; Secrets to send real OTP emails at zero cost.
              </p>
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"
          >
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {channel === 'email' ? (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Registered Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Registered Mobile Number (with country code)
              </label>
              <div className="relative">
                <Smartphone className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">
                Include your country code starting with &ldquo;+&rdquo; (e.g.
                +91 for India, +1 for US/Canada).
              </p>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 py-3 text-sm font-semibold text-white hover:from-blue-700 hover:to-violet-700 disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowRight className="h-4 w-4" />
            )}
            {channel === 'mobile' && isMobileDemo
              ? 'Generate Demo Verification Code'
              : 'Send Verification OTP'}
          </button>
        </form>

        <div className="border-t border-slate-100 pt-4 text-center">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-indigo-600"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Login
          </Link>
        </div>
      </div>
    </div>
  );
};
