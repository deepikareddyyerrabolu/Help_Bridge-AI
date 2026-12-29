import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Building2,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Loader2,
  LogOut,
  MapPin,
  Phone,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { authFetch } from '../lib/firebase';
import type { Organisation } from '../types';

interface OrgReferralItem {
  id: number;
  requestId: number;
  organisationId: number;
  status: string;
  notes: string | null;
  respondedAt: string | null;
  rejectionReason: string | null;
  completionNote: string | null;
  completionSubmittedAt: string | null;
  verifiedCompletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  referenceCode: string;
  categorySlug: string;
  title: string;
  description: string;
  location: string | null;
  urgency: string;
  originalLanguage: string;
  requestStatus: string;
  contactPhone: string | null;
  peopleCount: number | null;
  additionalInfo: string | null;
  requestCreatedAt: string;
  applicantName: string;
}

interface OrgDashboardStats {
  total: number;
  newReferrals: number;
  accepted: number;
  rejected: number;
  inProgress: number;
  completionSubmitted: number;
  completed: number;
}

interface OrgDashboardPayload {
  organisation: Organisation & { isApprovedVerified: boolean };
  stats: OrgDashboardStats;
  referrals: OrgReferralItem[];
}

type OrgTab = 'new' | 'accepted' | 'rejected' | 'in_progress' | 'completed';

function getReferralBadgeClass(status: string): string {
  switch (status) {
    case 'Referred':
      return 'bg-indigo-50 text-indigo-700 border border-indigo-200';
    case 'Accepted':
      return 'bg-teal-50 text-teal-800 border border-teal-200';
    case 'In Progress':
      return 'bg-violet-50 text-violet-800 border border-violet-200';
    case 'Completion Submitted':
      return 'bg-sky-50 text-sky-800 border border-sky-200';
    case 'Completed':
      return 'bg-emerald-50 text-emerald-800 border border-emerald-200';
    case 'Rejected':
      return 'bg-rose-50 text-rose-800 border border-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 border border-slate-200';
  }
}

function getUrgencyBadgeClass(urgency: string): string {
  switch (urgency.toLowerCase()) {
    case 'critical':
      return 'bg-rose-50 text-rose-700 border border-rose-200';
    case 'high':
      return 'bg-amber-50 text-amber-800 border border-amber-200';
    case 'medium':
      return 'bg-sky-50 text-sky-800 border border-sky-200';
    default:
      return 'bg-slate-100 text-slate-600 border border-slate-200';
  }
}

