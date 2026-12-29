import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Briefcase,
  Calendar,
  ExternalLink,
  FileText,
  GraduationCap,
  HeartPulse,
  Home,
  Info,
  Landmark,
  Loader2,
  Search,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import type { GovernmentScheme } from '../types';

interface SchemesStats {
  total: number;
  central: number;
  andhraPradesh: number;
  verified: number;
  needsReview: number;
  byCategory: Record<string, number>;
}

const ELIGIBILITY_OPTIONS = [
  { value: 'all', label: 'All Eligibility Groups' },
  { value: 'bpl', label: 'BPL / Low Income / Rice Card' },
  { value: 'students', label: 'Students & Scholars' },
  { value: 'women', label: 'Women & Mothers' },
  { value: 'farmers', label: 'Farmers & Tenant Farmers' },
  { value: 'senior-citizens', label: 'Senior Citizens' },
  { value: 'persons-with-disabilities', label: 'Persons with Disabilities' },
  { value: 'youth', label: 'Youth & Job Seekers' },
  { value: 'housing-ews', label: 'EWS / Homeless Families' },
  { value: 'all-citizens', label: 'Open to All Citizens' },
] as const;

const CATEGORY_SECTIONS = [
  {
    id: 'education',
    title: 'Education and Scholarship Schemes',
    icon: GraduationCap,
    color: 'text-indigo-600',
  },
  {
    id: 'healthcare',
    title: 'Healthcare and Medical Assistance',
    icon: HeartPulse,
    color: 'text-rose-600',
  },
  {
    id: 'women-child',
    title: 'Women and Child Welfare Schemes',
    icon: Users,
    color: 'text-purple-600',
  },
  {
    id: 'employment',
    title: 'Employment and Skill Development Schemes',
    icon: Briefcase,
    color: 'text-blue-600',
  },
  {
    id: 'housing',
    title: 'Housing Schemes',
    icon: Home,
    color: 'text-teal-600',
  },
  {
    id: 'financial-social',
    title: 'Financial Assistance and Social Welfare Schemes',
    icon: Wallet,
    color: 'text-amber-600',
  },
] as const;

