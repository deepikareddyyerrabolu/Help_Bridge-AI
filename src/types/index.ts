export type UserRole = 'user' | 'admin' | 'organisation';

export type RequestStatus =
  | 'Pending'
  | 'Submitted'
  | 'Under Review'
  | 'Approved'
  | 'Referred'
  | 'In Progress'
  | 'Completed'
  | 'Rejected';

export type UrgencyLevel = 'low' | 'medium' | 'high' | 'critical';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string | null;
  location: string | null;
  latitude: number | null;
  longitude: number | null;
  preferredLanguage: string;
  role: UserRole | string;
  organisationId?: number | null;
  emailVerified?: boolean;
}

export interface AssistanceCategory {
  id: number;
  slug: string;
  name: string;
  description: string;
  iconName: string;
  eligibilityNotes: string;
  requiredInfo: string[];
  responseSla: string;
  isActive: boolean;
  sortOrder: number;
}

export interface Organisation {
  id: number;
  name: string;
  categorySlug: string;
  description: string;
  address: string;
  city: string;
  state: string;
  phone: string;
  email: string | null;
  website: string | null;
  latitude: number;
  longitude: number;
  servicesOffered: string[];
  eligibilityCriteria: string;
  languagesSupported: string[];
  isVerified: boolean;
  verificationStatus?: 'pending' | 'approved' | 'rejected' | string;
  rejectionReason?: string | null;
  verificationNotes: string | null;
  isActive: boolean;
  averageRating?: number | null;
  reviewCount?: number;
  distanceKm?: number | null;
  coordinatesMissing?: boolean;
}

export interface ReferralItem {
  id: number;
  requestId: number;
  organisationId?: number;
  status: string;
  notes: string | null;
  rejectionReason?: string | null;
  completionNote?: string | null;
  completionSubmittedAt?: string | null;
  respondedAt?: string | null;
  verifiedCompletedAt?: string | null;
  createdAt: string;
  organisationName: string;
  organisationCity: string;
  organisationPhone: string;
  organisationVerified: boolean;
}

export interface RequestStatusHistoryItem {
  id?: number;
  requestId?: number;
  previousStatus: string | null;
  newStatus: string;
  changedByUserId?: number | null;
  changedByName?: string | null;
  changedByRole?: string;
  note?: string | null;
  createdAt: string;
}

export interface AssistanceRequest {
  id: number;
  referenceCode: string;
  userId: number;
  categoryId: number | null;
  categorySlug: string;
  title: string;
  description: string;
  originalLanguage: string;
  originalMessage: string;
  urgency: UrgencyLevel | string;
  status: RequestStatus | string;
  location: string | null;
  contactPhone: string | null;
  structuredData: Record<string, unknown> | null;
  missingFields: string[] | null;
  aiConfidence: number | null;
  duplicateWarning: string | null;
  createdAt: string;
  updatedAt: string;
  referrals?: ReferralItem[];
  statusHistory?: RequestStatusHistoryItem[];
}

export interface SupportedLanguage {
  id: number;
  code: string;
  name: string;
  nativeName: string;
  bcp47: string;
  voiceInputSupported: boolean;
  ttsSupported: boolean;
  isActive: boolean;
}

export interface NotificationItem {
  id: number;
  userId: number;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  linkUrl: string | null;
  createdAt: string;
}

export interface FeedbackItem {
  id: number;
  name: string;
  rating: number;
  category: string;
  comment: string;
  organisationId?: number | null;
  organisationName?: string | null;
  isPublicTestimonial: boolean;
  createdAt: string;
}

export interface PlatformStats {
  totalUsers: number;
  totalRequests: number;
  completedRequests: number;
  verifiedOrganisations: number;
  languagesCount: number;
}

export interface RecommendationMatch {
  organisation: Organisation;
  matchScore: number;
  reason: string;
  eligibilityMatch: string;
}

export interface OrganisationDirectoryStats {
  totalOrganisations: number;
  verifiedOrganisations: number;
  pendingOrganisations: number;
  rejectedOrganisations: number;
}

export type GovernmentLevel = 'central' | 'andhra-pradesh';

export type SchemeCategorySlug =
  | 'education'
  | 'healthcare'
  | 'women-child'
  | 'employment'
  | 'housing'
  | 'financial-social';

export interface GovernmentScheme {
  id: number;
  slug: string;
  name: string;
  governmentLevel: GovernmentLevel | string;
  department: string;
  categorySlug: SchemeCategorySlug | string;
  description: string;
  eligibilityCriteria: string;
  eligibilityTags: string[];
  benefits: string;
  requiredDocuments: string[];
  applicationProcess: string;
  applicationStatusInfo: string | null;
  officialUrl: string;
  verificationStatus: 'verified' | 'needs-review' | string;
  lastVerifiedDate: string;
  isActive: boolean;
  sortOrder: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface SavedSchemeItem {
  savedId: number;
  notes: string | null;
  savedAt: string;
  scheme: GovernmentScheme;
}

export interface DocumentChecklistRecord {
  id: number;
  targetType: 'scheme' | 'category' | string;
  targetKey: string;
  targetLabel: string;
  checkedDocs: string[];
  updatedAt: string;
}

export interface AppointmentItem {
  id: number;
  referenceCode: string;
  userId?: number;
  userName?: string;
  organisationId: number;
  organisationName: string;
  organisationCity?: string;
  organisationAddress?: string;
  organisationPhone?: string;
  serviceType: string;
  appointmentDate: string;
  timeSlot: string;
  notes: string | null;
  status: 'Requested' | 'Confirmed' | 'Rescheduled' | 'Cancelled' | 'Completed' | string;
  responseNote: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface ComplaintItem {
  id: number;
  referenceCode: string;
  userId?: number;
  userName?: string;
  complaintType: string;
  subject: string;
  description: string;
  status: 'Open' | 'Under Review' | 'Resolved' | 'Closed' | string;
  adminResponse: string | null;
  resolutionDetails: string | null;
  resolvedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VolunteerItem {
  id: number;
  userId?: number;
  fullName?: string;
  email?: string;
  phone?: string | null;
  skills: string[];
  availability: string;
  city: string;
  state: string;
  preferredCategory: string;
  bio: string | null;
  status: 'Pending' | 'Verified' | 'Active' | 'Inactive' | string;
  assignedActivity: string | null;
  activitiesCompleted: number;
  verifiedAt?: string | null;
  createdAt: string;
}

export interface AdminActivityLogItem {
  id: number;
  adminId: number | null;
  adminName: string;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  createdAt: string;
}

