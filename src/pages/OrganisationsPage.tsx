import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Clock,
  ExternalLink,
  Globe,
  Loader2,
  Mail,
  MapPin,
  Navigation,
  Phone,
  Search,
  ShieldCheck,
  Star,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { authFetch } from '../lib/firebase';
import type { Organisation, OrganisationDirectoryStats } from '../types';

export const OrganisationsPage: React.FC = () => {
  const { user, categories } = useApp();
  const isAdmin = user?.role === 'admin';

  const [orgs, setOrgs] = useState<Organisation[]>([]);
  const [stats, setStats] = useState<OrganisationDirectoryStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('approved');

  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(
    null,
  );
  const [locating, setLocating] = useState(false);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);

  const loadDirectory = useCallback(
    async (opts?: {
      search?: string;
      location?: string;
      category?: string;
      status?: string;
      coords?: { lat: number; lng: number } | null;
    }) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        const s = (opts?.search ?? search).trim();
        const loc = (opts?.location ?? locationFilter).trim();
        const cat = opts?.category ?? categoryFilter;
        const st = opts?.status ?? statusFilter;
        const coords = opts?.coords !== undefined ? opts.coords : userCoords;

        if (s) params.set('search', s);
        if (loc) params.set('location', loc);
        if (cat && cat !== 'all') params.set('category', cat);
        if (isAdmin && st) params.set('verificationStatus', st);
        if (coords) {
          params.set('lat', String(coords.lat));
          params.set('lng', String(coords.lng));
        }

        const query = params.toString();
        const res = await authFetch(`/api/organisations${query ? `?${query}` : ''}`);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Unable to load organisations directory.');
        }
        setOrgs((data.organisations ?? []) as Organisation[]);
        if (data.stats) {
          setStats(data.stats as OrganisationDirectoryStats);
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load organisations directory.',
        );
      } finally {
        setLoading(false);
      }
    },
    [search, locationFilter, categoryFilter, statusFilter, userCoords, isAdmin],
  );

  useEffect(() => {
    void loadDirectory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  const handleApplyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    void loadDirectory();
  };

  const handleResetFilters = () => {
    setSearch('');
    setLocationFilter('');
    setCategoryFilter('all');
    setStatusFilter('approved');
    setUserCoords(null);
    setGpsNotice(null);
    void loadDirectory({
      search: '',
      location: '',
      category: 'all',
      status: 'approved',
      coords: null,
    });
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGpsNotice('Location services are not supported by this browser.');
      return;
    }
    setLocating(true);
    setGpsNotice('Requesting your location permission to sort by distance...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setUserCoords(coords);
        setLocating(false);
        setGpsNotice('Sorted by actual calculated distance from your location.');
        void loadDirectory({ coords });
      },
      () => {
        setLocating(false);
        setGpsNotice(
          'Location permission denied. You can filter manually by city or state.',
        );
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1.5 max-w-2xl">
          <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600">
            <Building2 className="h-4 w-4" />
            Verified Partner Directory &amp; Live Statistics
          </p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
            Organisations Directory
          </h1>
          <p className="text-sm text-slate-600">
            Explore real-time verification statistics from our database. User
            recommendations and public listings display only administrator-verified
            and approved organisations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            to="/nearby-help"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:border-indigo-300 hover:text-indigo-700"
          >
            <MapPin className="h-4 w-4 text-indigo-600" />
            Interactive Map View
          </Link>
          {isAdmin && (
            <Link
              to="/admin"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white hover:from-blue-700 hover:to-violet-700"
            >
              Manage in Admin Console
            </Link>
          )}
        </div>
      </div>

      {/* Real Database Statistics */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Building2 className="h-4 w-4 text-indigo-600" />
            Total Organisations
          </div>
          <div className="font-mono text-3xl font-bold text-slate-900 tabular-nums">
            {stats ? stats.totalOrganisations : '—'}
          </div>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-emerald-800">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Verified Organisations
          </div>
          <div className="font-mono text-3xl font-bold text-emerald-700 tabular-nums">
            {stats ? stats.verifiedOrganisations : '—'}
          </div>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5 space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-amber-800">
            <Clock className="h-4 w-4 text-amber-600" />
            Pending Approval
          </div>
          <div className="font-mono text-3xl font-bold text-amber-700 tabular-nums">
            {stats ? stats.pendingOrganisations : '—'}
          </div>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-5 space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-rose-800">
            <XCircle className="h-4 w-4 text-rose-600" />
            Rejected Organisations
          </div>
          <div className="font-mono text-3xl font-bold text-rose-700 tabular-nums">
            {stats ? stats.rejectedOrganisations : '—'}
          </div>
        </div>
      </div>

      {/* Search & Filters */}
      <form
        onSubmit={handleApplyFilters}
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
              aria-label="Search organisations by name or service"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or service..."
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
          </div>

          <input
            type="text"
            aria-label="Filter by city, state, or address"
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
            placeholder="Location (city or state)..."
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
          />

          <select
            aria-label="Filter by assistance category"
            value={categoryFilter}
            onChange={(e) => {
              const next = e.target.value;
              setCategoryFilter(next);
              void loadDirectory({ category: next });
            }}
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
          >
            <option value="all">All Assistance Categories</option>
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by verification status"
            value={isAdmin ? statusFilter : 'approved'}
            disabled={!isAdmin}
            onChange={(e) => {
              const next = e.target.value;
              setStatusFilter(next);
              void loadDirectory({ status: next });
            }}
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm disabled:text-slate-600 focus:border-indigo-500 focus:bg-white focus:outline-none"
          >
            <option value="approved">Verified / Approved Only</option>
            {isAdmin && (
              <>
                <option value="all">All Statuses (Admin)</option>
                <option value="pending">Pending Approval (Admin)</option>
                <option value="rejected">Rejected (Admin)</option>
              </>
            )}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              className="min-h-[40px] rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              Apply Filters
            </button>
            <button
              type="button"
              onClick={handleUseGps}
              disabled={locating}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60 cursor-pointer"
            >
              {locating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Navigation className="h-3.5 w-3.5" />
              )}
              Sort by Nearest Distance
            </button>
            <button
              type="button"
              onClick={handleResetFilters}
              className="min-h-[40px] rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Reset
            </button>
          </div>
          {!isAdmin && (
            <span className="text-xs text-slate-500">
              Showing verified &amp; approved organisations only for your safety.
            </span>
          )}
        </div>

        {gpsNotice && (
          <p className="text-xs font-medium text-indigo-700">{gpsNotice}</p>
        )}
      </form>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Organisation Cards */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading organisations from database...
        </div>
      ) : orgs.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-2">
          <Building2 className="mx-auto h-8 w-8 text-slate-400" />
          <h2 className="font-display text-base font-semibold text-slate-900">
            No organisations match these filters
          </h2>
          <p className="text-sm text-slate-600">
            Try clearing your search or selecting another assistance category or
            city.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {orgs.map((org) => {
            const vStatus =
              org.verificationStatus || (org.isVerified ? 'approved' : 'pending');
            const originParam = userCoords
              ? `&origin=${userCoords.lat},${userCoords.lng}`
              : '';
            return (
              <article
                key={org.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 space-y-4 hover:border-indigo-200 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg font-semibold text-slate-900">
                        {org.name}
                      </h2>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                        {vStatus === 'approved' ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Verified
                          </span>
                        ) : vStatus === 'rejected' ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 font-semibold text-rose-700">
                            <XCircle className="h-3.5 w-3.5" />
                            Rejected
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
                            <Clock className="h-3.5 w-3.5" />
                            Pending Approval
                          </span>
                        )}
                        <span className="capitalize text-slate-600 font-medium">
                          {org.categorySlug.replace(/-/g, ' ')}
                        </span>
                        {typeof org.averageRating === 'number' &&
                          org.averageRating > 0 && (
                            <span className="inline-flex items-center gap-1 font-mono font-semibold text-amber-700">
                              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                              {org.averageRating} ({org.reviewCount ?? 0})
                            </span>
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

                  <p className="text-sm text-slate-600 leading-relaxed">
                    {org.description}
                  </p>

                  <div className="space-y-1.5 text-xs text-slate-600">
                    <div className="flex items-start gap-2">
                      <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span>
                        {org.address}, {org.city}, {org.state}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-4">
                      <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                        <Phone className="h-3.5 w-3.5 text-slate-400" />
                        {org.phone}
                      </span>
                      {org.email && (
                        <a
                          href={`mailto:${org.email}`}
                          className="inline-flex items-center gap-1.5 text-indigo-700 hover:underline"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          {org.email}
                        </a>
                      )}
                    </div>
                    {Array.isArray(org.servicesOffered) &&
                      org.servicesOffered.length > 0 && (
                        <p className="text-slate-600">
                          <strong className="text-slate-800">Services:</strong>{' '}
                          {org.servicesOffered.join(' · ')}
                        </p>
                      )}
                    <p className="text-slate-500">
                      <strong className="text-slate-700">Eligibility:</strong>{' '}
                      {org.eligibilityCriteria}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={`https://www.google.com/maps/dir/?api=1${originParam}&destination=${org.latitude},${org.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      Get Directions
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    {org.website && (
                      <a
                        href={org.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Globe className="h-3.5 w-3.5" />
                        Website
                      </a>
                    )}
                  </div>
                  <span className="font-mono text-[11px] text-slate-400">
                    {org.latitude.toFixed(3)}, {org.longitude.toFixed(3)}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
