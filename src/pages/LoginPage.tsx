import React, { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { KeyRound, Loader2, Lock, Mail } from 'lucide-react';
import { useApp } from '../context/AppContext';

interface LoginLocationState {
  successMessage?: string;
}

export const LoginPage: React.FC = () => {
  const { loginWithEmail, loginWithGoogle } = useApp();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const nextPath = searchParams.get('next');
  const locationState = (location.state as LoginLocationState | null) ?? {};

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(
    locationState.successMessage ?? null,
  );

  const handleUserRedirect = (role: string) => {
    if (role === 'admin') {
      navigate('/admin');
      return;
    }
    if (role === 'organisation') {
      navigate('/organisation', { replace: true });
      return;
    }
    if (
      nextPath &&
      nextPath.startsWith('/') &&
      !nextPath.startsWith('//') &&
      !nextPath.startsWith('/admin')
    ) {
      navigate(nextPath, { replace: true });
      return;
    }
    navigate('/dashboard', { replace: true });
  };

  const handleUserLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const profile = await loginWithEmail(email, password, false);
      if (profile.role === 'admin') {
        setError('Administrator accounts must sign in on the Admin Login page.');
        return;
      }
      handleUserRedirect(profile.role);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const profile = await loginWithGoogle();
      handleUserRedirect(profile.role);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Google sign-in could not complete. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14 sm:px-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm space-y-6">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-bold text-slate-900">
            User Login
          </h1>
          <p className="text-sm text-slate-600">
            {nextPath === '/ai-assistant'
              ? 'Sign in to continue directly to the AI Assistant.'
              : 'Access your assistance dashboard, tracking, and AI support.'}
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
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
            {successMsg}
          </div>
        )}

        <div className="space-y-4">
          <form onSubmit={(e) => void handleUserLogin(e)} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Email Address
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

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-700">
                  Password
                </label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  Forgot Password?
                </Link>
              </div>
              <div className="relative">
                <Lock className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 py-3 text-sm font-semibold text-white hover:from-blue-700 hover:to-violet-700 disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Login
            </button>
          </form>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-200" />
            <span className="mx-3 text-xs text-slate-400">or</span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGoogleSignIn()}
            className="w-full rounded-xl border border-slate-300 bg-white py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            <KeyRound className="h-4 w-4 text-indigo-600" />
            Continue with Google
          </button>
        </div>

        <div className="space-y-2 border-t border-slate-100 pt-4 text-center text-xs text-slate-600">
          <p>
            Don&apos;t have an account?{' '}
            <Link
              to={nextPath ? `/register?next=${encodeURIComponent(nextPath)}` : '/register'}
              className="font-semibold text-indigo-600 hover:text-indigo-700"
            >
              Create New Account
            </Link>
          </p>
          <p>
            Authorized coordinator?{' '}
            <Link
              to="/admin/login"
              className="font-semibold text-slate-800 hover:text-indigo-600"
            >
              Admin Login
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};
