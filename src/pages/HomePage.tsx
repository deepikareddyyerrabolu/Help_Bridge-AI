import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Bot,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  Landmark,
  Languages,
  Loader2,
  MapPin,
  MessageSquare,
  Navigation,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { authFetch } from '../lib/firebase';
import { CategoryIcon } from '../components/CategoryIcon';
import { ResilientImage } from '../components/ResilientImage';
import type { Organisation, RecommendationMatch } from '../types';

const TRACKING_STAGES = [
  'Pending',
  'Under Review',
  'Approved',
  'Referred',
  'In Progress',
  'Completed',
] as const;

interface TrackedRequestResult {
  restricted: boolean;
  request: {
    id?: number;
    referenceCode: string;
    title?: string;
    categorySlug: string;
    urgency?: string;
    status: string;
    location?: string | null;
    createdAt: string;
    updatedAt: string;
    adminReviewNote?: string | null;
    referrals?: Array<{
      id: number;
      organisationName: string;
      organisationCity: string;
      organisationPhone: string;
      status: string;
    }>;
    statusHistory?: Array<{
      id?: number;
      previousStatus: string | null;
      newStatus: string;
      changedByName?: string | null;
      changedByRole?: string;
      note?: string | null;
      createdAt: string;
    }>;
  };
}

interface SavedRecItem {
  id: number;
  matchScore: number;
  reason: string;
  eligibilityMatch: string;
  organisation: Organisation;
}

interface InsightsSummary {
  totalAnonymizedCases: number;
  categoryBreakdown: Array<{ name: string; requests: number }>;
  statusBreakdown: Array<{ status: string; count: number }>;
  topRegions?: Array<{ region: string; count: number }>;
  languageDistribution: Array<{ code: string; count: number }>;
}

function normalizeStatus(status: string): string {
  const trimmed = String(status || '').trim();
  if (trimmed === 'Submitted' || !trimmed) return 'Pending';
  return trimmed;
}

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case 'Pending':
      return 'bg-amber-50 text-amber-800 border border-amber-200';
    case 'Under Review':
      return 'bg-sky-50 text-sky-800 border border-sky-200';
    case 'Approved':
      return 'bg-teal-50 text-teal-800 border border-teal-200';
    case 'Referred':
      return 'bg-indigo-50 text-indigo-700 border border-indigo-200';
    case 'In Progress':
      return 'bg-violet-50 text-violet-800 border border-violet-200';
    case 'Completed':
      return 'bg-emerald-50 text-emerald-800 border border-emerald-200';
    case 'Rejected':
      return 'bg-rose-50 text-rose-800 border border-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 border border-slate-200';
  }
}

