import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ExternalLink,
  Loader2,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  Star,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { authFetch } from '../lib/firebase';
import type { Organisation, RecommendationMatch } from '../types';

interface SavedRecommendation {
  id: number;
  requestId: number | null;
  matchScore: number;
  reason: string;
  eligibilityMatch: string;
  organisation: Organisation;
}

export const RecommendationsPage: React.FC = () => {
  const { user, categories, languages, selectedLanguage } = useApp();

  const [categorySlug, setCategorySlug] = useState('medical-assistance');
  const [location, setLocation] = useState(user?.location || '');
  const [urgency, setUrgency] = useState('medium');
  const [languageCode, setLanguageCode] = useState(selectedLanguage);

  const [matches, setMatches] = useState<RecommendationMatch[]>([]);
  const [savedRecs, setSavedRecs] = useState<SavedRecommendation[]>([]);
  const [loading, setLoading] = useState(false);

  const runMatcher = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setLoading(true);
    try {
      const res = await authFetch('/api/recommendations/match', {
        method: 'POST',
        body: JSON.stringify({
          categorySlug,
          location,
          urgency,
          languageCode,
        }),
      });
      const data = await res.json();
      setMatches(data.recommendations ?? []);
    } catch (err) {
      console.error('Matcher failed:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runMatcher();
    if (user) {
      authFetch('/api/recommendations')
        .then((r) => (r.ok ? r.json() : { recommendations: [] }))
        .then((data) => setSavedRecs(data.recommendations ?? []))
        .catch(() => setSavedRecs([]));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-10">
      <div className="max-w-2xl space-y-2">
        <p className="text-sm font-semibold text-indigo-600">
          Smart Verified Recommendations
        </p>
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
          Matched Verified Support Organisations
        </h1>
        <p className="text-sm text-slate-600">
          Only administrator-verified and approved NGOs are recommended, ranked
          by category fit, location proximity, urgency readiness, language
          coverage, and community ratings.
        </p>
      </div>

      {/* Matcher Form */}
      <form
        onSubmit={(e) => void runMatcher(e)}
        className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-5"
      >
        <select
          aria-label="Assistance category"
          value={categorySlug}
          onChange={(e) => setCategorySlug(e.target.value)}
          className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
        >
          <option value="all">Any Category</option>
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>

        <input
          type="text"
          aria-label="City or state"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder="City or State (e.g., Delhi, Hyderabad)"
          className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
        />

        <select
          aria-label="Urgency level"
          value={urgency}
          onChange={(e) => setUrgency(e.target.value)}
          className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
        >
          <option value="low">Low Urgency</option>
          <option value="medium">Medium Urgency</option>
          <option value="high">High Urgency</option>
          <option value="critical">Critical / 24x7</option>
        </select>

        <select
          aria-label="Preferred language"
          value={languageCode}
          onChange={(e) => setLanguageCode(e.target.value)}
          className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
        >
          {languages.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}
            </option>
          ))}
        </select>

        <button
          type="submit"
          disabled={loading}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:from-blue-700 hover:to-violet-700 cursor-pointer"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          Find Matches
        </button>
      </form>

      {/* Computed Matches */}
      <div className="space-y-4">
        <h2 className="font-display text-xl font-bold text-slate-900">
          Verified Matches ({matches.length})
        </h2>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {matches.map((m) => (
            <div
              key={m.organisation.id}
              className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-900">
                    {m.organisation.name}
                  </h3>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Verified NGO / Service
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-600 inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {m.organisation.city}, {m.organisation.state}
                    </span>
                    {typeof m.organisation.averageRating === 'number' &&
                      m.organisation.averageRating > 0 && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="inline-flex items-center gap-1 font-mono font-semibold text-amber-700">
                            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                            {m.organisation.averageRating} (
                            {m.organisation.reviewCount ?? 0})
                          </span>
                        </>
                      )}
                  </div>
                </div>
                <div className="font-mono text-sm font-bold text-indigo-700 tabular-nums shrink-0">
                  {m.matchScore}% match
                </div>
              </div>

              <div className="rounded-xl bg-indigo-50/60 border border-indigo-100 p-3 text-xs text-indigo-950">
                <span className="font-semibold">Why recommended: </span>
                {m.reason}
              </div>

              <p className="text-sm text-slate-600">
                {m.organisation.description}
              </p>

              <div className="text-xs text-slate-600">
                <span className="font-semibold text-slate-800">
                  Eligibility:{' '}
                </span>
                {m.eligibilityMatch}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                  <Phone className="h-3.5 w-3.5 text-indigo-600" />
                  {m.organisation.phone}
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    to={`/feedback?org=${m.organisation.id}`}
                    className="font-semibold text-amber-700 hover:underline"
                  >
                    Rate NGO
                  </Link>
                  <Link
                    to="/nearby-help"
                    className="font-semibold text-indigo-600 hover:underline"
                  >
                    View on Map
                  </Link>
                  {m.organisation.website && (
                    <a
                      href={m.organisation.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:underline"
                    >
                      Website
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Saved Request Recommendations for Signed-in User */}
      {user && savedRecs.length > 0 && (
        <div className="space-y-4 border-t border-slate-200 pt-8">
          <h2 className="font-display text-xl font-bold text-slate-900">
            Saved Recommendations from Your Submitted Requests
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {savedRecs.map((rec) => (
              <div
                key={rec.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between font-semibold text-slate-900 text-sm">
                  <span>{rec.organisation.name}</span>
                  <span className="font-mono text-indigo-700 tabular-nums">
                    {rec.matchScore}%
                  </span>
                </div>
                <div className="flex items-center gap-2 text-slate-600">
                  <span className="text-emerald-700 font-semibold">
                    Verified NGO
                  </span>
                  <span>·</span>
                  <span>{rec.organisation.city}</span>
                  {typeof rec.organisation.averageRating === 'number' &&
                    rec.organisation.averageRating > 0 && (
                      <>
                        <span>·</span>
                        <span className="inline-flex items-center gap-0.5 text-amber-700 font-mono">
                          <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                          {rec.organisation.averageRating}
                        </span>
                      </>
                    )}
                </div>
                <p className="text-slate-500">{rec.reason}</p>
                <div className="flex items-center justify-between pt-1">
                  <span className="font-semibold text-slate-800">
                    {rec.organisation.phone}
                  </span>
                  <Link
                    to={`/feedback?org=${rec.organisation.id}`}
                    className="font-semibold text-indigo-600 hover:underline"
                  >
                    Rate →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
