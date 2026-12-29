import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { HeartHandshake, Loader2, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { authFetch } from '../lib/firebase';
import type { VolunteerItem } from '../types';

export const VolunteerConnectPage: React.FC = () => {
  const { user, categories } = useApp();
  const [volunteer, setVolunteer] = useState<VolunteerItem | null>(null);
  const [loading, setLoading] = useState(true);

  const [skills, setSkills] = useState('');
  const [availability, setAvailability] = useState('Weekends');
  const [city, setCity] = useState('');
  const [state, setState] = useState('Andhra Pradesh');
  const [preferredCategory, setPreferredCategory] = useState('food-assistance');
  const [bio, setBio] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    if (user.location && !city) {
      setCity(user.location.split(',')[0].trim());
    }
    authFetch('/api/volunteers/me')
      .then((r) => (r.ok ? r.json() : { volunteer: null }))
      .then((data) => {
        const v: VolunteerItem | null = data.volunteer ?? null;
        setVolunteer(v);
        if (v) {
          setSkills(v.skills.join(', '));
          setAvailability(v.availability);
          setCity(v.city);
          setState(v.state);
          setPreferredCategory(v.preferredCategory);
          setBio(v.bio ?? '');
        }
      })
      .finally(() => setLoading(false));
  }, [user, city]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      const res = await authFetch('/api/volunteers/register', {
        method: 'POST',
        body: JSON.stringify({
          skills,
          availability,
          city: city.trim(),
          state: state.trim(),
          preferredCategory,
          bio: bio.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to save volunteer profile.');
        return;
      }
      setVolunteer(data.volunteer);
      setSuccess(
        data.updated
          ? 'Your volunteer profile has been updated.'
          : 'Thank you for registering! An administrator will verify your volunteer profile.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
          <HeartHandshake className="h-3.5 w-3.5" />
          Volunteer Connect
        </div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
          Support Your Community Safely
        </h1>
        <p className="text-sm text-slate-600">
          Volunteer details are never publicly exposed—only authorised
          administrators review and assign activities after verification.
        </p>
      </div>

      {!user ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3">
          <p className="text-sm text-slate-700">
            Please sign in to register as a verified community volunteer.
          </p>
          <Link
            to="/login"
            className="inline-flex rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Sign In to Volunteer
          </Link>
        </div>
      ) : loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading your volunteer profile...
        </div>
      ) : (
        <>
          {volunteer && (
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-6 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-indigo-600" />
                  Volunteer Activity Status
                </h2>
                <span className="rounded-md border border-indigo-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                  {volunteer.status}
                </span>
              </div>
              <p className="text-sm text-slate-700">
                Activities completed:{' '}
                <strong className="font-mono">{volunteer.activitiesCompleted}</strong>
              </p>
              <p className="text-sm text-slate-700">
                Assigned activity:{' '}
                <strong>
                  {volunteer.assignedActivity || 'None assigned yet'}
                </strong>
              </p>
            </div>
          )}

          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-bold text-slate-900">
              {volunteer ? 'Update Volunteer Profile' : 'Register as a Volunteer'}
            </h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="vol-skills"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Skills (comma-separated)
                </label>
                <input
                  id="vol-skills"
                  type="text"
                  required
                  value={skills}
                  onChange={(e) => setSkills(e.target.value)}
                  placeholder="e.g., Telugu translation, food distribution, tutoring"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="vol-availability"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Availability
                </label>
                <select
                  id="vol-availability"
                  value={availability}
                  onChange={(e) => setAvailability(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900"
                >
                  <option value="Weekends">Weekends</option>
                  <option value="Weekdays (Morning)">Weekdays (Morning)</option>
                  <option value="Weekdays (Evening)">Weekdays (Evening)</option>
                  <option value="Flexible / Emergency">Flexible / Emergency</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="vol-city"
                  className="block text-xs font-semibold text-slate-700"
                >
                  City / District
                </label>
                <input
                  id="vol-city"
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="vol-state"
                  className="block text-xs font-semibold text-slate-700"
                >
                  State
                </label>
                <input
                  id="vol-state"
                  type="text"
                  required
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="vol-category"
                className="block text-xs font-semibold text-slate-700"
              >
                Preferred Assistance Category
              </label>
              <select
                id="vol-category"
                value={preferredCategory}
                onChange={(e) => setPreferredCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900"
              >
                {categories.length > 0 ? (
                  categories.map((cat) => (
                    <option key={cat.slug} value={cat.slug}>
                      {cat.name}
                    </option>
                  ))
                ) : (
                  <option value="food-assistance">Food Assistance</option>
                )}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="vol-bio"
                className="block text-xs font-semibold text-slate-700"
              >
                Brief Experience Note (optional)
              </label>
              <textarea
                id="vol-bio"
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Share how you would like to help..."
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
                {error}
              </div>
            )}
            {success && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
                {success}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:from-blue-700 hover:to-violet-700 disabled:opacity-60 cursor-pointer"
            >
              {submitting
                ? 'Saving...'
                : volunteer
                  ? 'Update Profile'
                  : 'Submit Volunteer Registration'}
            </button>
          </form>
        </>
      )}
    </div>
  );
};
