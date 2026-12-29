import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Loader2, Shield } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { authFetch } from '../lib/firebase';
import type { ComplaintItem } from '../types';

const COMPLAINT_TYPES = [
  { value: 'delayed_assistance', label: 'Delayed Assistance' },
  { value: 'referral_problem', label: 'Referral Problem' },
  { value: 'incorrect_org_info', label: 'Incorrect Organisation Information' },
  { value: 'service_quality', label: 'Service Quality Issue' },
  { value: 'other', label: 'Other Platform Issue' },
] as const;

function statusBadge(status: string): string {
  switch (status) {
    case 'Resolved':
    case 'Closed':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    case 'Under Review':
      return 'border-sky-200 bg-sky-50 text-sky-700';
    default:
      return 'border-amber-200 bg-amber-50 text-amber-800';
  }
}

export const ComplaintsPage: React.FC = () => {
  const { user } = useApp();
  const [items, setItems] = useState<ComplaintItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [complaintType, setComplaintType] = useState('delayed_assistance');
  const [subject, setSubject] = useState('');
  const [requestReferenceCode, setRequestReferenceCode] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadComplaints = useCallback(async () => {
    if (!user) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await authFetch('/api/complaints');
      if (res.ok) {
        const data = await res.json();
        setItems(data.complaints ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadComplaints();
  }, [loadComplaints]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      const res = await authFetch('/api/complaints', {
        method: 'POST',
        body: JSON.stringify({
          complaintType,
          subject: subject.trim(),
          requestReferenceCode: requestReferenceCode.trim() || undefined,
          description: description.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to submit complaint.');
        return;
      }
      setSuccess(
        `Complaint registered with ID ${data.complaint.referenceCode}. Our administrators will review it confidentially.`,
      );
      setSubject('');
      setRequestReferenceCode('');
      setDescription('');
      await loadComplaints();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
          <AlertCircle className="h-3.5 w-3.5" />
          Complaints &amp; Grievances
        </div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
          Report an Issue or Delayed Assistance
        </h1>
        <p className="text-sm text-slate-600">
          Your complaints are private and only visible to you and authorised
          HelpBridge AI administrators.
        </p>
      </div>

      {!user ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3">
          <Shield className="mx-auto h-8 w-8 text-indigo-600" />
          <p className="text-sm text-slate-700">
            Please sign in so we can protect your identity and track your
            grievance privately.
          </p>
          <Link
            to="/login"
            className="inline-flex rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Sign In
          </Link>
        </div>
      ) : (
        <>
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-bold text-slate-900">
              Submit a Complaint
            </h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="cmp-type"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Issue Category
                </label>
                <select
                  id="cmp-type"
                  value={complaintType}
                  onChange={(e) => setComplaintType(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900"
                >
                  {COMPLAINT_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="cmp-ref"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Related Request ID (optional)
                </label>
                <input
                  id="cmp-ref"
                  type="text"
                  value={requestReferenceCode}
                  onChange={(e) => setRequestReferenceCode(e.target.value)}
                  placeholder="e.g., HB-2026-5187"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="cmp-subject"
                className="block text-xs font-semibold text-slate-700"
              >
                Subject
              </label>
              <input
                id="cmp-subject"
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Brief summary of the issue"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="cmp-desc"
                className="block text-xs font-semibold text-slate-700"
              >
                Detailed Description
              </label>
              <textarea
                id="cmp-desc"
                rows={4}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what happened so our team can investigate and respond..."
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900"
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
              className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Submitting...' : 'Submit Complaint'}
            </button>
          </form>

          <section className="space-y-4">
            <h2 className="font-display text-xl font-bold text-slate-900">
              Your Submitted Complaints ({items.length})
            </h2>
            {loading ? (
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading complaints...
              </div>
            ) : items.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                You have not submitted any complaints.
              </div>
            ) : (
              <div className="space-y-3">
                {items.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-500">
                          {c.referenceCode}
                        </span>
                        <span className="text-xs text-slate-400">·</span>
                        <span className="text-xs font-medium text-slate-600 capitalize">
                          {c.complaintType.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${statusBadge(c.status)}`}
                      >
                        {c.status}
                      </span>
                    </div>
                    <h3 className="font-semibold text-slate-900">{c.subject}</h3>
                    <p className="text-sm text-slate-700">{c.description}</p>
                    {c.adminResponse && (
                      <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 text-xs text-indigo-950">
                        <strong>Admin Response:</strong> {c.adminResponse}
                      </div>
                    )}
                    {c.resolutionDetails && (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-emerald-950">
                        <strong>Resolution:</strong> {c.resolutionDetails}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