export const OrganisationDashboardPage: React.FC = () => {
  const {
    user,
    authLoading,
    notifications,
    refreshNotifications,
    logout,
  } = useApp();
  const navigate = useNavigate();

  const [data, setData] = useState<OrgDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<OrgTab>('new');
  const [busyId, setBusyId] = useState<number | null>(null);

  const [rejectTarget, setRejectTarget] = useState<OrgReferralItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [submittingReject, setSubmittingReject] = useState(false);

  const [completeTarget, setCompleteTarget] =
    useState<OrgReferralItem | null>(null);
  const [completionNote, setCompletionNote] = useState('');
  const [submittingComplete, setSubmittingComplete] = useState(false);

  const loadDashboard = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/organisation/dashboard');
      const payload = (await res.json()) as OrgDashboardPayload & {
        error?: string;
      };
      if (res.status === 401) {
        navigate('/login?next=/organisation', { replace: true });
        return;
      }
      if (!res.ok) {
        throw new Error(
          payload.error || 'Unable to load organisation dashboard.',
        );
      }
      setData(payload);
      void refreshNotifications();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load organisation dashboard.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [navigate, refreshNotifications]);

  useEffect(() => {
    if (user?.role === 'organisation') {
      void loadDashboard(false);
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [user, authLoading, loadDashboard]);

  const filteredReferrals = useMemo(() => {
    const list = data?.referrals ?? [];
    switch (activeTab) {
      case 'new':
        return list.filter((r) => r.status === 'Referred');
      case 'accepted':
        return list.filter((r) => r.status === 'Accepted');
      case 'rejected':
        return list.filter((r) => r.status === 'Rejected');
      case 'in_progress':
        return list.filter((r) =>
          ['Accepted', 'In Progress', 'Completion Submitted'].includes(
            r.status,
          ),
        );
      case 'completed':
        return list.filter((r) => r.status === 'Completed');
      default:
        return list;
    }
  }, [data?.referrals, activeTab]);

  if (authLoading || loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading Organisation Dashboard...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login?next=/organisation" replace />;
  }

  if (user.role !== 'organisation') {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-700 border border-red-200">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Access Denied
        </h1>
        <p className="text-sm text-slate-600">
          Only authorised organisation representatives can access the Organisation
          Dashboard.
        </p>
        <div className="pt-2">
          <Link
            to={user.role === 'admin' ? '/admin' : '/dashboard'}
            className="inline-flex min-h-[44px] items-center rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-5 py-2.5 text-sm font-semibold text-white"
          >
            Return to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const org = data?.organisation;
  const stats = data?.stats;
  const canAct = Boolean(org?.isApprovedVerified);
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const handleAccept = async (item: OrgReferralItem) => {
    setBusyId(item.id);
    setError(null);
    setActionMsg(null);
    try {
      const res = await authFetch(`/api/organisation/referrals/${item.id}/accept`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Could not accept referral.');
      setActionMsg(
        `Accepted referral ${item.referenceCode}. Request status updated to "In Progress". User and administrators have been notified.`,
      );
      setActiveTab('in_progress');
      await loadDashboard(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Accept failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setSubmittingReject(true);
    setError(null);
    setActionMsg(null);
    try {
      const res = await authFetch(
        `/api/organisation/referrals/${rejectTarget.id}/reject`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: rejectReason.trim() }),
        },
      );
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Could not reject referral.');
      setActionMsg(
        `Rejected referral ${rejectTarget.referenceCode}. Reason saved and administrators notified for reassignment.`,
      );
      setRejectTarget(null);
      setRejectReason('');
      setActiveTab('rejected');
      await loadDashboard(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rejection failed.');
    } finally {
      setSubmittingReject(false);
    }
  };

  const handleConfirmComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completeTarget) return;
    setSubmittingComplete(true);
    setError(null);
    setActionMsg(null);
    try {
      const res = await authFetch(
        `/api/organisation/referrals/${completeTarget.id}/complete`,
        {
          method: 'POST',
          body: JSON.stringify({ completionNote: completionNote.trim() }),
        },
      );
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.error || 'Could not submit completion update.');
      }
      setActionMsg(
        `Completion update submitted for ${completeTarget.referenceCode}. Administrators have been notified to verify and mark the request Completed.`,
      );
      setCompleteTarget(null);
      setCompletionNote('');
      await loadDashboard(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Completion update failed.',
      );
    } finally {
      setSubmittingComplete(false);
    }
  };

  const markRead = async (id: number) => {
    await authFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
    await refreshNotifications();
  };

  const markAllRead = async () => {
    await authFetch('/api/notifications/read-all', { method: 'PATCH' });
    await refreshNotifications();
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-indigo-600">
            <Building2 className="h-4 w-4" />
            <span>Organisation Partner Portal</span>
            {org?.isApprovedVerified ? (
              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                <ShieldCheck className="h-3.5 w-3.5" />
                Verified Partner
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5" />
                Pending Verification
              </span>
            )}
          </div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
            {org?.name || 'Organisation Dashboard'}
          </h1>
          <p className="text-sm text-slate-600">
            {org
              ? `${org.city}, ${org.state} · Representative: ${user.fullName} (${user.email})`
              : `Representative: ${user.fullName}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadDashboard(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            Logout
          </button>
        </div>
      </div>

      {!canAct && org && (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 flex items-start gap-2.5"
        >
          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <span>
            <strong>Action Locked:</strong> Your organisation must be verified,
            approved, and active before accepting, rejecting, or completing
            assistance referrals. Please contact a HelpBridge AI administrator.
          </span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {error}
        </div>
      )}

      {actionMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
          {actionMsg}
        </div>
      )}

      {/* KPI Cards */}
      {stats && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">
              New Referrals
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-indigo-700 tabular-nums">
              {stats.newReferrals}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">Accepted</div>
            <div className="mt-1 font-mono text-2xl font-bold text-teal-700 tabular-nums">
              {stats.accepted}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">Rejected</div>
            <div className="mt-1 font-mono text-2xl font-bold text-rose-700 tabular-nums">
              {stats.rejected}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">In Progress</div>
            <div className="mt-1 font-mono text-2xl font-bold text-violet-700 tabular-nums">
              {stats.inProgress}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">Completed</div>
            <div className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
              {stats.completed}
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            {
              id: 'new' as OrgTab,
              label: `New Referral Requests (${stats?.newReferrals ?? 0})`,
            },
            {
              id: 'accepted' as OrgTab,
              label: `Accepted Requests (${stats?.accepted ?? 0})`,
            },
            {
              id: 'in_progress' as OrgTab,
              label: `In Progress Requests (${stats?.inProgress ?? 0})`,
            },
            {
              id: 'rejected' as OrgTab,
              label: `Rejected Requests (${stats?.rejected ?? 0})`,
            },
            {
              id: 'completed' as OrgTab,
              label: `Completed Requests (${stats?.completed ?? 0})`,
            },
          ]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-[40px] rounded-xl px-4 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === tab.id
                ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-4">
          {filteredReferrals.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-2">
              <Building2 className="mx-auto h-8 w-8 text-indigo-400" />
              <p className="text-sm font-semibold text-slate-900">
                No referrals in this section
              </p>
              <p className="text-xs text-slate-500">
                Only referrals assigned to your organisation by HelpBridge AI
                administrators appear here.
              </p>
            </div>
          ) : (
            filteredReferrals.map((item) => {
              const isBusy = busyId === item.id;
              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
                >
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-semibold text-indigo-700">
                          {item.referenceCode}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${getReferralBadgeClass(
                            item.status,
                          )}`}
                        >
                          Referral: {item.status}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase ${getUrgencyBadgeClass(
                            item.urgency,
                          )}`}
                        >
                          {item.urgency}
                        </span>
                        <span className="capitalize text-slate-500">
                          {item.categorySlug.replace(/-/g, ' ')}
                        </span>
                      </div>
                      <h2 className="font-display text-lg font-semibold text-slate-900">
                        {item.title}
                      </h2>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-slate-400" />
                          {item.location || 'Location not specified'}
                        </span>
                        {item.peopleCount && (
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3.5 w-3.5 text-slate-400" />
                            {item.peopleCount}{' '}
                            {item.peopleCount === 1 ? 'person' : 'people'}
                          </span>
                        )}
                        {item.contactPhone && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3.5 w-3.5 text-slate-400" />
                            {item.contactPhone}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-slate-400" />
                          Assigned: {new Date(item.createdAt).toLocaleString()}
                        </span>
                      </div>
                    </div>

                    <div className="text-xs font-medium text-slate-500 shrink-0">
                      Request Status:{' '}
                      <span className="font-semibold text-slate-900">
                        {item.requestStatus}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl bg-slate-50 border border-slate-100 p-4 text-sm text-slate-700 space-y-2">
                    <p className="leading-relaxed">{item.description}</p>
                    <div className="text-xs text-slate-500">
                      Applicant: <strong className="text-slate-700">{item.applicantName}</strong> · Preferred Language: {item.originalLanguage.toUpperCase()}
                    </div>
                    {item.additionalInfo && (
                      <div className="text-xs text-slate-600">
                        <strong>Additional Info:</strong> {item.additionalInfo}
                      </div>
                    )}
                    {item.notes && (
                      <div className="text-xs text-indigo-900 bg-indigo-50/70 border border-indigo-100 rounded-lg p-2.5">
                        <strong>Admin Coordinator Notes:</strong> {item.notes}
                      </div>
                    )}
                  </div>

                  {item.rejectionReason && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
                      <strong>Rejection Reason:</strong> {item.rejectionReason}
                    </div>
                  )}

                  {item.completionNote && (
                    <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900">
                      <strong>Completion Update:</strong> {item.completionNote}
                      {item.status === 'Completion Submitted' && (
                        <span className="block mt-1 font-medium text-sky-800">
                          Awaiting administrator verification to mark request
                          Completed.
                        </span>
                      )}
                      {item.verifiedCompletedAt && (
                        <span className="block mt-1 font-medium text-emerald-700">
                          Verified Completed on{' '}
                          {new Date(item.verifiedCompletedAt).toLocaleString()}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Workflow Actions */}
                  {item.status === 'Referred' && (
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        disabled={!canAct || isBusy}
                        onClick={() => void handleAccept(item)}
                        className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                      >
                        {isBusy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4" />
                        )}
                        Accept Referral
                      </button>
                      <button
                        type="button"
                        disabled={!canAct || isBusy}
                        onClick={() => {
                          setRejectTarget(item);
                          setRejectReason('');
                        }}
                        className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                      >
                        <XCircle className="h-4 w-4" />
                        Reject Referral
                      </button>
                    </div>
                  )}

                  {['Accepted', 'In Progress'].includes(item.status) && (
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        disabled={!canAct || isBusy}
                        onClick={() => {
                          setCompleteTarget(item);
                          setCompletionNote('');
                        }}
                        className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white hover:from-blue-700 hover:to-violet-700 disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Submit Completion Update
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Notifications Sidebar */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <Bell className="h-4 w-4 text-indigo-600" />
                Partner Notifications
              </h2>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void markAllRead()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <CheckCheck className="h-3.5 w-3.5 text-indigo-600" />
                  Mark all read
                </button>
              )}
            </div>

            {notifications.length === 0 ? (
              <p className="text-xs text-slate-500">
                No notifications yet. New referral assignments and verification
                updates will appear here.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {notifications.slice(0, 8).map((n) => (
                  <div
                    key={n.id}
                    className={`py-3 flex items-start justify-between gap-2 ${
                      n.isRead ? 'opacity-60' : ''
                    }`}
                  >
                    <div className="text-xs space-y-0.5">
                      <div className="font-semibold text-slate-900">
                        {n.title}
                      </div>
                      <p className="text-slate-600">{n.message}</p>
                    </div>
                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={() => void markRead(n.id)}
                        className="shrink-0 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer inline-flex items-center gap-1"
                      >
                        <Check className="h-3 w-3" />
                        Read
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Reject Referral Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={(e) => void handleConfirmReject(e)}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4"
          >
            <h3 className="font-display text-lg font-bold text-slate-900">
              Reject Referral — {rejectTarget.referenceCode}
            </h3>
            <p className="text-xs text-slate-600">
              Please explain why your organisation cannot accept this referral.
              Administrators will be notified immediately so they can reassign
              another verified organisation.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Rejection Reason *
              </label>
              <textarea
                required
                minLength={5}
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g., Currently at full capacity, outside service area, or service type unavailable..."
                className="w-full rounded-xl border border-slate-200 p-3 text-sm"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="min-h-[40px] rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingReject}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
              >
                {submittingReject && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Confirm Rejection
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Submit Completion Update Modal */}
      {completeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={(e) => void handleConfirmComplete(e)}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4"
          >
            <h3 className="font-display text-lg font-bold text-slate-900">
              Submit Completion Update — {completeTarget.referenceCode}
            </h3>
            <p className="text-xs text-slate-600">
              Summarize the support delivered. This does not automatically close
              the request — an administrator will verify your update and mark
              the request Completed.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Completion Summary *
              </label>
              <textarea
                required
                minLength={5}
                rows={3}
                value={completionNote}
                onChange={(e) => setCompletionNote(e.target.value)}
                placeholder="Describe assistance provided, date delivered, and any follow-up guidance..."
                className="w-full rounded-xl border border-slate-200 p-3 text-sm"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCompleteTarget(null)}
                className="min-h-[40px] rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingComplete}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                {submittingComplete && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Submit for Admin Verification
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
