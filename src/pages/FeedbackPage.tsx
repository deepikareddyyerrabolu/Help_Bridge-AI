import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building2, Loader2, MessageSquare, ShieldCheck, Star } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { authFetch } from '../lib/firebase';
import type { FeedbackItem } from '../types';

interface VerifiedOrgOption {
  id: number;
  name: string;
  city: string;
  state: string;
  categorySlug: string;
}

interface OrganisationRatingRow extends VerifiedOrgOption {
  averageRating: number;
  reviewCount: number;
}

export const FeedbackPage: React.FC = () => {
  const { user } = useApp();
  const [searchParams] = useSearchParams();
  const initialOrgParam = searchParams.get('org') || '';
  const requestRefParam = searchParams.get('request') || '';

  const [name, setName] = useState(user?.fullName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [organisationId, setOrganisationId] = useState<string>(initialOrgParam);
  const [rating, setRating] = useState(5);
  const [category, setCategory] = useState(
    initialOrgParam ? 'NGO Referral & Support' : 'AI Assistant Experience',
  );
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [feedbackList, setFeedbackList] = useState<FeedbackItem[]>([]);
  const [verifiedOrgs, setVerifiedOrgs] = useState<VerifiedOrgOption[]>([]);
  const [orgRatings, setOrgRatings] = useState<OrganisationRatingRow[]>([]);

  useEffect(() => {
    if (user) {
      setName((prev) => prev || user.fullName);
      setEmail((prev) => prev || user.email);
    }
  }, [user]);

  const loadFeedback = async () => {
    try {
      const res = await authFetch('/api/feedback');
      const data = await res.json();
      setFeedbackList(data.publicFeedback ?? []);
      setVerifiedOrgs(data.verifiedOrganisations ?? []);
      setOrgRatings(data.organisationRatings ?? []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadFeedback();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      const res = await authFetch('/api/feedback', {
        method: 'POST',
        body: JSON.stringify({
          name,
          email,
          rating,
          category,
          comment,
          organisationId: organisationId ? Number(organisationId) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to submit feedback.');
      setComment('');
      setSuccess(
        organisationId
          ? 'Thank you! Your organisation rating and review have been saved.'
          : 'Thank you! Your platform feedback has been saved.',
      );
      await loadFeedback();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8 space-y-10">
      <div className="max-w-2xl space-y-2">
        <p className="text-sm font-semibold text-indigo-600">
          Community Feedback &amp; NGO Ratings
        </p>
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
          Rate Verified Organisations &amp; Share Feedback
        </h1>
        <p className="text-sm text-slate-600">
          Rate the verified NGOs that supported you or share how HelpBridge AI
          multilingual assistance worked for your request.
        </p>
      </div>

      {/* Verified Organisation Ratings Overview */}
      {orgRatings.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Verified Organisation Community Ratings
            </h2>
            <span className="text-xs text-slate-500">
              Click any NGO card to rate or review it
            </span>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {orgRatings.slice(0, 6).map((org) => (
              <button
                key={org.id}
                type="button"
                onClick={() => {
                  setOrganisationId(String(org.id));
                  setCategory('NGO Referral & Support');
                }}
                className={`text-left rounded-2xl border p-4 transition-colors cursor-pointer space-y-2 ${
                  organisationId === String(org.id)
                    ? 'border-indigo-500 bg-indigo-50/50'
                    : 'border-slate-200 bg-white hover:border-indigo-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-sm text-slate-900">
                    {org.name}
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-0.5 font-mono text-xs font-semibold text-amber-700 shrink-0 tabular-nums">
                    <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                    {org.reviewCount > 0 ? org.averageRating : 'New'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {org.city}
                  </span>
                  <span>
                    {org.reviewCount}{' '}
                    {org.reviewCount === 1 ? 'review' : 'reviews'}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-6 space-y-4 h-fit"
        >
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Submit Feedback or NGO Rating
          </h2>

          {requestRefParam && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-900">
              Rating experience for completed request{' '}
              <strong className="font-mono">{requestRefParam}</strong>.
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              {error}
            </div>
          )}
          {success && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
              {success}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Verified Organisation (Optional — leave blank for platform feedback)
            </label>
            <select
              value={organisationId}
              onChange={(e) => {
                setOrganisationId(e.target.value);
                if (e.target.value) setCategory('NGO Referral & Support');
              }}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
            >
              <option value="">General HelpBridge AI Platform</option>
              {verifiedOrgs.map((org) => (
                <option key={org.id} value={String(org.id)}>
                  {org.name} ({org.city})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Your Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Email Address *
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Topic
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
            >
              <option>AI Assistant Experience</option>
              <option>Multilingual Accuracy</option>
              <option>NGO Referral &amp; Support</option>
              <option>Nearby Map Finder</option>
              <option>General Experience</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Rating
            </label>
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
                  aria-label={`Rate ${star} stars`}
                >
                  <Star
                    className={`h-6 w-6 ${
                      star <= rating
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-slate-300'
                    }`}
                  />
                </button>
              ))}
              <span className="ml-2 font-mono text-xs text-slate-600 tabular-nums">
                {rating}/5
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Comments *
            </label>
            <textarea
              required
              rows={4}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Tell us about your support experience or what we can improve..."
              className="w-full rounded-xl border border-slate-200 p-3 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="min-h-[44px] w-full rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 py-3 text-sm font-semibold text-white hover:from-blue-700 hover:to-violet-700 disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Submit Rating &amp; Feedback
          </button>
        </form>

        <div className="lg:col-span-7 space-y-4">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Recent Community Submissions ({feedbackList.length})
          </h2>

          {feedbackList.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-2">
              <MessageSquare className="mx-auto h-8 w-8 text-indigo-500" />
              <p className="text-sm text-slate-600">
                No feedback entries yet. Be the first to share your experience.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {feedbackList.map((f) => (
                <div
                  key={f.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <strong className="text-slate-900">{f.name}</strong> ·{' '}
                      {f.category}
                      {f.organisationName && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                          <Building2 className="h-3 w-3" />
                          {f.organisationName}
                        </span>
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono font-semibold text-amber-600 tabular-nums">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                      {f.rating}/5
                    </span>
                  </div>
                  <p className="text-sm text-slate-700">{f.comment}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
