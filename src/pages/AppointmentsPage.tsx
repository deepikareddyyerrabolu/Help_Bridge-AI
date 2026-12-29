import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, Clock, Loader2, ShieldCheck, XCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { authFetch } from '../lib/firebase';
import type { AppointmentItem, Organisation } from '../types';

interface SlotStatus {
  timeSlot: string;
  available: boolean;
}

function badgeClass(status: string): string {
  switch (status) {
    case 'Confirmed':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    case 'Completed':
      return 'border-teal-200 bg-teal-50 text-teal-700';
    case 'Cancelled':
      return 'border-rose-200 bg-rose-50 text-rose-700';
    case 'Rescheduled':
      return 'border-indigo-200 bg-indigo-50 text-indigo-700';
    default:
      return 'border-amber-200 bg-amber-50 text-amber-800';
  }
}

export const AppointmentsPage: React.FC = () => {
  const { user } = useApp();
  const [orgs, setOrgs] = useState<Organisation[]>([]);
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [loading, setLoading] = useState(true);

  const todayStr = new Date().toISOString().slice(0, 10);
  const [orgId, setOrgId] = useState<string>('');
  const [serviceType, setServiceType] = useState('General Support Consultation');
  const [date, setDate] = useState(todayStr);
  const [slots, setSlots] = useState<SlotStatus[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [orgRes, aptRes] = await Promise.all([
        fetch('/api/organisations').then((r) => r.json()),
        user
          ? authFetch('/api/appointments').then((r) =>
              r.ok ? r.json() : { appointments: [] },
            )
          : Promise.resolve({ appointments: [] }),
      ]);
      const verifiedOrgs: Organisation[] = orgRes.organisations ?? [];
      setOrgs(verifiedOrgs);
      if (verifiedOrgs.length > 0 && !orgId) {
        setOrgId(String(verifiedOrgs[0].id));
      }
      setAppointments(aptRes.appointments ?? []);
    } finally {
      setLoading(false);
    }
  }, [user, orgId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const loadSlots = useCallback(async () => {
    if (!orgId || !date) {
      setSlots([]);
      return;
    }
    setSlotsLoading(true);
    setSelectedSlot('');
    try {
      const res = await fetch(
        `/api/appointments/slots?organisationId=${encodeURIComponent(orgId)}&date=${encodeURIComponent(date)}`,
      );
      if (res.ok) {
        const data = await res.json();
        setSlots(data.slots ?? []);
      } else {
        setSlots([]);
      }
    } finally {
      setSlotsLoading(false);
    }
  }, [orgId, date]);

  useEffect(() => {
    void loadSlots();
  }, [loadSlots]);

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setSuccess(null);
    if (!orgId || !date || !selectedSlot) {
      setError('Please select an organisation, date, and an available time slot.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await authFetch('/api/appointments', {
        method: 'POST',
        body: JSON.stringify({
          organisationId: Number(orgId),
          serviceType,
          appointmentDate: date,
          timeSlot: selectedSlot,
          notes: notes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to book appointment.');
        await loadSlots();
        return;
      }
      setSuccess(
        `Appointment requested (${data.appointment.referenceCode}). We will notify you once confirmed.`,
      );
      setNotes('');
      await Promise.all([loadData(), loadSlots()]);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (id: number) => {
    const res = await authFetch(`/api/appointments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'Cancelled' }),
    });
    if (res.ok) {
      await Promise.all([loadData(), loadSlots()]);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8 space-y-10">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
          <Calendar className="h-3.5 w-3.5" />
          Appointment Booking
        </div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
          Schedule Support with Verified Organisations
        </h1>
        <p className="text-sm text-slate-600">
          Slot availability is checked live against booked appointments in our
          database—unavailable slots cannot be booked.
        </p>
      </div>

      {!user ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3">
          <p className="text-sm text-slate-700">
            Please sign in to request or manage appointments with verified
            organisations.
          </p>
          <Link
            to="/login"
            className="inline-flex rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Sign In to Book
          </Link>
        </div>
      ) : (
        <form
          onSubmit={(e) => void handleBook(e)}
          className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5"
        >
          <h2 className="font-display text-lg font-bold text-slate-900">
            Request New Appointment
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <label
                htmlFor="apt-org"
                className="block text-xs font-semibold text-slate-700"
              >
                Verified Organisation
              </label>
              <select
                id="apt-org"
                value={orgId}
                onChange={(e) => setOrgId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900"
              >
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.city})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="apt-service"
                className="block text-xs font-semibold text-slate-700"
              >
                Service Needed
              </label>
              <input
                id="apt-service"
                type="text"
                value={serviceType}
                onChange={(e) => setServiceType(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900"
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="apt-date"
                className="block text-xs font-semibold text-slate-700"
              >
                Preferred Date
              </label>
              <input
                id="apt-date"
                type="date"
                min={todayStr}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" />
              Available Time Slots
            </div>
            {slotsLoading ? (
              <div className="text-xs text-slate-500 flex items-center gap-1.5">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Checking live availability...
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                {slots.map((slot) => (
                  <button
                    key={slot.timeSlot}
                    type="button"
                    disabled={!slot.available}
                    onClick={() => setSelectedSlot(slot.timeSlot)}
                    className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors ${
                      !slot.available
                        ? 'border-slate-200 bg-slate-100 text-slate-400 line-through cursor-not-allowed'
                        : selectedSlot === slot.timeSlot
                          ? 'border-indigo-600 bg-indigo-600 text-white cursor-pointer'
                          : 'border-slate-300 bg-white text-slate-800 hover:border-indigo-400 cursor-pointer'
                    }`}
                  >
                    {slot.timeSlot}
                    {!slot.available ? ' (Booked)' : ''}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="apt-notes"
              className="block text-xs font-semibold text-slate-700"
            >
              Brief Notes (optional — avoid sharing sensitive IDs)
            </label>
            <textarea
              id="apt-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Briefly mention what you would like to discuss..."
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
            disabled={submitting || !selectedSlot}
            className="rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:from-blue-700 hover:to-violet-700 disabled:opacity-60 cursor-pointer"
          >
            {submitting ? 'Submitting...' : 'Request Appointment'}
          </button>
        </form>
      )}

      {user && (
        <section className="space-y-4">
          <h2 className="font-display text-xl font-bold text-slate-900">
            Your Appointments ({appointments.length})
          </h2>
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading appointments...
            </div>
          ) : appointments.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              No appointments requested yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {appointments.map((apt) => (
                <div
                  key={apt.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-500">
                      {apt.referenceCode}
                    </span>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${badgeClass(apt.status)}`}
                    >
                      {apt.status}
                    </span>
                  </div>
                  <h3 className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                    {apt.organisationName}
                  </h3>
                  <p className="text-xs text-slate-600">
                    {apt.serviceType} · {apt.appointmentDate} at {apt.timeSlot}
                  </p>
                  {apt.organisationCity && (
                    <p className="text-xs text-slate-500">
                      {apt.organisationCity}
                      {apt.organisationPhone ? ` · ${apt.organisationPhone}` : ''}
                    </p>
                  )}
                  {apt.responseNote && (
                    <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                      <strong>Update:</strong> {apt.responseNote}
                    </p>
                  )}
                  {apt.status !== 'Cancelled' && apt.status !== 'Completed' && (
                    <button
                      type="button"
                      onClick={() => void handleCancel(apt.id)}
                      className="inline-flex items-center gap-1 pt-1 text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Cancel Appointment
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
