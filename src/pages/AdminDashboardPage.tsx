import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Eye,
  Globe,
  History,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Star,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { CommunityInsightsPanel } from '../components/CommunityInsightsPanel';
import {
  AdminActivityLogsPanel,
  AdminAppointmentsPanel,
  AdminComplaintsPanel,
  AdminVolunteersPanel,
} from '../components/AdminOperationsPanels';
import { useApp } from '../context/AppContext';
import { authFetch } from '../lib/firebase';
import type {
  AssistanceCategory,
  Organisation,
  RequestStatus,
  RequestStatusHistoryItem,
  SupportedLanguage,
} from '../types';

interface AdminStats {
  totalUsers: number;
  totalRequests: number;
  pendingRequests: number;
  approvedRequests?: number;
  inProgressRequests?: number;
  completedRequests: number;
  rejectedRequests?: number;
  verifiedOrganisations: number;
  pendingOrganisations?: number;
  rejectedOrganisations?: number;
  totalOrganisations: number;
  totalFeedback: number;
  activeLanguages: number;
}

interface MonthlyAnalyticsRow {
  month: string;
  total: number;
  pending: number;
  underReview: number;
  approved: number;
  referred: number;
  inProgress?: number;
  completed: number;
  rejected: number;
  completionRate: number;
  avgConfidence: number | null;
}

interface AdminUserRow {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string | null;
  location: string | null;
  preferredLanguage: string;
  role: string;
  organisationId?: number | null;
  createdAt: string;
}

interface AdminRequestRow {
  id: number;
  referenceCode: string;
  userId: number;
  categorySlug: string;
  title: string;
  description: string;
  originalMessage?: string;
  missingFields?: string[] | null;
  duplicateWarning?: boolean;
  originalLanguage: string;
  urgency: string;
  status: RequestStatus | string;
  location: string | null;
  contactPhone: string | null;
  aiConfidence?: number | null;
  structuredData?: Record<string, unknown> | null;
  createdAt: string;
  updatedAt?: string;
  userName: string;
  userEmail: string;
  statusHistory?: RequestStatusHistoryItem[];
}

interface AdminReferralRow {
  id: number;
  requestId: number;
  organisationId: number;
  status: string;
  notes: string | null;
  rejectionReason?: string | null;
  completionNote?: string | null;
  completionSubmittedAt?: string | null;
  respondedAt?: string | null;
  verifiedCompletedAt?: string | null;
  createdAt: string;
}

interface AdminFeedbackRow {
  id: number;
  organisationId?: number | null;
  name: string;
  email: string;
  rating: number;
  category: string;
  comment: string;
  isPublicTestimonial: boolean;
  createdAt: string;
}

interface AdminContactRow {
  id: number;
  name: string;
  email: string;
  subject: string;
  message: string;
  status?: string;
  createdAt: string;
}

interface AdminEmailLogRow {
  id: number;
  recipientEmail: string;
  templateType: string;
  subject: string;
  provider: string;
  status: string;
  errorMessage: string | null;
  createdAt: string;
}

interface AdminOverviewPayload {
  stats: AdminStats;
  monthlyAnalytics?: MonthlyAnalyticsRow[];
  emailStatus?: {
    configured: boolean;
    provider: string;
  };
  emailLogs?: AdminEmailLogRow[];
  users: AdminUserRow[];
  organisations: Organisation[];
  requests: AdminRequestRow[];
  categories: AssistanceCategory[];
  languages: SupportedLanguage[];
  feedback: AdminFeedbackRow[];
  contactMessages: AdminContactRow[];
  referrals: AdminReferralRow[];
}

type AdminTab =
  | 'requests'
  | 'organisations'
  | 'insights'
  | 'users'
  | 'config'
  | 'feedback'
  | 'complaints'
  | 'volunteers'
  | 'appointments'
  | 'logs';

const STATUS_OPTIONS: RequestStatus[] = [
  'Pending',
  'Under Review',
  'Approved',
  'Referred',
  'In Progress',
  'Completed',
  'Rejected',
];

function normalizeAdminStatus(status: string): string {
  const trimmed = String(status || '').trim();
  if (trimmed === 'Submitted' || !trimmed) return 'Pending';
  return trimmed;
}

