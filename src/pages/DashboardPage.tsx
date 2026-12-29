import React, { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Bot,
  Check,
  CheckCheck,
  ClipboardCheck,
  ClipboardPlus,
  Compass,
  LayoutGrid,
  Loader2,
  LogOut,
  MapPin,
  Save,
  ShieldAlert,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { NEARBY_SERVICE_CATEGORIES } from '../data/nearbyServiceCategories';
import { authFetch } from '../lib/firebase';
import type { AssistanceRequest } from '../types';

interface RequestStats {
  total: number;
  pending: number;
  approved: number;
  completed: number;
  rejected?: number;
}

function normalizeDisplayStatus(status: string): string {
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

export const DashboardPage: React.FC = () => {
  const {
    user,
    authLoading,
    languages,
    notifications,
    refreshNotifications,
    refreshSession,
    logout,
    t,
  } = useApp();
  const routerLocation = useLocation();
  const navigate = useNavigate();
  const accessDeniedMsg =
    (routerLocation.state as { accessDenied?: string } | null)?.accessDenied ??
    null;

  const [requests, setRequests] = useState<AssistanceRequest[]>([]);
  const [reqStats, setReqStats] = useState<RequestStats>({
    total: 0,
    pending: 0,
    approved: 0,
    completed: 0,
    rejected: 0,
  });
  const [requestStatusFilter, setRequestStatusFilter] = useState<string>('all');
  const [loadingData, setLoadingData] = useState(true);
  const [markingAll, setMarkingAll] = useState(false);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState('en');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setFullName(user.fullName);
      setPhone(user.phone || '');
      setLocation(user.location || '');
      setPreferredLanguage(user.preferredLanguage || 'en');
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    setLoadingData(true);
    authFetch('/api/requests')
      .then((r) => (r.ok ? r.json() : { requests: [], stats: reqStats }))
      .then((data) => {
        setRequests(data.requests ?? []);
        if (data.stats) setReqStats(data.stats);
      })
      .catch((err) => console.error('Dashboard load error:', err))
      .finally(() => setLoadingData(false));
    void refreshNotifications();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  if (authLoading) {
    return (
      <div className="flex items-center justify-center py-24 text-sm text-slate-500 gap-2">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading your dashboard...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg(null);
    try {
      const res = await authFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName,
          phone,
          location,
          preferredLanguage,
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || 'Could not update profile.');
      }
      await refreshSession();
      setProfileMsg('Profile saved.');
    } catch (err) {
      setProfileMsg(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setSavingProfile(false);
    }
  };

  const markRead = async (id: number) => {
    await authFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
    await refreshNotifications();
  };

  const markAllRead = async () => {
    setMarkingAll(true);
    try {
      await authFetch('/api/notifications/read-all', { method: 'PATCH' });
      await refreshNotifications();
    } finally {
      setMarkingAll(false);
    }
  };

  const handleLogout = async () => {
    const targetLogin = user.role === 'admin' ? '/admin/login' : '/login';
    await logout();
    navigate(targetLogin, { replace: true });
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const filteredRequests =
    requestStatusFilter === 'all'
      ? requests
      : requests.filter(
          (r) => normalizeDisplayStatus(r.status) === requestStatusFilter,
        );

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      {accessDeniedMsg && (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          <ShieldAlert className="h-5 w-5 shrink-0 text-red-600" />
          <span>{accessDeniedMsg}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-sm font-semibold text-indigo-600">
            {t.welcomeBack}, {user.fullName}
          </p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
            Your Assistance Dashboard
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/ai-assistant"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <Bot className="h-4 w-4 text-indigo-600" />
            AI Assistant
          </Link>
          <Link
            to="/assessment"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2.5 text-xs font-semibold text-white hover:from-blue-700 hover:to-violet-700 whitespace-nowrap"
          >
            <ClipboardPlus className="h-4 w-4" />
            Get Help
          </Link>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            Logout
          </button>
        </div>
      </div>

      {/* Quick User Actions */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Link
          to="/assessment"
          className="min-h-[68px] rounded-2xl border border-slate-200 bg-white p-4 hover:border-indigo-300 hover:shadow-sm transition-all flex items-center gap-3"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <ClipboardPlus className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-semibold text-slate-900">Get Help</div>
            <div className="text-xs text-slate-500">Need assessment</div>
          </div>
        </Link>
        <Link
          to="/ai-assistant"
          className="min-h-[68px] rounded-2xl border border-slate-200 bg-white p-4 hover:border-indigo-300 hover:shadow-sm transition-all flex items-center gap-3"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-semibold text-slate-900">
              AI Assistant
            </div>
            <div className="text-xs text-slate-500">Voice &amp; chat</div>
          </div>
        </Link>
        <Link
          to="/categories"
          className="min-h-[68px] rounded-2xl border border-slate-200 bg-white p-4 hover:border-indigo-300 hover:shadow-sm transition-all flex items-center gap-3"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <LayoutGrid className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-semibold text-slate-900">
              Assistance Categories
            </div>
            <div className="text-xs text-slate-500">Browse services</div>
          </div>
        </Link>
        <Link
          to="/tracking"
          className="min-h-[68px] rounded-2xl border border-slate-200 bg-white p-4 hover:border-indigo-300 hover:shadow-sm transition-all flex items-center gap-3"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <ClipboardCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-semibold text-slate-900">
              Request Tracking
            </div>
            <div className="text-xs text-slate-500">Track live updates</div>
          </div>
        </Link>
      </div>

      {/* Real DB Stats */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">
            Total Requests
          </div>
          <div className="mt-1 font-mono text-3xl font-bold text-slate-900 tabular-nums">
            {reqStats.total}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">
            Pending / Under Review
          </div>
          <div className="mt-1 font-mono text-3xl font-bold text-amber-600 tabular-nums">
            {reqStats.pending}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">
            Approved / Referred
          </div>
          <div className="mt-1 font-mono text-3xl font-bold text-indigo-600 tabular-nums">
            {reqStats.approved}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Completed</div>
          <div className="mt-1 font-mono text-3xl font-bold text-emerald-600 tabular-nums">
            {reqStats.completed}
          </div>
        </div>
      </div>

      {/* Explore Nearby Services Section */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-slate-900 flex items-center gap-2">
              <Compass className="h-5 w-5 text-indigo-600" />
              Explore Nearby Services
            </h2>
            <p className="text-xs text-slate-600">
              Find nearby bakeries, groceries, medical shops, salons, banks,
              ATMs, petrol pumps, schools, travel hubs, and emergency services.
            </p>
          </div>
          <Link
            to="/explore-services"
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <MapPin className="h-3.5 w-3.5" />
            Open Services Finder
          </Link>
        </div>

        <div className="flex flex-wrap gap-2">
          {NEARBY_SERVICE_CATEGORIES.map((cat) => (
            <Link
              key={cat.id}
              to={`/explore-services?category=${encodeURIComponent(cat.id)}`}
              className="inline-flex min-h-[34px] items-center rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-800 transition-colors whitespace-nowrap"
            >
              {cat.label}
            </Link>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-500">
          <span>Dedicated HelpBridge portals:</span>
          <Link
            to="/nearby-help"
            className="font-semibold text-indigo-700 hover:underline whitespace-nowrap"
          >
            Verified NGO Finder
          </Link>
          <span aria-hidden="true">·</span>
          <Link
            to="/organisations"
            className="font-semibold text-indigo-700 hover:underline whitespace-nowrap"
          >
            Organisations Directory
          </Link>
          <span aria-hidden="true">·</span>
          <Link
            to="/government-schemes"
            className="font-semibold text-indigo-700 hover:underline whitespace-nowrap"
          >
            Government Schemes
          </Link>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Profile Form */}
        <form
          onSubmit={(e) => void handleSaveProfile(e)}
          className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-6 space-y-4 h-fit"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Profile Information
            </h2>
            <span className="text-xs text-slate-500 capitalize">
              Role: {user.role}
            </span>
          </div>

          {profileMsg && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-2.5 text-xs text-indigo-900">
              {profileMsg}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Full Name
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Email
            </label>
            <input
              type="email"
              disabled
              value={user.email}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Phone
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                City / Location
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Hyderabad"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Preferred Language
            </label>
            <select
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              {languages.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.nativeName} ({l.name})
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="min-h-[44px] w-full rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 flex items-center justify-center gap-2 cursor-pointer"
          >
            {savingProfile ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Save Profile
          </button>
        </form>

        {/* Right Column: Notifications + Request History */}
        <div className="lg:col-span-7 space-y-6">
          {/* Notifications */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-slate-900 flex items-center gap-2">
                <Bell className="h-4 w-4 text-indigo-600" />
                Notifications
              </h2>
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  {unreadCount} unread
                </span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    disabled={markingAll}
                    onClick={() => void markAllRead()}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <CheckCheck className="h-3.5 w-3.5 text-indigo-600" />
                    Mark all read
                  </button>
                )}
              </div>
            </div>

            {notifications.length === 0 ? (
              <p className="text-sm text-slate-500">
                No notifications yet. Updates on your assistance requests will
                appear here.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {notifications.slice(0, 6).map((n) => (
                  <div
                    key={n.id}
                    className={`py-3 flex items-start justify-between gap-3 ${
                      n.isRead ? 'opacity-65' : ''
                    }`}
                  >
                    <div className="space-y-0.5 text-xs">
                      <div className="font-semibold text-slate-900">
                        {n.title}
                      </div>
                      <p className="text-slate-600">{n.message}</p>
                    </div>
                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={() => void markRead(n.id)}
                        className="shrink-0 min-h-[34px] rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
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

          {/* Request History */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                My Requests
              </h2>
              <div className="flex items-center gap-3">
                <select
                  aria-label="Filter my requests by status"
                  value={requestStatusFilter}
                  onChange={(e) => setRequestStatusFilter(e.target.value)}
                  className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
                >
                  <option value="all">All Statuses</option>
                  <option value="Pending">Pending</option>
                  <option value="Under Review">Under Review</option>
                  <option value="Approved">Approved</option>
                  <option value="Referred">Referred</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Completed">Completed</option>
                  <option value="Rejected">Rejected</option>
                </select>
                <Link
                  to="/tracking"
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 whitespace-nowrap"
                >
                  Live Tracking →
                </Link>
              </div>
            </div>

            {loadingData ? (
              <div className="flex items-center gap-2 text-sm text-slate-500 py-4">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading requests...
              </div>
            ) : filteredRequests.length === 0 ? (
              <div className="rounded-xl bg-slate-50 p-6 text-center space-y-3 border border-slate-100">
                <p className="text-sm text-slate-600">
                  {requests.length === 0
                    ? "You haven't submitted any assistance requests yet."
                    : 'No requests match the selected status filter.'}
                </p>
                <div className="flex flex-wrap justify-center gap-3">
                  <Link
                    to="/ai-assistant"
                    className="rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white"
                  >
                    Ask AI Assistant
                  </Link>
                  <Link
                    to="/nearby-help"
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    Nearby Help
                  </Link>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3 font-medium">Reference</th>
                      <th className="py-2 pr-3 font-medium">Title</th>
                      <th className="py-2 pr-3 font-medium">Status</th>
                      <th className="py-2 font-medium text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRequests.slice(0, 8).map((req) => {
                      const displayStatus = normalizeDisplayStatus(req.status);
                      return (
                        <tr key={req.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900 tabular-nums">
                            {req.referenceCode}
                          </td>
                          <td className="py-2.5 pr-3 text-slate-700">
                            {req.title}
                          </td>
                          <td className="py-2.5 pr-3">
                            <span
                              className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(
                                displayStatus,
                              )}`}
                            >
                              {displayStatus}
                            </span>
                          </td>
                          <td className="py-2.5 text-right font-mono text-slate-500 tabular-nums">
                            {new Date(req.createdAt).toLocaleDateString()}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