function SchemeCard({ scheme }: { scheme: GovernmentScheme }) {
  const isVerified = scheme.verificationStatus === 'verified';
  const isAp = scheme.governmentLevel === 'andhra-pradesh';
  return (
    <article className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 space-y-4 hover:border-indigo-200 transition-colors">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className={`rounded-md px-2.5 py-0.5 font-semibold border ${
              isAp
                ? 'border-violet-200 bg-violet-50 text-violet-800'
                : 'border-blue-200 bg-blue-50 text-blue-800'
            }`}
          >
            {isAp ? 'Andhra Pradesh Govt.' : 'Central Government'}
          </span>
          {isVerified ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              Verified Official Source
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
              <AlertTriangle className="h-3.5 w-3.5" />
              Confirm Latest Portal Update
            </span>
          )}
          <span className="inline-flex items-center gap-1 text-slate-500 font-mono text-[11px] ml-auto">
            <Calendar className="h-3 w-3" />
            Verified: {scheme.lastVerifiedDate}
          </span>
        </div>

        <div>
          <h3 className="font-display text-lg font-semibold text-slate-900">
            {scheme.name}
          </h3>
          <p className="text-xs font-medium text-slate-500 mt-0.5">
            {scheme.department}
          </p>
        </div>

        <p className="text-sm text-slate-700 leading-relaxed">
          {scheme.description}
        </p>

        <dl className="space-y-2.5 border-t border-slate-100 pt-3 text-xs">
          <div>
            <dt className="font-semibold text-slate-900">Eligibility Criteria</dt>
            <dd className="text-slate-600 mt-0.5 leading-relaxed">
              {scheme.eligibilityCriteria}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-900">Benefits Provided</dt>
            <dd className="text-slate-600 mt-0.5 leading-relaxed">
              {scheme.benefits}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-900 flex items-center gap-1">
              <FileText className="h-3.5 w-3.5 text-slate-400" />
              Required Documents
            </dt>
            <dd className="mt-1">
              <ul className="list-disc pl-4 space-y-0.5 text-slate-600">
                {(scheme.requiredDocuments ?? []).map((doc, idx) => (
                  <li key={idx}>{doc}</li>
                ))}
              </ul>
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-900">Application Process</dt>
            <dd className="text-slate-600 mt-0.5 leading-relaxed">
              {scheme.applicationProcess}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-900">
              Application Status Information
            </dt>
            <dd className="text-slate-600 mt-0.5 leading-relaxed">
              {scheme.applicationStatusInfo ||
                'Official status tracking details are not listed separately. Check directly on the official portal below.'}
            </dd>
          </div>
        </dl>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
        <a
          href={scheme.officialUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white hover:from-blue-700 hover:to-violet-700"
        >
          Visit Official Government Website
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
        <span className="font-mono text-[11px] text-slate-400 truncate max-w-[210px]">
          {scheme.officialUrl.replace(/^https?:\/\//, '')}
        </span>
      </div>
    </article>
  );
}

export const GovernmentSchemesPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [schemes, setSchemes] = useState<GovernmentScheme[]>([]);
  const [stats, setStats] = useState<SchemesStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [level, setLevel] = useState(searchParams.get('level') || 'all');
  const [category, setCategory] = useState(
    searchParams.get('category') || 'all',
  );
  const [eligibility, setEligibility] = useState(
    searchParams.get('eligibility') || 'all',
  );

  const loadSchemes = useCallback(
    async (opts?: {
      search?: string;
      level?: string;
      category?: string;
      eligibility?: string;
    }) => {
      setLoading(true);
      setError(null);
      try {
        const s = (opts?.search ?? search).trim();
        const lv = opts?.level ?? level;
        const cat = opts?.category ?? category;
        const el = opts?.eligibility ?? eligibility;

        const params = new URLSearchParams();
        if (s) params.set('search', s);
        if (lv && lv !== 'all') params.set('level', lv);
        if (cat && cat !== 'all') params.set('category', cat);
        if (el && el !== 'all') params.set('eligibility', el);

        const query = params.toString();
        const res = await fetch(`/api/schemes${query ? `?${query}` : ''}`);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Unable to load government schemes.');
        }
        setSchemes((data.schemes ?? []) as GovernmentScheme[]);
        if (data.stats) setStats(data.stats as SchemesStats);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load government schemes.',
        );
      } finally {
        setLoading(false);
      }
    },
    [search, level, category, eligibility],
  );

  useEffect(() => {
    void loadSchemes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const syncUrlAndLoad = (next: {
    search?: string;
    level?: string;
    category?: string;
    eligibility?: string;
  }) => {
    const merged = {
      search: next.search ?? search,
      level: next.level ?? level,
      category: next.category ?? category,
      eligibility: next.eligibility ?? eligibility,
    };
    const qp = new URLSearchParams();
    if (merged.search.trim()) qp.set('search', merged.search.trim());
    if (merged.level !== 'all') qp.set('level', merged.level);
    if (merged.category !== 'all') qp.set('category', merged.category);
    if (merged.eligibility !== 'all') qp.set('eligibility', merged.eligibility);
    setSearchParams(qp, { replace: true });
    void loadSchemes(merged);
  };

  const handleReset = () => {
    setSearch('');
    setLevel('all');
    setCategory('all');
    setEligibility('all');
    setSearchParams({}, { replace: true });
    void loadSchemes({
      search: '',
      level: 'all',
      category: 'all',
      eligibility: 'all',
    });
  };

  const isFiltered =
    Boolean(search.trim()) ||
    level !== 'all' ||
    category !== 'all' ||
    eligibility !== 'all';

  const centralSchemes = useMemo(
    () => schemes.filter((s) => s.governmentLevel === 'central'),
    [schemes],
  );
  const apSchemes = useMemo(
    () => schemes.filter((s) => s.governmentLevel === 'andhra-pradesh'),
    [schemes],
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      {/* Header */}
      <div className="space-y-2 max-w-3xl">
        <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600">
          <Landmark className="h-4 w-4" />
          Official Central &amp; Andhra Pradesh Welfare Directory
        </p>
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
          Government Schemes
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          Browse verified Central Government and Andhra Pradesh Government
          welfare programmes with eligibility details, benefits, required
          documents, and direct links to official `.gov.in` and `.nic.in`
          portals.
        </p>
      </div>

      {/* Accuracy & Safety Disclaimer */}
      <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-950 flex items-start gap-3">
        <Info className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Important Notice:</strong> HelpBridge AI lists official
          government scheme information and source links for guidance only.
          Listing a scheme does <strong>not</strong> guarantee benefit approval.
          Eligibility, amounts, and deadlines are subject to official government
          notifications — always verify and apply exclusively through official{' '}
          <span className="font-mono">.gov.in</span> /{' '}
          <span className="font-mono">.nic.in</span> portals or your local
          Grama / Ward Sachivalayam. We do not collect unnecessary personal data
          here.
        </p>
      </div>

      {/* Real Database Counts */}
      {stats && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">
              Total Official Schemes
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {stats.total}
            </div>
          </div>
          <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-4">
            <div className="text-xs font-medium text-blue-800">
              Central Government
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-blue-700 tabular-nums">
              {stats.central}
            </div>
          </div>
          <div className="rounded-2xl border border-violet-200 bg-violet-50/40 p-4">
            <div className="text-xs font-medium text-violet-800">
              Andhra Pradesh Govt.
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-violet-700 tabular-nums">
              {stats.andhraPradesh}
            </div>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
            <div className="text-xs font-medium text-emerald-800">
              Directly Verified Portals
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
              {stats.verified}
            </div>
          </div>
        </div>
      )}

      {/* Search & Filters */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          syncUrlAndLoad({});
        }}
        className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              aria-label="Search government schemes by name or keyword"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search scheme name or benefit..."
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by government level"
            value={level}
            onChange={(e) => {
              const next = e.target.value;
              setLevel(next);
              syncUrlAndLoad({ level: next });
            }}
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
          >
            <option value="all">All Governments (Central &amp; AP)</option>
            <option value="central">Central Government Schemes</option>
            <option value="andhra-pradesh">
              Andhra Pradesh Government Schemes
            </option>
          </select>

          <select
            aria-label="Filter by assistance category"
            value={category}
            onChange={(e) => {
              const next = e.target.value;
              setCategory(next);
              syncUrlAndLoad({ category: next });
            }}
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
          >
            <option value="all">All Assistance Categories</option>
            {CATEGORY_SECTIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by eligibility group"
            value={eligibility}
            onChange={(e) => {
              const next = e.target.value;
              setEligibility(next);
              syncUrlAndLoad({ eligibility: next });
            }}
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
          >
            {ELIGIBILITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              className="min-h-[40px] rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              Search Schemes
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="min-h-[40px] rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
          <span className="text-xs text-slate-500">
            Showing {schemes.length} scheme{schemes.length === 1 ? '' : 's'}
          </span>
        </div>
      </form>

      {/* Quick Section Jump Navigation */}
      {!isFiltered && schemes.length > 0 && (
        <nav
          aria-label="Scheme Sections"
          className="flex flex-wrap gap-2"
        >
          <a
            href="#section-central"
            className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100"
          >
            1. Central Government ({centralSchemes.length})
          </a>
          <a
            href="#section-ap"
            className="rounded-lg border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-800 hover:bg-violet-100"
          >
            2. Andhra Pradesh ({apSchemes.length})
          </a>
          {CATEGORY_SECTIONS.map((sec, idx) => (
            <a
              key={sec.id}
              href={`#section-${sec.id}`}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
            >
              {idx + 3}. {sec.title.split(' and ')[0].replace(' Schemes', '')}
            </a>
          ))}
        </nav>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading official government schemes...
        </div>
      ) : schemes.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-2">
          <Landmark className="mx-auto h-8 w-8 text-slate-400" />
          <h2 className="font-display text-base font-semibold text-slate-900">
            No matching schemes found
          </h2>
          <p className="text-sm text-slate-600">
            Try broadening your search keyword or resetting the government level
            and eligibility filters.
          </p>
        </div>
      ) : isFiltered ? (
        <section className="space-y-4">
          <h2 className="font-display text-xl font-bold text-slate-900">
            Filtered Results ({schemes.length})
          </h2>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {schemes.map((scheme) => (
              <SchemeCard key={scheme.id} scheme={scheme} />
            ))}
          </div>
        </section>
      ) : (
        <div className="space-y-12">
          {/* Section 1: Central Government Schemes */}
          <section id="section-central" className="scroll-mt-24 space-y-4">
            <div className="border-b border-slate-200 pb-3">
              <h2 className="font-display text-2xl font-bold text-slate-900">
                1. Central Government Schemes ({centralSchemes.length})
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Nationwide schemes administered by ministries of the Government
                of India.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {centralSchemes.map((scheme) => (
                <SchemeCard key={`central-${scheme.id}`} scheme={scheme} />
              ))}
            </div>
          </section>

          {/* Section 2: Andhra Pradesh Government Schemes */}
          <section id="section-ap" className="scroll-mt-24 space-y-4">
            <div className="border-b border-slate-200 pb-3">
              <h2 className="font-display text-2xl font-bold text-slate-900">
                2. Andhra Pradesh Government Schemes ({apSchemes.length})
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                State-specific welfare schemes for residents of Andhra Pradesh.
                Schemes marked &ldquo;Confirm Latest Portal Update&rdquo; should
                also be verified at your local Grama / Ward Sachivalayam.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {apSchemes.map((scheme) => (
                <SchemeCard key={`ap-${scheme.id}`} scheme={scheme} />
              ))}
            </div>
          </section>

          {/* Sections 3–8: By Assistance Category */}
          {CATEGORY_SECTIONS.map((sec, idx) => {
            const Icon = sec.icon;
            const catItems = schemes.filter((s) => s.categorySlug === sec.id);
            return (
              <section
                key={sec.id}
                id={`section-${sec.id}`}
                className="scroll-mt-24 space-y-4"
              >
                <div className="border-b border-slate-200 pb-3 flex items-center gap-2.5">
                  <Icon className={`h-5 w-5 ${sec.color} shrink-0`} />
                  <div>
                    <h2 className="font-display text-xl font-bold text-slate-900">
                      {idx + 3}. {sec.title} ({catItems.length})
                    </h2>
                  </div>
                </div>
                {catItems.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No active schemes currently verified in this category.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                    {catItems.map((scheme) => (
                      <SchemeCard
                        key={`${sec.id}-${scheme.id}`}
                        scheme={scheme}
                      />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
