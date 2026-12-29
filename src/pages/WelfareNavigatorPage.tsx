import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Landmark,
  Loader2,
  MapPin,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { authFetch } from '../lib/firebase';
import type { GovernmentScheme, Organisation, SavedSchemeItem } from '../types';

interface NavigatorResult {
  query: string;
  detectedLocation: string | null;
  detectedCategories: string[];
  guidanceSummary: string;
  disclaimer: string;
  schemes: Array<{
    scheme: GovernmentScheme;
    matchScore: number;
    reason: string;
  }>;
  organisations: Array<{
    organisation: Organisation;
    matchScore: number;
    reason: string;
  }>;
  combinedDocuments: string[];
  aiPowered: boolean;
}

const EXAMPLE_QUERIES = [
  'I live in Kadapa and need education assistance for my daughter.',
  'Need medical hospital support for a low-income family in Andhra Pradesh.',
  'I am a youth in Vijayawada looking for skill training or job loans.',
  'నాకు ఇల్లు లేదా ఆర్థిక సహాయం కోసం ప్రభుత్వ పథకాలు కావాలి.',
];

export const WelfareNavigatorPage: React.FC = () => {
  const { user, selectedLanguage } = useApp();
  const [query, setQuery] = useState('');
  const [location, setLocation] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<NavigatorResult | null>(null);

  const [savedItems, setSavedItems] = useState<SavedSchemeItem[]>([]);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  useEffect(() => {
    if (user?.location && !location) {
      setLocation(user.location);
    }
  }, [user?.location, location]);

  const loadSaved = useCallback(async () => {
    if (!user) {
      setSavedItems([]);
      return;
    }
    try {
      const res = await authFetch('/api/saved-schemes');
      if (res.ok) {
        const data = await res.json();
        setSavedItems(data.savedSchemes ?? []);
      }
    } catch {
      // Keep quiet on initial load failure
    }
  }, [user]);

  useEffect(() => {
    void loadSaved();
  }, [loadSaved]);

  const savedSchemeIds = new Set(savedItems.map((i) => i.scheme.id));

  const runSearch = async (textOverride?: string) => {
    const finalQuery = (textOverride ?? query).trim();
    if (finalQuery.length < 3) {
      setError('Please enter your assistance requirement (at least 3 characters).');
      return;
    }
    if (textOverride) setQuery(textOverride);
    setLoading(true);
    setError(null);
    setSaveNotice(null);
    try {
      const res = await authFetch('/api/welfare-navigator', {
        method: 'POST',
        body: JSON.stringify({
          query: finalQuery,
          location: location.trim() || undefined,
          language: selectedLanguage,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to run Smart Welfare Navigator.');
        return;
      }
      setResult(data);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const toggleSaveScheme = async (schemeId: number) => {
    if (!user) {
      setSaveNotice('Please sign in to save schemes to your account.');
      return;
    }
    setSavingId(schemeId);
    setSaveNotice(null);
    try {
      if (savedSchemeIds.has(schemeId)) {
        const res = await authFetch(`/api/saved-schemes/${schemeId}`, {
          method: 'DELETE',
        });
        if (res.ok) {
          setSavedItems((prev) => prev.filter((i) => i.scheme.id !== schemeId));
          setSaveNotice('Removed from your saved schemes.');
        }
      } else {
        const res = await authFetch('/api/saved-schemes', {
          method: 'POST',
          body: JSON.stringify({ schemeId }),
        });
        if (res.ok) {
          await loadSaved();
          setSaveNotice('Scheme saved to your HelpBridge account.');
        }
      }
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-10">
      <div className="space-y-3 max-w-3xl">
        <div className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
          <Sparkles className="h-3.5 w-3.5" />
          AI Smart Welfare Navigator
        </div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          Discover Official Schemes &amp; Verified Support
        </h1>
        <p className="text-base text-slate-600 leading-relaxed">
          Describe your situation in English or Telugu. We match verified
          Central &amp; Andhra Pradesh government schemes and approved local
          organisations directly from our database.
        </p>
      </div>

      <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 flex items-start gap-3 text-sm text-amber-950">
        <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
        <p>
          <strong>Preliminary Guidance Only:</strong> Matches are based on
          published official criteria. HelpBridge AI never guarantees scheme
          approval or benefit amounts—final eligibility is determined strictly
          by the respective government department.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch();
        }}
        className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-sm"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
          <div className="md:col-span-8 space-y-1.5">
            <label
              htmlFor="navigator-query"
              className="block text-sm font-semibold text-slate-800"
            >
              What help or welfare scheme are you looking for?
            </label>
            <textarea
              id="navigator-query"
              rows={3}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='Example: "I live in Kadapa and need education assistance"'
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
          <div className="md:col-span-4 space-y-1.5">
            <label
              htmlFor="navigator-location"
              className="block text-sm font-semibold text-slate-800"
            >
              City / District / State (optional)
            </label>
            <div className="relative">
              <MapPin className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                id="navigator-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g., Kadapa, Andhra Pradesh"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 pl-9 pr-4 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="mt-3 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-5 py-3 text-sm font-semibold text-white hover:from-blue-700 hover:to-violet-700 disabled:opacity-60 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Finding Schemes...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Navigate Welfare Options
                </>
              )}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs font-medium text-slate-500">Try:</span>
          {EXAMPLE_QUERIES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => void runSearch(ex)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 transition-colors cursor-pointer text-left"
            >
              {ex}
            </button>
          ))}
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {error}
          </div>
        )}
        {saveNotice && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm text-indigo-800">
            {saveNotice}
          </div>
        )}
      </form>

      {result && (
        <div className="space-y-8">
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
                <Landmark className="h-5 w-5 text-indigo-600" />
                Preliminary Welfare Guidance
              </h2>
              {result.detectedLocation && (
                <span className="rounded-md border border-indigo-200 bg-white px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                  Location: {result.detectedLocation}
                </span>
              )}
            </div>
            <p className="text-sm leading-relaxed text-slate-800">
              {result.guidanceSummary}
            </p>
            <p className="text-xs text-slate-500">{result.disclaimer}</p>
          </div>

          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-bold text-slate-900">
                Matched Official Government Schemes ({result.schemes.length})
              </h2>
              <Link
                to="/government-schemes"
                className="text-sm font-semibold text-indigo-600 hover:underline"
              >
                Browse All Official Schemes
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {result.schemes.map(({ scheme, matchScore, reason }) => {
                const isSaved = savedSchemeIds.has(scheme.id);
                return (
                  <article
                    key={scheme.id}
                    className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3 flex flex-col justify-between"
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 font-semibold text-blue-800">
                          {scheme.governmentLevel === 'andhra-pradesh'
                            ? 'Andhra Pradesh Govt.'
                            : 'Central Government'}
                        </span>
                        <span className="font-mono font-semibold text-indigo-700 tabular-nums">
                          {matchScore}% match
                        </span>
                      </div>
                      <div>
                        <h3 className="font-display text-lg font-semibold text-slate-900">
                          {scheme.name}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {scheme.department}
                        </p>
                      </div>
                      <p className="text-xs font-medium text-indigo-700 bg-indigo-50/70 rounded-lg px-3 py-1.5">
                        Why matched: {reason}
                      </p>
                      <p className="text-sm text-slate-700">
                        <strong className="text-slate-900">Eligibility:</strong>{' '}
                        {scheme.eligibilityCriteria}
                      </p>
                      <p className="text-sm text-slate-700">
                        <strong className="text-slate-900">Benefits:</strong>{' '}
                        {scheme.benefits}
                      </p>
                      <div className="text-xs text-slate-600">
                        <strong className="text-slate-800">
                          Required Documents:
                        </strong>{' '}
                        {scheme.requiredDocuments.join(', ')}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                      <a
                        href={scheme.officialUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        Official Website
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                      <button
                        type="button"
                        disabled={savingId === scheme.id}
                        onClick={() => void toggleSaveScheme(scheme.id)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer ${
                          isSaved
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {isSaved ? (
                          <>
                            <BookmarkCheck className="h-3.5 w-3.5" />
                            Saved
                          </>
                        ) : (
                          <>
                            <Bookmark className="h-3.5 w-3.5" />
                            Save Scheme
                          </>
                        )}
                      </button>
                      <Link
                        to={`/document-checklist?scheme=${encodeURIComponent(scheme.slug)}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        <ClipboardCheck className="h-3.5 w-3.5" />
                        Document Checklist
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {result.combinedDocuments.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Common Documents You May Need
                </h2>
                <Link
                  to="/document-checklist"
                  className="text-xs font-semibold text-indigo-600 hover:underline"
                >
                  Open Interactive Checklist
                </Link>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3 text-sm text-slate-700">
                {result.combinedDocuments.map((doc) => (
                  <div key={doc} className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{doc}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-4">
            <h2 className="font-display text-2xl font-bold text-slate-900">
              Nearby Verified Organisations
            </h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {result.organisations.map(({ organisation: org, reason }) => (
                <div
                  key={org.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-semibold text-slate-900">{org.name}</h3>
                    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                      <ShieldCheck className="h-3 w-3" />
                      Verified
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    {org.city}, {org.state} · {org.phone}
                  </p>
                  <p className="text-xs font-medium text-indigo-700">{reason}</p>
                  <div className="flex flex-wrap gap-3 pt-1 text-xs font-semibold">
                    <Link to="/appointments" className="text-indigo-600 hover:underline">
                      Request Appointment
                    </Link>
                    <Link to="/nearby-help" className="text-slate-600 hover:underline">
                      View on Map
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {user && (
        <section className="space-y-4 pt-4 border-t border-slate-200">
          <h2 className="font-display text-xl font-bold text-slate-900">
            Your Saved Schemes ({savedItems.length})
          </h2>
          {savedItems.length === 0 ? (
            <p className="text-sm text-slate-500">
              No saved schemes yet. Search above and click &ldquo;Save Scheme&rdquo;
              to bookmark programmes for later.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {savedItems.map((item) => (
                <div
                  key={item.savedId}
                  className="rounded-xl border border-slate-200 bg-white p-4 flex items-start justify-between gap-4"
                >
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-slate-900">
                      {item.scheme.name}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {item.scheme.department}
                    </p>
                    <div className="flex flex-wrap gap-3 pt-1 text-xs font-semibold">
                      <a
                        href={item.scheme.officialUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-indigo-600 hover:underline"
                      >
                        Official Portal
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      <Link
                        to={`/document-checklist?scheme=${encodeURIComponent(item.scheme.slug)}`}
                        className="text-slate-700 hover:underline"
                      >
                        Documents
                      </Link>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${item.scheme.name}`}
                    onClick={() => void toggleSaveScheme(item.scheme.id)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