function getAdminStatusBadgeClass(status: string): string {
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

export const AdminDashboardPage: React.FC = () => {
  const { user, authLoading, refreshBootstrap, notifications, refreshNotifications } =
    useApp();
  const navigate = useNavigate();
  const [data, setData] = useState<AdminOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>('requests');

  // Requests filter & referral modal state
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [requestQuery, setRequestQuery] = useState('');
  const [updatingRequestId, setUpdatingRequestId] = useState<number | null>(null);
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<number, boolean>>({});
  const [detailsTarget, setDetailsTarget] = useState<AdminRequestRow | null>(null);
  const [verifyingReferralId, setVerifyingReferralId] = useState<number | null>(null);
  const [showAdminNotifications, setShowAdminNotifications] = useState(false);
  const [roleDrafts, setRoleDrafts] = useState<
    Record<number, { role: string; organisationId: string }>
  >({});
  const [updatingUserId, setUpdatingUserId] = useState<number | null>(null);
  const [referralTarget, setReferralTarget] = useState<AdminRequestRow | null>(
    null,
  );
  const [selectedOrgId, setSelectedOrgId] = useState<number>(0);
  const [referralNotes, setReferralNotes] = useState('');
  const [submittingReferral, setSubmittingReferral] = useState(false);

  // Request status update with optional coordinator note modal (required for Rejected)
  const [statusReviewTarget, setStatusReviewTarget] = useState<{
    req: AdminRequestRow;
    nextStatus: string;
  } | null>(null);
  const [statusReviewNote, setStatusReviewNote] = useState('');
  const [submittingStatusReview, setSubmittingStatusReview] = useState(false);

  // Organisation verification filter & rejection reason modal
  const [orgFilter, setOrgFilter] = useState<
    'all' | 'pending' | 'approved' | 'rejected'
  >('all');
  const [rejectOrgTarget, setRejectOrgTarget] = useState<Organisation | null>(
    null,
  );
  const [rejectOrgReason, setRejectOrgReason] = useState('');
  const [submittingOrgDecision, setSubmittingOrgDecision] = useState(false);

  // Admin email response state
  const [responseTarget, setResponseTarget] = useState<AdminRequestRow | null>(
    null,
  );
  const [responseMessage, setResponseMessage] = useState('');
  const [sendingResponse, setSendingResponse] = useState(false);
  const [replyingContactId, setReplyingContactId] = useState<number | null>(
    null,
  );
  const [contactReplyText, setContactReplyText] = useState('');
  const [sendingContactReply, setSendingContactReply] = useState(false);

  // Add & edit organisation form state
  const [showAddOrg, setShowAddOrg] = useState(false);
  const [newOrg, setNewOrg] = useState({
    name: '',
    categorySlug: 'medical-assistance',
    description: '',
    address: '',
    city: '',
    state: '',
    phone: '',
    email: '',
    website: '',
    latitude: '',
    longitude: '',
    servicesOffered: '',
    eligibilityCriteria: '',
    isVerified: false,
  });
  const [creatingOrg, setCreatingOrg] = useState(false);
  const [editOrgTarget, setEditOrgTarget] = useState<Organisation | null>(null);
  const [editOrgForm, setEditOrgForm] = useState({
    name: '',
    categorySlug: 'medical-assistance',
    description: '',
    address: '',
    city: '',
    state: '',
    phone: '',
    email: '',
    website: '',
    latitude: '',
    longitude: '',
    servicesOffered: '',
    eligibilityCriteria: '',
  });
  const [savingEditOrg, setSavingEditOrg] = useState(false);
  const [reportMonth, setReportMonth] = useState('');
  const [downloadingReport, setDownloadingReport] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/admin/overview');
      if (res.status === 403) {
        navigate('/dashboard', {
          replace: true,
          state: {
            accessDenied:
              'Access Denied: Only authorized administrators can access the Admin Dashboard.',
          },
        });
        return;
      }
      if (res.status === 401) {
        navigate('/admin/login', { replace: true });
        return;
      }
      const payload = (await res.json()) as AdminOverviewPayload & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error || 'Unable to load admin overview.');
      }
      setData(payload);
      const nextDrafts: Record<number, { role: string; organisationId: string }> = {};
      for (const u of payload.users ?? []) {
        nextDrafts[u.id] = {
          role: u.role,
          organisationId: u.organisationId ? String(u.organisationId) : '',
        };
      }
      setRoleDrafts(nextDrafts);
      const firstVerified = (payload.organisations ?? []).find(
        (o) => o.isVerified && o.verificationStatus === 'approved',
      );
      if (firstVerified) {
        setSelectedOrgId((prev) => (prev === 0 ? firstVerified.id : prev));
      }
      void refreshNotifications();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load admin console.',
      );
    } finally {
      setLoading(false);
    }
  }, [navigate, refreshNotifications]);

  useEffect(() => {
    if (user?.role === 'admin') {
      void loadOverview();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [user, authLoading, loadOverview]);

  useEffect(() => {
    if (!authLoading && user && user.role !== 'admin') {
      const timer = window.setTimeout(() => {
        navigate('/dashboard', {
          replace: true,
          state: {
            accessDenied:
              'Access Denied: Only authorized administrators can access the Admin Dashboard.',
          },
        });
      }, 1400);
      return () => window.clearTimeout(timer);
    }
  }, [authLoading, user, navigate]);

  const orgNameMap = useMemo(() => {
    const map = new Map<number, Organisation>();
    for (const o of data?.organisations ?? []) map.set(o.id, o);
    return map;
  }, [data?.organisations]);

  const verifiedApprovedOrgs = useMemo(
    () =>
      (data?.organisations ?? []).filter(
        (o) => o.isVerified && o.verificationStatus === 'approved',
      ),
    [data?.organisations],
  );

  const filteredOrganisations = useMemo(() => {
    const list = data?.organisations ?? [];
    if (orgFilter === 'all') return list;
    return list.filter((o) => {
      const st = o.verificationStatus || (o.isVerified ? 'approved' : 'pending');
      return st === orgFilter;
    });
  }, [data?.organisations, orgFilter]);

  const filteredRequests = useMemo(() => {
    const list = data?.requests ?? [];
    const q = requestQuery.trim().toLowerCase();
    return list.filter((r) => {
      if (statusFilter !== 'all' && normalizeAdminStatus(r.status) !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        r.referenceCode.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.userName.toLowerCase().includes(q) ||
        r.userEmail.toLowerCase().includes(q) ||
        (r.location || '').toLowerCase().includes(q)
      );
    });
  }, [data?.requests, statusFilter, requestQuery]);

  if (authLoading || loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading HelpBridge Admin Console...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/admin/login" replace />;
  }

  if (user.role !== 'admin') {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-700 border border-red-200">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Access Denied
        </h1>
        <p className="text-sm text-slate-600">
          You do not have administrator permissions to view the Admin
          Dashboard. Redirecting you to your User Dashboard...
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link
            to="/dashboard"
            className="rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-5 py-2.5 text-sm font-semibold text-white"
          >
            Go to User Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const commitStatusChange = async (
    requestId: number,
    status: string,
    note?: string,
  ): Promise<boolean> => {
    setActionMsg(null);
    setError(null);
    setUpdatingRequestId(requestId);
    try {
      const res = await authFetch(`/api/admin/requests/${requestId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, note: note || undefined }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Failed to update status.');
      const refCode = payload.request?.referenceCode || `Request #${requestId}`;
      setActionMsg(
        payload.emailSent
          ? `${refCode} updated to "${status}". Status history recorded, in-app notification saved, and notification email sent.`
          : `${refCode} updated to "${status}". Status history recorded and in-app notification saved.${payload.emailError ? ` (Email not sent: ${payload.emailError})` : ''}`,
      );
      setExpandedHistoryIds((prev) => ({ ...prev, [requestId]: true }));
      await loadOverview();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
      return false;
    } finally {
      setUpdatingRequestId(null);
    }
  };

  const handleStatusSelect = (req: AdminRequestRow, nextStatus: string) => {
    if (nextStatus === normalizeAdminStatus(req.status)) return;
    if (nextStatus === 'Rejected') {
      setStatusReviewTarget({ req, nextStatus });
      setStatusReviewNote('');
      return;
    }
    void commitStatusChange(req.id, nextStatus);
  };

  const handleConfirmStatusReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusReviewTarget) return;
    setSubmittingStatusReview(true);
    try {
      const ok = await commitStatusChange(
        statusReviewTarget.req.id,
        statusReviewTarget.nextStatus,
        statusReviewNote.trim(),
      );
      if (ok) {
        setStatusReviewTarget(null);
        setStatusReviewNote('');
      }
    } finally {
      setSubmittingStatusReview(false);
    }
  };

  const handleAssignReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!referralTarget || !selectedOrgId) return;
    setSubmittingReferral(true);
    setActionMsg(null);
    setError(null);
    try {
      const res = await authFetch('/api/admin/referrals', {
        method: 'POST',
        body: JSON.stringify({
          requestId: referralTarget.id,
          organisationId: selectedOrgId,
          notes: referralNotes,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Referral failed.');
      const orgName = orgNameMap.get(selectedOrgId)?.name || 'organisation';
      const orgReps = Number(payload.orgRepsNotified ?? 0);
      const userChannel = payload.emailSent ? 'in-app & email' : 'in-app';
      const orgChannel = payload.orgEmailSent
        ? `${orgReps} rep(s) + org email`
        : `${orgReps} rep(s) in-app (email unconfigured/unavailable)`;
      setActionMsg(
        `Assigned ${referralTarget.referenceCode} to ${orgName}. User notified (${userChannel}). Organisation notified (${orgChannel}).`,
      );
      setReferralTarget(null);
      setReferralNotes('');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Referral error.');
    } finally {
      setSubmittingReferral(false);
    }
  };

  const handleVerifyReferralCompletion = async (
    referralId: number,
    referenceCode: string,
  ) => {
    setVerifyingReferralId(referralId);
    setActionMsg(null);
    setError(null);
    try {
      const res = await authFetch(
        `/api/admin/referrals/${referralId}/verify-completion`,
        { method: 'POST' },
      );
      const payload = await res.json();
      if (!res.ok)
        throw new Error(payload.error || 'Unable to verify completion.');
      setActionMsg(
        payload.emailSent
          ? `Verified completion for ${referenceCode}. Request marked Completed, user invited to leave feedback, and email sent.`
          : `Verified completion for ${referenceCode}. Request marked Completed and in-app notifications sent (feedback link enabled).`,
      );
      await loadOverview();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Completion verification failed.',
      );
    } finally {
      setVerifyingReferralId(null);
    }
  };

  const handleSendRequestResponse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!responseTarget || !responseMessage.trim()) return;
    setSendingResponse(true);
    setActionMsg(null);
    setError(null);
    try {
      const res = await authFetch(
        `/api/admin/requests/${responseTarget.id}/respond`,
        {
          method: 'POST',
          body: JSON.stringify({ message: responseMessage.trim() }),
        },
      );
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Unable to send response.');
      setActionMsg(
        payload.emailSent
          ? `Sent response notification and email to ${responseTarget.userEmail}.`
          : `Saved in-app notification for ${responseTarget.userName} (email provider not configured or failed).`,
      );
      setResponseTarget(null);
      setResponseMessage('');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Response failed.');
    } finally {
      setSendingResponse(false);
    }
  };

  const handleSendContactReply = async (e: React.FormEvent, msgId: number) => {
    e.preventDefault();
    if (!contactReplyText.trim()) return;
    setSendingContactReply(true);
    setActionMsg(null);
    setError(null);
    try {
      const res = await authFetch(`/api/admin/contact/${msgId}/respond`, {
        method: 'POST',
        body: JSON.stringify({ message: contactReplyText.trim() }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Unable to send reply email.');
      setActionMsg('Email reply sent to the contact inquirer.');
      setReplyingContactId(null);
      setContactReplyText('');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reply failed.');
    } finally {
      setSendingContactReply(false);
    }
  };

  const handleOrgDecision = async (
    orgId: number,
    decision: 'approved' | 'rejected' | 'pending',
    reason?: string,
  ) => {
    setActionMsg(null);
    setError(null);
    try {
      const res = await authFetch(`/api/admin/organisations/${orgId}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({ decision, reason }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Verification update failed.');
      setActionMsg(
        decision === 'approved'
          ? 'Organisation approved and added to verified recommendations & Nearby Help.'
          : decision === 'rejected'
            ? 'Organisation rejected and excluded from recommendations.'
            : 'Organisation moved back to pending review.',
      );
      await loadOverview();
      await refreshBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleConfirmRejectOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectOrgTarget || !rejectOrgReason.trim()) return;
    setSubmittingOrgDecision(true);
    try {
      await handleOrgDecision(
        rejectOrgTarget.id,
        'rejected',
        rejectOrgReason.trim(),
      );
      setRejectOrgTarget(null);
      setRejectOrgReason('');
    } finally {
      setSubmittingOrgDecision(false);
    }
  };

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingOrg(true);
    setActionMsg(null);
    try {
      const res = await authFetch('/api/admin/organisations', {
        method: 'POST',
        body: JSON.stringify(newOrg),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Could not add organisation.');
      setActionMsg(`Added organisation "${payload.organisation.name}".`);
      setShowAddOrg(false);
      setNewOrg({
        name: '',
        categorySlug: 'medical-assistance',
        description: '',
        address: '',
        city: '',
        state: '',
        phone: '',
        email: '',
        website: '',
        latitude: '',
        longitude: '',
        servicesOffered: '',
        eligibilityCriteria: '',
        isVerified: false,
      });
      await loadOverview();
      await refreshBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Add organisation failed.');
    } finally {
      setCreatingOrg(false);
    }
  };

  const openEditOrg = (org: Organisation) => {
    setEditOrgTarget(org);
    setEditOrgForm({
      name: org.name,
      categorySlug: org.categorySlug,
      description: org.description,
      address: org.address,
      city: org.city,
      state: org.state,
      phone: org.phone,
      email: org.email || '',
      website: org.website || '',
      latitude: String(org.latitude),
      longitude: String(org.longitude),
      servicesOffered: Array.isArray(org.servicesOffered)
        ? org.servicesOffered.join(', ')
        : '',
      eligibilityCriteria: org.eligibilityCriteria || '',
    });
  };

  const handleSaveEditOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editOrgTarget) return;
    setSavingEditOrg(true);
    setActionMsg(null);
    setError(null);
    try {
      const res = await authFetch(`/api/admin/organisations/${editOrgTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify(editOrgForm),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Could not update organisation.');
      setActionMsg(`Updated organisation "${payload.organisation.name}".`);
      setEditOrgTarget(null);
      await loadOverview();
      await refreshBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update organisation failed.');
    } finally {
      setSavingEditOrg(false);
    }
  };

  const handleUpdateUserRole = async (userId: number) => {
    const draft = roleDrafts[userId];
    if (!draft) return;
    if (draft.role === 'organisation' && !draft.organisationId) {
      setError('Select a linked organisation before assigning the Organisation role.');
      return;
    }
    setUpdatingUserId(userId);
    setActionMsg(null);
    setError(null);
    try {
      const res = await authFetch(`/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({
          role: draft.role,
          organisationId:
            draft.role === 'organisation' ? Number(draft.organisationId) : null,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Role update failed.');
      setActionMsg(
        draft.role === 'organisation'
          ? `Updated ${payload.user.email} to Organisation representative.`
          : `Updated ${payload.user.email} to role "${draft.role}".`,
      );
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Role update failed.');
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleToggleCategory = async (cat: AssistanceCategory) => {
    try {
      const res = await authFetch(`/api/admin/categories/${cat.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !cat.isActive }),
      });
      if (!res.ok) throw new Error('Category update failed.');
      await loadOverview();
      await refreshBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleToggleLanguage = async (
    lang: SupportedLanguage,
    field: 'isActive' | 'voiceInputSupported' | 'ttsSupported',
  ) => {
    try {
      const res = await authFetch(`/api/admin/languages/${lang.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ [field]: !lang[field] }),
      });
      if (!res.ok) throw new Error('Language update failed.');
      await loadOverview();
      await refreshBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Language update failed.');
    }
  };

  const handleToggleTestimonial = async (fb: AdminFeedbackRow) => {
    try {
      const res = await authFetch(`/api/admin/feedback/${fb.id}/testimonial`, {
        method: 'PATCH',
        body: JSON.stringify({
          isPublicTestimonial: !fb.isPublicTestimonial,
        }),
      });
      if (!res.ok) throw new Error('Feedback update failed.');
      await loadOverview();
      await refreshBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleDownloadReport = async (monthOverride?: string) => {
    setDownloadingReport(true);
    const monthParam = monthOverride !== undefined ? monthOverride : reportMonth;
    try {
      const urlPath = monthParam
        ? `/api/admin/report?month=${encodeURIComponent(monthParam)}`
        : '/api/admin/report';
      const res = await authFetch(urlPath);
      if (!res.ok) throw new Error('Report export failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `helpbridge-report-${monthParam || new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloadingReport(false);
    }
  };

  const stats = data?.stats;
  const monthlyAnalytics = data?.monthlyAnalytics ?? [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-sm font-semibold text-indigo-600">
            Administration &amp; Operations
          </p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
            HelpBridge AI Admin Console
          </h1>
          <p className="text-sm text-slate-600">
            Review assistance requests, approve or reject NGOs, assign verified
            referrals, and export monthly CSV analytics.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowAdminNotifications((prev) => !prev)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Bell className="h-4 w-4 text-indigo-600" />
            Notifications ({notifications.filter((n) => !n.isRead).length} unread)
          </button>
          <select
            aria-label="Select month for CSV export"
            value={reportMonth}
            onChange={(e) => setReportMonth(e.target.value)}
            className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            <option value="">All Months (Full Export)</option>
            {monthlyAnalytics.map((m) => (
              <option key={m.month} value={m.month}>
                {m.month} ({m.total} cases)
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={downloadingReport}
            onClick={() => void handleDownloadReport()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            {downloadingReport ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Export CSV Report
          </button>
        </div>
      </div>

      {showAdminNotifications && (
        <div className="rounded-2xl border border-indigo-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
              <Bell className="h-4 w-4 text-indigo-600" />
              Admin &amp; Referral Alerts ({notifications.length})
            </h2>
            <button
              type="button"
              onClick={() => setShowAdminNotifications(false)}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Close
            </button>
          </div>
          {notifications.length === 0 ? (
            <p className="text-xs text-slate-500">
              No referral alerts yet. You will be notified when organisations
              accept, reject, or submit completion updates.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
              {notifications.slice(0, 10).map((n) => (
                <div key={n.id} className="py-2.5 text-xs space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      {n.title}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {new Date(n.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-slate-600">{n.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}
      {actionMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
          {actionMsg}
        </div>
      )}

      {/* Database KPI Cards */}
      {stats && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">
              Registered Users
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {stats.totalUsers}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">
              Total Requests
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-indigo-700 tabular-nums">
              {stats.totalRequests}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">
              Pending Requests
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-amber-600 tabular-nums">
              {stats.pendingRequests}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">
              Completed Requests
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-emerald-600 tabular-nums">
              {stats.completedRequests}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">
              Verified NGOs
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {stats.verifiedOrganisations}/{stats.totalOrganisations}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">
              Active Languages
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {stats.activeLanguages}
            </div>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            {
              id: 'requests',
              label: `Requests & Referrals (${data?.requests.length ?? 0})`,
              icon: Send,
            },
            {
              id: 'organisations',
              label: `Organisations (${data?.organisations.length ?? 0})`,
              icon: Building2,
            },
            { id: 'insights', label: 'Community Insights', icon: BarChart3 },
            {
              id: 'users',
              label: `Users (${data?.users.length ?? 0})`,
              icon: Users,
            },
            {
              id: 'config',
              label: 'Categories & 23 Languages',
              icon: Globe,
            },
            {
              id: 'feedback',
              label: `Feedback & Contact (${(data?.feedback.length ?? 0) + (data?.contactMessages.length ?? 0)})`,
              icon: MessageSquare,
            },
            { id: 'complaints', label: 'Complaints', icon: ShieldAlert },
            { id: 'volunteers', label: 'Volunteers', icon: Users },
            { id: 'appointments', label: 'Appointments', icon: CheckCircle2 },
            { id: 'logs', label: 'Activity Logs', icon: ShieldCheck },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Requests & Referrals */}
      {activeTab === 'requests' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <input
              type="text"
              value={requestQuery}
              onChange={(e) => setRequestQuery(e.target.value)}
              placeholder="Search by reference code, applicant, or city..."
              className="w-full sm:max-w-sm rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm"
            >
              <option value="all">All Statuses</option>
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          {filteredRequests.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
              No assistance requests match this filter yet.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredRequests.map((req) => {
                const reqReferrals = (data?.referrals ?? []).filter(
                  (rf) => rf.requestId === req.id,
                );
                const displayStatus = normalizeAdminStatus(req.status);
                const isUpdating = updatingRequestId === req.id;
                const history = req.statusHistory ?? [];
                const historyOpen = Boolean(expandedHistoryIds[req.id]);
                return (
                  <div
                    key={req.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3"
                  >
                    <div className="flex flex-col justify-between gap-3 md:flex-row md:items-start">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-semibold text-indigo-700 tabular-nums">
                            {req.referenceCode}
                          </span>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${getAdminStatusBadgeClass(
                              displayStatus,
                            )}`}
                          >
                            {displayStatus}
                          </span>
                          <span>·</span>
                          <span className="capitalize">
                            {req.categorySlug.replace(/-/g, ' ')}
                          </span>
                          <span>·</span>
                          <span className="font-semibold uppercase text-slate-700">
                            {req.urgency}
                          </span>
                          <span>·</span>
                          <span>Lang: {req.originalLanguage.toUpperCase()}</span>
                        </div>
                        <h3 className="font-display text-base font-semibold text-slate-900">
                          {req.title}
                        </h3>
                        <p className="text-xs text-slate-600">
                          Applicant:{' '}
                          <span className="font-medium text-slate-900">
                            {req.userName}
                          </span>{' '}
                          ({req.userEmail})
                          {req.location ? ` · ${req.location}` : ''}
                          {req.contactPhone ? ` · ${req.contactPhone}` : ''}
                        </p>
                        <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            Submitted:{' '}
                            {new Date(req.createdAt).toLocaleString()}
                          </span>
                          {req.updatedAt && (
                            <>
                              <span>·</span>
                              <span>
                                Last updated:{' '}
                                {new Date(req.updatedAt).toLocaleString()}
                              </span>
                            </>
                          )}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setDetailsTarget(req)}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View Details
                        </button>
                        {displayStatus === 'Pending' && (
                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() => void commitStatusChange(req.id, 'Under Review')}
                            className="min-h-[38px] rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100 cursor-pointer disabled:opacity-60"
                          >
                            Review
                          </button>
                        )}
                        {(displayStatus === 'Pending' ||
                          displayStatus === 'Under Review') && (
                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() => void commitStatusChange(req.id, 'Approved')}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer disabled:opacity-60"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Approve
                          </button>
                        )}
                        {displayStatus !== 'Completed' &&
                          displayStatus !== 'Rejected' && (
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() => {
                                setStatusReviewTarget({
                                  req,
                                  nextStatus: 'Rejected',
                                });
                                setStatusReviewNote('');
                              }}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer disabled:opacity-60"
                            >
                              <X className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          )}
                        <div className="relative flex items-center gap-1.5">
                          <label
                            htmlFor={`status-select-${req.id}`}
                            className="sr-only"
                          >
                            Update status for {req.referenceCode}
                          </label>
                          <select
                            id={`status-select-${req.id}`}
                            aria-label={`Update status for ${req.referenceCode}`}
                            disabled={isUpdating}
                            value={displayStatus}
                            onChange={(e) =>
                              handleStatusSelect(req, e.target.value)
                            }
                            className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 disabled:opacity-60 cursor-pointer"
                          >
                            {STATUS_OPTIONS.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                          {isUpdating && (
                            <Loader2
                              className="h-4 w-4 animate-spin text-indigo-600"
                              aria-label="Saving status update"
                            />
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={displayStatus === 'Rejected'}
                          onClick={() => {
                            setReferralTarget(req);
                            setReferralNotes('');
                            const rejectedOrgIds = new Set(
                              reqReferrals
                                .filter((rf) => rf.status === 'Rejected')
                                .map((rf) => rf.organisationId),
                            );
                            const preferred =
                              verifiedApprovedOrgs.find(
                                (o) => !rejectedOrgIds.has(o.id),
                              ) ?? verifiedApprovedOrgs[0];
                            if (preferred) {
                              setSelectedOrgId(preferred.id);
                            }
                          }}
                          className="min-h-[38px] rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 cursor-pointer disabled:opacity-50"
                        >
                          Assign Organisation
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResponseTarget(req);
                            setResponseMessage('');
                          }}
                          className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          Send Response
                        </button>
                      </div>
                    </div>

                    <p className="text-sm text-slate-700 leading-relaxed">
                      {req.description}
                    </p>

                    {Boolean(
                      (req.structuredData as { adminReviewNote?: string } | undefined)
                        ?.adminReviewNote,
                    ) && (
                      <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700">
                        <span className="font-semibold">Latest Review Note: </span>
                        {String(
                          (
                            req.structuredData as { adminReviewNote?: string }
                          ).adminReviewNote,
                        )}
                      </div>
                    )}

                    {reqReferrals.length > 0 && (
                      <div className="border-t border-slate-100 pt-3 space-y-2">
                        <div className="text-xs font-semibold text-slate-800">
                          Assigned Referrals ({reqReferrals.length})
                        </div>
                        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                          {reqReferrals.map((rf) => {
                            const org = orgNameMap.get(rf.organisationId);
                            const rfBadge =
                              rf.status === 'Completed'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : rf.status === 'Completion Submitted'
                                  ? 'bg-teal-50 text-teal-800 border-teal-200'
                                  : rf.status === 'Accepted'
                                    ? 'bg-violet-50 text-violet-800 border-violet-200'
                                    : rf.status === 'Rejected'
                                      ? 'bg-rose-50 text-rose-800 border-rose-200'
                                      : 'bg-indigo-50 text-indigo-700 border-indigo-200';
                            return (
                              <div
                                key={rf.id}
                                className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs space-y-1.5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-semibold text-slate-900">
                                    {org?.name || `Org #${rf.organisationId}`}
                                  </span>
                                  <span
                                    className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${rfBadge}`}
                                  >
                                    {rf.status}
                                  </span>
                                </div>
                                {rf.notes && (
                                  <p className="text-slate-600">
                                    <span className="font-medium">Note:</span>{' '}
                                    {rf.notes}
                                  </p>
                                )}
                                {rf.status === 'Rejected' && rf.rejectionReason && (
                                  <p className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-rose-900">
                                    <span className="font-semibold">
                                      Rejection Reason:
                                    </span>{' '}
                                    {rf.rejectionReason}
                                  </p>
                                )}
                                {rf.completionNote && (
                                  <p className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-teal-900">
                                    <span className="font-semibold">
                                      Completion Update:
                                    </span>{' '}
                                    {rf.completionNote}
                                  </p>
                                )}
                                {rf.status === 'Completion Submitted' && (
                                  <button
                                    type="button"
                                    disabled={verifyingReferralId === rf.id}
                                    onClick={() =>
                                      void handleVerifyReferralCompletion(
                                        rf.id,
                                        req.referenceCode,
                                      )
                                    }
                                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                                  >
                                    {verifyingReferralId === rf.id ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                    )}
                                    Verify &amp; Mark Completed
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Status History Toggle & Timeline */}
                    <div className="border-t border-slate-100 pt-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedHistoryIds((prev) => ({
                            ...prev,
                            [req.id]: !prev[req.id],
                          }))
                        }
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-indigo-700 cursor-pointer"
                      >
                        <History className="h-3.5 w-3.5 text-indigo-600" />
                        Status History ({history.length})
                        {historyOpen ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>

                      {historyOpen && (
                        <div className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                          {history.length === 0 ? (
                            <p className="text-xs text-slate-500">
                              No status history entries recorded yet.
                            </p>
                          ) : (
                            <ol className="space-y-2.5">
                              {[...history].reverse().map((entry, idx) => (
                                <li
                                  key={entry.id ?? idx}
                                  className="flex flex-col gap-1 border-l-2 border-indigo-300 pl-3 text-xs"
                                >
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-semibold text-slate-900">
                                      {entry.previousStatus
                                        ? `${entry.previousStatus} → ${entry.newStatus}`
                                        : entry.newStatus}
                                    </span>
                                    <span className="text-slate-500">·</span>
                                    <span className="font-mono text-[11px] text-slate-500">
                                      {new Date(entry.createdAt).toLocaleString()}
                                    </span>
                                    {entry.changedByName && (
                                      <>
                                        <span className="text-slate-500">·</span>
                                        <span className="text-slate-600">
                                          by {entry.changedByName}
                                          {entry.changedByRole
                                            ? ` (${entry.changedByRole})`
                                            : ''}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                  {entry.note && (
                                    <p className="text-slate-600">{entry.note}</p>
                                  )}
                                </li>
                              ))}
                            </ol>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Status & Review Note Modal */}
          {statusReviewTarget && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
              <form
                onSubmit={(e) => void handleConfirmStatusReview(e)}
                className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4"
              >
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Update Status — {statusReviewTarget.req.referenceCode}
                </h3>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Status
                  </label>
                  <select
                    value={statusReviewTarget.nextStatus}
                    onChange={(e) =>
                      setStatusReviewTarget({
                        ...statusReviewTarget,
                        nextStatus: e.target.value,
                      })
                    }
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {statusReviewTarget.nextStatus === 'Rejected'
                      ? 'Rejection Reason / Coordinator Note *'
                      : 'Coordinator Review Note (Optional)'}
                  </label>
                  <textarea
                    rows={3}
                    required={statusReviewTarget.nextStatus === 'Rejected'}
                    value={statusReviewNote}
                    onChange={(e) => setStatusReviewNote(e.target.value)}
                    placeholder="Provide clear context for the applicant..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setStatusReviewTarget(null)}
                    className="min-h-[40px] rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingStatusReview}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    {submittingStatusReview && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    Save Update
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Request Details Modal */}
          {detailsTarget && (() => {
            const detailReferrals = (data?.referrals ?? []).filter(
              (rf) => rf.requestId === detailsTarget.id,
            );
            const detailHistory = detailsTarget.statusHistory ?? [];
            const detailStatus = normalizeAdminStatus(detailsTarget.status);
            return (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
                <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl space-y-4">
                  <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-semibold text-indigo-700">
                          {detailsTarget.referenceCode}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${getAdminStatusBadgeClass(
                            detailStatus,
                          )}`}
                        >
                          {detailStatus}
                        </span>
                        <span className="uppercase font-semibold text-slate-600">
                          {detailsTarget.urgency}
                        </span>
                      </div>
                      <h3 className="font-display text-lg font-bold text-slate-900 mt-1">
                        {detailsTarget.title}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDetailsTarget(null)}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
                      aria-label="Close details"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
                      <div className="font-semibold text-slate-800">
                        Applicant Contact
                      </div>
                      <div>{detailsTarget.userName}</div>
                      <div className="text-slate-600">{detailsTarget.userEmail}</div>
                      {detailsTarget.contactPhone && (
                        <div className="text-slate-600">
                          Phone: {detailsTarget.contactPhone}
                        </div>
                      )}
                      {detailsTarget.location && (
                        <div className="text-slate-600">
                          Location: {detailsTarget.location}
                        </div>
                      )}
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
                      <div className="font-semibold text-slate-800">
                        Assessment Metadata
                      </div>
                      <div className="capitalize">
                        Category: {detailsTarget.categorySlug.replace(/-/g, ' ')}
                      </div>
                      <div>
                        Language: {detailsTarget.originalLanguage.toUpperCase()}
                      </div>
                      <div>
                        Submitted:{' '}
                        {new Date(detailsTarget.createdAt).toLocaleString()}
                      </div>
                      {detailsTarget.duplicateWarning && (
                        <div className="font-semibold text-amber-700">
                          Flagged: Possible duplicate submission
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1 text-xs">
                    <div className="font-semibold text-slate-800">
                      Structured Summary
                    </div>
                    <p className="text-slate-700 leading-relaxed">
                      {detailsTarget.description}
                    </p>
                  </div>

                  {detailsTarget.originalMessage && (
                    <div className="space-y-1 text-xs">
                      <div className="font-semibold text-slate-800">
                        Original User Message
                      </div>
                      <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 italic text-slate-700">
                        “{detailsTarget.originalMessage}”
                      </p>
                    </div>
                  )}

                  {Array.isArray(detailsTarget.missingFields) &&
                    detailsTarget.missingFields.length > 0 && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                        <span className="font-semibold">
                          Missing Fields Noted at Intake:{' '}
                        </span>
                        {detailsTarget.missingFields.join(', ')}
                      </div>
                    )}

                  <div className="space-y-2 text-xs">
                    <div className="font-semibold text-slate-800">
                      Referral History ({detailReferrals.length})
                    </div>
                    {detailReferrals.length === 0 ? (
                      <p className="text-slate-500">
                        No organisations assigned yet.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {detailReferrals.map((rf) => {
                          const org = orgNameMap.get(rf.organisationId);
                          return (
                            <div
                              key={rf.id}
                              className="rounded-xl border border-slate-200 p-3 space-y-1"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-semibold text-slate-900">
                                  {org?.name || `Org #${rf.organisationId}`}
                                </span>
                                <span className="font-semibold text-indigo-700">
                                  {rf.status}
                                </span>
                              </div>
                              {rf.notes && (
                                <div className="text-slate-600">Note: {rf.notes}</div>
                              )}
                              {rf.rejectionReason && (
                                <div className="text-rose-700">
                                  Rejection Reason: {rf.rejectionReason}
                                </div>
                              )}
                              {rf.completionNote && (
                                <div className="text-teal-800">
                                  Completion Update: {rf.completionNote}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {detailHistory.length > 0 && (
                    <div className="space-y-2 text-xs">
                      <div className="font-semibold text-slate-800">
                        Status History ({detailHistory.length})
                      </div>
                      <ol className="space-y-1.5 border-l-2 border-indigo-200 pl-3">
                        {[...detailHistory].reverse().map((h, i) => (
                          <li key={h.id ?? i}>
                            <span className="font-semibold text-slate-900">
                              {h.previousStatus
                                ? `${h.previousStatus} → ${h.newStatus}`
                                : h.newStatus}
                            </span>{' '}
                            <span className="text-slate-500">
                              · {new Date(h.createdAt).toLocaleString()}
                              {h.changedByName ? ` · ${h.changedByName}` : ''}
                            </span>
                            {h.note && (
                              <div className="text-slate-600">{h.note}</div>
                            )}
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  <div className="flex justify-end pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setDetailsTarget(null)}
                      className="min-h-[40px] rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Referral Assignment Modal */}
          {referralTarget && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
              <form
                onSubmit={(e) => void handleAssignReferral(e)}
                className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4"
              >
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Assign Organisation — {referralTarget.referenceCode}
                </h3>
                <p className="text-xs text-slate-600">
                  Only verified and approved organisations can receive referrals.
                  This updates status to Referred and notifies{' '}
                  {referralTarget.userName} and the selected organisation.
                </p>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Select Verified Organisation
                  </label>
                  <select
                    value={selectedOrgId}
                    onChange={(e) => setSelectedOrgId(Number(e.target.value))}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    {verifiedApprovedOrgs.map((o) => {
                      const prevRejection = (data?.referrals ?? []).find(
                        (rf) =>
                          rf.requestId === referralTarget.id &&
                          rf.organisationId === o.id &&
                          rf.status === 'Rejected',
                      );
                      return (
                        <option key={o.id} value={o.id}>
                          {o.name} ({o.city}) ✓ Verified
                          {prevRejection ? ' — Previously Rejected' : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Coordinator Notes
                  </label>
                  <textarea
                    rows={3}
                    value={referralNotes}
                    onChange={(e) => setReferralNotes(e.target.value)}
                    placeholder="Optional intake notes or appointment contact instructions..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setReferralTarget(null)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingReferral}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    {submittingReferral && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    Assign Organisation
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Coordinator Response Modal */}
          {responseTarget && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
              <form
                onSubmit={(e) => void handleSendRequestResponse(e)}
                className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4"
              >
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Send Response — {responseTarget.referenceCode}
                </h3>
                <p className="text-xs text-slate-600">
                  Sends an in-app alert and transactional email to{' '}
                  <span className="font-medium text-slate-900">
                    {responseTarget.userName}
                  </span>{' '}
                  ({responseTarget.userEmail}).
                </p>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Coordinator Message
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={responseMessage}
                    onChange={(e) => setResponseMessage(e.target.value)}
                    placeholder="Share verification steps, NGO appointment details, or next instructions..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setResponseTarget(null)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={sendingResponse}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    {sendingResponse && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    Send Response
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Organisations & Verification */}
      {activeTab === 'organisations' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Partner NGO Verification &amp; Management
              </h2>
              <p className="text-xs text-slate-500">
                Only Approved organisations appear in Smart Recommendations,
                Nearby Verified Finder, and Referral assignment.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddOrg((prev) => !prev)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add Organisation
            </button>
          </div>

          {/* Real Database Organisation Statistics */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium text-slate-500">
                Total Organisations
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {stats?.totalOrganisations ?? data?.organisations.length ?? 0}
              </div>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
              <div className="text-xs font-medium text-emerald-800">
                Verified Organisations
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
                {stats?.verifiedOrganisations ?? 0}
              </div>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4">
              <div className="text-xs font-medium text-amber-800">
                Pending Approval
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-amber-700 tabular-nums">
                {stats?.pendingOrganisations ?? 0}
              </div>
            </div>
            <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4">
              <div className="text-xs font-medium text-rose-800">
                Rejected Organisations
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-rose-700 tabular-nums">
                {stats?.rejectedOrganisations ?? 0}
              </div>
            </div>
          </div>

          {/* Organisation Verification Filter */}
          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1 w-fit">
            {(
              [
                { id: 'all', label: `All (${data?.organisations.length ?? 0})` },
                { id: 'pending', label: `Pending Review (${stats?.pendingOrganisations ?? 0})` },
                { id: 'approved', label: `Approved (${stats?.verifiedOrganisations ?? 0})` },
                { id: 'rejected', label: `Rejected (${stats?.rejectedOrganisations ?? 0})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setOrgFilter(f.id)}
                className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  orgFilter === f.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {showAddOrg && (
            <form
              onSubmit={(e) => void handleCreateOrg(e)}
              className="rounded-2xl border border-indigo-200 bg-white p-6 space-y-4"
            >
              <h3 className="font-display text-base font-semibold text-slate-900">
                Register New Support Organisation
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  required
                  placeholder="Organisation Name"
                  value={newOrg.name}
                  onChange={(e) =>
                    setNewOrg({ ...newOrg, name: e.target.value })
                  }
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <select
                  value={newOrg.categorySlug}
                  onChange={(e) =>
                    setNewOrg({ ...newOrg, categorySlug: e.target.value })
                  }
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  {(data?.categories ?? []).map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <input
                  required
                  placeholder="Street Address"
                  value={newOrg.address}
                  onChange={(e) =>
                    setNewOrg({ ...newOrg, address: e.target.value })
                  }
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    placeholder="City"
                    value={newOrg.city}
                    onChange={(e) =>
                      setNewOrg({ ...newOrg, city: e.target.value })
                    }
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                  <input
                    required
                    placeholder="State"
                    value={newOrg.state}
                    onChange={(e) =>
                      setNewOrg({ ...newOrg, state: e.target.value })
                    }
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <input
                  required
                  placeholder="Contact Phone"
                  value={newOrg.phone}
                  onChange={(e) =>
                    setNewOrg({ ...newOrg, phone: e.target.value })
                  }
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <input
                  type="email"
                  placeholder="Contact Email (Optional)"
                  value={newOrg.email}
                  onChange={(e) =>
                    setNewOrg({ ...newOrg, email: e.target.value })
                  }
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <input
                  type="url"
                  placeholder="Official Website URL (Optional)"
                  value={newOrg.website}
                  onChange={(e) =>
                    setNewOrg({ ...newOrg, website: e.target.value })
                  }
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    type="number"
                    step="any"
                    min="-90"
                    max="90"
                    placeholder="Latitude"
                    value={newOrg.latitude}
                    onChange={(e) =>
                      setNewOrg({ ...newOrg, latitude: e.target.value })
                    }
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                  <input
                    required
                    type="number"
                    step="any"
                    min="-180"
                    max="180"
                    placeholder="Longitude"
                    value={newOrg.longitude}
                    onChange={(e) =>
                      setNewOrg({ ...newOrg, longitude: e.target.value })
                    }
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <input
                  placeholder="Services (comma-separated)"
                  value={newOrg.servicesOffered}
                  onChange={(e) =>
                    setNewOrg({ ...newOrg, servicesOffered: e.target.value })
                  }
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <input
                  placeholder="Eligibility Criteria (Optional)"
                  value={newOrg.eligibilityCriteria}
                  onChange={(e) =>
                    setNewOrg({ ...newOrg, eligibilityCriteria: e.target.value })
                  }
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <textarea
                required
                rows={2}
                placeholder="Description of services..."
                value={newOrg.description}
                onChange={(e) =>
                  setNewOrg({ ...newOrg, description: e.target.value })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newOrg.isVerified}
                  onChange={(e) =>
                    setNewOrg({ ...newOrg, isVerified: e.target.checked })
                  }
                />
                Approve as verified immediately (only after credential check)
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddOrg(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingOrg}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  {creatingOrg ? 'Saving...' : 'Save Organisation'}
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredOrganisations.map((org) => {
              const vStatus =
                org.verificationStatus || (org.isVerified ? 'approved' : 'pending');
              return (
                <div
                  key={org.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <h3 className="font-display text-base font-semibold text-slate-900">
                        {org.name}
                      </h3>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        {vStatus === 'approved' ? (
                          <span className="font-semibold text-emerald-700 inline-flex items-center gap-1">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Approved &amp; Verified
                          </span>
                        ) : vStatus === 'rejected' ? (
                          <span className="font-semibold text-rose-700 inline-flex items-center gap-1">
                            <XCircle className="h-3.5 w-3.5" />
                            Rejected
                          </span>
                        ) : (
                          <span className="font-semibold text-amber-700">
                            Pending Verification
                          </span>
                        )}
                        <span>·</span>
                        <span>
                          {org.city}, {org.state} · {org.phone}
                        </span>
                        {(!Number.isFinite(org.latitude) ||
                          !Number.isFinite(org.longitude) ||
                          (org.latitude === 0 && org.longitude === 0)) && (
                          <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                            Missing Coordinates
                          </span>
                        )}
                        {typeof org.averageRating === 'number' &&
                          org.averageRating > 0 && (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-0.5 font-mono font-semibold text-amber-700">
                                <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                                {org.averageRating} ({org.reviewCount ?? 0})
                              </span>
                            </>
                          )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditOrg(org)}
                        className="min-h-[36px] rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                      >
                        Edit
                      </button>
                      {vStatus !== 'approved' && (
                        <button
                          type="button"
                          onClick={() => void handleOrgDecision(org.id, 'approved')}
                          className="min-h-[36px] rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                        >
                          Approve
                        </button>
                      )}
                      {vStatus !== 'rejected' && (
                        <button
                          type="button"
                          onClick={() => {
                            setRejectOrgTarget(org);
                            setRejectOrgReason('');
                          }}
                          className="min-h-[36px] rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                        >
                          Reject
                        </button>
                      )}
                      {vStatus !== 'pending' && (
                        <button
                          type="button"
                          onClick={() => void handleOrgDecision(org.id, 'pending')}
                          className="min-h-[36px] rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                          Reset Pending
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {org.description}
                  </p>
                  {vStatus === 'rejected' && org.rejectionReason && (
                    <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-900">
                      <strong>Rejection Reason:</strong> {org.rejectionReason}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Edit Organisation Modal */}
          {editOrgTarget && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
              <form
                onSubmit={(e) => void handleSaveEditOrg(e)}
                className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-lg font-bold text-slate-900">
                    Edit Organisation — {editOrgTarget.name}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditOrgTarget(null)}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
                    aria-label="Close edit modal"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    required
                    placeholder="Organisation Name"
                    value={editOrgForm.name}
                    onChange={(e) =>
                      setEditOrgForm({ ...editOrgForm, name: e.target.value })
                    }
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                  <select
                    value={editOrgForm.categorySlug}
                    onChange={(e) =>
                      setEditOrgForm({
                        ...editOrgForm,
                        categorySlug: e.target.value,
                      })
                    }
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    {(data?.categories ?? []).map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <input
                    required
                    placeholder="Street Address"
                    value={editOrgForm.address}
                    onChange={(e) =>
                      setEditOrgForm({ ...editOrgForm, address: e.target.value })
                    }
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      required
                      placeholder="City"
                      value={editOrgForm.city}
                      onChange={(e) =>
                        setEditOrgForm({ ...editOrgForm, city: e.target.value })
                      }
                      className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                    <input
                      required
                      placeholder="State"
                      value={editOrgForm.state}
                      onChange={(e) =>
                        setEditOrgForm({ ...editOrgForm, state: e.target.value })
                      }
                      className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <input
                    required
                    placeholder="Phone"
                    value={editOrgForm.phone}
                    onChange={(e) =>
                      setEditOrgForm({ ...editOrgForm, phone: e.target.value })
                    }
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                  <input
                    type="email"
                    placeholder="Email (Optional)"
                    value={editOrgForm.email}
                    onChange={(e) =>
                      setEditOrgForm({ ...editOrgForm, email: e.target.value })
                    }
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                  <input
                    type="url"
                    placeholder="Website URL (Optional)"
                    value={editOrgForm.website}
                    onChange={(e) =>
                      setEditOrgForm({ ...editOrgForm, website: e.target.value })
                    }
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      required
                      type="number"
                      step="any"
                      min="-90"
                      max="90"
                      placeholder="Latitude"
                      value={editOrgForm.latitude}
                      onChange={(e) =>
                        setEditOrgForm({
                          ...editOrgForm,
                          latitude: e.target.value,
                        })
                      }
                      className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                    <input
                      required
                      type="number"
                      step="any"
                      min="-180"
                      max="180"
                      placeholder="Longitude"
                      value={editOrgForm.longitude}
                      onChange={(e) =>
                        setEditOrgForm({
                          ...editOrgForm,
                          longitude: e.target.value,
                        })
                      }
                      className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <input
                    placeholder="Services (comma-separated)"
                    value={editOrgForm.servicesOffered}
                    onChange={(e) =>
                      setEditOrgForm({
                        ...editOrgForm,
                        servicesOffered: e.target.value,
                      })
                    }
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                  <input
                    placeholder="Eligibility Criteria"
                    value={editOrgForm.eligibilityCriteria}
                    onChange={(e) =>
                      setEditOrgForm({
                        ...editOrgForm,
                        eligibilityCriteria: e.target.value,
                      })
                    }
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <textarea
                  required
                  rows={3}
                  placeholder="Description of services..."
                  value={editOrgForm.description}
                  onChange={(e) =>
                    setEditOrgForm({
                      ...editOrgForm,
                      description: e.target.value,
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditOrgTarget(null)}
                    className="min-h-[40px] rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEditOrg}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    {savingEditOrg && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Reject Organisation Modal */}
          {rejectOrgTarget && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
              <form
                onSubmit={(e) => void handleConfirmRejectOrg(e)}
                className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4"
              >
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Reject Organisation — {rejectOrgTarget.name}
                </h3>
                <p className="text-xs text-slate-600">
                  Rejected organisations are immediately excluded from Smart
                  Recommendations, Nearby Help, and NGO Referrals.
                </p>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Rejection Reason *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={rejectOrgReason}
                    onChange={(e) => setRejectOrgReason(e.target.value)}
                    placeholder="e.g., Missing NGO registration documents or unverified contact helpline..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setRejectOrgTarget(null)}
                    className="min-h-[40px] rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingOrgDecision}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
                  >
                    {submittingOrgDecision && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    Confirm Rejection
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Community Insights & Monthly Analytics */}
      {activeTab === 'insights' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Monthly Analytics &amp; Operational Reports
                </h2>
                <p className="text-xs text-slate-500">
                  Month-by-month request volume, resolution breakdown, and CSV
                  export per reporting period.
                </p>
              </div>
              <button
                type="button"
                disabled={downloadingReport}
                onClick={() => void handleDownloadReport('')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Download All Months CSV
              </button>
            </div>

            {monthlyAnalytics.length === 0 ? (
              <p className="text-sm text-slate-500">
                Monthly report rows will populate automatically as assistance
                requests are logged.
              </p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Month</th>
                    <th className="py-2 pr-3 font-medium">Total</th>
                    <th className="py-2 pr-3 font-medium">Pending</th>
                    <th className="py-2 pr-3 font-medium">Under Review</th>
                    <th className="py-2 pr-3 font-medium">Approved</th>
                    <th className="py-2 pr-3 font-medium">Referred</th>
                    <th className="py-2 pr-3 font-medium">In Progress</th>
                    <th className="py-2 pr-3 font-medium">Completed</th>
                    <th className="py-2 pr-3 font-medium">Rejected</th>
                    <th className="py-2 pr-3 font-medium">Completion %</th>
                    <th className="py-2 pr-3 font-medium">Avg AI Score</th>
                    <th className="py-2 text-right font-medium">Report</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {monthlyAnalytics.map((m) => (
                    <tr key={m.month} className="hover:bg-slate-50/60">
                      <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900">
                        {m.month}
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-indigo-700 tabular-nums">
                        {m.total}
                      </td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums">
                        {m.pending}
                      </td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums">
                        {m.underReview}
                      </td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums">
                        {m.approved}
                      </td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums">
                        {m.referred}
                      </td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums">
                        {m.inProgress ?? 0}
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-emerald-700 tabular-nums">
                        {m.completed}
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-rose-700 tabular-nums">
                        {m.rejected}
                      </td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums">
                        {m.completionRate}%
                      </td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums">
                        {m.avgConfidence !== null ? `${m.avgConfidence}%` : '—'}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => void handleDownloadReport(m.month)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Download className="h-3 w-3" />
                          CSV
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <CommunityInsightsPanel />
        </div>
      )}

      {/* TAB 4: Users & Roles */}
      {activeTab === 'users' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-4 font-medium">Name</th>
                <th className="py-2 pr-4 font-medium">Email</th>
                <th className="py-2 pr-4 font-medium">Location</th>
                <th className="py-2 pr-4 font-medium">Language</th>
                <th className="py-2 pr-4 font-medium">Role</th>
                <th className="py-2 pr-4 font-medium">Linked Organisation</th>
                <th className="py-2 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.users ?? []).map((u) => {
                const draft = roleDrafts[u.id] ?? {
                  role: u.role,
                  organisationId: u.organisationId
                    ? String(u.organisationId)
                    : '',
                };
                const changed =
                  draft.role !== u.role ||
                  (draft.role === 'organisation' &&
                    draft.organisationId !==
                      (u.organisationId ? String(u.organisationId) : ''));
                return (
                  <tr key={u.id}>
                    <td className="py-3 pr-4 font-semibold text-slate-900">
                      {u.fullName}
                    </td>
                    <td className="py-3 pr-4 text-slate-600">{u.email}</td>
                    <td className="py-3 pr-4 text-slate-600">
                      {u.location || '—'}
                    </td>
                    <td className="py-3 pr-4 font-mono uppercase text-slate-600">
                      {u.preferredLanguage}
                    </td>
                    <td className="py-3 pr-4">
                      {u.id === user.id ? (
                        <span className="font-semibold capitalize text-indigo-700">
                          {u.role}
                        </span>
                      ) : (
                        <select
                          aria-label={`Role for ${u.email}`}
                          value={draft.role}
                          onChange={(e) =>
                            setRoleDrafts((prev) => ({
                              ...prev,
                              [u.id]: {
                                role: e.target.value,
                                organisationId:
                                  e.target.value === 'organisation'
                                    ? draft.organisationId
                                    : '',
                              },
                            }))
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                        >
                          <option value="user">User</option>
                          <option value="organisation">Organisation Rep</option>
                          <option value="admin">Admin</option>
                        </select>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      {u.id !== user.id && draft.role === 'organisation' ? (
                        <select
                          aria-label={`Organisation for ${u.email}`}
                          value={draft.organisationId}
                          onChange={(e) =>
                            setRoleDrafts((prev) => ({
                              ...prev,
                              [u.id]: {
                                ...draft,
                                organisationId: e.target.value,
                              },
                            }))
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                        >
                          <option value="">Select Organisation...</option>
                          {(data?.organisations ?? []).map((o) => (
                            <option key={o.id} value={String(o.id)}>
                              {o.name} ({o.verificationStatus || (o.isVerified ? 'approved' : 'pending')})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-slate-500">
                          {u.organisationId
                            ? orgNameMap.get(u.organisationId)?.name ||
                              `Org #${u.organisationId}`
                            : '—'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 text-right">
                      {u.id === user.id ? (
                        <span className="text-slate-400">Current Admin</span>
                      ) : (
                        <button
                          type="button"
                          disabled={updatingUserId === u.id || !changed}
                          onClick={() => void handleUpdateUserRole(u.id)}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                        >
                          {updatingUserId === u.id ? 'Saving...' : 'Save Role'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 5: Categories & 23 Supported Languages */}
      {activeTab === 'config' && (
        <div className="space-y-8">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Assistance Categories (8 Core Services)
            </h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {(data?.categories ?? []).map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-4 rounded-xl border border-slate-100 bg-slate-50 p-4"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {c.name}
                    </div>
                    <div className="text-xs text-slate-500">
                      SLA: {c.responseSla}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleToggleCategory(c)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                      c.isActive
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {c.isActive ? 'Active' : 'Disabled'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 overflow-x-auto">
            <h2 className="font-display text-lg font-bold text-slate-900">
              23 Supported Languages &amp; Voice Capabilities
            </h2>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Language</th>
                  <th className="py-2 pr-3 font-medium">Native Name</th>
                  <th className="py-2 pr-3 font-medium">BCP-47</th>
                  <th className="py-2 pr-3 font-medium">Voice Input</th>
                  <th className="py-2 pr-3 font-medium">TTS Speech</th>
                  <th className="py-2 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.languages ?? []).map((lang) => (
                  <tr key={lang.id}>
                    <td className="py-2.5 pr-3 font-semibold text-slate-900">
                      {lang.name}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700">
                      {lang.nativeName}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-slate-500">
                      {lang.bcp47}
                    </td>
                    <td className="py-2.5 pr-3">
                      <button
                        type="button"
                        onClick={() =>
                          void handleToggleLanguage(lang, 'voiceInputSupported')
                        }
                        className={`rounded-md px-2 py-1 font-semibold cursor-pointer ${
                          lang.voiceInputSupported
                            ? 'bg-indigo-50 text-indigo-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {lang.voiceInputSupported ? 'Supported' : 'Text Only'}
                      </button>
                    </td>
                    <td className="py-2.5 pr-3">
                      <button
                        type="button"
                        onClick={() =>
                          void handleToggleLanguage(lang, 'ttsSupported')
                        }
                        className={`rounded-md px-2 py-1 font-semibold cursor-pointer ${
                          lang.ttsSupported
                            ? 'bg-indigo-50 text-indigo-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {lang.ttsSupported ? 'Supported' : 'Silent'}
                      </button>
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          void handleToggleLanguage(lang, 'isActive')
                        }
                        className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                          lang.isActive
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {lang.isActive ? 'Enabled' : 'Hidden'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 6: Feedback & Contact Inquiries */}
      {activeTab === 'feedback' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Submitted Feedback &amp; Testimonials
            </h2>
            {(data?.feedback ?? []).length === 0 ? (
              <p className="text-sm text-slate-500">No feedback submitted yet.</p>
            ) : (
              <div className="space-y-3">
                {(data?.feedback ?? []).map((fb) => (
                  <div
                    key={fb.id}
                    className="rounded-xl border border-slate-100 bg-slate-50 p-4 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {fb.name} · {fb.rating}/5 · {fb.category}
                        {fb.organisationId
                          ? ` · ${orgNameMap.get(fb.organisationId)?.name || `Org #${fb.organisationId}`}`
                          : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleToggleTestimonial(fb)}
                        className={`rounded-lg px-2.5 py-1 font-semibold cursor-pointer ${
                          fb.isPublicTestimonial
                            ? 'bg-emerald-600 text-white'
                            : 'border border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        {fb.isPublicTestimonial
                          ? 'Published on Home'
                          : 'Feature as Testimonial'}
                      </button>
                    </div>
                    <p className="text-slate-700 text-sm">&ldquo;{fb.comment}&rdquo;</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Contact Us Inquiries
              </h2>
              {data?.emailStatus && (
                <span
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    data.emailStatus.configured
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  {data.emailStatus.configured
                    ? `Email Active (${data.emailStatus.provider})`
                    : 'Email Provider Unconfigured'}
                </span>
              )}
            </div>
            {(data?.contactMessages ?? []).length === 0 ? (
              <p className="text-sm text-slate-500">No inquiries logged yet.</p>
            ) : (
              <div className="space-y-3">
                {(data?.contactMessages ?? []).map((msg) => (
                  <div
                    key={msg.id}
                    className="rounded-xl border border-slate-100 bg-slate-50 p-4 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-slate-900">
                        {msg.subject}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setReplyingContactId(
                            replyingContactId === msg.id ? null : msg.id,
                          );
                          setContactReplyText('');
                        }}
                        className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1 font-semibold text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                      >
                        {msg.status === 'responded'
                          ? 'Replied · Reply Again'
                          : 'Reply by Email'}
                      </button>
                    </div>
                    <div className="text-slate-500">
                      {msg.name} ({msg.email}) ·{' '}
                      {new Date(msg.createdAt).toLocaleDateString()}
                    </div>
                    <p className="text-sm text-slate-700">{msg.message}</p>

                    {replyingContactId === msg.id && (
                      <form
                        onSubmit={(e) => void handleSendContactReply(e, msg.id)}
                        className="space-y-2 border-t border-slate-200 pt-2.5"
                      >
                        <textarea
                          rows={3}
                          required
                          value={contactReplyText}
                          onChange={(e) => setContactReplyText(e.target.value)}
                          placeholder={`Write an email reply to ${msg.name}...`}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setReplyingContactId(null)}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-600 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={sendingContactReply}
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700 cursor-pointer"
                          >
                            {sendingContactReply && (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            )}
                            Send Email
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'complaints' && <AdminComplaintsPanel />}
      {activeTab === 'volunteers' && <AdminVolunteersPanel />}
      {activeTab === 'appointments' && <AdminAppointmentsPanel />}
      {activeTab === 'logs' && <AdminActivityLogsPanel />}
    </div>
  );
};
