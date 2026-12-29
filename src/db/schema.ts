import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  index,
} from 'drizzle-orm/pg-core';

export const profiles = pgTable(
  'profiles',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash'),
    fullName: text('full_name').notNull(),
    phone: text('phone'),
    location: text('location'),
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    preferredLanguage: text('preferred_language').notNull().default('en'),
    role: text('role').notNull().default('user'),
    organisationId: integer('organisation_id'),
    emailVerified: boolean('email_verified').notNull().default(false),
    resetTokenHash: text('reset_token_hash'),
    resetTokenExpiresAt: timestamp('reset_token_expires_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('profiles_email_idx').on(table.email),
    index('profiles_role_idx').on(table.role),
    index('profiles_org_idx').on(table.organisationId),
  ],
);

export const assistanceCategories = pgTable('assistance_categories', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  iconName: text('icon_name').notNull(),
  eligibilityNotes: text('eligibility_notes').notNull(),
  requiredInfo: jsonb('required_info').$type<string[]>().notNull(),
  responseSla: text('response_sla').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const organisations = pgTable(
  'organisations',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    categorySlug: text('category_slug').notNull(),
    description: text('description').notNull(),
    address: text('address').notNull(),
    city: text('city').notNull(),
    state: text('state').notNull(),
    phone: text('phone').notNull(),
    email: text('email'),
    website: text('website'),
    latitude: doublePrecision('latitude').notNull(),
    longitude: doublePrecision('longitude').notNull(),
    servicesOffered: jsonb('services_offered').$type<string[]>().notNull(),
    eligibilityCriteria: text('eligibility_criteria').notNull(),
    languagesSupported: jsonb('languages_supported').$type<string[]>().notNull(),
    isVerified: boolean('is_verified').notNull().default(false),
    verificationStatus: text('verification_status').notNull().default('pending'),
    rejectionReason: text('rejection_reason'),
    verificationNotes: text('verification_notes'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('organisations_category_idx').on(table.categorySlug),
    index('organisations_city_idx').on(table.city),
  ],
);

export const assistanceRequests = pgTable(
  'assistance_requests',
  {
    id: serial('id').primaryKey(),
    referenceCode: text('reference_code').notNull().unique(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    categoryId: integer('category_id').references(() => assistanceCategories.id, {
      onDelete: 'set null',
    }),
    categorySlug: text('category_slug').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    originalLanguage: text('original_language').notNull().default('en'),
    originalMessage: text('original_message').notNull(),
    urgency: text('urgency').notNull().default('medium'),
    status: text('status').notNull().default('Pending'),
    location: text('location'),
    contactPhone: text('contact_phone'),
    structuredData: jsonb('structured_data').$type<Record<string, unknown>>(),
    missingFields: jsonb('missing_fields').$type<string[]>(),
    aiConfidence: integer('ai_confidence'),
    duplicateWarning: text('duplicate_warning'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('requests_user_idx').on(table.userId),
    index('requests_status_idx').on(table.status),
    index('requests_category_idx').on(table.categorySlug),
  ],
);

export const aiConversations = pgTable(
  'ai_conversations',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => profiles.id, {
      onDelete: 'cascade',
    }),
    sessionId: text('session_id').notNull(),
    languageCode: text('language_code').notNull().default('en'),
    detectedLanguage: text('detected_language'),
    role: text('role').notNull(),
    message: text('message').notNull(),
    originalMessage: text('original_message').notNull(),
    assessmentPayload: jsonb('assessment_payload').$type<Record<string, unknown> | null>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('ai_conv_user_idx').on(table.userId),
    index('ai_conv_session_idx').on(table.sessionId),
  ],
);

export const recommendations = pgTable(
  'recommendations',
  {
    id: serial('id').primaryKey(),
    requestId: integer('request_id').references(() => assistanceRequests.id, {
      onDelete: 'cascade',
    }),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    organisationId: integer('organisation_id')
      .references(() => organisations.id, { onDelete: 'cascade' })
      .notNull(),
    matchScore: integer('match_score').notNull(),
    reason: text('reason').notNull(),
    eligibilityMatch: text('eligibility_match').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('recommendations_user_idx').on(table.userId)],
);

export const referrals = pgTable(
  'referrals',
  {
    id: serial('id').primaryKey(),
    requestId: integer('request_id')
      .references(() => assistanceRequests.id, { onDelete: 'cascade' })
      .notNull(),
    organisationId: integer('organisation_id')
      .references(() => organisations.id, { onDelete: 'cascade' })
      .notNull(),
    assignedBy: integer('assigned_by').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    status: text('status').notNull().default('Referred'),
    notes: text('notes'),
    respondedBy: integer('responded_by').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    respondedAt: timestamp('responded_at'),
    rejectionReason: text('rejection_reason'),
    completionNote: text('completion_note'),
    completionSubmittedAt: timestamp('completion_submitted_at'),
    verifiedCompletedBy: integer('verified_completed_by').references(
      () => profiles.id,
      { onDelete: 'set null' },
    ),
    verifiedCompletedAt: timestamp('verified_completed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('referrals_request_idx').on(table.requestId),
    index('referrals_org_idx').on(table.organisationId),
    index('referrals_status_idx').on(table.status),
  ],
);

export const requestStatusHistory = pgTable(
  'request_status_history',
  {
    id: serial('id').primaryKey(),
    requestId: integer('request_id')
      .references(() => assistanceRequests.id, { onDelete: 'cascade' })
      .notNull(),
    previousStatus: text('previous_status'),
    newStatus: text('new_status').notNull(),
    changedByUserId: integer('changed_by_user_id').references(
      () => profiles.id,
      { onDelete: 'set null' },
    ),
    changedByName: text('changed_by_name'),
    changedByRole: text('changed_by_role').notNull().default('system'),
    note: text('note'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('request_status_history_request_idx').on(table.requestId),
    index('request_status_history_created_idx').on(table.createdAt),
  ],
);

export const feedback = pgTable(
  'feedback',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    requestId: integer('request_id').references(() => assistanceRequests.id, {
      onDelete: 'set null',
    }),
    organisationId: integer('organisation_id').references(() => organisations.id, {
      onDelete: 'set null',
    }),
    name: text('name').notNull(),
    email: text('email').notNull(),
    rating: integer('rating').notNull(),
    category: text('category').notNull(),
    comment: text('comment').notNull(),
    isPublicTestimonial: boolean('is_public_testimonial').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('feedback_user_idx').on(table.userId),
    index('feedback_org_idx').on(table.organisationId),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    type: text('type').notNull().default('info'),
    isRead: boolean('is_read').notNull().default(false),
    linkUrl: text('link_url'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_user_idx').on(table.userId)],
);

export const supportedLanguages = pgTable('supported_languages', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  nativeName: text('native_name').notNull(),
  bcp47: text('bcp47').notNull(),
  voiceInputSupported: boolean('voice_input_supported').notNull().default(false),
  ttsSupported: boolean('tts_supported').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const contactMessages = pgTable('contact_messages', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  status: text('status').notNull().default('new'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const governmentSchemes = pgTable(
  'government_schemes',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    governmentLevel: text('government_level').notNull(), // 'central' | 'andhra-pradesh'
    department: text('department').notNull(),
    categorySlug: text('category_slug').notNull(), // education | healthcare | women-child | employment | housing | financial-social
    description: text('description').notNull(),
    eligibilityCriteria: text('eligibility_criteria').notNull(),
    eligibilityTags: jsonb('eligibility_tags').$type<string[]>().notNull(),
    benefits: text('benefits').notNull(),
    requiredDocuments: jsonb('required_documents').$type<string[]>().notNull(),
    applicationProcess: text('application_process').notNull(),
    applicationStatusInfo: text('application_status_info'),
    officialUrl: text('official_url').notNull(),
    verificationStatus: text('verification_status').notNull().default('verified'), // 'verified' | 'needs-review'
    lastVerifiedDate: text('last_verified_date').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('gov_schemes_level_idx').on(table.governmentLevel),
    index('gov_schemes_category_idx').on(table.categorySlug),
    index('gov_schemes_verified_idx').on(table.verificationStatus),
  ],
);

export interface PendingRegistrationPayload {
  fullName: string;
  passwordHash: string;
  phone: string | null;
  location: string | null;
  preferredLanguage: string;
}

export const emailOtps = pgTable(
  'email_otps',
  {
    id: serial('id').primaryKey(),
    email: text('email').notNull(),
    channel: text('channel').notNull().default('email'),
    userId: integer('user_id').references(() => profiles.id, {
      onDelete: 'cascade',
    }),
    purpose: text('purpose').notNull().default('registration'),
    otpHash: text('otp_hash').notNull(),
    pendingPayload: jsonb('pending_payload').$type<PendingRegistrationPayload | null>(),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    expiresAt: timestamp('expires_at').notNull(),
    lastSentAt: timestamp('last_sent_at').defaultNow().notNull(),
    consumedAt: timestamp('consumed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('email_otps_email_purpose_idx').on(table.email, table.purpose),
    index('email_otps_channel_idx').on(table.email, table.purpose, table.channel),
  ],
);

export const passwordResetTokens = pgTable(
  'password_reset_tokens',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    channel: text('channel').notNull().default('email'),
    expiresAt: timestamp('expires_at').notNull(),
    consumedAt: timestamp('consumed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('password_reset_tokens_user_idx').on(table.userId)],
);

export const emailLogs = pgTable(
  'email_logs',
  {
    id: serial('id').primaryKey(),
    recipientEmail: text('recipient_email').notNull(),
    emailType: text('email_type').notNull(),
    subject: text('subject').notNull(),
    provider: text('provider').notNull(),
    status: text('status').notNull(),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('email_logs_recipient_idx').on(table.recipientEmail)],
);

export const smsLogs = pgTable(
  'sms_logs',
  {
    id: serial('id').primaryKey(),
    recipientPhone: text('recipient_phone').notNull(),
    smsType: text('sms_type').notNull(),
    provider: text('provider').notNull(),
    status: text('status').notNull(),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('sms_logs_recipient_idx').on(table.recipientPhone)],
);

export const profilesRelations = relations(profiles, ({ many }) => ({
  requests: many(assistanceRequests),
  conversations: many(aiConversations),
  notifications: many(notifications),
  feedbacks: many(feedback),
  recommendations: many(recommendations),
}));

export const assistanceRequestsRelations = relations(
  assistanceRequests,
  ({ one, many }) => ({
    profile: one(profiles, {
      fields: [assistanceRequests.userId],
      references: [profiles.id],
    }),
    category: one(assistanceCategories, {
      fields: [assistanceRequests.categoryId],
      references: [assistanceCategories.id],
    }),
    referrals: many(referrals),
    recommendations: many(recommendations),
    statusHistory: many(requestStatusHistory),
  }),
);

export const requestStatusHistoryRelations = relations(
  requestStatusHistory,
  ({ one }) => ({
    request: one(assistanceRequests, {
      fields: [requestStatusHistory.requestId],
      references: [assistanceRequests.id],
    }),
    changedBy: one(profiles, {
      fields: [requestStatusHistory.changedByUserId],
      references: [profiles.id],
    }),
  }),
);

export const referralsRelations = relations(referrals, ({ one }) => ({
  request: one(assistanceRequests, {
    fields: [referrals.requestId],
    references: [assistanceRequests.id],
  }),
  organisation: one(organisations, {
    fields: [referrals.organisationId],
    references: [organisations.id],
  }),
}));

export const recommendationsRelations = relations(recommendations, ({ one }) => ({
  request: one(assistanceRequests, {
    fields: [recommendations.requestId],
    references: [assistanceRequests.id],
  }),
  organisation: one(organisations, {
    fields: [recommendations.organisationId],
    references: [organisations.id],
  }),
}));

export const savedSchemes = pgTable(
  'saved_schemes',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    schemeId: integer('scheme_id')
      .references(() => governmentSchemes.id, { onDelete: 'cascade' })
      .notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('saved_schemes_user_idx').on(table.userId),
    index('saved_schemes_scheme_idx').on(table.schemeId),
  ],
);

export const documentChecklists = pgTable(
  'document_checklists',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    targetType: text('target_type').notNull(), // 'scheme' | 'category'
    targetKey: text('target_key').notNull(), // scheme slug or category slug
    targetLabel: text('target_label').notNull(),
    checkedDocs: jsonb('checked_docs').$type<string[]>().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('doc_checklists_user_idx').on(table.userId),
    index('doc_checklists_target_idx').on(table.userId, table.targetType, table.targetKey),
  ],
);

export const appointments = pgTable(
  'appointments',
  {
    id: serial('id').primaryKey(),
    referenceCode: text('reference_code').notNull().unique(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    organisationId: integer('organisation_id')
      .references(() => organisations.id, { onDelete: 'cascade' })
      .notNull(),
    serviceType: text('service_type').notNull(),
    appointmentDate: text('appointment_date').notNull(), // YYYY-MM-DD
    timeSlot: text('time_slot').notNull(), // e.g. "10:00 AM"
    notes: text('notes'),
    status: text('status').notNull().default('Requested'), // Requested | Confirmed | Rescheduled | Cancelled | Completed
    responseNote: text('response_note'),
    confirmedBy: integer('confirmed_by').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('appointments_user_idx').on(table.userId),
    index('appointments_org_idx').on(table.organisationId),
    index('appointments_slot_idx').on(
      table.organisationId,
      table.appointmentDate,
      table.timeSlot,
    ),
  ],
);

export const complaints = pgTable(
  'complaints',
  {
    id: serial('id').primaryKey(),
    referenceCode: text('reference_code').notNull().unique(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    requestId: integer('request_id').references(() => assistanceRequests.id, {
      onDelete: 'set null',
    }),
    organisationId: integer('organisation_id').references(() => organisations.id, {
      onDelete: 'set null',
    }),
    complaintType: text('complaint_type').notNull(), // delayed_assistance | referral_problem | incorrect_org_info | service_quality | other
    subject: text('subject').notNull(),
    description: text('description').notNull(),
    status: text('status').notNull().default('Open'), // Open | Under Review | Resolved | Closed
    adminResponse: text('admin_response'),
    resolutionDetails: text('resolution_details'),
    resolvedBy: integer('resolved_by').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    resolvedAt: timestamp('resolved_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('complaints_user_idx').on(table.userId),
    index('complaints_status_idx').on(table.status),
  ],
);

export const volunteers = pgTable(
  'volunteers',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    skills: jsonb('skills').$type<string[]>().notNull(),
    availability: text('availability').notNull(),
    city: text('city').notNull(),
    state: text('state').notNull(),
    preferredCategory: text('preferred_category').notNull(),
    bio: text('bio'),
    status: text('status').notNull().default('Pending'), // Pending | Verified | Active | Inactive
    assignedActivity: text('assigned_activity'),
    activitiesCompleted: integer('activities_completed').notNull().default(0),
    verifiedBy: integer('verified_by').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    verifiedAt: timestamp('verified_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('volunteers_user_idx').on(table.userId),
    index('volunteers_status_idx').on(table.status),
    index('volunteers_city_idx').on(table.city),
  ],
);

export const adminActivityLogs = pgTable(
  'admin_activity_logs',
  {
    id: serial('id').primaryKey(),
    adminId: integer('admin_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    adminName: text('admin_name').notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    summary: text('summary').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('admin_logs_created_idx').on(table.createdAt),
    index('admin_logs_entity_idx').on(table.entityType),
  ],
);

