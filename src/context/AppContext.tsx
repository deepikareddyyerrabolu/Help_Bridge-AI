import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  auth,
  authFetch,
  getFirebaseAuthErrorMessage,
  getMemoryAuthToken,
  logOutFirebase,
  setMemoryAuthToken,
  signInWithGoogle,
} from '../lib/firebase';
import { getUiStrings, type LanguageUiStrings } from '../i18n/translations';
import type {
  AssistanceCategory,
  FeedbackItem,
  NotificationItem,
  PlatformStats,
  SupportedLanguage,
  UserProfile,
} from '../types';

export interface GoogleAuthOptions {
  preferredLanguage?: string;
  location?: string;
  phone?: string;
}

export interface OtpInitiationResult {
  requiresOtp: boolean;
  email: string;
  expiresInSeconds: number;
  resendCooldownSeconds: number;
  message: string;
}

interface AppContextValue {
  user: UserProfile | null;
  authLoading: boolean;
  hasPasswordAdmin: boolean;
  categories: AssistanceCategory[];
  languages: SupportedLanguage[];
  stats: PlatformStats | null;
  testimonials: FeedbackItem[];
  notifications: NotificationItem[];
  selectedLanguage: string;
  setSelectedLanguage: (code: string) => void;
  t: LanguageUiStrings;
  mapsQuotaExceeded: boolean;
  refreshSession: () => Promise<void>;
  refreshBootstrap: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  loginWithGoogle: (options?: GoogleAuthOptions) => Promise<UserProfile>;
  loginWithEmail: (
    email: string,
    password: string,
    requireAdmin?: boolean,
  ) => Promise<UserProfile>;
  initiateRegistration: (payload: {
    fullName: string;
    email: string;
    password: string;
    phone?: string;
    location?: string;
    preferredLanguage?: string;
  }) => Promise<OtpInitiationResult>;
  verifyRegistrationOtp: (payload: {
    email: string;
    otp: string;
  }) => Promise<UserProfile>;
  resendRegistrationOtp: (
    email: string,
  ) => Promise<{
    expiresInSeconds: number;
    resendCooldownSeconds: number;
    message: string;
  }>;
  claimAdminAccount: (payload: {
    fullName: string;
    email: string;
    password: string;
  }) => Promise<UserProfile>;
  logout: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [hasPasswordAdmin, setHasPasswordAdmin] = useState(true);
  const [categories, setCategories] = useState<AssistanceCategory[]>([]);
  const [languages, setLanguages] = useState<SupportedLanguage[]>([]);
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [testimonials, setTestimonials] = useState<FeedbackItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [selectedLanguage, setSelectedLanguageState] = useState<string>(() => {
    try {
      return localStorage.getItem('hb_lang') || 'en';
    } catch {
      return 'en';
    }
  });
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const authEpochRef = useRef(0);
  const isLoggingOutRef = useRef(false);

  const setSelectedLanguage = useCallback((code: string) => {
    setSelectedLanguageState(code);
    try {
      localStorage.setItem('hb_lang', code);
    } catch {
      // ignore storage failure
    }
  }, []);

  const refreshBootstrap = useCallback(async () => {
    try {
      const res = await fetch('/api/bootstrap', { credentials: 'include' });
      if (!res.ok) return;
      const data = await res.json();
      setCategories(data.categories ?? []);
      setLanguages(data.languages ?? []);
      setStats(data.stats ?? null);
      setTestimonials(data.testimonials ?? []);
    } catch (err) {
      console.error('Bootstrap load error:', err);
    }
  }, []);

  const refreshNotifications = useCallback(async () => {
    try {
      const res = await authFetch('/api/notifications');
      if (!res.ok) {
        setNotifications([]);
        return;
      }
      const data = await res.json();
      setNotifications(data.notifications ?? []);
    } catch {
      setNotifications([]);
    }
  }, []);

  const refreshSession = useCallback(async () => {
    if (isLoggingOutRef.current) return;
    const epochAtStart = authEpochRef.current;
    try {
      const res = await authFetch('/api/auth/me');
      if (isLoggingOutRef.current || epochAtStart !== authEpochRef.current) {
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (isLoggingOutRef.current || epochAtStart !== authEpochRef.current) {
          return;
        }
        setUser(data.user ?? null);
        setHasPasswordAdmin(Boolean(data.hasPasswordAdmin));
        if (data.user?.preferredLanguage) {
          setSelectedLanguageState(data.user.preferredLanguage);
        }
        if (data.user) {
          void refreshNotifications();
        } else {
          setNotifications([]);
        }
      }
    } catch (err) {
      console.error('Session check failed:', err);
    } finally {
      setAuthLoading(false);
    }
  }, [refreshNotifications]);

