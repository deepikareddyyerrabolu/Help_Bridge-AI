import React, { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPlus,
  History,
  Loader2,
  Phone,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { authFetch } from '../lib/firebase';
import type { AssistanceRequest } from '../types';

const POSITIVE_STAGES = [
  'Pending',
  'Under Review',
  'Approved',
  'Referred',
  'In Progress',
  'Completed',
] as const;

const FILTER_TABS = [
  'all',
  'Pending',
  'Under Review',
  'Approved',
  'Referred',
  'In Progress',
  'Completed',
  'Rejected',
] as const;

function normalizeTrackingStatus(status: string): string {
  const trimmed = String(status || '').trim();
  if (trimmed === 'Submitted' || !trimmed) return 'Pending';
  return trimmed;
}

function getStatusBadgeClasses(status: string): string {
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

export const TrackingPage: React.FC = () => {
  const { user, authLoading, refreshNotifications } = useApp();
  const [searchParams] = useSearchParams();
  const newlyCreatedRef = searchParams.get('new');

  const [requests, setRequests] = useState<AssistanceRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('all');

  const loadRequests = useCallback(
    async (silent = false) => {
      if (!user) return;
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const res = await authFetch('/api/requests');
        const data = res.ok ? await res.json() : { requests: [] };
        setRequests(data.requests ?? []);
        setLastUpdated(
          new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
        );
        void refreshNotifications();
      } catch (err) {
        console.error('Load tracking error:', err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user, refreshNotifications],
  );

  useEffect(() => {
    void loadRequests(false);
    const intervalId = window.setInterval(() => {
      void loadRequests(true);
    }, 10000);
    return () => window.clearInterval(intervalId);
  }, [loadRequests]);

  if (authLoading) {
    return (
      <div className="flex items-center justify-center py-24 text-sm text-slate-500 gap-2">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading request tracking...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login?next=/tracking" replace />;
  }

  const filtered =
    statusFilter === 'all'
      ? requests
      : requests.filter(
          (r) => normalizeTrackingStatus(r.status) === statusFilter,
        );

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1.5">
          <p className="text-sm font-semibold text-indigo-600">
            Live Request Tracking
          </p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
            Track Assistance Requests &amp; Referrals
          </h1>
          <p className="text-sm text-slate-600">
            Monitor live progress across Pending, Under Review, Approved,
            Referred, In Progress, Completed, and Rejected stages.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadRequests(true)}
            disabled={refreshing}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh{lastUpdated ? ` (${lastUpdated})` : ''}
          </button>
          <Link
            to="/assessment"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2.5 text-xs font-semibold text-white hover:from-blue-700 hover:to-violet-700 whitespace-nowrap"
          >
            <ClipboardPlus className="h-4 w-4" />
            New Assistance Request
          </Link>
        </div>
      </div>

      {newlyCreatedRef && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
          <span>
            Request <strong className="font-mono">{newlyCreatedRef}</strong> has
            been submitted with status <strong>Pending</strong> and matched with
            verified partner organisations. It will remain Pending until an
            authorized admin reviews it.
          </span>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1 w-full sm:w-fit">
        {FILTER_TABS.map((st) => {
          const tabCount =
            st === 'all'
              ? requests.length
              : requests.filter((r) => normalizeTrackingStatus(r.status) === st).length;
          return (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st === 'all' ? `All (${tabCount})` : `${st} (${tabCount})`}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500 py-10">
          <Loader2 className="h-4 w-4 animate-spin" />
          Fetching your requests...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-3">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            No requests in this view
          </h2>
          <p className="text-sm text-slate-600">
            Start a new assessment or talk to the AI Assistant to create a
            trackable assistance case.
          </p>
          <Link
            to="/assessment"
            className="inline-flex min-h-[44px] items-center rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white"
          >
            Start Need Assessment
          </Link>
        </div>
      ) : (
        <div className="space-y-5">
          {filtered.map((req) => {
            const displayStatus = normalizeTrackingStatus(req.status);
            const isRejected = displayStatus === 'Rejected';
            const currentIdx = isRejected
              ? -1
              : Math.max(
                  0,
                  POSITIVE_STAGES.indexOf(
                    displayStatus as (typeof POSITIVE_STAGES)[number],
                  ),
                );
            const structured = (req.structuredData ?? {}) as {
              applicantDetails?: {
                fullName?: string;
                mobileNumber?: string;
                email?: string;
                city?: string;
                state?: string;
              };
              assistanceDetails?: {
                peopleCount?: number;
                additionalInfo?: string | null;
              };
              adminReviewNote?: string | null;
              adminReviewedBy?: string | null;
              adminReviewedAt?: string | null;
            };
            const peopleCount = structured.assistanceDetails?.peopleCount;
            const additionalInfo = structured.assistanceDetails?.additionalInfo;
            const adminNote = structured.adminReviewNote;
            const isEmergency =
              req.urgency === 'critical' ||
              req.categorySlug === 'emergency-assistance';

            return (
              <div
                key={req.id}
                className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5"
              >
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-indigo-700 tabular-nums">
                        {req.referenceCode}
                      </span>
                      <span>·</span>
                      <span className="capitalize">
                        {req.categorySlug.replace(/-/g, ' ')}
                      </span>
                      <span>·</span>
                      <span className="capitalize font-medium text-slate-700">
                        Urgency: {req.urgency}
                      </span>
                      {peopleCount && (
                        <>
                          <span>·</span>
                          <span className="font-medium text-slate-700">
                            People: {peopleCount}
                          </span>
                        </>
                      )}
                      <span>·</span>
                      <span className="font-mono tabular-nums">
                        {new Date(req.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <h2 className="font-display text-lg font-semibold text-slate-900 mt-1">
                      {req.title}
                    </h2>
                  </div>

                  <div
                    className={`text-xs font-semibold shrink-0 rounded-lg px-2.5 py-1 ${getStatusBadgeClasses(
                      displayStatus,
                    )}`}
                  >
                    Status: {displayStatus}
                  </div>
                </div>

                {isRejected ? (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 flex items-start gap-2.5">
                    <XCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="font-semibold">
                        Request Not Approved / Rejected
                      </div>
                      <p>
                        {adminNote
                          ? adminNote
                          : 'This request could not be processed further. Please contact coordination support or submit an updated assessment.'}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                    {POSITIVE_STAGES.map((stage, idx) => {
                      const reached = idx <= currentIdx;
                      return (
                        <div key={stage} className="space-y-1.5">
                          <div
                            className={`h-1.5 w-full rounded-full ${
                              reached
                                ? 'bg-gradient-to-r from-blue-600 to-violet-600'
                                : 'bg-slate-200'
                            }`}
                          />
                          <div
                            className={`text-[11px] font-medium ${
                              reached ? 'text-slate-900' : 'text-slate-400'
                            }`}
                          >
                            {stage}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {!isRejected && adminNote && (
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs text-indigo-950">
                    <span className="font-semibold">Coordinator Note: </span>
                    {adminNote}
                  </div>
                )}

                {isEmergency && displayStatus !== 'Completed' && !isRejected && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950 flex items-start gap-2.5">
                    <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>
                      <strong>Urgent Safety Guidance:</strong> If anyone is in
                      immediate danger, contact emergency services right away:
                      National Emergency <strong>112</strong> · Ambulance{' '}
                      <strong>108</strong> · Women Helpline{' '}
                      <strong>7827170170</strong>.
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs text-slate-600 border-t border-slate-100 pt-4">
                  <div className="space-y-1">
                    <div className="font-semibold text-slate-800">
                      Structured Summary
                    </div>
                    <p>{req.description}</p>
                    {req.location && (
                      <div className="text-slate-500">
                        Location: {req.location}
                      </div>
                    )}
                    {additionalInfo && (
                      <div className="text-slate-500">
                        Additional Notes: {additionalInfo}
                      </div>
                    )}
                  </div>
                  <div className="space-y-1">
                    <div className="font-semibold text-slate-800">
                      Original User Message ({req.originalLanguage})
                    </div>
                    <p className="italic text-slate-600">
                      “{req.originalMessage}”
                    </p>
                    {structured.applicantDetails?.fullName && (
                      <div className="text-slate-500">
                        Contact: {structured.applicantDetails.fullName}
                        {req.contactPhone ? ` · ${req.contactPhone}` : ''}
                      </div>
                    )}
                  </div>
                </div>

                {/* Organisation Referrals */}
                <div className="border-t border-slate-100 pt-4 space-y-3">
                  <div className="text-xs font-semibold text-slate-800">
                    Verified Organisation Referrals
                  </div>
                  {req.referrals && req.referrals.length > 0 ? (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {req.referrals.map((ref) => {
                        const refBadge =
                          ref.status === 'Completed'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : ref.status === 'Completion Submitted'
                              ? 'bg-teal-50 text-teal-800 border-teal-200'
                              : ref.status === 'Accepted'
                                ? 'bg-violet-50 text-violet-800 border-violet-200'
                                : ref.status === 'Rejected'
                                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                                  : 'bg-indigo-50 text-indigo-700 border-indigo-200';
                        return (
                          <div
                            key={ref.id}
                            className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-slate-900">
                              <span className="flex items-center gap-1.5">
                                {ref.organisationName}
                                {ref.organisationVerified && (
                                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                                )}
                              </span>
                              <span
                                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${refBadge}`}
                              >
                                {ref.status}
                              </span>
                            </div>
                            <div className="text-slate-600">
                              {ref.organisationCity} ·{' '}
                              <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                                <Phone className="h-3 w-3" />
                                {ref.organisationPhone}
                              </span>
                            </div>
                            {ref.notes && (
                              <p className="text-slate-500">Note: {ref.notes}</p>
                            )}
                            {ref.status === 'Rejected' && ref.rejectionReason && (
                              <p className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-rose-900">
                                <strong>Declined:</strong> {ref.rejectionReason}
                              </p>
                            )}
                            {ref.completionNote && (
                              <p className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-teal-900">
                                <strong>Completion Update:</strong>{' '}
                                {ref.completionNote}
                              </p>
                            )}
                            {displayStatus === 'Completed' &&
                              ref.status === 'Completed' &&
                              ref.organisationId && (
                                <Link
                                  to={`/feedback?org=${ref.organisationId}&request=${encodeURIComponent(req.referenceCode)}`}
                                  className="inline-flex items-center gap-1 font-semibold text-indigo-700 hover:underline pt-1"
                                >
                                  Submit Feedback &amp; Rate Organisation →
                                </Link>
                              )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Awaiting caseworker referral assignment. Status updates
                      are managed by authorized administrators.
                    </p>
                  )}

                  {displayStatus === 'Completed' &&
                    (!req.referrals ||
                      !req.referrals.some((rf) => rf.status === 'Completed')) && (
                      <Link
                        to={`/feedback?request=${encodeURIComponent(req.referenceCode)}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        Submit Feedback for {req.referenceCode} →
                      </Link>
                    )}
                </div>
                {/* Timestamped Status History */}
                {req.statusHistory && req.statusHistory.length > 0 && (
                  <div className="border-t border-slate-100 pt-4 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                      <History className="h-3.5 w-3.5 text-indigo-600" />
                      Status History
                    </div>
                    <ol className="space-y-2">
                      {[...req.statusHistory].reverse().map((entry, idx) => (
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
                          {entry.note && (
                            <p className="text-slate-600">{entry.note}</p>
                          )}
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