export const HomePage: React.FC = () => {
  const { user, categories, stats, testimonials, selectedLanguage, t } =
    useApp();
  const navigate = useNavigate();

  // 1. Live Request Tracking state
  const [trackCode, setTrackCode] = useState('');
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackingError, setTrackingError] = useState<string | null>(null);
  const [trackedResult, setTrackedResult] =
    useState<TrackedRequestResult | null>(null);

  // 2. Nearby Organisations state
  const [cityQuery, setCityQuery] = useState('');
  const [userCoords, setUserCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [orgs, setOrgs] = useState<Organisation[]>([]);
  const [orgsLoading, setOrgsLoading] = useState(true);
  const [orgsError, setOrgsError] = useState<string | null>(null);

  // 4. Smart Recommendations state
  const [recCategory, setRecCategory] = useState('medical-assistance');
  const [recCity, setRecCity] = useState('');
  const [savedRecs, setSavedRecs] = useState<SavedRecItem[]>([]);
  const [matchedRecs, setMatchedRecs] = useState<RecommendationMatch[]>([]);
  const [recsLoading, setRecsLoading] = useState(false);
  const [recsError, setRecsError] = useState<string | null>(null);

  // 7. Community Insights state
  const [insights, setInsights] = useState<InsightsSummary | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(true);
  const [schemeStats, setSchemeStats] = useState<{
    total: number;
    central: number;
    andhraPradesh: number;
  } | null>(null);

  const handleGetHelpNow = () => {
    if (user) {
      navigate('/ai-assistant');
    } else {
      navigate('/login?next=/ai-assistant');
    }
  };

  // Fetch nearby verified organisations from real DB
  const loadOrganisations = useCallback(
    async (opts?: { city?: string; coords?: { lat: number; lng: number } | null }) => {
      setOrgsLoading(true);
      setOrgsError(null);
      try {
        const params = new URLSearchParams();
        const city = (opts?.city ?? '').trim();
        if (city) params.set('city', city);
        if (opts?.coords) {
          params.set('lat', String(opts.coords.lat));
          params.set('lng', String(opts.coords.lng));
        }
        const query = params.toString();
        const res = await fetch(`/api/organisations${query ? `?${query}` : ''}`);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Unable to load verified organisations.');
        }
        setOrgs((data.organisations ?? []) as Organisation[]);
      } catch (err) {
        setOrgsError(
          err instanceof Error
            ? err.message
            : 'Unable to load verified organisations.',
        );
      } finally {
        setOrgsLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadOrganisations();
  }, [loadOrganisations]);

  // Fetch anonymized insights from real DB
  useEffect(() => {
    let active = true;
    fetch('/api/insights')
      .then(async (r) => {
        if (!r.ok) return null;
        return (await r.json()) as InsightsSummary;
      })
      .then((payload) => {
        if (active && payload) setInsights(payload);
      })
      .catch((err) => console.error('Homepage insights load error:', err))
      .finally(() => {
        if (active) setInsightsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/schemes')
      .then(async (r) => (r.ok ? r.json() : null))
      .then((payload) => {
        if (active && payload?.stats) {
          setSchemeStats({
            total: payload.stats.total,
            central: payload.stats.central,
            andhraPradesh: payload.stats.andhraPradesh,
          });
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // Fetch smart recommendations from real backend
  const runRecommendationMatch = useCallback(
    async (catSlug: string, locationText: string) => {
      setRecsLoading(true);
      setRecsError(null);
      try {
        const res = await authFetch('/api/recommendations/match', {
          method: 'POST',
          body: JSON.stringify({
            categorySlug: catSlug,
            location: locationText.trim(),
            urgency: 'medium',
            languageCode: selectedLanguage || 'en',
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Unable to compute recommendations.');
        }
        setMatchedRecs((data.recommendations ?? []).slice(0, 3));
      } catch (err) {
        setRecsError(
          err instanceof Error
            ? err.message
            : 'Unable to load smart recommendations.',
        );
      } finally {
        setRecsLoading(false);
      }
    },
    [selectedLanguage],
  );

  useEffect(() => {
    let active = true;
    if (user) {
      if (user.location) setRecCity(user.location);
      authFetch('/api/recommendations')
        .then((r) => (r.ok ? r.json() : { recommendations: [] }))
        .then((data) => {
          if (!active) return;
          const items = (data.recommendations ?? []) as SavedRecItem[];
          setSavedRecs(items.slice(0, 3));
          if (items.length === 0) {
            void runRecommendationMatch('all', user.location || '');
          }
        })
        .catch(() => {
          if (active) void runRecommendationMatch('all', user.location || '');
        });
    } else {
      setSavedRecs([]);
      void runRecommendationMatch('medical-assistance', '');
    }
    return () => {
      active = false;
    };
  }, [user, runRecommendationMatch]);

  // 1. Track Request Submit Handler
  const handleTrackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = trackCode.trim();
    if (!cleaned) {
      setTrackingError('Please enter your Request ID (e.g., HB-XXXXXX).');
      setTrackedResult(null);
      return;
    }

    setTrackingLoading(true);
    setTrackingError(null);
    setTrackedResult(null);
    try {
      const res = await authFetch(
        `/api/requests/track/${encodeURIComponent(cleaned)}`,
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error || 'No assistance request found for that Request ID.',
        );
      }
      setTrackedResult(data as TrackedRequestResult);
    } catch (err) {
      setTrackingError(
        err instanceof Error
          ? err.message
          : 'Unable to retrieve request status right now.',
      );
    } finally {
      setTrackingLoading(false);
    }
  };

  // 2. GPS button handler (explicit user consent only)
  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus(
        'Location services are not available in this browser. Enter a city manually instead.',
      );
      return;
    }
    setLocating(true);
    setGpsStatus('Requesting your location...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setUserCoords(coords);
        setCityQuery('');
        setGpsStatus('Showing nearest verified NGOs based on your location.');
        setLocating(false);
        void loadOrganisations({ coords });
      },
      () => {
        setGpsStatus(
          'Location permission declined. You can search by city or state below.',
        );
        setLocating(false);
      },
      { timeout: 10000 },
    );
  };

  const handleCitySearch = (e: React.FormEvent) => {
    e.preventDefault();
    setGpsStatus(
      cityQuery.trim()
        ? `Showing verified organisations matching "${cityQuery.trim()}".`
        : null,
    );
    void loadOrganisations({ city: cityQuery, coords: userCoords });
  };

  const formatCategoryName = (slug: string) =>
    categories.find((c) => c.slug === slug)?.name ||
    slug
      .split('-')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');

  const trackedStatus = trackedResult
    ? normalizeStatus(trackedResult.request.status)
    : '';
  const trackedStageIdx = TRACKING_STAGES.indexOf(
    trackedStatus as (typeof TRACKING_STAGES)[number],
  );
  const completedCount =
    insights?.statusBreakdown.find((s) => s.status === 'Completed')?.count ?? 0;
  const maxCategoryCount = Math.max(
    1,
    ...(insights?.categoryBreakdown.map((c) => c.requests) ?? [1]),
  );

  return (
    <div>
      {/* HERO SECTION (Preserved Design) */}
      <section className="relative overflow-hidden bg-gradient-to-b from-white via-indigo-50/40 to-slate-50 border-b border-slate-200/70">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
          <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
            <div className="flex flex-col justify-center lg:col-span-6 space-y-6">
              <p className="text-sm font-medium text-indigo-700">
                Understand Needs · Connect People · Create Hope
              </p>

              <h1
                className="font-display font-bold tracking-tight text-slate-900 text-balance"
                style={{
                  fontSize: 'clamp(2.25rem, 4vw, 3.5rem)',
                  lineHeight: 1.12,
                }}
              >
                {t.heroTitle}
              </h1>

              <p className="max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
                {t.heroDescription}
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={handleGetHelpNow}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-6 py-3.5 text-sm font-semibold text-white shadow-sm hover:from-blue-700 hover:to-violet-700 transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t.ctaGetHelp}
                  <ArrowRight className="h-4 w-4" />
                </button>
                <Link
                  to="/categories"
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3.5 text-sm font-semibold text-slate-800 hover:border-indigo-300 hover:text-indigo-700 transition-colors whitespace-nowrap shrink-0"
                >
                  {t.ctaExploreServices}
                </Link>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 text-xs text-slate-500">
                <span>23 Languages Supported</span>
                <span aria-hidden="true">·</span>
                <span>Voice &amp; Text Triage</span>
                <span aria-hidden="true">·</span>
                <span>Verified NGO Directory</span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
                <ResilientImage
                  src="/src/assets/images/hero_ai_assistant_1797583002660.jpg"
                  alt="HelpBridge AI connecting people with medical, education, housing, and employment services"
                  className="h-full w-full object-cover min-h-[300px]"
                  fallbackTitle="HelpBridge AI Assistant"
                />
              </div>
            </div>
          </div>

          {/* Live Database Platform Statistics Strip */}
          <div className="mt-12 grid grid-cols-2 gap-4 rounded-2xl border border-slate-200/90 bg-white/85 p-6 backdrop-blur-sm sm:grid-cols-4">
            <div className="space-y-1">
              <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums sm:text-3xl">
                {stats ? stats.totalUsers : '—'}
              </div>
              <div className="text-xs font-medium text-slate-500">
                Registered Members
              </div>
            </div>
            <div className="space-y-1">
              <div className="font-mono text-2xl font-semibold text-indigo-700 tabular-nums sm:text-3xl">
                {stats ? stats.totalRequests : '—'}
              </div>
              <div className="text-xs font-medium text-slate-500">
                Assistance Requests Logged
              </div>
            </div>
            <div className="space-y-1">
              <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums sm:text-3xl">
                {stats ? stats.verifiedOrganisations : '—'}
              </div>
              <div className="text-xs font-medium text-slate-500">
                Verified Partner NGOs
              </div>
            </div>
            <div className="space-y-1">
              <div className="font-mono text-2xl font-semibold text-violet-700 tabular-nums sm:text-3xl">
                {stats ? stats.languagesCount : 23}
              </div>
              <div className="text-xs font-medium text-slate-500">
                Supported Languages
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 1. LIVE REQUEST TRACKING */}
      <section
        id="track-request"
        className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8"
      >
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 lg:p-10 space-y-6">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="space-y-2 max-w-2xl">
              <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600">
                <ClipboardList className="h-4 w-4" />
                Live Request Tracking
              </p>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                Check Your Real-Time Request Status
              </h2>
              <p className="text-sm text-slate-600">
                Enter your reference code (for example{' '}
                <span className="font-mono font-medium text-slate-800">
                  HB-XXXXXX
                </span>
                ) to view live progress directly from our database. Sign in to
                view full coordinator notes and assigned referrals.
              </p>
            </div>
            <Link
              to={user ? '/tracking' : '/login?next=/tracking'}
              className="text-sm font-semibold text-indigo-600 hover:text-indigo-700 whitespace-nowrap shrink-0"
            >
              Open Full Tracker →
            </Link>
          </div>

          <form
            onSubmit={(e) => void handleTrackSubmit(e)}
            className="flex flex-col gap-3 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label="Request ID"
                value={trackCode}
                onChange={(e) => setTrackCode(e.target.value)}
                placeholder={
                  user
                    ? 'Enter Request Reference Code (e.g., HB-XXXXXX) or ID'
                    : 'Enter Request Reference Code (e.g., HB-XXXXXX)'
                }
                className="min-h-[48px] w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-4 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <button
              type="submit"
              disabled={trackingLoading}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-6 text-sm font-semibold text-white hover:from-blue-700 hover:to-violet-700 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {trackingLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
              Track Request
            </button>
          </form>

          {trackingError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex items-start gap-2.5"
            >
              <XCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{trackingError}</span>
            </div>
          )}

          {trackedResult && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-slate-900">
                      {trackedResult.request.referenceCode}
                    </span>
                    <span
                      className={`rounded-md px-2.5 py-0.5 text-xs font-semibold ${getStatusBadgeClass(
                        trackedStatus,
                      )}`}
                    >
                      {trackedStatus}
                    </span>
                  </div>
                  <div className="text-base font-semibold text-slate-900">
                    {trackedResult.request.title ||
                      formatCategoryName(trackedResult.request.categorySlug)}
                  </div>
                  <div className="text-xs text-slate-500">
                    Category:{' '}
                    {formatCategoryName(trackedResult.request.categorySlug)} ·
                    Submitted:{' '}
                    {new Date(
                      trackedResult.request.createdAt,
                    ).toLocaleDateString()}{' '}
                    · Last updated:{' '}
                    {new Date(
                      trackedResult.request.updatedAt,
                    ).toLocaleDateString()}
                  </div>
                </div>
                {trackedResult.restricted && (
                  <Link
                    to="/login?next=/tracking"
                    className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 whitespace-nowrap"
                  >
                    Sign in for full details
                  </Link>
                )}
              </div>

              {trackedStatus === 'Rejected' ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900 flex items-start gap-2.5">
                  <XCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">Request Not Approved</div>
                    <p className="text-xs text-rose-800 mt-1">
                      {trackedResult.request.adminReviewNote ||
                        'Please sign in or contact support to review coordinator guidance and next steps.'}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {TRACKING_STAGES.map((stage, idx) => {
                    const reached =
                      trackedStageIdx >= 0 && idx <= trackedStageIdx;
                    const current = idx === trackedStageIdx;
                    return (
                      <div
                        key={stage}
                        className={`rounded-xl border px-3 py-2.5 text-center transition-colors ${
                          reached
                            ? current
                              ? 'border-indigo-500 bg-indigo-50 text-indigo-900'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-slate-200 bg-white text-slate-400'
                        }`}
                      >
                        <div className="flex items-center justify-center gap-1 text-xs font-semibold">
                          {reached && (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span>{stage}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {trackedResult.request.statusHistory &&
                trackedResult.request.statusHistory.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
                    <div className="text-xs font-semibold text-slate-800">
                      Status History Timeline
                    </div>
                    <ol className="space-y-2">
                      {[...trackedResult.request.statusHistory]
                        .reverse()
                        .map((entry, idx) => (
                          <li
                            key={entry.id ?? idx}
                            className="border-l-2 border-indigo-200 pl-3 text-xs space-y-0.5"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-slate-900">
                                {entry.previousStatus
                                  ? `${entry.previousStatus} → ${entry.newStatus}`
                                  : entry.newStatus}
                              </span>
                              <span className="text-slate-400">·</span>
                              <span className="font-mono text-[11px] text-slate-500">
                                {new Date(entry.createdAt).toLocaleString()}
                              </span>
                            </div>
                            {!trackedResult.restricted && entry.note && (
                              <p className="text-slate-600">{entry.note}</p>
                            )}
                          </li>
                        ))}
                    </ol>
                  </div>
                )}

              {!trackedResult.restricted &&
                trackedResult.request.adminReviewNote &&
                trackedStatus !== 'Rejected' && (
                  <div className="rounded-xl border border-indigo-100 bg-white p-3.5 text-xs text-slate-700">
                    <span className="font-semibold text-indigo-700">
                      Coordinator Note:{' '}
                    </span>
                    {trackedResult.request.adminReviewNote}
                  </div>
                )}

              {!trackedResult.restricted &&
                trackedResult.request.referrals &&
                trackedResult.request.referrals.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-700">
                      Assigned Verified Referral
                    </div>
                    <div className="flex flex-wrap gap-3">
                      {trackedResult.request.referrals.map((ref) => (
                        <div
                          key={ref.id}
                          className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs space-y-0.5"
                        >
                          <div className="font-semibold text-slate-900">
                            {ref.organisationName}
                          </div>
                          <div className="text-slate-500">
                            {ref.organisationCity} · {ref.organisationPhone}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {trackedResult.restricted && (
                <p className="text-xs text-slate-500">
                  For privacy, personal details, location, descriptions, and
                  coordinator notes are hidden until you sign in with the
                  owning account.
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 2. NEARBY ORGANISATIONS */}
      <section className="border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="space-y-2 max-w-2xl">
              <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600">
                <MapPin className="h-4 w-4" />
                Nearby Verified Support Centres
              </p>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                Verified NGOs &amp; Support Centres Near You
              </h2>
              <p className="text-sm text-slate-600">
                Strictly administrator-verified and approved organisations from
                our live database. Use GPS (only with your permission) or enter
                a city to see distances and directions.
              </p>
            </div>
            <Link
              to="/organisations"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:border-indigo-300 hover:text-indigo-700 whitespace-nowrap shrink-0"
            >
              View All Organisations
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <form
              onSubmit={handleCitySearch}
              className="flex flex-1 flex-col gap-3 sm:flex-row"
            >
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  aria-label="Search city or area for nearby NGOs"
                  value={cityQuery}
                  onChange={(e) => setCityQuery(e.target.value)}
                  placeholder="Enter city or state (e.g., Hyderabad, Delhi, Chennai)"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-4 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Search Location
              </button>
            </form>

            <button
              type="button"
              onClick={handleUseGps}
              disabled={locating}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-5 text-sm font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {locating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Navigation className="h-4 w-4" />
              )}
              Use My GPS
            </button>
          </div>

          {gpsStatus && (
            <p className="text-xs font-medium text-indigo-700">{gpsStatus}</p>
          )}

          {orgsError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {orgsError}
            </div>
          )}

          {orgsLoading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading verified organisations...
            </div>
          ) : orgs.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-600">
              No verified organisations matched that location. Try another city
              or click View All Organisations.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {orgs.slice(0, 4).map((org) => {
                const originParam = userCoords
                  ? `&origin=${userCoords.lat},${userCoords.lng}`
                  : '';
                return (
                  <div
                    key={org.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/40 p-6 space-y-4 hover:border-indigo-200 transition-colors"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="font-display text-base font-semibold text-slate-900">
                            {org.name}
                          </h3>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                              <ShieldCheck className="h-3.5 w-3.5" />
                              Verified NGO
                            </span>
                            <span>·</span>
                            <span>
                              {org.city}, {org.state}
                            </span>
                            {typeof org.averageRating === 'number' &&
                              org.averageRating > 0 && (
                                <>
                                  <span>·</span>
                                  <span className="inline-flex items-center gap-1 font-mono font-semibold text-amber-700">
                                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                                    {org.averageRating} ({org.reviewCount ?? 0})
                                  </span>
                                </>
                              )}
                          </div>
                        </div>
                        {typeof org.distanceKm === 'number' && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 font-mono text-xs font-semibold text-indigo-700 shrink-0 tabular-nums">
                            <MapPin className="h-3 w-3" />
                            {org.distanceKm} km
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-slate-600">
                        <span className="font-semibold text-slate-700">
                          Services:
                        </span>{' '}
                        {Array.isArray(org.servicesOffered)
                          ? org.servicesOffered.join(' · ')
                          : ''}
                      </p>

                      <p className="text-xs text-slate-600">{org.address}</p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 pt-3 text-xs">
                      <span className="font-semibold text-slate-800">
                        {org.phone}
                      </span>
                      <a
                        href={`https://www.google.com/maps/dir/?api=1${originParam}&destination=${org.latitude},${org.longitude}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-white border border-indigo-200 px-3 py-1.5 font-semibold text-indigo-700 hover:bg-indigo-50"
                      >
                        Get Directions
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 3. AI ASSISTANT (Telugu & English) */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="overflow-hidden rounded-3xl border border-indigo-100 bg-gradient-to-br from-blue-50 via-white to-violet-50 p-6 sm:p-10 lg:p-12">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-5">
              <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600">
                <Bot className="h-4 w-4" />
                Telugu &amp; English Voice AI Assistant
              </p>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl text-balance">
                Speak or Type Naturally in తెలుగు, English, or 21+ Other
                Languages
              </h2>
              <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
                Describe what you or your family need using voice or text. Our
                AI Assistant detects your language automatically, asks helpful
                follow-up questions for missing details, speaks responses aloud
                when enabled, and connects you straight to verified local NGOs.
              </p>
              <ul className="grid grid-cols-1 gap-2.5 text-sm text-slate-700 sm:grid-cols-2">
                <li className="flex items-center gap-2">
                  <Languages className="h-4 w-4 text-indigo-600 shrink-0" />
                  <span>Telugu (తెలుగు) &amp; English voice modes</span>
                </li>
                <li className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-indigo-600 shrink-0" />
                  <span>Smart urgency &amp; category triage</span>
                </li>
                <li className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-indigo-600 shrink-0" />
                  <span>Verified-only NGO matching</span>
                </li>
                <li className="flex items-center gap-2">
                  <ClipboardList className="h-4 w-4 text-indigo-600 shrink-0" />
                  <span>Create trackable requests from chat</span>
                </li>
              </ul>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  to="/ai-assistant"
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:from-blue-700 hover:to-violet-700 whitespace-nowrap"
                >
                  Start AI Assistant
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/assessment"
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 hover:border-indigo-300 hover:text-indigo-700 whitespace-nowrap"
                >
                  Open Need Assessment
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <ResilientImage
                  src="/src/assets/images/ai_triage_preview_1797583003570.jpg"
                  alt="Telugu and English voice-based AI assistant preview"
                  className="w-full h-auto object-cover"
                  fallbackTitle="HelpBridge AI Assistant"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. SMART RECOMMENDATIONS */}
      <section className="border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="space-y-2 max-w-2xl">
              <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600">
                <Sparkles className="h-4 w-4" />
                Smart Recommendations
              </p>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                {user && savedRecs.length > 0
                  ? 'Recommended For Your Active Assistance Needs'
                  : 'Match With Verified Support Services'}
              </h2>
              <p className="text-sm text-slate-600">
                Powered by our live recommendation engine using verified NGO
                records, category fit, location, urgency, language support, and
                real community ratings.
              </p>
            </div>
            <Link
              to="/recommendations"
              className="text-sm font-semibold text-indigo-600 hover:text-indigo-700 whitespace-nowrap shrink-0"
            >
              Open Full Matcher →
            </Link>
          </div>

          {(!user || savedRecs.length === 0) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runRecommendationMatch(recCategory, recCity);
              }}
              className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3"
            >
              <select
                aria-label="Recommendation category"
                value={recCategory}
                onChange={(e) => setRecCategory(e.target.value)}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="all">Any Assistance Category</option>
                {categories.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                aria-label="Recommendation city"
                value={recCity}
                onChange={(e) => setRecCity(e.target.value)}
                placeholder="City or state (optional)"
                className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm"
              />
              <button
                type="submit"
                disabled={recsLoading}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-5 text-sm font-semibold text-white hover:from-blue-700 hover:to-violet-700 disabled:opacity-60 cursor-pointer"
              >
                {recsLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                Find Matches
              </button>
            </form>
          )}

          {recsError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {recsError}
            </div>
          )}

          {recsLoading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Computing verified matches...
            </div>
          ) : savedRecs.length > 0 ? (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              {savedRecs.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 space-y-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Verified NGO
                      </span>
                      <span className="font-mono font-semibold text-indigo-700 tabular-nums">
                        {item.matchScore}% match
                      </span>
                    </div>
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      {item.organisation.name}
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {item.reason}
                    </p>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                    <span className="text-slate-500">
                      {item.organisation.city}, {item.organisation.state}
                    </span>
                    <Link
                      to="/recommendations"
                      className="font-semibold text-indigo-600 hover:text-indigo-700"
                    >
                      Details →
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          ) : matchedRecs.length > 0 ? (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              {matchedRecs.map((m) => (
                <div
                  key={m.organisation.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 space-y-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Verified NGO
                      </span>
                      <span className="font-mono font-semibold text-indigo-700 tabular-nums">
                        {m.matchScore}% match
                      </span>
                    </div>
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      {m.organisation.name}
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {m.reason}
                    </p>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                    <span className="text-slate-500">
                      {m.organisation.city}, {m.organisation.state}
                    </span>
                    <Link
                      to={`/recommendations`}
                      className="font-semibold text-indigo-600 hover:text-indigo-700"
                    >
                      View Match →
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600">
              Submit an assistance need or choose a category above to see
              real-time verified organisation matches.
            </div>
          )}
        </div>
      </section>

      {/* 5. ASSISTANCE CATEGORIES */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end mb-10">
          <div className="space-y-2">
            <p className="text-sm font-semibold text-indigo-600">
              Assistance Categories
            </p>
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Eight Verified Support Pathways
            </h2>
            <p className="max-w-2xl text-sm text-slate-600 sm:text-base">
              Medical, Food, Education, Employment, Financial, Shelter, Women
              Safety, and Emergency support pathways structured for rapid triage.
            </p>
          </div>
          <Link
            to="/categories"
            className="text-sm font-semibold text-indigo-600 hover:text-indigo-700 whitespace-nowrap shrink-0"
          >
            View all 8 services →
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {categories.map((cat) => (
            <Link
              key={cat.slug}
              to={`/assessment?category=${cat.slug}`}
              className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 transition-all hover:border-indigo-300 hover:shadow-sm"
            >
              <div>
                <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-50 to-violet-50 text-indigo-600">
                  <CategoryIcon name={cat.iconName} className="h-5 w-5" />
                </div>
                <h3 className="font-display text-base font-semibold text-slate-900 mb-2 group-hover:text-indigo-700 transition-colors">
                  {cat.name}
                </h3>
                <p className="text-sm leading-relaxed text-slate-600">
                  {cat.description}
                </p>
              </div>
              <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-xs">
                <span className="text-slate-500">{cat.responseSla}</span>
                <span className="font-semibold text-indigo-600 whitespace-nowrap">
                  {t.btnApplyNow} →
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 6. HOW HELPBRIDGE WORKS (5 Steps) */}
      <section className="border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-2xl space-y-2">
            <p className="text-sm font-semibold text-indigo-600">
              How HelpBridge Works
            </p>
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Five Simple Steps to Verified Support
            </h2>
            <p className="text-sm text-slate-600 sm:text-base">
              Guided, accessible coordination from registration to real-time
              assistance tracking.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-5">
            {[
              {
                step: '01',
                title: 'Register or Login',
                desc: 'Create a free citizen account or sign in securely with Email OTP or Google.',
                to: user ? '/dashboard' : '/register',
                icon: UserPlus,
              },
              {
                step: '02',
                title: 'Describe your need',
                desc: 'Speak or type your situation in Telugu, English, or any of 23 languages.',
                to: '/ai-assistant',
                icon: MessageSquare,
              },
              {
                step: '03',
                title: 'AI understands your request',
                desc: 'HelpBridge identifies category, urgency, and asks helpful follow-up questions.',
                to: '/assessment',
                icon: Sparkles,
              },
              {
                step: '04',
                title: 'Find verified support',
                desc: 'Get matched with verified, approved NGOs nearby with real directions.',
                to: '/nearby-help',
                icon: ShieldCheck,
              },
              {
                step: '05',
                title: 'Track your assistance request',
                desc: 'Follow Pending, Under Review, Approved, Referred, and Completed updates live.',
                to: user ? '/tracking' : '/login?next=/tracking',
                icon: ClipboardList,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.step}
                  to={item.to}
                  className="group rounded-2xl border border-slate-200 bg-slate-50/50 p-5 space-y-3 hover:border-indigo-300 hover:bg-white transition-all"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-50 to-violet-100 text-indigo-600">
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="font-mono text-xs font-semibold text-indigo-600">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="font-display text-sm font-bold text-slate-900 group-hover:text-indigo-700 transition-colors">
                    {item.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-600">
                    {item.desc}
                  </p>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* 7. COMMUNITY INSIGHTS (Real Anonymized DB Stats) */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="space-y-2 max-w-2xl">
            <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600">
              <BarChart3 className="h-4 w-4" />
              Community Insights
            </p>
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Real Anonymized Platform Impact
            </h2>
            <p className="text-sm text-slate-600">
              All statistics are aggregated directly from live database records
              with personal information removed before display.
            </p>
          </div>
          <Link
            to="/insights"
            className="text-sm font-semibold text-indigo-600 hover:text-indigo-700 whitespace-nowrap shrink-0"
          >
            View Full Insights →
          </Link>
        </div>

        {insightsLoading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading anonymized insights...
          </div>
        ) : !insights ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            Unable to load anonymized insights right now.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5 grid grid-cols-2 gap-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1">
                <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                  {insights.totalAnonymizedCases}
                </div>
                <div className="text-xs text-slate-500">
                  Anonymized Cases Logged
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1">
                <div className="font-mono text-2xl font-bold text-emerald-700 tabular-nums">
                  {completedCount}
                </div>
                <div className="text-xs text-slate-500">Cases Completed</div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1">
                <div className="font-mono text-2xl font-bold text-indigo-700 tabular-nums">
                  {stats?.verifiedOrganisations ?? orgs.length}
                </div>
                <div className="text-xs text-slate-500">
                  Verified Active NGOs
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1">
                <div className="font-mono text-2xl font-bold text-violet-700 tabular-nums">
                  {insights.languageDistribution.length}
                </div>
                <div className="text-xs text-slate-500">
                  Active Languages Used
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Top Requested Assistance Areas
              </h3>
              {insights.totalAnonymizedCases === 0 ||
              insights.categoryBreakdown.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">
                  No requests have been recorded yet. Live anonymized category
                  distribution will appear automatically as cases are submitted.
                </p>
              ) : (
                <div className="space-y-3">
                  {insights.categoryBreakdown.slice(0, 5).map((item) => {
                    const pct = Math.max(
                      4,
                      Math.round((item.requests / maxCategoryCount) * 100),
                    );
                    return (
                      <div key={item.name} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-700">
                            {item.name}
                          </span>
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            {item.requests}
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-blue-600 to-violet-600"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Official Government Schemes Highlight */}
      <section className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-indigo-100 bg-gradient-to-br from-blue-50 via-white to-violet-50 p-6 sm:p-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-2.5 max-w-2xl">
              <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600">
                <Landmark className="h-4 w-4" />
                Official Government Welfare Directory
              </p>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                Central &amp; Andhra Pradesh Government Schemes
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Explore verified public schemes for healthcare, education, women
                &amp; child welfare, housing, employment, and financial
                assistance — linked exclusively to official{' '}
                <span className="font-mono">.gov.in</span> and{' '}
                <span className="font-mono">.nic.in</span> portals.
              </p>
              {schemeStats && (
                <div className="flex flex-wrap gap-3 pt-1 text-xs font-semibold text-slate-700">
                  <span className="rounded-lg border border-slate-200 bg-white px-3 py-1 font-mono tabular-nums">
                    {schemeStats.total} Official Schemes
                  </span>
                  <span className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1 font-mono text-blue-800 tabular-nums">
                    {schemeStats.central} Central Govt.
                  </span>
                  <span className="rounded-lg border border-violet-200 bg-violet-50 px-3 py-1 font-mono text-violet-800 tabular-nums">
                    {schemeStats.andhraPradesh} Andhra Pradesh
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2.5 shrink-0">
              <Link
                to="/government-schemes?level=central"
                className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:border-indigo-300"
              >
                Central Schemes
              </Link>
              <Link
                to="/government-schemes?level=andhra-pradesh"
                className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:border-indigo-300"
              >
                AP Schemes
              </Link>
              <Link
                to="/government-schemes"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-5 py-2 text-xs font-semibold text-white hover:from-blue-700 hover:to-violet-700"
              >
                Browse All Schemes
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* AI Smart Welfare Navigator & Citizen Support Tools */}
      <section className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 space-y-6">
          <div className="rounded-3xl border border-indigo-200 bg-gradient-to-r from-indigo-50 via-white to-violet-50 p-6 sm:p-8 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
                <Sparkles className="h-3.5 w-3.5" />
                AI Smart Welfare Navigator
              </div>
              <h2 className="font-display text-2xl font-bold text-slate-900">
                Ask Once to Match Schemes, Documents &amp; Local Help
              </h2>
              <p className="text-sm text-slate-600">
                Example: &ldquo;I live in Kadapa and need education assistance.&rdquo;
                Get preliminary scheme matches from official portals, required
                document checklists, and verified support centres.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5 shrink-0">
              <Link
                to="/welfare-navigator"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Open Welfare Navigator
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/document-checklist"
                className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                Document Checklist
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            {[
              { to: '/appointments', title: 'Appointment Booking', desc: 'Schedule slots with verified NGOs.' },
              { to: '/complaints', title: 'Complaints & Grievances', desc: 'Report delays or issues confidentially.' },
              { to: '/volunteers', title: 'Volunteer Connect', desc: 'Register skills to support your city.' },
              { to: '/help', title: 'Help, FAQ & Safety', desc: 'Emergency helplines and privacy guides.' },
            ].map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 hover:border-indigo-300 hover:bg-indigo-50/40 transition-colors"
              >
                <div className="font-semibold text-slate-900">{item.title}</div>
                <div className="text-slate-600 mt-0.5">{item.desc}</div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Community Feedback & Testimonials */}
      <section className="border-t border-slate-200 bg-slate-50/70">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-bold text-slate-900">
              Community Feedback &amp; Testimonials
            </h2>
            <Link
              to="/feedback"
              className="text-sm font-semibold text-indigo-600 hover:text-indigo-700"
            >
              Share your experience →
            </Link>
          </div>

          {testimonials.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {testimonials.slice(0, 3).map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3"
                >
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>{item.category}</span>
                    <span className="inline-flex items-center gap-1 font-mono text-amber-600">
                      <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                      {item.rating}/5
                    </span>
                  </div>
                  <p className="text-sm text-slate-700 leading-relaxed">
                    “{item.comment}”
                  </p>
                  <div className="text-xs font-semibold text-slate-900">
                    {item.name}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3">
              <MessageSquare className="mx-auto h-8 w-8 text-indigo-500" />
              <h3 className="font-display text-base font-semibold text-slate-900">
                Real User Testimonials Appear Here
              </h3>
              <p className="mx-auto max-w-md text-sm text-slate-600">
                HelpBridge AI displays only genuine user-submitted testimonials
                from the database. Submit feedback after using a service to
                feature your story.
              </p>
              <Link
                to="/feedback"
                className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 px-5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                Submit Feedback
              </Link>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