  useEffect(() => {
    void refreshBootstrap();
    const unsubscribe = onAuthStateChanged(auth, () => {
      if (!isLoggingOutRef.current) {
        void refreshSession();
      }
    });
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        void refreshSession();
      }
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => {
      unsubscribe();
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [refreshBootstrap, refreshSession]);

  useEffect(() => {
    const handler = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  const loginWithGoogle = useCallback(
    async (options?: GoogleAuthOptions): Promise<UserProfile> => {
      authEpochRef.current += 1;
      try {
        const credential = await signInWithGoogle();
        const idToken = await credential.user.getIdToken(true);

        const res = await fetch('/api/auth/google', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
            'X-Requested-With': 'XMLHttpRequest',
          },
          credentials: 'include',
          body: JSON.stringify({
            preferredLanguage: options?.preferredLanguage,
            location: options?.location,
            phone: options?.phone,
          }),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.user) {
          throw new Error(
            (typeof data.error === 'string' && data.error) ||
              'Failed to synchronize Google account with server.',
          );
        }

        if (data.token) {
          setMemoryAuthToken(data.token);
        }
        setUser(data.user);
        if (data.user.preferredLanguage) {
          setSelectedLanguageState(data.user.preferredLanguage);
        }
        void refreshBootstrap();
        void refreshNotifications();
        return data.user as UserProfile;
      } catch (err) {
        throw new Error(getFirebaseAuthErrorMessage(err));
      }
    },
    [refreshBootstrap, refreshNotifications],
  );

  const loginWithEmail = useCallback(
    async (email: string, password: string, requireAdmin = false) => {
      authEpochRef.current += 1;
      if (auth.currentUser) {
        await logOutFirebase().catch(() => {});
      }
      const endpoint = requireAdmin ? '/api/auth/admin/login' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify({
          email,
          password,
          requireAdmin,
          requireUser: !requireAdmin,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Login failed.');
      }
      if (data.token) setMemoryAuthToken(data.token);
      setUser(data.user);
      void refreshNotifications();
      return data.user as UserProfile;
    },
    [refreshNotifications],
  );

  const initiateRegistration = useCallback(
    async (payload: {
      fullName: string;
      email: string;
      password: string;
      phone?: string;
      location?: string;
      preferredLanguage?: string;
    }): Promise<OtpInitiationResult> => {
      const res = await fetch('/api/auth/register/initiate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not initiate email verification.');
      }
      return data as OtpInitiationResult;
    },
    [],
  );

  const verifyRegistrationOtp = useCallback(
    async (payload: { email: string; otp: string }): Promise<UserProfile> => {
      authEpochRef.current += 1;
      if (auth.currentUser) {
        await logOutFirebase().catch(() => {});
      }
      const res = await fetch('/api/auth/register/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'OTP verification failed.');
      }
      if (data.token) setMemoryAuthToken(data.token);
      setUser(data.user);
      void refreshBootstrap();
      void refreshNotifications();
      return data.user as UserProfile;
    },
    [refreshBootstrap, refreshNotifications],
  );

  const resendRegistrationOtp = useCallback(async (email: string) => {
    const res = await fetch('/api/auth/register/resend', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      credentials: 'include',
      body: JSON.stringify({ email }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Unable to resend verification code.');
    }
    return data as {
      expiresInSeconds: number;
      resendCooldownSeconds: number;
      message: string;
    };
  }, []);

  const claimAdminAccount = useCallback(
    async (payload: { fullName: string; email: string; password: string }) => {
      authEpochRef.current += 1;
      if (auth.currentUser) {
        await logOutFirebase().catch(() => {});
      }
      const res = await fetch('/api/auth/admin-claim', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Admin setup failed.');
      }
      if (data.token) setMemoryAuthToken(data.token);
      setUser(data.user);
      setHasPasswordAdmin(true);
      return data.user as UserProfile;
    },
    [],
  );

  const logout = useCallback(async () => {
    isLoggingOutRef.current = true;
    authEpochRef.current += 1;
    const activeToken = getMemoryAuthToken();
    setMemoryAuthToken(null);
    setUser(null);
    setNotifications([]);

    try {
      sessionStorage.removeItem('hb_pending_otp_email');
      sessionStorage.removeItem('hb_fp_session');
      sessionStorage.removeItem('hb_fp_reset_token');
    } catch {
      // ignore storage cleanup failure
    }

    try {
      const headers: Record<string, string> = {
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (activeToken) {
        headers['Authorization'] = `Bearer ${activeToken}`;
      } else if (auth.currentUser) {
        const fbToken = await auth.currentUser.getIdToken().catch(() => null);
        if (fbToken) {
          headers['Authorization'] = `Bearer ${fbToken}`;
        }
      }
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers,
        credentials: 'include',
      });
    } catch (err) {
      console.warn('Backend logout request failed:', err);
    }

    try {
      await logOutFirebase();
    } catch {
      // ignore if not signed in via Firebase
    } finally {
      authEpochRef.current += 1;
      setMemoryAuthToken(null);
      setUser(null);
      setNotifications([]);
      await Promise.resolve();
      isLoggingOutRef.current = false;
    }
  }, []);

  const t = getUiStrings(selectedLanguage);

  return (
    <AppContext.Provider
      value={{
        user,
        authLoading,
        hasPasswordAdmin,
        categories,
        languages,
        stats,
        testimonials,
        notifications,
        selectedLanguage,
        setSelectedLanguage,
        t,
        mapsQuotaExceeded,
        refreshSession,
        refreshBootstrap,
        refreshNotifications,
        loginWithGoogle,
        loginWithEmail,
        initiateRegistration,
        verifyRegistrationOtp,
        resendRegistrationOtp,
        claimAdminAccount,
        logout,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
