import React, { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type {
  AdminActivityLogItem,
  AppointmentItem,
  ComplaintItem,
  VolunteerItem,
} from '../types';

export const AdminComplaintsPanel: React.FC = () => {
  const [items, setItems] = useState<ComplaintItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<
    Record<number, { status: string; adminResponse: string; resolutionDetails: string }>
  >({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/admin/complaints');
      if (res.ok) {
        const data = await res.json();
        const rows: ComplaintItem[] = data.complaints ?? [];
        setItems(rows);
        const init: typeof drafts = {};
        rows.forEach((c) => {
          init[c.id] = {
            status: c.status,
            adminResponse: c.adminResponse ?? '',
            resolutionDetails: c.resolutionDetails ?? '',
          };
        });
        setDrafts(init);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveRow = async (id: number) => {
    const draft = drafts[id];
    if (!draft) return;
    setSavingId(id);
    try {
      const res = await authFetch(`/api/admin/complaints/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(draft),
      });
      if (res.ok) await load();
    } finally {
      setSavingId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading complaints...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-bold text-slate-900">
          Complaints &amp; Grievances ({items.length})
        </h2>
      </div>
      {items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No complaints submitted yet.
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((c) => {
            const d = drafts[c.id] ?? {
              status: c.status,
              adminResponse: '',
              resolutionDetails: '',
            };
            return (
              <div
                key={c.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-800">
                      {c.referenceCode}
                    </span>{' '}
                    · {c.userName || 'Citizen'} ·{' '}
                    <span className="capitalize">
                      {c.complaintType.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <select
                    value={d.status}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [c.id]: { ...d, status: e.target.value },
                      }))
                    }
                    className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-semibold"
                  >
                    {['Open', 'Under Review', 'Resolved', 'Closed'].map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="font-semibold text-slate-900">{c.subject}</div>
                <p className="text-sm text-slate-700">{c.description}</p>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <input
                    type="text"
                    placeholder="Admin response (notifies user)"
                    value={d.adminResponse}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [c.id]: { ...d, adminResponse: e.target.value },
                      }))
                    }
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Resolution details"
                    value={d.resolutionDetails}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [c.id]: { ...d, resolutionDetails: e.target.value },
                      }))
                    }
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <button
                  type="button"
                  disabled={savingId === c.id}
                  onClick={() => void saveRow(c.id)}
                  className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  {savingId === c.id ? 'Saving...' : 'Update Complaint'}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const AdminVolunteersPanel: React.FC = () => {
  const [items, setItems] = useState<VolunteerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<
    Record<number, { status: string; assignedActivity: string; activitiesCompleted: string }>
  >({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/admin/volunteers');
      if (res.ok) {
        const data = await res.json();
        const rows: VolunteerItem[] = data.volunteers ?? [];
        setItems(rows);
        const init: typeof drafts = {};
        rows.forEach((v) => {
          init[v.id] = {
            status: v.status,
            assignedActivity: v.assignedActivity ?? '',
            activitiesCompleted: String(v.activitiesCompleted ?? 0),
          };
        });
        setDrafts(init);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveRow = async (id: number) => {
    const d = drafts[id];
    if (!d) return;
    setSavingId(id);
    try {
      const res = await authFetch(`/api/admin/volunteers/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: d.status,
          assignedActivity: d.assignedActivity,
          activitiesCompleted: Number(d.activitiesCompleted) || 0,
        }),
      });
      if (res.ok) await load();
    } finally {
      setSavingId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading volunteers...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h2 className="font-display text-lg font-bold text-slate-900">
        Volunteer Applications ({items.length})
      </h2>
      {items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No volunteer registrations yet.
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((v) => {
            const d = drafts[v.id] ?? {
              status: v.status,
              assignedActivity: '',
              activitiesCompleted: '0',
            };
            return (
              <div
                key={v.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">
                      {v.fullName || `Volunteer #${v.id}`}
                    </div>
                    <div className="text-xs text-slate-500">
                      {v.city}, {v.state} · {v.availability} · {v.email}
                      {v.phone ? ` · ${v.phone}` : ''}
                    </div>
                  </div>
                  <select
                    value={d.status}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [v.id]: { ...d, status: e.target.value },
                      }))
                    }
                    className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-semibold"
                  >
                    {['Pending', 'Verified', 'Active', 'Inactive'].map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-xs text-slate-700">
                  <strong>Skills:</strong> {v.skills.join(', ')} ·{' '}
                  <strong>Category:</strong> {v.preferredCategory.replace(/-/g, ' ')}
                </p>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <input
                    type="text"
                    placeholder="Assign activity"
                    value={d.assignedActivity}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [v.id]: { ...d, assignedActivity: e.target.value },
                      }))
                    }
                    className="md:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder="Completed count"
                    value={d.activitiesCompleted}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [v.id]: { ...d, activitiesCompleted: e.target.value },
                      }))
                    }
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <button
                  type="button"
                  disabled={savingId === v.id}
                  onClick={() => void saveRow(v.id)}
                  className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  {savingId === v.id ? 'Saving...' : 'Save Volunteer'}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const AdminAppointmentsPanel: React.FC = () => {
  const [items, setItems] = useState<AppointmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/admin/appointments');
      if (res.ok) {
        const data = await res.json();
        setItems(data.appointments ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const updateStatus = async (id: number, status: string) => {
    setSavingId(id);
    try {
      const res = await authFetch(`/api/appointments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (res.ok) await load();
    } finally {
      setSavingId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading appointments...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h2 className="font-display text-lg font-bold text-slate-900">
        Appointments ({items.length})
      </h2>
      {items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No appointment requests yet.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((a) => (
            <div
              key={a.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            >
              <div className="space-y-0.5">
                <div className="text-xs font-mono text-slate-500">
                  {a.referenceCode} · {a.appointmentDate} at {a.timeSlot}
                </div>
                <div className="font-semibold text-slate-900">
                  {a.organisationName} — {a.serviceType}
                </div>
                <div className="text-xs text-slate-600">
                  Requested by {a.userName || 'Citizen'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <select
                  disabled={savingId === a.id}
                  value={a.status}
                  onChange={(e) => void updateStatus(a.id, e.target.value)}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold"
                >
                  {['Requested', 'Confirmed', 'Rescheduled', 'Completed', 'Cancelled'].map(
                    (s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ),
                  )}
                </select>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const AdminActivityLogsPanel: React.FC = () => {
  const [logs, setLogs] = useState<AdminActivityLogItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    authFetch('/api/admin/activity-logs')
      .then((r) => (r.ok ? r.json() : { logs: [] }))
      .then((data) => setLogs(data.logs ?? []))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading activity logs...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h2 className="font-display text-lg font-bold text-slate-900">
        Admin Activity Logs ({logs.length})
      </h2>
      {logs.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No administrator actions recorded yet.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 text-left font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Admin</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-3 font-mono whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 font-medium">{log.adminName}</td>
                  <td className="px-4 py-3 font-mono text-indigo-700">
                    {log.action}
                  </td>
                  <td className="px-4 py-3">{log.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
