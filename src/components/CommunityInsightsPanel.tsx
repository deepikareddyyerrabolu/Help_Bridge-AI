import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Loader2, MapPin } from 'lucide-react';

interface InsightsPayload {
  totalAnonymizedCases: number;
  categoryBreakdown: Array<{ name: string; requests: number }>;
  statusBreakdown: Array<{ status: string; count: number }>;
  urgencyBreakdown: Array<{ level: string; count: number }>;
  monthlyTrends: Array<{ month: string; requests: number; completed: number }>;
  unmetNeeds: Array<{ category: string; pendingCount: number }>;
  topRegions?: Array<{ region: string; count: number }>;
  languageDistribution: Array<{ code: string; count: number }>;
}

const CHART_COLORS = [
  '#2563eb',
  '#4f46e5',
  '#7c3aed',
  '#0891b2',
  '#059669',
  '#d97706',
  '#dc2626',
  '#64748b',
];

export const CommunityInsightsPanel: React.FC = () => {
  const [data, setData] = useState<InsightsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/insights')
      .then((r) => r.json())
      .then((payload) => setData(payload))
      .catch((err) => console.error('Insights fetch error:', err))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-12 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Aggregating anonymized community insights...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Unable to load insights right now.
      </div>
    );
  }

  const hasData = data.totalAnonymizedCases > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900">
            Anonymized Demand Overview
          </h3>
          <p className="text-xs text-slate-500">
            All personally identifiable details (names, phones, emails) are
            stripped before aggregation.
          </p>
        </div>
        <div className="font-mono text-xl font-bold text-indigo-700 tabular-nums">
          {data.totalAnonymizedCases} total cases
        </div>
      </div>

      {!hasData ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
          No assistance requests have been logged yet. Submit requests via the
          AI Assistant or Need Assessment to see live category, monthly,
          regional, and status analytics here.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Most Requested Categories */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <h4 className="font-display text-sm font-semibold text-slate-900">
              Most Requested Assistance Categories
            </h4>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.categoryBreakdown}
                  layout="vertical"
                  margin={{ left: 20, right: 20 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" allowDecimals={false} fontSize={11} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={145}
                    fontSize={11}
                  />
                  <Tooltip />
                  <Bar dataKey="requests" fill="#4f46e5" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Monthly Request Trends */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <h4 className="font-display text-sm font-semibold text-slate-900">
              Monthly Request Trends
            </h4>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.monthlyTrends}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" fontSize={11} />
                  <YAxis allowDecimals={false} fontSize={11} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="requests"
                    stroke="#2563eb"
                    fill="#dbeafe"
                    name="Submitted"
                  />
                  <Area
                    type="monotone"
                    dataKey="completed"
                    stroke="#059669"
                    fill="#d1fae5"
                    name="Completed"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Request Status Lifecycle Breakdown */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <h4 className="font-display text-sm font-semibold text-slate-900">
              Request Resolution Pipeline
            </h4>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.statusBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="status" fontSize={11} />
                  <YAxis allowDecimals={false} fontSize={11} />
                  <Tooltip />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]} name="Requests">
                    {data.statusBreakdown.map((entry, idx) => (
                      <Cell
                        key={entry.status}
                        fill={
                          entry.status === 'Rejected'
                            ? '#e11d48'
                            : entry.status === 'Completed'
                              ? '#059669'
                              : CHART_COLORS[idx % CHART_COLORS.length]
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Urgency Distribution */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <h4 className="font-display text-sm font-semibold text-slate-900">
              Urgency &amp; Triage Distribution
            </h4>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.urgencyBreakdown}
                    dataKey="count"
                    nameKey="level"
                    cx="50%"
                    cy="50%"
                    outerRadius={85}
                    label={({ name, value }) => `${name ?? ''}: ${value ?? 0}`}
                  >
                    {data.urgencyBreakdown.map((entry, idx) => (
                      <Cell
                        key={entry.level}
                        fill={CHART_COLORS[idx % CHART_COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Unmet Support Needs */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <h4 className="font-display text-sm font-semibold text-slate-900">
              Unmet Support Needs (Awaiting Referral / Review)
            </h4>
            {data.unmetNeeds.length === 0 ? (
              <p className="text-sm text-slate-500">
                All submitted requests have been processed or referred.
              </p>
            ) : (
              <div className="space-y-3">
                {data.unmetNeeds.map((item) => (
                  <div
                    key={item.category}
                    className="flex items-center justify-between border-b border-slate-100 pb-2 text-sm"
                  >
                    <span className="text-slate-700">{item.category}</span>
                    <span className="font-mono font-semibold text-amber-700 tabular-nums">
                      {item.pendingCount} pending
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-2 border-t border-slate-100">
              <div className="text-xs font-semibold text-slate-700 mb-2">
                Languages Used in Requests
              </div>
              <div className="flex flex-wrap gap-3 text-xs text-slate-600">
                {data.languageDistribution.map((lang) => (
                  <span key={lang.code} className="font-mono tabular-nums">
                    {lang.code.toUpperCase()}: {lang.count}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Anonymized Regional Demand */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <h4 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-2">
              <MapPin className="h-4 w-4 text-indigo-600" />
              Anonymized Regional Demand (City / District)
            </h4>
            {!data.topRegions || data.topRegions.length === 0 ? (
              <p className="text-sm text-slate-500">
                Regional demand aggregates will appear as location-tagged
                requests arrive.
              </p>
            ) : (
              <div className="space-y-3">
                {data.topRegions.map((item) => (
                  <div
                    key={item.region}
                    className="flex items-center justify-between border-b border-slate-100 pb-2 text-sm"
                  >
                    <span className="text-slate-700">{item.region}</span>
                    <span className="font-mono font-semibold text-indigo-700 tabular-nums">
                      {item.count} {item.count === 1 ? 'case' : 'cases'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
