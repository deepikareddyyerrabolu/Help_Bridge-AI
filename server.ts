import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import dotenv from 'dotenv';
import { and, asc, count, desc, eq, ilike, inArray, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  aiConversations,
  assistanceCategories,
  assistanceRequests,
  contactMessages,
  emailLogs,
  feedback,
  governmentSchemes,
  notifications,
  organisations,
  profiles,
  recommendations,
  referrals,
  requestStatusHistory,
  supportedLanguages,
} from './src/db/schema.ts';
import { ensureSeeded } from './src/db/seed.ts';
import {
  authenticateWithFirebaseIdToken,
  clearSessionCookie,
  hashPassword,
  INITIAL_ADMIN_EMAIL,
  optionalAuth,
  requireAdmin,
  requireAuth,
  requireOrganisation,
  revokeSessionFromRequest,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  getActiveEmailProvider,
  isEmailProviderConfigured,
  sendAdminResponseEmail,
  sendExistingAccountNoticeEmail,
  sendLoginAlertEmail,
  sendOrganisationReferralAssignedEmail,
  sendPasswordChangedEmail,
  sendPasswordResetOtpEmail,
  sendReferralUpdateEmail,
  sendRegistrationConfirmedEmail,
  sendRequestStatusUpdateEmail,
  sendRequestSubmittedEmail,
  sendVerificationOtpEmail,
} from './src/lib/email-service.ts';
import {
  checkResendCooldown,
  consumePasswordResetToken,
  createOrReplaceOtp,
  getLatestPendingRegistrationPayload,
  invalidateUserResetCredentials,
  issuePasswordResetToken,
  OTP_EXPIRY_SECONDS,
  OTP_RESEND_COOLDOWN_SECONDS,
  rollbackOtpRecord,
  verifyAndConsumeOtp,
  type OtpChannel,
} from './src/lib/otp-service.ts';
import {
  doesStoredPhoneMatch,
  getMobileVerificationMode,
  isSmsProviderConfigured,
  normalizePhoneWithCountryCode,
  recordDemoMobileOtpLog,
  sendPasswordResetSmsOtp,
} from './src/lib/sms-service.ts';
import { createIpRateLimiter } from './src/lib/rate-limit.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import {
  runMultilingualChat,
  runNeedAssessment,
} from './src/lib/gemini-service.ts';
import { platformRouter } from './src/routes/platform-routes.ts';
import { nearbyServicesRouter } from './src/routes/nearby-services-routes.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});
app.use(['/dashboard', '/admin'], (_req, res, next) => {
  const applyNoStore = () => {
    res.setHeader(
      'Cache-Control',
      'no-store, no-cache, must-revalidate, private',
    );
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  };
  applyNoStore();
  const origWriteHead = res.writeHead.bind(res);
  res.writeHead = ((...args: Parameters<typeof res.writeHead>) => {
    applyNoStore();
    return origWriteHead(...args);
  }) as typeof res.writeHead;
  next();
});

const VALID_STATUSES = [
  'Pending',
  'Under Review',
  'Approved',
  'Referred',
  'In Progress',
  'Completed',
  'Rejected',
] as const;

function normalizeCanonicalStatus(status: string): string {
  const trimmed = String(status || '').trim();
  if (trimmed === 'Submitted' || !trimmed) return 'Pending';
  return trimmed;
}

const VALID_URGENCIES = ['low', 'medium', 'high', 'critical'] as const;

type OrgRatingSummary = {
  averageRating: number;
  reviewCount: number;
};

async function getOrganisationRatingsMap(): Promise<Map<number, OrgRatingSummary>> {
  const rows = await db
    .select({
      organisationId: feedback.organisationId,
      rating: feedback.rating,
    })
    .from(feedback)
    .where(sql`${feedback.organisationId} is not null`);

  const accum = new Map<number, { sum: number; count: number }>();
  for (const row of rows) {
    if (!row.organisationId) continue;
    const prev = accum.get(row.organisationId) ?? { sum: 0, count: 0 };
    prev.sum += Number(row.rating) || 0;
    prev.count += 1;
    accum.set(row.organisationId, prev);
  }

  const result = new Map<number, OrgRatingSummary>();
  for (const [orgId, val] of accum.entries()) {
    result.set(orgId, {
      averageRating: Math.round((val.sum / val.count) * 10) / 10,
      reviewCount: val.count,
    });
  }
  return result;
}

function isApprovedVerifiedOrg(org: typeof organisations.$inferSelect): boolean {
  return Boolean(
    org.isActive && org.isVerified && org.verificationStatus === 'approved',
  );
}

function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function validatePasswordStrength(password: string): string | null {
  if (password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include uppercase, lowercase, and at least one number.';
  }
  return null;
}

function isValidCoordinatePair(
  lat: unknown,
  lng: unknown,
): lat is number {
  const latNum = typeof lat === 'number' ? lat : Number(lat);
  const lngNum = typeof lng === 'number' ? lng : Number(lng);
  if (
    !Number.isFinite(latNum) ||
    !Number.isFinite(lngNum) ||
    latNum < -90 ||
    latNum > 90 ||
    lngNum < -180 ||
    lngNum > 180
  ) {
    return false;
  }
  if (latNum === 0 && lngNum === 0) return false;
  return true;
}

function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

function computeRecommendationsForRequest(params: {
  orgs: Array<typeof organisations.$inferSelect>;
  categorySlug: string;
  location?: string | null;
  urgency: string;
  languageCode?: string;
  userLat?: number | null;
  userLng?: number | null;
  ratingsMap?: Map<number, OrgRatingSummary>;
}) {
  const locationLower = (params.location || '').toLowerCase();
  const locationTokens = locationLower
    .split(/[,\s/]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3);

  return params.orgs
    .filter((org) => isApprovedVerifiedOrg(org))
    .map((org) => {
      let score = 45;
      const reasons: string[] = ['Verified organisation'];

      if (org.categorySlug === params.categorySlug) {
        score += 32;
        reasons.push('Direct category match');
      }

      const cityLower = org.city.toLowerCase();
      const stateLower = org.state.toLowerCase();
      const matchedLocation =
        locationLower.length > 0 &&
        (cityLower.includes(locationLower) ||
          stateLower.includes(locationLower) ||
          locationLower.includes(cityLower) ||
          locationTokens.some(
            (tok) => cityLower.includes(tok) || stateLower.includes(tok),
          ));

      const dist =
        params.userLat != null && params.userLng != null
          ? haversineKm(params.userLat, params.userLng, org.latitude, org.longitude)
          : null;

      if (matchedLocation) {
        score += 18;
        reasons.push(`Serves ${org.city}, ${org.state}`);
      } else if (dist !== null) {
        if (dist <= 50) {
          score += 15;
          reasons.push(`${dist} km away`);
        } else {
          reasons.push(`Regional/National coverage (${dist} km)`);
        }
      }

      if (
        params.languageCode &&
        Array.isArray(org.languagesSupported) &&
        org.languagesSupported.includes(params.languageCode)
      ) {
        score += 5;
        reasons.push('Supports preferred language');
      }

      if (
        (params.urgency === 'critical' || params.urgency === 'high') &&
        Array.isArray(org.servicesOffered) &&
        org.servicesOffered.some((s) => /24x7|emergency|crisis|helpline/i.test(s))
      ) {
        score += 10;
        reasons.push('Rapid / 24x7 urgency response');
      }

      const ratingMeta = params.ratingsMap?.get(org.id);
      if (ratingMeta && ratingMeta.reviewCount > 0 && ratingMeta.averageRating >= 4) {
        score += 3;
      }

      const cappedScore = Math.min(99, score);
      return {
        organisation: {
          ...org,
          averageRating: ratingMeta?.averageRating ?? null,
          reviewCount: ratingMeta?.reviewCount ?? 0,
          distanceKm: dist,
        },
        matchScore: cappedScore,
        reason: reasons.join(' · '),
        eligibilityMatch: org.eligibilityCriteria,
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 5);
}

// ============================================================================
// Bootstrap & Public Data Routes
// ============================================================================

app.get('/api/bootstrap', optionalAuth, async (_req: AuthRequest, res) => {
  try {
    await ensureSeeded();

    const [categories, languages, orgList, testimonials] = await Promise.all([
      db
        .select()
        .from(assistanceCategories)
        .where(eq(assistanceCategories.isActive, true))
        .orderBy(assistanceCategories.sortOrder),
      db
        .select()
        .from(supportedLanguages)
        .where(eq(supportedLanguages.isActive, true))
        .orderBy(supportedLanguages.id),
      db
        .select()
        .from(organisations)
        .where(eq(organisations.isActive, true)),
      db
        .select()
        .from(feedback)
        .where(eq(feedback.isPublicTestimonial, true))
        .orderBy(desc(feedback.createdAt))
        .limit(6),
    ]);

    const [
      [{ totalUsers }],
      [{ totalRequests }],
      [{ completedRequests }],
      [{ verifiedOrgs }],
    ] = await Promise.all([
      db.select({ totalUsers: count() }).from(profiles),
      db.select({ totalRequests: count() }).from(assistanceRequests),
      db
        .select({ completedRequests: count() })
        .from(assistanceRequests)
        .where(eq(assistanceRequests.status, 'Completed')),
      db
        .select({ verifiedOrgs: count() })
        .from(organisations)
        .where(
          and(
            eq(organisations.isVerified, true),
            eq(organisations.verificationStatus, 'approved'),
            eq(organisations.isActive, true),
          ),
        ),
    ]);

    res.json({
      categories,
      languages,
      organisationsCount: verifiedOrgs,
      testimonials,
      stats: {
        totalUsers,
        totalRequests,
        completedRequests,
        verifiedOrganisations: verifiedOrgs,
        languagesCount: languages.length,
      },
    });
  } catch (error) {
    console.error('Bootstrap error:', error);
    res.status(500).json({ error: 'Unable to load platform data.' });
  }
});

app.get('/api/categories', async (_req, res) => {
  try {
    await ensureSeeded();
    const rows = await db
      .select()
      .from(assistanceCategories)
      .where(eq(assistanceCategories.isActive, true))
      .orderBy(assistanceCategories.sortOrder);
    res.json({ categories: rows });
  } catch (error) {
    console.error('Failed to fetch categories:', error);
    res.status(500).json({ error: 'Unable to load assistance categories.' });
  }
});

async function getOrganisationDirectoryStats() {
  const allRows = await db
    .select({
      isVerified: organisations.isVerified,
      verificationStatus: organisations.verificationStatus,
      isActive: organisations.isActive,
    })
    .from(organisations)
    .where(eq(organisations.isActive, true));

  let verifiedOrganisations = 0;
  let pendingOrganisations = 0;
  let rejectedOrganisations = 0;

  for (const row of allRows) {
    if (row.verificationStatus === 'rejected') {
      rejectedOrganisations += 1;
    } else if (row.isVerified && row.verificationStatus === 'approved') {
      verifiedOrganisations += 1;
    } else {
      pendingOrganisations += 1;
    }
  }

  return {
    totalOrganisations: allRows.length,
    verifiedOrganisations,
    pendingOrganisations,
    rejectedOrganisations,
  };
}

app.get('/api/organisations/stats', async (_req, res) => {
  try {
    await ensureSeeded();
    const stats = await getOrganisationDirectoryStats();
    res.json({ stats });
  } catch (error) {
    console.error('Failed to fetch organisation stats:', error);
    res.status(500).json({ error: 'Unable to load organisation statistics.' });
  }
});

// Free server-side geocoding using OpenStreetMap Nominatim (no paid key required)
app.get('/api/location/geocode', async (req, res) => {
  try {
    const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!rawQuery || rawQuery.length < 2) {
      res.status(400).json({ error: 'Please enter a city, district, state, or PIN code.' });
      return;
    }

    const isPinCode = /^\d{6}$/.test(rawQuery);
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('limit', '1');
    url.searchParams.set('countrycodes', 'in');
    if (isPinCode) {
      url.searchParams.set('postalcode', rawQuery);
    } else {
      url.searchParams.set('q', rawQuery);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    let response: Response;
    try {
      response = await fetch(url.toString(), {
        headers: {
          'User-Agent': 'HelpBridgeAI/1.0 (social-assistance-platform)',
          Accept: 'application/json',
        },
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      res.status(502).json({
        error: 'Unable to look up that location right now. Please try again or use GPS.',
      });
      return;
    }

    const results = (await response.json()) as Array<{
      lat?: string;
      lon?: string;
      display_name?: string;
    }>;

    if (!Array.isArray(results) || results.length === 0) {
      res.status(404).json({
        error: `No matching location found in India for "${rawQuery}". Try adding your city or state name.`,
      });
      return;
    }

    const first = results[0];
    const lat = Number(first.lat);
    const lng = Number(first.lon);
    if (!isValidCoordinatePair(lat, lng)) {
      res.status(404).json({
        error: 'Location lookup returned invalid coordinates. Please try a more specific place name.',
      });
      return;
    }

    res.json({
      location: {
        lat,
        lng,
        label: first.display_name || rawQuery,
        query: rawQuery,
      },
    });
  } catch (error) {
    console.error('Geocode error:', error);
    res.status(502).json({
      error: 'Location lookup timed out or is unavailable. Please try again or use GPS.',
    });
  }
});

app.get('/api/organisations', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const isAdmin = req.profile?.role === 'admin';
    const category = typeof req.query.category === 'string' ? req.query.category : '';
    const cityRaw =
      typeof req.query.location === 'string'
        ? req.query.location
        : typeof req.query.city === 'string'
          ? req.query.city
          : '';
    const city = cityRaw.trim().toLowerCase();
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const requestedStatus =
      typeof req.query.verificationStatus === 'string'
        ? req.query.verificationStatus.trim().toLowerCase()
        : 'approved';
    const latRaw = typeof req.query.lat === 'string' ? Number(req.query.lat) : NaN;
    const lngRaw = typeof req.query.lng === 'string' ? Number(req.query.lng) : NaN;
    const hasCoords =
      Number.isFinite(latRaw) &&
      Number.isFinite(lngRaw) &&
      latRaw >= -90 &&
      latRaw <= 90 &&
      lngRaw >= -180 &&
      lngRaw <= 180;

    // Non-admin callers strictly receive verified & approved organisations only.
    const whereClause = isAdmin
      ? eq(organisations.isActive, true)
      : and(
          eq(organisations.isActive, true),
          eq(organisations.isVerified, true),
          eq(organisations.verificationStatus, 'approved'),
        );

    const [rawRows, ratingsMap, stats] = await Promise.all([
      db
        .select()
        .from(organisations)
        .where(whereClause)
        .orderBy(organisations.name),
      getOrganisationRatingsMap(),
      getOrganisationDirectoryStats(),
    ]);

    let missingCoordinatesCount = 0;
    let rows = rawRows.map((o) => {
      const ratingMeta = ratingsMap.get(o.id);
      const validOrgCoords = isValidCoordinatePair(o.latitude, o.longitude);
      if (!validOrgCoords) missingCoordinatesCount += 1;
      const distanceKm =
        hasCoords && validOrgCoords
          ? haversineKm(latRaw, lngRaw, o.latitude, o.longitude)
          : null;
      return {
        ...o,
        averageRating: ratingMeta?.averageRating ?? null,
        reviewCount: ratingMeta?.reviewCount ?? 0,
        distanceKm,
        coordinatesMissing: !validOrgCoords,
      };
    });

    if (isAdmin && requestedStatus && requestedStatus !== 'all') {
      rows = rows.filter((o) => {
        if (requestedStatus === 'approved') {
          return o.isVerified && o.verificationStatus === 'approved';
        }
        if (requestedStatus === 'rejected') {
          return o.verificationStatus === 'rejected';
        }
        if (requestedStatus === 'pending') {
          return (
            o.verificationStatus === 'pending' ||
            (!o.isVerified && o.verificationStatus !== 'rejected')
          );
        }
        return true;
      });
    }

    if (category && category !== 'all') {
      rows = rows.filter((o) => o.categorySlug === category);
    }
    if (city) {
      rows = rows.filter(
        (o) =>
          o.city.toLowerCase().includes(city) ||
          o.state.toLowerCase().includes(city) ||
          o.address.toLowerCase().includes(city),
      );
    }
    if (search) {
      rows = rows.filter(
        (o) =>
          o.name.toLowerCase().includes(search) ||
          o.description.toLowerCase().includes(search) ||
          o.city.toLowerCase().includes(search) ||
          o.state.toLowerCase().includes(search) ||
          (Array.isArray(o.servicesOffered) &&
            o.servicesOffered.some((s) => s.toLowerCase().includes(search))),
      );
    }

    if (hasCoords) {
      rows.sort((a, b) => {
        const aMissing = a.distanceKm === null;
        const bMissing = b.distanceKm === null;
        if (aMissing && bMissing) return a.name.localeCompare(b.name);
        if (aMissing) return 1;
        if (bMissing) return -1;
        return (a.distanceKm as number) - (b.distanceKm as number);
      });
    }

    const nearestDistanceKm =
      hasCoords && rows.length > 0 && typeof rows[0].distanceKm === 'number'
        ? rows[0].distanceKm
        : null;

    const radiusRaw =
      typeof req.query.radiusKm === 'string' ? Number(req.query.radiusKm) : NaN;
    const hasRadiusFilter =
      hasCoords && Number.isFinite(radiusRaw) && radiusRaw > 0 && radiusRaw <= 5000;

    if (hasRadiusFilter) {
      rows = rows.filter(
        (o) => typeof o.distanceKm === 'number' && o.distanceKm <= radiusRaw,
      );
    }

    res.json({
      organisations: rows,
      stats,
      distanceCalculated: hasCoords,
      nearestDistanceKm,
      missingCoordinatesCount,
    });
  } catch (error) {
    console.error('Failed to fetch organisations:', error);
    res.status(500).json({ error: 'Unable to load organisations.' });
  }
});

// ============================================================================
// Government Schemes Public Routes
// ============================================================================

app.get('/api/schemes', async (req, res) => {
  try {
    await ensureSeeded();
    const level =
      typeof req.query.level === 'string'
        ? req.query.level.trim().toLowerCase()
        : 'all';
    const category =
      typeof req.query.category === 'string'
        ? req.query.category.trim().toLowerCase()
        : 'all';
    const eligibility =
      typeof req.query.eligibility === 'string'
        ? req.query.eligibility.trim().toLowerCase()
        : 'all';
    const search =
      typeof req.query.search === 'string'
        ? req.query.search.trim().toLowerCase()
        : '';

    const allRows = await db
      .select()
      .from(governmentSchemes)
      .where(eq(governmentSchemes.isActive, true))
      .orderBy(asc(governmentSchemes.sortOrder), asc(governmentSchemes.name));

    const stats = {
      total: allRows.length,
      central: allRows.filter((s) => s.governmentLevel === 'central').length,
      andhraPradesh: allRows.filter((s) => s.governmentLevel === 'andhra-pradesh')
        .length,
      verified: allRows.filter((s) => s.verificationStatus === 'verified').length,
      needsReview: allRows.filter((s) => s.verificationStatus !== 'verified').length,
      byCategory: {
        education: allRows.filter((s) => s.categorySlug === 'education').length,
        healthcare: allRows.filter((s) => s.categorySlug === 'healthcare').length,
        'women-child': allRows.filter((s) => s.categorySlug === 'women-child').length,
        employment: allRows.filter((s) => s.categorySlug === 'employment').length,
        housing: allRows.filter((s) => s.categorySlug === 'housing').length,
        'financial-social': allRows.filter((s) => s.categorySlug === 'financial-social')
          .length,
      },
    };

    let filtered = allRows;
    if (level && level !== 'all') {
      filtered = filtered.filter((s) => s.governmentLevel === level);
    }
    if (category && category !== 'all') {
      filtered = filtered.filter((s) => s.categorySlug === category);
    }
    if (eligibility && eligibility !== 'all') {
      filtered = filtered.filter(
        (s) =>
          (Array.isArray(s.eligibilityTags) &&
            s.eligibilityTags.some((tag) => tag.toLowerCase() === eligibility)) ||
          s.eligibilityCriteria.toLowerCase().includes(eligibility),
      );
    }
    if (search) {
      filtered = filtered.filter(
        (s) =>
          s.name.toLowerCase().includes(search) ||
          s.department.toLowerCase().includes(search) ||
          s.description.toLowerCase().includes(search) ||
          s.benefits.toLowerCase().includes(search) ||
          s.eligibilityCriteria.toLowerCase().includes(search),
      );
    }

    res.json({ schemes: filtered, stats });
  } catch (error) {
    console.error('Failed to fetch government schemes:', error);
    res.status(500).json({ error: 'Unable to load government schemes.' });
  }
});

// ============================================================================
// Authentication Routes
// ============================================================================

app.get('/api/auth/me', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const adminPasswordAccounts = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(
        and(
          eq(profiles.role, 'admin'),
          sql`${profiles.passwordHash} is not null`,
        ),
      )
      .limit(1);

    res.json({
      user: req.profile ?? null,
      hasPasswordAdmin: adminPasswordAccounts.length > 0,
    });
  } catch (error) {
    console.error('Auth me error:', error);
    res.status(500).json({ error: 'Unable to verify session.' });
  }
});

async function handleInitiateRegistration(
  req: express.Request,
  res: express.Response,
): Promise<void> {
  await ensureSeeded();
  const fullName = String(req.body?.fullName ?? '').trim();
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');
  const phone = String(req.body?.phone ?? '').trim() || null;
  const location = String(req.body?.location ?? '').trim() || null;
  const preferredLanguage =
    String(req.body?.preferredLanguage ?? 'en').trim() || 'en';

  if (!fullName || fullName.length < 2) {
    res.status(400).json({ error: 'Please enter your full name.' });
    return;
  }
  if (!validateEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  const pwdErr = validatePasswordStrength(password);
  if (pwdErr) {
    res.status(400).json({ error: pwdErr });
    return;
  }

  if (!isEmailProviderConfigured()) {
    res.status(503).json({
      error:
        'Email verification service is not configured yet. Please configure RESEND_API_KEY (or SMTP credentials) in environment secrets, or use Register with Google.',
    });
    return;
  }

  const cooldown = await checkResendCooldown(email, 'registration');
  if (!cooldown.allowed) {
    res.status(429).json({
      error: `Please wait ${cooldown.retryAfterSeconds} seconds before requesting another verification code.`,
      retryAfterSeconds: cooldown.retryAfterSeconds,
    });
    return;
  }

  const [existing] = await db
    .select({ id: profiles.id, fullName: profiles.fullName })
    .from(profiles)
    .where(eq(profiles.email, email))
    .limit(1);

  if (existing) {
    // Send notice privately without revealing email existence in the HTTP response
    await sendExistingAccountNoticeEmail({
      to: email,
      fullName: existing.fullName,
    });
    res.status(200).json({
      requiresOtp: true,
      email,
      expiresInSeconds: OTP_EXPIRY_SECONDS,
      resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
      message:
        'If this email is eligible for registration, a 6-digit verification code has been sent. Please check your inbox.',
    });
    return;
  }

  const passwordHash = hashPassword(password);
  const { id: otpId, otp } = await createOrReplaceOtp({
    email,
    purpose: 'registration',
    pendingPayload: {
      fullName,
      passwordHash,
      phone,
      location,
      preferredLanguage,
    },
  });

  const emailResult = await sendVerificationOtpEmail({
    to: email,
    fullName,
    otp,
  });

  if (!emailResult.ok) {
    await rollbackOtpRecord(otpId);
    res.status(502).json({
      error:
        emailResult.error ||
        'Unable to send verification email right now. Please verify your email provider settings and try again.',
    });
    return;
  }

  res.status(200).json({
    requiresOtp: true,
    email,
    expiresInSeconds: OTP_EXPIRY_SECONDS,
    resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    message:
      'If this email is eligible for registration, a 6-digit verification code has been sent. Please check your inbox.',
  });
}

app.post('/api/auth/register/initiate', async (req, res) => {
  try {
    await handleInitiateRegistration(req, res);
  } catch (error) {
    console.error('Register initiate error:', error);
    res.status(500).json({ error: 'Unable to start verification. Please try again.' });
  }
});

app.post('/api/auth/register', async (req, res) => {
  try {
    await handleInitiateRegistration(req, res);
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

app.post('/api/auth/register/resend', async (req, res) => {
  try {
    await ensureSeeded();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    if (!validateEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    if (!isEmailProviderConfigured()) {
      res.status(503).json({
        error:
          'Email verification service is not configured yet. Please configure RESEND_API_KEY or SMTP credentials.',
      });
      return;
    }

    const cooldown = await checkResendCooldown(email, 'registration');
    if (!cooldown.allowed) {
      res.status(429).json({
        error: `Please wait ${cooldown.retryAfterSeconds} seconds before resending.`,
        retryAfterSeconds: cooldown.retryAfterSeconds,
      });
      return;
    }

    const pendingPayload = await getLatestPendingRegistrationPayload(email);
    if (!pendingPayload) {
      res.status(400).json({
        error:
          'Your registration session could not be found or expired. Please submit the registration form again.',
      });
      return;
    }

    const { id: otpId, otp } = await createOrReplaceOtp({
      email,
      purpose: 'registration',
      pendingPayload,
    });

    const emailResult = await sendVerificationOtpEmail({
      to: email,
      fullName: pendingPayload.fullName,
      otp,
    });

    if (!emailResult.ok) {
      await rollbackOtpRecord(otpId);
      res.status(502).json({
        error:
          emailResult.error ||
          'Unable to resend verification email right now. Please try again.',
      });
      return;
    }

    res.json({
      expiresInSeconds: OTP_EXPIRY_SECONDS,
      resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
      message: 'A new 6-digit verification code has been sent to your email.',
    });
  } catch (error) {
    console.error('Resend OTP error:', error);
    res.status(500).json({ error: 'Unable to resend verification code.' });
  }
});

app.post('/api/auth/register/verify', async (req, res) => {
  try {
    await ensureSeeded();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const otp = String(req.body?.otp ?? '').trim();

    if (!validateEmail(email) || !/^\d{6}$/.test(otp)) {
      res.status(400).json({
        error: 'Please enter a valid email and 6-digit verification code.',
      });
      return;
    }

    const verification = await verifyAndConsumeOtp({
      email,
      purpose: 'registration',
      otp,
    });

    if (!verification.ok) {
      res.status(400).json({ error: verification.error });
      return;
    }

    const payload = verification.pendingPayload;
    if (!payload) {
      res.status(400).json({
        error: 'Registration details expired. Please register again.',
      });
      return;
    }

    const [existing] = await db
      .select()
      .from(profiles)
      .where(eq(profiles.email, email))
      .limit(1);

    if (existing) {
      res.status(409).json({
        error: 'This email is already registered. Please sign in instead.',
      });
      return;
    }

    const uid = `local_${crypto.randomUUID()}`;
    // Public registration must ALWAYS assign the standard 'user' role
    const role = 'user';

    const [created] = await db
      .insert(profiles)
      .values({
        uid,
        email,
        passwordHash: payload.passwordHash,
        fullName: payload.fullName,
        phone: payload.phone,
        location: payload.location,
        preferredLanguage: payload.preferredLanguage,
        role,
        emailVerified: true,
      })
      .returning();

    await db.insert(notifications).values({
      userId: created.id,
      title: 'Welcome to HelpBridge AI',
      message:
        'Your email is verified and your account is active. Use the AI Assistant or Need Assessment to find support services.',
      type: 'info',
      linkUrl: '/ai-assistant',
    });

    void sendRegistrationConfirmedEmail({
      to: created.email,
      fullName: created.fullName,
      authMethod: 'email_otp',
    });

    const token = signSessionToken(created.uid, created.email);
    setSessionCookie(res, token);

    res.status(201).json({
      token,
      user: {
        id: created.id,
        uid: created.uid,
        email: created.email,
        fullName: created.fullName,
        phone: created.phone,
        location: created.location,
        latitude: created.latitude,
        longitude: created.longitude,
        preferredLanguage: created.preferredLanguage,
        role: created.role,
        emailVerified: created.emailVerified,
      },
    });
  } catch (error) {
    console.error('OTP verify error:', error);
    res.status(500).json({ error: 'Unable to verify code. Please try again.' });
  }
});

async function handlePasswordLogin(
  req: express.Request,
  res: express.Response,
  forcedMode?: 'user' | 'admin',
): Promise<void> {
  await ensureSeeded();
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');
  const requireAdminRole =
    forcedMode === 'admin' || Boolean(req.body?.requireAdmin);
  const requireUserRole =
    forcedMode === 'user' || Boolean(req.body?.requireUser);

  if (!validateEmail(email) || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const [user] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.email, email))
    .limit(1);

  if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (requireAdminRole && user.role !== 'admin') {
    res.status(403).json({
      error: 'Access denied. This account does not have administrator privileges.',
    });
    return;
  }

  if (requireUserRole && user.role === 'admin') {
    res.status(403).json({
      error: 'Administrator accounts must sign in using the Admin Login page.',
    });
    return;
  }

  const token = signSessionToken(user.uid, user.email);
  setSessionCookie(res, token);

  void sendLoginAlertEmail({
    to: user.email,
    fullName: user.fullName,
    method: requireAdminRole ? 'Admin Portal Sign-In' : 'Email & Password',
  });

  res.json({
    token,
    user: {
      id: user.id,
      uid: user.uid,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      location: user.location,
      latitude: user.latitude,
      longitude: user.longitude,
      preferredLanguage: user.preferredLanguage,
      role: user.role,
      organisationId: user.organisationId ?? null,
      emailVerified: user.emailVerified,
    },
  });
}

app.post('/api/auth/login', async (req, res) => {
  try {
    await handlePasswordLogin(req, res);
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Sign-in failed. Please try again.' });
  }
});

app.post('/api/auth/admin/login', async (req, res) => {
  try {
    await handlePasswordLogin(req, res, 'admin');
  } catch (error) {
    console.error('Admin login error:', error);
    res.status(500).json({ error: 'Admin sign-in failed. Please try again.' });
  }
});

app.get('/api/auth/verify-admin', requireAdmin, (req: AuthRequest, res) => {
  res.json({ ok: true, role: req.profile!.role, user: req.profile });
});

app.post('/api/auth/google', async (req, res) => {
  try {
    await ensureSeeded();

    const authHeader = req.headers.authorization;
    const headerToken =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice('Bearer '.length).trim()
        : '';
    const bodyToken =
      typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    const idToken = headerToken || bodyToken;

    if (!idToken) {
      res.status(400).json({
        error: 'Missing Google authentication token. Please sign in again.',
      });
      return;
    }

    const preferredLanguage =
      typeof req.body?.preferredLanguage === 'string' &&
      req.body.preferredLanguage.trim()
        ? req.body.preferredLanguage.trim()
        : undefined;
    const location =
      typeof req.body?.location === 'string' && req.body.location.trim()
        ? req.body.location.trim()
        : undefined;
    const phone =
      typeof req.body?.phone === 'string' && req.body.phone.trim()
        ? req.body.phone.trim()
        : undefined;

    const { profile, isNewUser } = await authenticateWithFirebaseIdToken(
      idToken,
      {
        preferredLanguage,
        location,
        phone,
      },
    );

    const token = signSessionToken(profile.uid, profile.email);
    setSessionCookie(res, token);

    if (!isNewUser) {
      void sendLoginAlertEmail({
        to: profile.email,
        fullName: profile.fullName,
        method: 'Google Sign-In',
      });
    }

    res.status(isNewUser ? 201 : 200).json({
      token,
      user: profile,
      isNewUser,
    });
  } catch (error) {
    console.error('Google OAuth backend sync error:', error);
    const message =
      error instanceof Error
        ? error.message
        : 'Google authentication verification failed.';
    res.status(401).json({ error: message });
  }
});

app.post('/api/auth/admin-claim', async (req, res) => {
  try {
    await ensureSeeded();
    const fullName = String(req.body?.fullName ?? '').trim() || 'HelpBridge Administrator';
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');

    if (!validateEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid administrator email.' });
      return;
    }
    const pwdErr = validatePasswordStrength(password);
    if (pwdErr) {
      res.status(400).json({ error: pwdErr });
      return;
    }

    const existingAdmins = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(eq(profiles.role, 'admin'))
      .limit(1);

    if (existingAdmins.length > 0 || email !== INITIAL_ADMIN_EMAIL) {
      res.status(403).json({
        error: 'Administrator provisioning is restricted. Please sign in with an authorized admin account.',
      });
      return;
    }

    const passwordHash = hashPassword(password);
    const [existingProfile] = await db
      .select()
      .from(profiles)
      .where(eq(profiles.email, email))
      .limit(1);

    let adminProfile: typeof profiles.$inferSelect;
    if (existingProfile) {
      const [updated] = await db
        .update(profiles)
        .set({
          role: 'admin',
          passwordHash,
          emailVerified: true,
          fullName: existingProfile.fullName || fullName,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, existingProfile.id))
        .returning();
      adminProfile = updated;
    } else {
      const [inserted] = await db
        .insert(profiles)
        .values({
          uid: `local_${crypto.randomUUID()}`,
          email,
          fullName,
          passwordHash,
          role: 'admin',
          emailVerified: true,
        })
        .returning();
      adminProfile = inserted;
    }

    const token = signSessionToken(adminProfile.uid, adminProfile.email);
    setSessionCookie(res, token);

    res.status(201).json({
      token,
      user: {
        id: adminProfile.id,
        uid: adminProfile.uid,
        email: adminProfile.email,
        fullName: adminProfile.fullName,
        phone: adminProfile.phone,
        location: adminProfile.location,
        latitude: adminProfile.latitude,
        longitude: adminProfile.longitude,
        preferredLanguage: adminProfile.preferredLanguage,
        role: adminProfile.role,
        emailVerified: adminProfile.emailVerified,
      },
    });
  } catch (error) {
    console.error('Admin claim error:', error);
    res.status(500).json({ error: 'Unable to configure administrator account.' });
  }
});

const forgotPasswordSendLimiter = createIpRateLimiter({
  prefix: 'fp_send',
  maxRequests: 10,
  windowMs: 15 * 60 * 1000,
});

const forgotPasswordVerifyLimiter = createIpRateLimiter({
  prefix: 'fp_verify',
  maxRequests: 20,
  windowMs: 15 * 60 * 1000,
});

app.get('/api/auth/capabilities', (_req, res) => {
  res.json({
    emailProviderConfigured: isEmailProviderConfigured(),
    emailProvider: getActiveEmailProvider(),
    mobileVerificationMode: getMobileVerificationMode(),
    twilioConfigured: isSmsProviderConfigured(),
  });
});

async function handleForgotPasswordInitiate(
  req: express.Request,
  res: express.Response,
): Promise<void> {
  await ensureSeeded();
  const rawChannel = String(req.body?.channel ?? 'email').trim().toLowerCase();
  const channel: OtpChannel = rawChannel === 'mobile' ? 'mobile' : 'email';
  const rawIdentifier = String(
    req.body?.identifier ?? req.body?.email ?? req.body?.phone ?? '',
  ).trim();

  if (channel === 'email') {
    const email = rawIdentifier.toLowerCase();
    if (!validateEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid registered email address.' });
      return;
    }

    if (!isEmailProviderConfigured()) {
      res.status(503).json({
        error:
          'Resend free-tier email delivery is not configured yet. Add a free RESEND_API_KEY in Settings > Secrets (no paid plan needed).',
      });
      return;
    }

    const cooldown = await checkResendCooldown(email, 'password_reset', 'email');
    if (!cooldown.allowed) {
      res.status(429).json({
        error: `Please wait ${cooldown.retryAfterSeconds} seconds before requesting another OTP.`,
        retryAfterSeconds: cooldown.retryAfterSeconds,
      });
      return;
    }

    const [user] = await db
      .select({ id: profiles.id, fullName: profiles.fullName })
      .from(profiles)
      .where(eq(profiles.email, email))
      .limit(1);

    if (user) {
      const { id: otpId, otp } = await createOrReplaceOtp({
        email,
        purpose: 'password_reset',
        channel: 'email',
        userId: user.id,
      });

      const emailResult = await sendPasswordResetOtpEmail({
        to: email,
        fullName: user.fullName,
        otp,
      });

      if (!emailResult.ok) {
        await rollbackOtpRecord(otpId);
        res.status(502).json({
          error:
            emailResult.error ||
            'Unable to send password reset email right now. Please try again later.',
        });
        return;
      }
    }

    res.json({
      ok: true,
      channel: 'email',
      deliveryMode: getActiveEmailProvider(),
      emailSent: true,
      identifier: email,
      expiresInSeconds: OTP_EXPIRY_SECONDS,
      resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
      message:
        'If an account is registered with that email address, a 6-digit OTP has been sent via email. It expires in 5 minutes.',
    });
    return;
  }

  // channel === 'mobile'
  const normalizedPhone = normalizePhoneWithCountryCode(rawIdentifier);
  if (!normalizedPhone) {
    res.status(400).json({
      error:
        'Please enter a valid mobile number including country code (e.g. +91 98765 43210).',
    });
    return;
  }

  const mobileMode = getMobileVerificationMode();
  if (mobileMode === 'disabled') {
    res.status(503).json({
      error:
        'Real mobile SMS delivery requires a configured SMS provider (Twilio). Please reset using Email OTP or enable Development/Demo mobile verification mode.',
    });
    return;
  }

  const cooldown = await checkResendCooldown(
    normalizedPhone,
    'password_reset',
    'mobile',
  );
  if (!cooldown.allowed) {
    res.status(429).json({
      error: `Please wait ${cooldown.retryAfterSeconds} seconds before requesting another verification code.`,
      retryAfterSeconds: cooldown.retryAfterSeconds,
    });
    return;
  }

  const usersWithPhones = await db
    .select({
      id: profiles.id,
      fullName: profiles.fullName,
      phone: profiles.phone,
      role: profiles.role,
    })
    .from(profiles)
    .where(sql`${profiles.phone} is not null`);

  const matchedUser = usersWithPhones.find((u) =>
    doesStoredPhoneMatch(u.phone, normalizedPhone),
  );

  if (mobileMode === 'demo') {
    if (!matchedUser) {
      res.status(404).json({
        error:
          'No registered user account matches this mobile number. Register an account with this number (or save it in Dashboard > Profile) to test Demo Mobile Verification, or reset using Email OTP.',
      });
      return;
    }

    if (matchedUser.role === 'admin') {
      res.status(403).json({
        error:
          'Demo mobile verification is disabled for administrator accounts. Please use Email OTP (Resend) or configure real Twilio SMS.',
      });
      return;
    }

    const { otp } = await createOrReplaceOtp({
      email: normalizedPhone,
      purpose: 'password_reset',
      channel: 'mobile',
      userId: matchedUser.id,
    });

    await recordDemoMobileOtpLog(normalizedPhone);

    res.json({
      ok: true,
      channel: 'mobile',
      deliveryMode: 'demo',
      smsSent: false,
      demoOtp: otp,
      identifier: normalizedPhone,
      expiresInSeconds: OTP_EXPIRY_SECONDS,
      resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
      message:
        'Development/Demo Mode: No SMS was sent (no paid SMS provider is configured). Enter the demo 6-digit code shown below within 5 minutes.',
    });
    return;
  }

  // mobileMode === 'twilio' (real SMS delivery)
  if (matchedUser) {
    const { id: otpId, otp } = await createOrReplaceOtp({
      email: normalizedPhone,
      purpose: 'password_reset',
      channel: 'mobile',
      userId: matchedUser.id,
    });

    const smsResult = await sendPasswordResetSmsOtp({
      to: normalizedPhone,
      fullName: matchedUser.fullName,
      otp,
    });

    if (!smsResult.ok) {
      await rollbackOtpRecord(otpId);
      res.status(502).json({
        error:
          smsResult.error ||
          'Unable to send SMS verification code right now. Please try again later.',
      });
      return;
    }
  }

  res.json({
    ok: true,
    channel: 'mobile',
    deliveryMode: 'twilio',
    smsSent: true,
    identifier: normalizedPhone,
    expiresInSeconds: OTP_EXPIRY_SECONDS,
    resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    message:
      'If an account is registered with that mobile number, a 6-digit SMS OTP has been sent. It expires in 5 minutes.',
  });
}

app.post(
  '/api/auth/forgot-password',
  forgotPasswordSendLimiter,
  async (req, res) => {
    try {
      await handleForgotPasswordInitiate(req, res);
    } catch (error) {
      console.error('Forgot password error:', error);
      res.status(500).json({ error: 'Unable to process password reset request.' });
    }
  },
);

app.post(
  '/api/auth/forgot-password/initiate',
  forgotPasswordSendLimiter,
  async (req, res) => {
    try {
      await handleForgotPasswordInitiate(req, res);
    } catch (error) {
      console.error('Forgot password initiate error:', error);
      res.status(500).json({ error: 'Unable to send verification OTP.' });
    }
  },
);

app.post(
  '/api/auth/forgot-password/resend',
  forgotPasswordSendLimiter,
  async (req, res) => {
    try {
      await handleForgotPasswordInitiate(req, res);
    } catch (error) {
      console.error('Forgot password resend error:', error);
      res.status(500).json({ error: 'Unable to resend verification OTP.' });
    }
  },
);

app.post(
  '/api/auth/forgot-password/verify',
  forgotPasswordVerifyLimiter,
  async (req, res) => {
    try {
      await ensureSeeded();
      const rawChannel = String(req.body?.channel ?? 'email').trim().toLowerCase();
      const channel: OtpChannel = rawChannel === 'mobile' ? 'mobile' : 'email';
      const rawIdentifier = String(
        req.body?.identifier ?? req.body?.email ?? req.body?.phone ?? '',
      ).trim();
      const otp = String(req.body?.otp ?? '').trim();

      const normalizedIdentifier =
        channel === 'mobile'
          ? normalizePhoneWithCountryCode(rawIdentifier)
          : validateEmail(rawIdentifier.toLowerCase())
            ? rawIdentifier.toLowerCase()
            : null;

      if (!normalizedIdentifier || !/^\d{6}$/.test(otp)) {
        res.status(400).json({
          error: 'Please enter a valid 6-digit verification code.',
        });
        return;
      }

      const verification = await verifyAndConsumeOtp({
        email: normalizedIdentifier,
        purpose: 'password_reset',
        channel,
        otp,
      });

      if (!verification.ok) {
        res.status(400).json({
          error: verification.error,
          code: verification.code,
          remainingAttempts: verification.remainingAttempts,
        });
        return;
      }

      if (!verification.userId) {
        res.status(400).json({
          error: 'Invalid or expired verification code. Please request a new code.',
        });
        return;
      }

      const { resetToken, expiresInSeconds } = await issuePasswordResetToken({
        userId: verification.userId,
        channel,
      });

      res.json({
        ok: true,
        resetToken,
        expiresInSeconds,
        channel,
        message: 'OTP verified. Please create your new password.',
      });
    } catch (error) {
      console.error('Forgot password verify error:', error);
      res.status(500).json({ error: 'Unable to verify OTP. Please try again.' });
    }
  },
);

app.post(
  '/api/auth/forgot-password/reset',
  forgotPasswordVerifyLimiter,
  async (req, res) => {
    try {
      await ensureSeeded();
      const resetToken = String(req.body?.resetToken ?? '').trim();
      const newPassword = String(req.body?.newPassword ?? '');
      const confirmPassword =
        req.body?.confirmPassword !== undefined
          ? String(req.body.confirmPassword)
          : newPassword;

      if (!resetToken) {
        res.status(400).json({
          error: 'Verification session missing. Please verify your OTP again.',
        });
        return;
      }

      const pwdErr = validatePasswordStrength(newPassword);
      if (pwdErr) {
        res.status(400).json({ error: pwdErr });
        return;
      }
      if (newPassword !== confirmPassword) {
        res.status(400).json({ error: 'Passwords do not match.' });
        return;
      }

      const consumed = await consumePasswordResetToken(resetToken);
      if (!consumed.ok) {
        res.status(400).json({ error: consumed.error });
        return;
      }

      const [updated] = await db
        .update(profiles)
        .set({
          passwordHash: hashPassword(newPassword),
          emailVerified: true,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, consumed.userId))
        .returning();

      if (!updated) {
        res.status(400).json({ error: 'Account could not be updated.' });
        return;
      }

      // Synchronize Firebase Auth password when linked to a Firebase UID
      if (!updated.uid.startsWith('local_')) {
        try {
          await adminAuth.updateUser(updated.uid, { password: newPassword });
        } catch (fbErr) {
          console.warn(
            'Optional Firebase password sync skipped:',
            fbErr instanceof Error ? fbErr.message : fbErr,
          );
        }
      }

      await invalidateUserResetCredentials(updated.id);

      void sendPasswordChangedEmail({
        to: updated.email,
        fullName: updated.fullName,
      });

      res.json({
        ok: true,
        message: 'Password Reset Successfully',
      });
    } catch (error) {
      console.error('Password reset commit error:', error);
      res.status(500).json({ error: 'Unable to reset password. Please try again.' });
    }
  },
);

app.post(
  '/api/auth/reset-password',
  forgotPasswordVerifyLimiter,
  async (req, res) => {
    try {
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const otp = String(req.body?.otp ?? '').trim();
      const newPassword = String(req.body?.newPassword ?? '');

      if (!validateEmail(email) || !/^\d{6}$/.test(otp)) {
        res.status(400).json({
          error: 'Please enter a valid email and 6-digit reset code.',
        });
        return;
      }

      const pwdErr = validatePasswordStrength(newPassword);
      if (pwdErr) {
        res.status(400).json({ error: pwdErr });
        return;
      }

      const verification = await verifyAndConsumeOtp({
        email,
        purpose: 'password_reset',
        channel: 'email',
        otp,
      });

      if (!verification.ok || !verification.userId) {
        res.status(400).json({
          error: verification.ok
            ? 'Invalid or expired reset request.'
            : verification.error,
        });
        return;
      }

      const [updated] = await db
        .update(profiles)
        .set({
          passwordHash: hashPassword(newPassword),
          emailVerified: true,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, verification.userId))
        .returning();

      if (!updated) {
        res.status(400).json({ error: 'Invalid or expired reset request.' });
        return;
      }

      await invalidateUserResetCredentials(updated.id);

      void sendPasswordChangedEmail({
        to: updated.email,
        fullName: updated.fullName,
      });

      res.json({
        message: 'Password Reset Successfully',
      });
    } catch (error) {
      console.error('Reset password error:', error);
      res.status(500).json({ error: 'Unable to reset password.' });
    }
  },
);

app.post('/api/auth/change-password', requireAuth, async (req: AuthRequest, res) => {
  try {
    const newPassword = String(req.body?.newPassword ?? '');
    const pwdErr = validatePasswordStrength(newPassword);
    if (pwdErr) {
      res.status(400).json({ error: pwdErr });
      return;
    }

    await db
      .update(profiles)
      .set({
        passwordHash: hashPassword(newPassword),
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, req.profile!.id));

    res.json({ message: 'Password updated successfully.' });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: 'Unable to update password.' });
  }
});

app.post('/api/auth/logout', async (req, res) => {
  try {
    await revokeSessionFromRequest(req);
  } catch (err) {
    console.warn('Session revocation warning during logout:', err);
  }
  clearSessionCookie(res);
  res.json({ ok: true, message: 'Signed out.' });
});

app.patch('/api/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const fullName = String(req.body?.fullName ?? req.profile!.fullName).trim();
    const phone = req.body?.phone !== undefined ? String(req.body.phone).trim() || null : req.profile!.phone;
    const location = req.body?.location !== undefined ? String(req.body.location).trim() || null : req.profile!.location;
    const preferredLanguage = String(req.body?.preferredLanguage ?? req.profile!.preferredLanguage).trim() || 'en';
    const latitude = typeof req.body?.latitude === 'number' ? req.body.latitude : req.profile!.latitude;
    const longitude = typeof req.body?.longitude === 'number' ? req.body.longitude : req.profile!.longitude;

    if (!fullName || fullName.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }

    const [updated] = await db
      .update(profiles)
      .set({
        fullName,
        phone,
        location,
        preferredLanguage,
        latitude,
        longitude,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, req.profile!.id))
      .returning();

    res.json({
      user: {
        id: updated.id,
        uid: updated.uid,
        email: updated.email,
        fullName: updated.fullName,
        phone: updated.phone,
        location: updated.location,
        latitude: updated.latitude,
        longitude: updated.longitude,
        preferredLanguage: updated.preferredLanguage,
        role: updated.role,
      },
    });
  } catch (error) {
    console.error('Profile update error:', error);
    res.status(500).json({ error: 'Unable to update profile.' });
  }
});

// ============================================================================
// AI Chatbot & Need Assessment Routes
// ============================================================================

app.get('/api/ai/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(aiConversations)
      .where(eq(aiConversations.userId, req.profile!.id))
      .orderBy(aiConversations.createdAt)
      .limit(100);
    res.json({ history: rows });
  } catch (error) {
    console.error('AI history fetch error:', error);
    res.status(500).json({ error: 'Unable to load conversation history.' });
  }
});

app.post('/api/ai/chat', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const message = String(req.body?.message ?? '').trim();
    const languageCode = String(req.body?.languageCode ?? 'auto').trim();
    const sessionId = String(req.body?.sessionId ?? crypto.randomUUID()).trim();
    const clientHistory = Array.isArray(req.body?.history) ? req.body.history : [];

    if (!message) {
      res.status(400).json({ error: 'Please enter a message.' });
      return;
    }

    const languages = await db.select().from(supportedLanguages);
    const matchedLang = languages.find((l) => l.code === languageCode);
    const autoDetect = languageCode === 'auto' || !matchedLang;

    const result = await runMultilingualChat({
      message,
      targetLanguageName: matchedLang ? matchedLang.name : 'English',
      targetLanguageCode: matchedLang ? matchedLang.code : 'en',
      autoDetect,
      history: clientHistory.map((h: { role?: string; message?: string }) => ({
        role: h.role === 'assistant' ? 'assistant' : 'user',
        message: String(h.message ?? ''),
      })),
      userLocation: req.profile?.location ?? null,
    });

    if (req.profile) {
      await db.insert(aiConversations).values([
        {
          userId: req.profile.id,
          sessionId,
          languageCode: languageCode === 'auto' ? result.detectedLanguageCode : languageCode,
          detectedLanguage: result.detectedLanguageCode,
          role: 'user',
          message,
          originalMessage: message,
          assessmentPayload: null,
        },
        {
          userId: req.profile.id,
          sessionId,
          languageCode: result.detectedLanguageCode,
          detectedLanguage: result.detectedLanguageCode,
          role: 'assistant',
          message: result.reply,
          originalMessage: result.reply,
          assessmentPayload: result as unknown as Record<string, unknown>,
        },
      ]);
    }

    const [orgList, ratingsMap] = await Promise.all([
      db
        .select()
        .from(organisations)
        .where(
          and(
            eq(organisations.isActive, true),
            eq(organisations.isVerified, true),
            eq(organisations.verificationStatus, 'approved'),
          ),
        ),
      getOrganisationRatingsMap(),
    ]);

    const matchedOrgs = computeRecommendationsForRequest({
      orgs: orgList,
      categorySlug: result.categorySlug,
      location: result.suggestedLocation || req.profile?.location,
      urgency: result.urgency,
      languageCode: result.detectedLanguageCode,
      userLat: req.profile?.latitude,
      userLng: req.profile?.longitude,
      ratingsMap,
    }).slice(0, 3);

    res.json({
      sessionId,
      assessment: result,
      recommendedOrganisations: matchedOrgs,
    });
  } catch (error) {
    console.error('AI chat error:', error);
    const msg =
      error instanceof Error ? error.message : 'Unable to process AI request.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/ai/assess', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const description = String(req.body?.description ?? '').trim();
    const preferredLanguageCode = String(
      req.body?.preferredLanguageCode ??
        req.body?.languageCode ??
        req.profile?.preferredLanguage ??
        'en',
    ).trim();
    const city = String(req.body?.city ?? '').trim();
    const state = String(req.body?.state ?? '').trim();
    const combinedLocation = [city, state].filter(Boolean).join(', ');
    const location = String(
      combinedLocation || req.body?.location || req.profile?.location || '',
    ).trim();
    const selectedCategorySlug = String(req.body?.categorySlug ?? '').trim();
    const peopleCountRaw = Number(req.body?.peopleCount ?? 1);
    const peopleCount =
      Number.isFinite(peopleCountRaw) && peopleCountRaw >= 1
        ? Math.floor(peopleCountRaw)
        : 1;
    const urgencyLabel = String(req.body?.urgencyLabel ?? '').trim();
    const additionalInfo = String(req.body?.additionalInfo ?? '').trim();
    const followUpAnswers = Array.isArray(req.body?.followUpAnswers)
      ? req.body.followUpAnswers
          .filter(
            (item: unknown): item is { question: string; answer: string } =>
              Boolean(
                item &&
                  typeof item === 'object' &&
                  'question' in item &&
                  'answer' in item,
              ),
          )
          .map((item: { question: string; answer: string }) => ({
            question: String(item.question).trim(),
            answer: String(item.answer).trim(),
          }))
      : [];

    if (!description || description.length < 10) {
      res.status(400).json({
        error: 'Please describe your problem in at least 10 characters.',
      });
      return;
    }

    const languages = await db.select().from(supportedLanguages);
    const langObj = languages.find((l) => l.code === preferredLanguageCode);

    const assessment = await runNeedAssessment({
      description,
      preferredLanguageName: langObj?.name || 'English',
      preferredLanguageCode: langObj?.code || 'en',
      location,
      selectedCategorySlug,
      peopleCount,
      urgencyLabel,
      additionalInfo,
      followUpAnswers,
    });

    let duplicateWarning: string | null = null;
    if (req.profile) {
      const existingOpen = await db
        .select()
        .from(assistanceRequests)
        .where(
          and(
            eq(assistanceRequests.userId, req.profile.id),
            eq(assistanceRequests.categorySlug, assessment.categorySlug),
            inArray(assistanceRequests.status, [
              'Pending',
              'Submitted',
              'Under Review',
              'Approved',
              'Referred',
              'In Progress',
            ]),
          ),
        )
        .orderBy(desc(assistanceRequests.createdAt))
        .limit(1);

      if (existingOpen.length > 0) {
        duplicateWarning = `You already have an active ${assessment.categoryName} request (${existingOpen[0].referenceCode}, status: ${existingOpen[0].status}).`;
      }
    }

    const [orgList, ratingsMap] = await Promise.all([
      db
        .select()
        .from(organisations)
        .where(
          and(
            eq(organisations.isActive, true),
            eq(organisations.isVerified, true),
            eq(organisations.verificationStatus, 'approved'),
          ),
        ),
      getOrganisationRatingsMap(),
    ]);

    const matchedOrgs = computeRecommendationsForRequest({
      orgs: orgList,
      categorySlug: assessment.categorySlug,
      location: location || assessment.extractedFields.locationMentioned,
      urgency: assessment.urgency,
      languageCode: preferredLanguageCode,
      userLat: req.profile?.latitude,
      userLng: req.profile?.longitude,
      ratingsMap,
    });

    res.json({
      assessment,
      duplicateWarning,
      recommendations: matchedOrgs,
    });
  } catch (error) {
    console.error('Need assessment error:', error);
    const msg =
      error instanceof Error ? error.message : 'Unable to assess need.';
    res.status(500).json({ error: msg });
  }
});

// ============================================================================
// Assistance Requests, Recommendations, Notifications, Feedback & Contact
// ============================================================================

const requestTrackRateLimiter = createIpRateLimiter({
  prefix: 'req-track',
  maxRequests: 25,
  windowMs: 60_000,
});

app.get(
  '/api/requests/track/:code',
  requestTrackRateLimiter,
  optionalAuth,
  async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      const rawCode = String(req.params.code ?? '').trim();
      if (!rawCode || rawCode.length < 1 || rawCode.length > 64) {
        res.status(400).json({ error: 'Please enter a valid Request ID.' });
        return;
      }

      const isNumericId = /^\d+$/.test(rawCode);
      const isAuthenticated = Boolean(req.profile);

      let row: typeof assistanceRequests.$inferSelect | undefined;
      let matchedByNumericId = false;

      if (isNumericId) {
        if (!isAuthenticated) {
          res.status(401).json({
            error:
              'Please sign in to look up a request by numeric ID, or enter your full Reference Code (e.g., HB-XXXXXX).',
          });
          return;
        }
        const numericId = Number(rawCode);
        const [found] = await db
          .select()
          .from(assistanceRequests)
          .where(eq(assistanceRequests.id, numericId))
          .limit(1);
        row = found;
        matchedByNumericId = true;
      } else {
        const [found] = await db
          .select()
          .from(assistanceRequests)
          .where(ilike(assistanceRequests.referenceCode, rawCode))
          .limit(1);
        row = found;
      }

      if (!row) {
        res.status(404).json({
          error:
            'No assistance request was found with that Request ID. Please double-check your reference code.',
        });
        return;
      }

      const isOwnerOrAdmin =
        Boolean(req.profile) &&
        (row.userId === req.profile!.id || req.profile!.role === 'admin');

      const canonicalStatus = normalizeCanonicalStatus(row.status);
      const historyRows = await db
        .select({
          id: requestStatusHistory.id,
          requestId: requestStatusHistory.requestId,
          previousStatus: requestStatusHistory.previousStatus,
          newStatus: requestStatusHistory.newStatus,
          changedByName: requestStatusHistory.changedByName,
          changedByRole: requestStatusHistory.changedByRole,
          note: requestStatusHistory.note,
          createdAt: requestStatusHistory.createdAt,
        })
        .from(requestStatusHistory)
        .where(eq(requestStatusHistory.requestId, row.id))
        .orderBy(asc(requestStatusHistory.createdAt), asc(requestStatusHistory.id));

      if (!isOwnerOrAdmin) {
        if (matchedByNumericId) {
          res.status(404).json({
            error:
              'No assistance request was found with that Request ID for your account.',
          });
          return;
        }
        res.json({
          restricted: true,
          request: {
            referenceCode: row.referenceCode,
            categorySlug: row.categorySlug,
            status: canonicalStatus,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
            statusHistory: historyRows.map((h) => ({
              previousStatus: h.previousStatus
                ? normalizeCanonicalStatus(h.previousStatus)
                : null,
              newStatus: normalizeCanonicalStatus(h.newStatus),
              createdAt: h.createdAt,
            })),
          },
        });
        return;
      }

      const referralList = await db
        .select({
          id: referrals.id,
          requestId: referrals.requestId,
          organisationId: referrals.organisationId,
          status: referrals.status,
          notes: referrals.notes,
          rejectionReason: referrals.rejectionReason,
          completionNote: referrals.completionNote,
          completionSubmittedAt: referrals.completionSubmittedAt,
          respondedAt: referrals.respondedAt,
          verifiedCompletedAt: referrals.verifiedCompletedAt,
          createdAt: referrals.createdAt,
          organisationName: organisations.name,
          organisationCity: organisations.city,
          organisationPhone: organisations.phone,
          organisationVerified: organisations.isVerified,
        })
        .from(referrals)
        .innerJoin(organisations, eq(referrals.organisationId, organisations.id))
        .where(eq(referrals.requestId, row.id));

      const sd =
        row.structuredData && typeof row.structuredData === 'object'
          ? (row.structuredData as Record<string, unknown>)
          : {};

      res.json({
        restricted: false,
        request: {
          id: row.id,
          referenceCode: row.referenceCode,
          title: row.title,
          categorySlug: row.categorySlug,
          urgency: row.urgency,
          status: canonicalStatus,
          location: row.location,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
          adminReviewNote:
            typeof sd.adminReviewNote === 'string' ? sd.adminReviewNote : null,
          referrals: referralList,
          statusHistory: historyRows.map((h) => ({
            ...h,
            previousStatus: h.previousStatus
              ? normalizeCanonicalStatus(h.previousStatus)
              : null,
            newStatus: normalizeCanonicalStatus(h.newStatus),
          })),
        },
      });
    } catch (error) {
      console.error('Track request lookup error:', error);
      res.status(500).json({ error: 'Unable to look up request status right now.' });
    }
  },
);

app.get('/api/requests', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const rows = await db
      .select()
      .from(assistanceRequests)
      .where(eq(assistanceRequests.userId, req.profile!.id))
      .orderBy(desc(assistanceRequests.createdAt));

    const requestIds = rows.map((r) => r.id);
    const [referralList, historyRows] =
      requestIds.length > 0
        ? await Promise.all([
            db
              .select({
                id: referrals.id,
                requestId: referrals.requestId,
                organisationId: referrals.organisationId,
                status: referrals.status,
                notes: referrals.notes,
                rejectionReason: referrals.rejectionReason,
                completionNote: referrals.completionNote,
                completionSubmittedAt: referrals.completionSubmittedAt,
                respondedAt: referrals.respondedAt,
                verifiedCompletedAt: referrals.verifiedCompletedAt,
                createdAt: referrals.createdAt,
                organisationName: organisations.name,
                organisationCity: organisations.city,
                organisationPhone: organisations.phone,
                organisationVerified: organisations.isVerified,
              })
              .from(referrals)
              .innerJoin(
                organisations,
                eq(referrals.organisationId, organisations.id),
              )
              .where(inArray(referrals.requestId, requestIds)),
            db
              .select({
                id: requestStatusHistory.id,
                requestId: requestStatusHistory.requestId,
                previousStatus: requestStatusHistory.previousStatus,
                newStatus: requestStatusHistory.newStatus,
                changedByName: requestStatusHistory.changedByName,
                changedByRole: requestStatusHistory.changedByRole,
                note: requestStatusHistory.note,
                createdAt: requestStatusHistory.createdAt,
              })
              .from(requestStatusHistory)
              .where(inArray(requestStatusHistory.requestId, requestIds))
              .orderBy(asc(requestStatusHistory.createdAt), asc(requestStatusHistory.id)),
          ])
        : [[], []];

    const enriched = rows.map((r) => ({
      ...r,
      status: normalizeCanonicalStatus(r.status),
      referrals: referralList.filter((ref) => ref.requestId === r.id),
      statusHistory: historyRows
        .filter((h) => h.requestId === r.id)
        .map((h) => ({
          ...h,
          previousStatus: h.previousStatus
            ? normalizeCanonicalStatus(h.previousStatus)
            : null,
          newStatus: normalizeCanonicalStatus(h.newStatus),
        })),
    }));

    const stats = {
      total: enriched.length,
      pending: enriched.filter((r) =>
        ['Pending', 'Under Review'].includes(r.status),
      ).length,
      approved: enriched.filter((r) =>
        ['Approved', 'Referred', 'In Progress'].includes(r.status),
      ).length,
      inProgress: enriched.filter((r) => r.status === 'In Progress').length,
      completed: enriched.filter((r) => r.status === 'Completed').length,
      rejected: enriched.filter((r) => r.status === 'Rejected').length,
    };

    res.json({ requests: enriched, stats });
  } catch (error) {
    console.error('Fetch requests error:', error);
    res.status(500).json({ error: 'Unable to load your requests.' });
  }
});

app.post('/api/requests', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const categorySlug = String(req.body?.categorySlug ?? '').trim();
    const title = String(req.body?.title ?? '').trim();
    const description = String(req.body?.description ?? '').trim();
    const originalLanguage = String(
      req.body?.originalLanguage ?? req.body?.preferredLanguage ?? 'en',
    ).trim();
    const originalMessage = String(req.body?.originalMessage ?? description).trim();
    const urgencyRaw = String(req.body?.urgency ?? 'medium').trim().toLowerCase();
    const urgency = (VALID_URGENCIES as readonly string[]).includes(urgencyRaw)
      ? urgencyRaw
      : 'medium';

    const applicantName = String(
      req.body?.fullName ?? req.profile?.fullName ?? '',
    ).trim();
    const applicantMobile = String(
      req.body?.mobileNumber ?? req.body?.contactPhone ?? req.profile?.phone ?? '',
    ).trim();
    const applicantEmail = String(
      req.body?.email ?? req.profile?.email ?? '',
    )
      .trim()
      .toLowerCase();
    const city = String(req.body?.city ?? '').trim();
    const state = String(req.body?.state ?? '').trim();
    const combinedCityState = [city, state].filter(Boolean).join(', ');
    const location =
      combinedCityState ||
      String(req.body?.location ?? req.profile?.location ?? '').trim();

    const peopleCountRaw = Number(req.body?.peopleCount ?? 1);
    const peopleCount =
      Number.isInteger(peopleCountRaw) && peopleCountRaw >= 1
        ? peopleCountRaw
        : Number.isFinite(peopleCountRaw) && peopleCountRaw >= 1
          ? Math.floor(peopleCountRaw)
          : 0;

    const additionalInfo = String(req.body?.additionalInfo ?? '').trim();
    const preferredLanguage = String(
      req.body?.preferredLanguage ?? req.profile?.preferredLanguage ?? 'en',
    ).trim();

    const missingFields = Array.isArray(req.body?.missingFields)
      ? req.body.missingFields.map(String)
      : [];
    const incomingStructured =
      req.body?.structuredData && typeof req.body.structuredData === 'object'
        ? (req.body.structuredData as Record<string, unknown>)
        : {};
    const aiConfidence =
      typeof req.body?.aiConfidence === 'number' ? req.body.aiConfidence : null;

    if (!applicantName || applicantName.length < 2) {
      res.status(400).json({ error: 'Full Name is required.' });
      return;
    }
    const mobileDigits = applicantMobile.replace(/\D/g, '');
    if (mobileDigits.length < 7 || mobileDigits.length > 15) {
      res.status(400).json({ error: 'Please enter a valid mobile number.' });
      return;
    }
    if (!validateEmail(applicantEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!location || location.length < 2) {
      res.status(400).json({
        error: 'City / District and State are required.',
      });
      return;
    }
    if (!peopleCount || peopleCount < 1 || peopleCount > 10000) {
      res.status(400).json({
        error: 'Number of people requiring help must be at least 1.',
      });
      return;
    }
    if (!categorySlug || !title || !originalMessage || originalMessage.length < 10) {
      res.status(400).json({
        error: 'Assistance category, title, and problem description (min 10 characters) are required.',
      });
      return;
    }

    const [cat] = await db
      .select()
      .from(assistanceCategories)
      .where(eq(assistanceCategories.slug, categorySlug))
      .limit(1);

    if (!cat) {
      res.status(400).json({ error: 'Invalid assistance category.' });
      return;
    }

    const existingOpen = await db
      .select()
      .from(assistanceRequests)
      .where(
        and(
          eq(assistanceRequests.userId, req.profile!.id),
          eq(assistanceRequests.categorySlug, categorySlug),
          inArray(assistanceRequests.status, [
            'Pending',
            'Submitted',
            'Under Review',
            'Approved',
            'Referred',
            'In Progress',
          ]),
        ),
      )
      .limit(1);

    const duplicateWarning =
      existingOpen.length > 0
        ? `Similar open request exists (${existingOpen[0].referenceCode})`
        : null;

    // Generate collision-checked unique Request ID
    const year = new Date().getFullYear();
    let referenceCode = `HB-${year}-${crypto.randomInt(10000, 99999)}`;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const candidate = `HB-${year}-${crypto.randomInt(10000, 99999)}`;
      const existingCode = await db
        .select({ id: assistanceRequests.id })
        .from(assistanceRequests)
        .where(eq(assistanceRequests.referenceCode, candidate))
        .limit(1);
      if (existingCode.length === 0) {
        referenceCode = candidate;
        break;
      }
    }

    const structuredData: Record<string, unknown> = {
      ...incomingStructured,
      applicantDetails: {
        fullName: applicantName,
        mobileNumber: applicantMobile,
        email: applicantEmail,
        city: city || location,
        state,
        preferredLanguage,
      },
      assistanceDetails: {
        peopleCount,
        urgency,
        additionalInfo: additionalInfo || null,
      },
    };

    const [created] = await db
      .insert(assistanceRequests)
      .values({
        referenceCode,
        userId: req.profile!.id,
        categoryId: cat.id,
        categorySlug: cat.slug,
        title,
        description: description || originalMessage,
        originalLanguage,
        originalMessage,
        urgency,
        status: 'Pending',
        location,
        contactPhone: applicantMobile,
        structuredData,
        missingFields,
        aiConfidence,
        duplicateWarning,
      })
      .returning();

    await db.insert(requestStatusHistory).values({
      requestId: created.id,
      previousStatus: null,
      newStatus: 'Pending',
      changedByUserId: req.profile!.id,
      changedByName: applicantName,
      changedByRole: req.profile!.role === 'admin' ? 'admin' : 'user',
      note: 'Assistance request submitted and awaiting administrator review.',
    });

    const [orgList, ratingsMap] = await Promise.all([
      db
        .select()
        .from(organisations)
        .where(
          and(
            eq(organisations.isActive, true),
            eq(organisations.isVerified, true),
            eq(organisations.verificationStatus, 'approved'),
          ),
        ),
      getOrganisationRatingsMap(),
    ]);

    const matched = computeRecommendationsForRequest({
      orgs: orgList,
      categorySlug: cat.slug,
      location,
      urgency,
      languageCode: preferredLanguage || originalLanguage,
      userLat: req.profile?.latitude,
      userLng: req.profile?.longitude,
      ratingsMap,
    });

    if (matched.length > 0) {
      await db.insert(recommendations).values(
        matched.map((m) => ({
          requestId: created.id,
          userId: req.profile!.id,
          organisationId: m.organisation.id,
          matchScore: m.matchScore,
          reason: m.reason,
          eligibilityMatch: m.eligibilityMatch,
        })),
      );
    }

    await db.insert(notifications).values({
      userId: req.profile!.id,
      title: `Request ${created.referenceCode} Received (Pending)`,
      message: `Your ${cat.name} request for ${peopleCount} ${peopleCount === 1 ? 'person' : 'people'} has been saved with status Pending and matched with ${matched.length} verified organisations.`,
      type: 'success',
      linkUrl: '/tracking',
    });

    void sendRequestSubmittedEmail({
      to: applicantEmail,
      fullName: applicantName,
      referenceCode: created.referenceCode,
      title: created.title,
      categoryName: cat.name,
      urgency: created.urgency,
      matchedCount: matched.length,
    });

    res.status(201).json({
      request: created,
      recommendations: matched,
    });
  } catch (error) {
    console.error('Create request error:', error);
    res.status(500).json({ error: 'Unable to submit assistance request.' });
  }
});

app.post('/api/recommendations/match', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const categorySlug = String(req.body?.categorySlug ?? 'all').trim();
    const location = String(req.body?.location ?? req.profile?.location ?? '').trim();
    const urgency = String(req.body?.urgency ?? 'medium').trim().toLowerCase();
    const languageCode = String(req.body?.languageCode ?? 'en').trim();

    const [orgList, ratingsMap] = await Promise.all([
      db
        .select()
        .from(organisations)
        .where(
          and(
            eq(organisations.isActive, true),
            eq(organisations.isVerified, true),
            eq(organisations.verificationStatus, 'approved'),
          ),
        ),
      getOrganisationRatingsMap(),
    ]);

    const matched = computeRecommendationsForRequest({
      orgs: orgList,
      categorySlug,
      location,
      urgency,
      languageCode,
      userLat: req.profile?.latitude,
      userLng: req.profile?.longitude,
      ratingsMap,
    });

    res.json({ recommendations: matched });
  } catch (error) {
    console.error('Match recommendations error:', error);
    res.status(500).json({ error: 'Unable to compute recommendations.' });
  }
});

app.get('/api/recommendations', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const [rows, ratingsMap] = await Promise.all([
      db
        .select({
          id: recommendations.id,
          requestId: recommendations.requestId,
          matchScore: recommendations.matchScore,
          reason: recommendations.reason,
          eligibilityMatch: recommendations.eligibilityMatch,
          createdAt: recommendations.createdAt,
          organisation: organisations,
        })
        .from(recommendations)
        .innerJoin(
          organisations,
          eq(recommendations.organisationId, organisations.id),
        )
        .where(
          and(
            eq(recommendations.userId, req.profile!.id),
            eq(organisations.isActive, true),
            eq(organisations.isVerified, true),
            eq(organisations.verificationStatus, 'approved'),
          ),
        )
        .orderBy(desc(recommendations.createdAt))
        .limit(20),
      getOrganisationRatingsMap(),
    ]);

    const enriched = rows.map((row) => {
      const ratingMeta = ratingsMap.get(row.organisation.id);
      return {
        ...row,
        organisation: {
          ...row.organisation,
          averageRating: ratingMeta?.averageRating ?? null,
          reviewCount: ratingMeta?.reviewCount ?? 0,
        },
      };
    });

    res.json({ recommendations: enriched });
  } catch (error) {
    console.error('Fetch recommendations error:', error);
    res.status(500).json({ error: 'Unable to load recommendations.' });
  }
});

app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.profile!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(25);
    res.json({ notifications: rows });
  } catch (error) {
    console.error('Notifications error:', error);
    res.status(500).json({ error: 'Unable to load notifications.' });
  }
});

app.patch('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(
        and(
          eq(notifications.userId, req.profile!.id),
          eq(notifications.isRead, false),
        ),
      );
    res.json({ ok: true });
  } catch (error) {
    console.error('Notifications mark all read error:', error);
    res.status(500).json({ error: 'Unable to mark notifications as read.' });
  }
});

app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(
        and(
          eq(notifications.id, id),
          eq(notifications.userId, req.profile!.id),
        ),
      );
    res.json({ ok: true });
  } catch (error) {
    console.error('Notification mark read error:', error);
    res.status(500).json({ error: 'Unable to update notification.' });
  }
});

app.get('/api/feedback', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const [publicRows, verifiedOrgs, ratingsMap] = await Promise.all([
      db
        .select({
          id: feedback.id,
          name: feedback.name,
          rating: feedback.rating,
          category: feedback.category,
          comment: feedback.comment,
          organisationId: feedback.organisationId,
          organisationName: organisations.name,
          isPublicTestimonial: feedback.isPublicTestimonial,
          createdAt: feedback.createdAt,
        })
        .from(feedback)
        .leftJoin(organisations, eq(feedback.organisationId, organisations.id))
        .orderBy(desc(feedback.createdAt))
        .limit(30),
      db
        .select({
          id: organisations.id,
          name: organisations.name,
          city: organisations.city,
          state: organisations.state,
          categorySlug: organisations.categorySlug,
        })
        .from(organisations)
        .where(
          and(
            eq(organisations.isActive, true),
            eq(organisations.isVerified, true),
            eq(organisations.verificationStatus, 'approved'),
          ),
        )
        .orderBy(organisations.name),
      getOrganisationRatingsMap(),
    ]);

    const mine = req.profile
      ? await db
          .select({
            id: feedback.id,
            userId: feedback.userId,
            requestId: feedback.requestId,
            organisationId: feedback.organisationId,
            organisationName: organisations.name,
            name: feedback.name,
            email: feedback.email,
            rating: feedback.rating,
            category: feedback.category,
            comment: feedback.comment,
            isPublicTestimonial: feedback.isPublicTestimonial,
            createdAt: feedback.createdAt,
          })
          .from(feedback)
          .leftJoin(organisations, eq(feedback.organisationId, organisations.id))
          .where(eq(feedback.userId, req.profile.id))
          .orderBy(desc(feedback.createdAt))
      : [];

    const organisationRatings = verifiedOrgs
      .map((org) => {
        const meta = ratingsMap.get(org.id);
        return {
          ...org,
          averageRating: meta?.averageRating ?? 0,
          reviewCount: meta?.reviewCount ?? 0,
        };
      })
      .sort((a, b) => {
        if (b.reviewCount !== a.reviewCount) return b.reviewCount - a.reviewCount;
        return b.averageRating - a.averageRating;
      });

    res.json({
      publicFeedback: publicRows,
      myFeedback: mine,
      verifiedOrganisations: verifiedOrgs,
      organisationRatings,
    });
  } catch (error) {
    console.error('Fetch feedback error:', error);
    res.status(500).json({ error: 'Unable to load feedback.' });
  }
});

app.post('/api/feedback', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const name = String(req.body?.name ?? req.profile?.fullName ?? '').trim();
    const email = String(req.body?.email ?? req.profile?.email ?? '').trim().toLowerCase();
    const rating = Number(req.body?.rating ?? 5);
    const category = String(req.body?.category ?? 'General Experience').trim();
    const comment = String(req.body?.comment ?? '').trim();
    const requestId = req.body?.requestId ? Number(req.body.requestId) : null;
    const rawOrgId = req.body?.organisationId;
    const organisationId =
      rawOrgId !== undefined && rawOrgId !== null && String(rawOrgId).trim() !== ''
        ? Number(rawOrgId)
        : null;

    if (!name || !validateEmail(email) || !comment || rating < 1 || rating > 5) {
      res.status(400).json({
        error: 'Please provide a valid name, email, rating (1–5), and comment.',
      });
      return;
    }

    if (organisationId !== null) {
      if (!Number.isInteger(organisationId) || organisationId <= 0) {
        res.status(400).json({ error: 'Invalid organisation selected.' });
        return;
      }
      const [orgRow] = await db
        .select()
        .from(organisations)
        .where(eq(organisations.id, organisationId))
        .limit(1);
      if (!orgRow || !isApprovedVerifiedOrg(orgRow)) {
        res.status(400).json({
          error: 'Only verified and approved organisations can be rated.',
        });
        return;
      }
    }

    const [created] = await db
      .insert(feedback)
      .values({
        userId: req.profile?.id ?? null,
        requestId: requestId && Number.isInteger(requestId) ? requestId : null,
        organisationId,
        name,
        email,
        rating: Math.round(rating),
        category,
        comment,
        isPublicTestimonial: false,
      })
      .returning();

    res.status(201).json({ feedback: created });
  } catch (error) {
    console.error('Submit feedback error:', error);
    res.status(500).json({ error: 'Unable to submit feedback.' });
  }
});

app.post('/api/contact', async (req, res) => {
  try {
    const name = String(req.body?.name ?? '').trim();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const subject = String(req.body?.subject ?? '').trim();
    const message = String(req.body?.message ?? '').trim();

    if (!name || !validateEmail(email) || !subject || !message) {
      res.status(400).json({ error: 'All contact fields are required.' });
      return;
    }

    const [created] = await db
      .insert(contactMessages)
      .values({ name, email, subject, message })
      .returning();

    res.status(201).json({
      message: 'Thank you for reaching out. Our coordination team has logged your inquiry.',
      id: created.id,
    });
  } catch (error) {
    console.error('Contact message error:', error);
    res.status(500).json({ error: 'Unable to send message.' });
  }
});

// ============================================================================
// Community Insights (Anonymized Analytics)
// ============================================================================

app.get('/api/insights', async (_req, res) => {
  try {
    await ensureSeeded();
    const [allRequests, categories] = await Promise.all([
      db
        .select({
          categorySlug: assistanceRequests.categorySlug,
          urgency: assistanceRequests.urgency,
          status: assistanceRequests.status,
          originalLanguage: assistanceRequests.originalLanguage,
          location: assistanceRequests.location,
          createdAt: assistanceRequests.createdAt,
        })
        .from(assistanceRequests),
      db.select().from(assistanceCategories),
    ]);

    const categoryMap = new Map(categories.map((c) => [c.slug, c.name]));

    const categoryCounts: Record<string, number> = {};
    for (const c of categories) categoryCounts[c.name] = 0;
    for (const r of allRequests) {
      const label = categoryMap.get(r.categorySlug) || r.categorySlug;
      categoryCounts[label] = (categoryCounts[label] || 0) + 1;
    }

    const categoryBreakdown = Object.entries(categoryCounts).map(([name, value]) => ({
      name,
      requests: value,
    }));

    const canonicalStatuses = [
      'Pending',
      'Under Review',
      'Approved',
      'Referred',
      'In Progress',
      'Completed',
      'Rejected',
    ];
    const statusCounts: Record<string, number> = {};
    for (const s of canonicalStatuses) statusCounts[s] = 0;
    for (const r of allRequests) {
      const normalized = normalizeCanonicalStatus(r.status);
      const bucket = canonicalStatuses.includes(normalized)
        ? normalized
        : 'Pending';
      statusCounts[bucket] = (statusCounts[bucket] || 0) + 1;
    }
    const statusBreakdown = canonicalStatuses.map((status) => ({
      status,
      count: statusCounts[status] || 0,
    }));

    const urgencyCounts: Record<string, number> = {
      low: 0,
      medium: 0,
      high: 0,
      critical: 0,
    };
    for (const r of allRequests) {
      urgencyCounts[r.urgency] = (urgencyCounts[r.urgency] || 0) + 1;
    }

    const monthMap: Record<string, { month: string; requests: number; completed: number }> = {};
    for (const r of allRequests) {
      const d = new Date(r.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (!monthMap[key]) {
        monthMap[key] = { month: key, requests: 0, completed: 0 };
      }
      monthMap[key].requests += 1;
      if (r.status === 'Completed') {
        monthMap[key].completed += 1;
      }
    }
    const monthlyTrends = Object.values(monthMap).sort((a, b) =>
      a.month.localeCompare(b.month),
    );

    const unmetByCategory: Record<string, number> = {};
    for (const r of allRequests) {
      if (['Pending', 'Submitted', 'Under Review'].includes(r.status)) {
        const label = categoryMap.get(r.categorySlug) || r.categorySlug;
        unmetByCategory[label] = (unmetByCategory[label] || 0) + 1;
      }
    }
    const unmetNeeds = Object.entries(unmetByCategory)
      .map(([category, pendingCount]) => ({ category, pendingCount }))
      .sort((a, b) => b.pendingCount - a.pendingCount);

    const langCounts: Record<string, number> = {};
    for (const r of allRequests) {
      langCounts[r.originalLanguage] = (langCounts[r.originalLanguage] || 0) + 1;
    }

    const regionCounts: Record<string, number> = {};
    for (const r of allRequests) {
      if (!r.location) continue;
      // Only expose anonymized city/district level token, strip any digits/emails
      const cityToken = r.location
        .split(',')[0]
        .replace(/[\d@+()]/g, '')
        .trim();
      if (cityToken.length >= 2 && cityToken.length <= 40) {
        const normalizedCity = cityToken
          .split(/\s+/)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
          .join(' ');
        regionCounts[normalizedCity] = (regionCounts[normalizedCity] || 0) + 1;
      }
    }
    const topRegions = Object.entries(regionCounts)
      .map(([region, countVal]) => ({ region, count: countVal }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    res.json({
      totalAnonymizedCases: allRequests.length,
      categoryBreakdown,
      statusBreakdown,
      urgencyBreakdown: Object.entries(urgencyCounts).map(([level, value]) => ({
        level,
        count: value,
      })),
      monthlyTrends,
      unmetNeeds,
      topRegions,
      languageDistribution: Object.entries(langCounts).map(([code, value]) => ({
        code,
        count: value,
      })),
    });
  } catch (error) {
    console.error('Insights error:', error);
    res.status(500).json({ error: 'Unable to load community insights.' });
  }
});

// ============================================================================
// Admin Dashboard & Management Routes
// ============================================================================

app.get('/api/admin/overview', requireAdmin, async (_req: AuthRequest, res) => {
  try {
    await ensureSeeded();

    const [
      userRows,
      orgRows,
      requestRows,
      categoryRows,
      languageRows,
      feedbackRows,
      contactRows,
      referralRows,
      statusHistoryRows,
      recentEmailLogs,
      ratingsMap,
    ] = await Promise.all([
      db
        .select({
          id: profiles.id,
          uid: profiles.uid,
          email: profiles.email,
          fullName: profiles.fullName,
          phone: profiles.phone,
          location: profiles.location,
          preferredLanguage: profiles.preferredLanguage,
          role: profiles.role,
          organisationId: profiles.organisationId,
          emailVerified: profiles.emailVerified,
          createdAt: profiles.createdAt,
        })
        .from(profiles)
        .orderBy(desc(profiles.createdAt)),
      db.select().from(organisations).orderBy(desc(organisations.createdAt)),
      db
        .select({
          id: assistanceRequests.id,
          referenceCode: assistanceRequests.referenceCode,
          userId: assistanceRequests.userId,
          categorySlug: assistanceRequests.categorySlug,
          title: assistanceRequests.title,
          description: assistanceRequests.description,
          originalLanguage: assistanceRequests.originalLanguage,
          originalMessage: assistanceRequests.originalMessage,
          urgency: assistanceRequests.urgency,
          status: assistanceRequests.status,
          location: assistanceRequests.location,
          contactPhone: assistanceRequests.contactPhone,
          aiConfidence: assistanceRequests.aiConfidence,
          missingFields: assistanceRequests.missingFields,
          duplicateWarning: assistanceRequests.duplicateWarning,
          structuredData: assistanceRequests.structuredData,
          createdAt: assistanceRequests.createdAt,
          updatedAt: assistanceRequests.updatedAt,
          userName: profiles.fullName,
          userEmail: profiles.email,
        })
        .from(assistanceRequests)
        .innerJoin(profiles, eq(assistanceRequests.userId, profiles.id))
        .orderBy(desc(assistanceRequests.createdAt)),
      db
        .select()
        .from(assistanceCategories)
        .orderBy(assistanceCategories.sortOrder),
      db.select().from(supportedLanguages).orderBy(supportedLanguages.id),
      db.select().from(feedback).orderBy(desc(feedback.createdAt)),
      db.select().from(contactMessages).orderBy(desc(contactMessages.createdAt)),
      db.select().from(referrals).orderBy(desc(referrals.createdAt)),
      db
        .select({
          id: requestStatusHistory.id,
          requestId: requestStatusHistory.requestId,
          previousStatus: requestStatusHistory.previousStatus,
          newStatus: requestStatusHistory.newStatus,
          changedByUserId: requestStatusHistory.changedByUserId,
          changedByName: requestStatusHistory.changedByName,
          changedByRole: requestStatusHistory.changedByRole,
          note: requestStatusHistory.note,
          createdAt: requestStatusHistory.createdAt,
        })
        .from(requestStatusHistory)
        .orderBy(asc(requestStatusHistory.createdAt), asc(requestStatusHistory.id)),
      db.select().from(emailLogs).orderBy(desc(emailLogs.createdAt)).limit(25),
      getOrganisationRatingsMap(),
    ]);

    const normalizedRequests = requestRows.map((r) => ({
      ...r,
      status: normalizeCanonicalStatus(r.status),
      statusHistory: statusHistoryRows
        .filter((h) => h.requestId === r.id)
        .map((h) => ({
          ...h,
          previousStatus: h.previousStatus
            ? normalizeCanonicalStatus(h.previousStatus)
            : null,
          newStatus: normalizeCanonicalStatus(h.newStatus),
        })),
    }));

    const enrichedOrgs = orgRows.map((o) => {
      const meta = ratingsMap.get(o.id);
      return {
        ...o,
        averageRating: meta?.averageRating ?? null,
        reviewCount: meta?.reviewCount ?? 0,
      };
    });

    const monthlyMap: Record<
      string,
      {
        month: string;
        total: number;
        pending: number;
        underReview: number;
        approved: number;
        referred: number;
        inProgress: number;
        completed: number;
        rejected: number;
        confidenceSum: number;
        confidenceCount: number;
      }
    > = {};

    for (const r of normalizedRequests) {
      const d = new Date(r.createdAt);
      const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (!monthlyMap[monthKey]) {
        monthlyMap[monthKey] = {
          month: monthKey,
          total: 0,
          pending: 0,
          underReview: 0,
          approved: 0,
          referred: 0,
          inProgress: 0,
          completed: 0,
          rejected: 0,
          confidenceSum: 0,
          confidenceCount: 0,
        };
      }
      const bucket = monthlyMap[monthKey];
      bucket.total += 1;
      if (r.status === 'Pending') bucket.pending += 1;
      else if (r.status === 'Under Review') bucket.underReview += 1;
      else if (r.status === 'Approved') bucket.approved += 1;
      else if (r.status === 'Referred') bucket.referred += 1;
      else if (r.status === 'In Progress') bucket.inProgress += 1;
      else if (r.status === 'Completed') bucket.completed += 1;
      else if (r.status === 'Rejected') bucket.rejected += 1;

      if (typeof r.aiConfidence === 'number') {
        bucket.confidenceSum += r.aiConfidence;
        bucket.confidenceCount += 1;
      }
    }

    const monthlyAnalytics = Object.values(monthlyMap)
      .map((m) => ({
        month: m.month,
        total: m.total,
        pending: m.pending,
        underReview: m.underReview,
        approved: m.approved,
        referred: m.referred,
        inProgress: m.inProgress,
        completed: m.completed,
        rejected: m.rejected,
        completionRate: m.total > 0 ? Math.round((m.completed / m.total) * 100) : 0,
        avgConfidence:
          m.confidenceCount > 0 ? Math.round(m.confidenceSum / m.confidenceCount) : null,
      }))
      .sort((a, b) => b.month.localeCompare(a.month));

    const stats = {
      totalUsers: userRows.length,
      totalRequests: normalizedRequests.length,
      pendingRequests: normalizedRequests.filter((r) =>
        ['Pending', 'Under Review'].includes(r.status),
      ).length,
      approvedRequests: normalizedRequests.filter((r) =>
        ['Approved', 'Referred', 'In Progress'].includes(r.status),
      ).length,
      inProgressRequests: normalizedRequests.filter(
        (r) => r.status === 'In Progress',
      ).length,
      completedRequests: normalizedRequests.filter((r) => r.status === 'Completed')
        .length,
      rejectedRequests: normalizedRequests.filter((r) => r.status === 'Rejected')
        .length,
      verifiedOrganisations: enrichedOrgs.filter(
        (o) => o.isVerified && o.verificationStatus === 'approved',
      ).length,
      pendingOrganisations: enrichedOrgs.filter(
        (o) => o.verificationStatus === 'pending' || (!o.isVerified && o.verificationStatus !== 'rejected'),
      ).length,
      rejectedOrganisations: enrichedOrgs.filter(
        (o) => o.verificationStatus === 'rejected',
      ).length,
      totalOrganisations: enrichedOrgs.length,
      totalFeedback: feedbackRows.length,
      activeLanguages: languageRows.filter((l) => l.isActive).length,
    };

    res.json({
      stats,
      monthlyAnalytics,
      emailStatus: {
        configured: isEmailProviderConfigured(),
        provider: getActiveEmailProvider(),
      },
      emailLogs: recentEmailLogs,
      users: userRows,
      organisations: enrichedOrgs,
      requests: normalizedRequests,
      categories: categoryRows,
      languages: languageRows,
      feedback: feedbackRows,
      contactMessages: contactRows,
      referrals: referralRows,
    });
  } catch (error) {
    console.error('Admin overview error:', error);
    res.status(500).json({ error: 'Unable to load admin overview.' });
  }
});

app.patch('/api/admin/requests/:id/status', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const status = String(req.body?.status ?? '').trim();
    const note =
      typeof req.body?.note === 'string'
        ? req.body.note.trim()
        : typeof req.body?.reviewNote === 'string'
          ? req.body.reviewNote.trim()
          : '';

    if (
      !Number.isInteger(id) ||
      id <= 0 ||
      !(VALID_STATUSES as readonly string[]).includes(status)
    ) {
      res.status(400).json({
        error: `Invalid request ID or status. Allowed statuses: ${VALID_STATUSES.join(', ')}.`,
      });
      return;
    }

    if (status === 'Rejected' && !note) {
      res.status(400).json({
        error:
          'A coordinator note / rejection reason is required when setting status to Rejected.',
      });
      return;
    }

    const [existing] = await db
      .select()
      .from(assistanceRequests)
      .where(eq(assistanceRequests.id, id))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Request not found.' });
      return;
    }

    const previousStatus = normalizeCanonicalStatus(existing.status);
    const now = new Date();
    const prevStructured =
      existing.structuredData && typeof existing.structuredData === 'object'
        ? (existing.structuredData as Record<string, unknown>)
        : {};

    const nextStructured: Record<string, unknown> = {
      ...prevStructured,
      adminReviewNote: note || prevStructured.adminReviewNote || null,
      adminReviewedBy: req.profile!.fullName,
      adminReviewedAt: now.toISOString(),
    };

    const notifType =
      status === 'Rejected'
        ? 'warning'
        : ['Completed', 'Approved', 'Referred', 'In Progress'].includes(status)
          ? 'success'
          : 'info';

    const statusChanged = previousStatus !== status;

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(assistanceRequests)
        .set({
          status,
          structuredData: nextStructured,
          updatedAt: now,
        })
        .where(eq(assistanceRequests.id, id))
        .returning();

      await tx.insert(requestStatusHistory).values({
        requestId: row.id,
        previousStatus,
        newStatus: status,
        changedByUserId: req.profile!.id,
        changedByName: req.profile!.fullName,
        changedByRole: 'admin',
        note: note || null,
        createdAt: now,
      });

      const titleText = statusChanged
        ? `Request ${row.referenceCode} updated to ${status}`
        : `Coordinator note updated on ${row.referenceCode} (${status})`;
      const messageText = statusChanged
        ? note
          ? `Your assistance request status changed from "${previousStatus}" to "${status}". Note: ${note}`
          : `Your assistance request status changed from "${previousStatus}" to "${status}".`
        : note
          ? `An administrator added a note while your request is "${status}": ${note}`
          : `Your assistance request status is confirmed as "${status}".`;

      await tx.insert(notifications).values({
        userId: row.userId,
        title: titleText,
        message: messageText,
        type: notifType,
        linkUrl: '/tracking',
      });

      return row;
    });

    const historyRows = await db
      .select({
        id: requestStatusHistory.id,
        requestId: requestStatusHistory.requestId,
        previousStatus: requestStatusHistory.previousStatus,
        newStatus: requestStatusHistory.newStatus,
        changedByUserId: requestStatusHistory.changedByUserId,
        changedByName: requestStatusHistory.changedByName,
        changedByRole: requestStatusHistory.changedByRole,
        note: requestStatusHistory.note,
        createdAt: requestStatusHistory.createdAt,
      })
      .from(requestStatusHistory)
      .where(eq(requestStatusHistory.requestId, updated.id))
      .orderBy(asc(requestStatusHistory.createdAt), asc(requestStatusHistory.id));

    const [owner] = await db
      .select({ email: profiles.email, fullName: profiles.fullName })
      .from(profiles)
      .where(eq(profiles.id, updated.userId))
      .limit(1);

    let emailSent = false;
    let emailError: string | null = null;
    if (owner) {
      const emailRes = await sendRequestStatusUpdateEmail({
        to: owner.email,
        fullName: owner.fullName,
        referenceCode: updated.referenceCode,
        title: updated.title,
        newStatus: status,
        reviewNote: note || null,
      });
      emailSent = emailRes.ok;
      emailError = emailRes.ok ? null : emailRes.error || null;
    }

    res.json({
      request: {
        ...updated,
        status: normalizeCanonicalStatus(updated.status),
        statusHistory: historyRows,
      },
      statusHistory: historyRows,
      notificationCreated: true,
      emailSent,
      emailError,
    });
  } catch (error) {
    console.error('Admin status update error:', error);
    res.status(500).json({ error: 'Unable to update request status.' });
  }
});

app.post('/api/admin/referrals', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const requestId = Number(req.body?.requestId);
    const organisationId = Number(req.body?.organisationId);
    const notes = String(req.body?.notes ?? '').trim() || null;

    if (!Number.isInteger(requestId) || !Number.isInteger(organisationId)) {
      res.status(400).json({ error: 'Valid request and organisation are required.' });
      return;
    }

    const [[requestRow], [orgRow]] = await Promise.all([
      db.select().from(assistanceRequests).where(eq(assistanceRequests.id, requestId)).limit(1),
      db.select().from(organisations).where(eq(organisations.id, organisationId)).limit(1),
    ]);

    if (!requestRow || !orgRow) {
      res.status(404).json({ error: 'Request or organisation not found.' });
      return;
    }

    if (!isApprovedVerifiedOrg(orgRow)) {
      res.status(400).json({
        error: 'Only verified and approved organisations can receive official referrals.',
      });
      return;
    }

    const existingActive = await db
      .select({ id: referrals.id, status: referrals.status })
      .from(referrals)
      .where(
        and(
          eq(referrals.requestId, requestId),
          eq(referrals.organisationId, organisationId),
          inArray(referrals.status, [
            'Referred',
            'Accepted',
            'In Progress',
            'Completion Submitted',
          ]),
        ),
      )
      .limit(1);

    if (existingActive.length > 0) {
      res.status(409).json({
        error: `${orgRow.name} already has an active referral (${existingActive[0].status}) for this request.`,
      });
      return;
    }

    const prevStatus = normalizeCanonicalStatus(requestRow.status);
    const shouldMarkReferred = ['Pending', 'Under Review', 'Approved'].includes(
      prevStatus,
    );

    const orgReps = await db
      .select({ id: profiles.id, email: profiles.email, fullName: profiles.fullName })
      .from(profiles)
      .where(
        and(
          eq(profiles.role, 'organisation'),
          eq(profiles.organisationId, orgRow.id),
        ),
      );

    const created = await db.transaction(async (tx) => {
      const [insertedRef] = await tx
        .insert(referrals)
        .values({
          requestId,
          organisationId,
          assignedBy: req.profile!.id,
          status: 'Referred',
          notes,
        })
        .returning();

      const now = new Date();
      if (shouldMarkReferred) {
        await tx
          .update(assistanceRequests)
          .set({ status: 'Referred', updatedAt: now })
          .where(eq(assistanceRequests.id, requestId));
      } else {
        await tx
          .update(assistanceRequests)
          .set({ updatedAt: now })
          .where(eq(assistanceRequests.id, requestId));
      }

      await tx.insert(requestStatusHistory).values({
        requestId,
        previousStatus: prevStatus,
        newStatus: shouldMarkReferred ? 'Referred' : prevStatus,
        changedByUserId: req.profile!.id,
        changedByName: req.profile!.fullName,
        changedByRole: 'admin',
        note: notes
          ? `Assigned referral to verified organisation ${orgRow.name} (${orgRow.city}). Note: ${notes}`
          : `Assigned referral to verified organisation ${orgRow.name} (${orgRow.city}).`,
        createdAt: now,
      });

      await tx.insert(notifications).values({
        userId: requestRow.userId,
        title: `Referred to ${orgRow.name}`,
        message: `Your request ${requestRow.referenceCode} has been referred to ${orgRow.name} (${orgRow.city}). Contact: ${orgRow.phone}. Awaiting organisation acceptance.`,
        type: 'success',
        linkUrl: '/tracking',
      });

      if (orgReps.length > 0) {
        await tx.insert(notifications).values(
          orgReps.map((rep) => ({
            userId: rep.id,
            title: `New Referral Assigned: ${requestRow.referenceCode}`,
            message: `HelpBridge AI assigned a ${requestRow.urgency.toUpperCase()} urgency request (${requestRow.categorySlug.replace(/-/g, ' ')}) to ${orgRow.name}. Please accept or reject in the Organisation Dashboard.`,
            type: 'info',
            linkUrl: '/organisation',
          })),
        );
      }

      return insertedRef;
    });

    const [owner] = await db
      .select({ email: profiles.email, fullName: profiles.fullName })
      .from(profiles)
      .where(eq(profiles.id, requestRow.userId))
      .limit(1);

    let emailSent = false;
    let emailError: string | null = null;
    if (owner) {
      const emailRes = await sendReferralUpdateEmail({
        to: owner.email,
        fullName: owner.fullName,
        referenceCode: requestRow.referenceCode,
        organisationName: orgRow.name,
        organisationCity: orgRow.city,
        organisationPhone: orgRow.phone,
        isVerified: orgRow.isVerified,
        notes,
      });
      emailSent = emailRes.ok;
      emailError = emailRes.ok ? null : emailRes.error || null;
    }

    let orgEmailSent = false;
    let orgEmailError: string | null = null;
    const orgRecipientEmail = orgRow.email || orgReps[0]?.email || null;
    if (orgRecipientEmail) {
      const orgEmailRes = await sendOrganisationReferralAssignedEmail({
        to: orgRecipientEmail,
        organisationName: orgRow.name,
        referenceCode: requestRow.referenceCode,
        categoryName: requestRow.categorySlug.replace(/-/g, ' '),
        urgency: requestRow.urgency,
        location: requestRow.location || 'Not specified',
        notes,
      });
      orgEmailSent = orgEmailRes.ok;
      orgEmailError = orgEmailRes.ok ? null : orgEmailRes.error || null;
    }

    res.status(201).json({
      referral: created,
      emailSent,
      emailError,
      orgEmailSent,
      orgEmailError,
      orgRepsNotified: orgReps.length,
    });
  } catch (error) {
    console.error('Admin referral error:', error);
    res.status(500).json({ error: 'Unable to assign referral.' });
  }
});

app.post(
  '/api/admin/referrals/:id/verify-completion',
  requireAdmin,
  async (req: AuthRequest, res) => {
    try {
      const referralId = Number(req.params.id);
      const note = String(req.body?.note ?? '').trim();
      if (!Number.isInteger(referralId) || referralId <= 0) {
        res.status(400).json({ error: 'Invalid referral ID.' });
        return;
      }

      const [refRow] = await db
        .select()
        .from(referrals)
        .where(eq(referrals.id, referralId))
        .limit(1);

      if (!refRow) {
        res.status(404).json({ error: 'Referral not found.' });
        return;
      }

      if (refRow.status !== 'Completion Submitted') {
        res.status(400).json({
          error:
            'Only referrals with a submitted completion update can be verified and marked Completed.',
        });
        return;
      }

      const [[requestRow], [orgRow]] = await Promise.all([
        db
          .select()
          .from(assistanceRequests)
          .where(eq(assistanceRequests.id, refRow.requestId))
          .limit(1),
        db
          .select()
          .from(organisations)
          .where(eq(organisations.id, refRow.organisationId))
          .limit(1),
      ]);

      if (!requestRow) {
        res.status(404).json({ error: 'Linked request not found.' });
        return;
      }

      const prevStatus = normalizeCanonicalStatus(requestRow.status);
      const now = new Date();
      const orgName = orgRow?.name || 'Partner organisation';
      const verificationNote =
        note ||
        `Completion verified by administrator based on update from ${orgName}.`;

      const orgReps = await db
        .select({ id: profiles.id })
        .from(profiles)
        .where(
          and(
            eq(profiles.role, 'organisation'),
            eq(profiles.organisationId, refRow.organisationId),
          ),
        );

      const { updatedRef, updatedReq } = await db.transaction(async (tx) => {
        const [uRef] = await tx
          .update(referrals)
          .set({
            status: 'Completed',
            verifiedCompletedBy: req.profile!.id,
            verifiedCompletedAt: now,
            updatedAt: now,
          })
          .where(eq(referrals.id, referralId))
          .returning();

        const [uReq] = await tx
          .update(assistanceRequests)
          .set({
            status: 'Completed',
            updatedAt: now,
          })
          .where(eq(assistanceRequests.id, refRow.requestId))
          .returning();

        await tx.insert(requestStatusHistory).values({
          requestId: requestRow.id,
          previousStatus: prevStatus,
          newStatus: 'Completed',
          changedByUserId: req.profile!.id,
          changedByName: req.profile!.fullName,
          changedByRole: 'admin',
          note: verificationNote,
          createdAt: now,
        });

        await tx.insert(notifications).values({
          userId: requestRow.userId,
          title: `Request ${requestRow.referenceCode} Completed`,
          message: `Your assistance request has been verified and marked Completed by an administrator. Please share your feedback and rate ${orgName}.`,
          type: 'success',
          linkUrl: `/feedback?org=${refRow.organisationId}&request=${encodeURIComponent(requestRow.referenceCode)}`,
        });

        if (orgReps.length > 0) {
          await tx.insert(notifications).values(
            orgReps.map((rep) => ({
              userId: rep.id,
              title: `Completion Verified: ${requestRow.referenceCode}`,
              message: `Administrator ${req.profile!.fullName} verified completion of referral ${requestRow.referenceCode}.`,
              type: 'success',
              linkUrl: '/organisation',
            })),
          );
        }

        return { updatedRef: uRef, updatedReq: uReq };
      });

      const [owner] = await db
        .select({ email: profiles.email, fullName: profiles.fullName })
        .from(profiles)
        .where(eq(profiles.id, requestRow.userId))
        .limit(1);

      let emailSent = false;
      if (owner) {
        const emailRes = await sendRequestStatusUpdateEmail({
          to: owner.email,
          fullName: owner.fullName,
          referenceCode: requestRow.referenceCode,
          title: requestRow.title,
          newStatus: 'Completed',
          reviewNote: verificationNote,
        });
        emailSent = emailRes.ok;
      }

      res.json({
        referral: updatedRef,
        request: updatedReq,
        emailSent,
      });
    } catch (error) {
      console.error('Verify referral completion error:', error);
      res.status(500).json({ error: 'Unable to verify referral completion.' });
    }
  },
);

app.post('/api/admin/requests/:id/respond', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const message = String(req.body?.message ?? '').trim();
    if (!Number.isInteger(id) || !message) {
      res.status(400).json({ error: 'Valid request ID and response message are required.' });
      return;
    }

    const [requestRow] = await db
      .select()
      .from(assistanceRequests)
      .where(eq(assistanceRequests.id, id))
      .limit(1);

    if (!requestRow) {
      res.status(404).json({ error: 'Request not found.' });
      return;
    }

    await db.insert(notifications).values({
      userId: requestRow.userId,
      title: `Coordinator Update on ${requestRow.referenceCode}`,
      message,
      type: 'info',
      linkUrl: '/tracking',
    });

    const [owner] = await db
      .select({ email: profiles.email, fullName: profiles.fullName })
      .from(profiles)
      .where(eq(profiles.id, requestRow.userId))
      .limit(1);

    let emailSent = false;
    if (owner) {
      const emailRes = await sendAdminResponseEmail({
        to: owner.email,
        fullName: owner.fullName,
        subjectContext: `Request ${requestRow.referenceCode}`,
        responseMessage: message,
        adminName: req.profile!.fullName,
      });
      emailSent = emailRes.ok;
    }

    res.json({ ok: true, emailSent });
  } catch (error) {
    console.error('Admin request response error:', error);
    res.status(500).json({ error: 'Unable to send response.' });
  }
});

app.post('/api/admin/contact/:id/respond', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const message = String(req.body?.message ?? '').trim();
    if (!Number.isInteger(id) || !message) {
      res.status(400).json({ error: 'Valid inquiry ID and response message are required.' });
      return;
    }

    const [inquiry] = await db
      .select()
      .from(contactMessages)
      .where(eq(contactMessages.id, id))
      .limit(1);

    if (!inquiry) {
      res.status(404).json({ error: 'Contact inquiry not found.' });
      return;
    }

    const emailRes = await sendAdminResponseEmail({
      to: inquiry.email,
      fullName: inquiry.name,
      subjectContext: inquiry.subject,
      responseMessage: message,
      adminName: req.profile!.fullName,
    });

    if (!emailRes.ok) {
      res.status(502).json({
        error:
          emailRes.error ||
          'Unable to send response email. Check email provider configuration.',
      });
      return;
    }

    await db
      .update(contactMessages)
      .set({ status: 'responded' })
      .where(eq(contactMessages.id, id));

    res.json({ ok: true, emailSent: true });
  } catch (error) {
    console.error('Admin contact respond error:', error);
    res.status(500).json({ error: 'Unable to send inquiry response.' });
  }
});

app.patch('/api/admin/users/:id/role', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const role = String(req.body?.role ?? '').trim();
    const rawOrgId = req.body?.organisationId;
    const organisationId =
      rawOrgId === null || rawOrgId === undefined || rawOrgId === ''
        ? null
        : Number(rawOrgId);

    if (!Number.isInteger(id) || !['user', 'admin', 'organisation'].includes(role)) {
      res.status(400).json({ error: 'Invalid user ID or role.' });
      return;
    }

    if (role === 'organisation') {
      if (!organisationId || !Number.isInteger(organisationId)) {
        res.status(400).json({
          error: 'Please select an organisation when assigning the organisation role.',
        });
        return;
      }
      const [org] = await db
        .select({ id: organisations.id })
        .from(organisations)
        .where(eq(organisations.id, organisationId))
        .limit(1);
      if (!org) {
        res.status(404).json({ error: 'Selected organisation not found.' });
        return;
      }
    }

    const [updated] = await db
      .update(profiles)
      .set({
        role,
        organisationId: role === 'organisation' ? organisationId : null,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, id))
      .returning({
        id: profiles.id,
        email: profiles.email,
        fullName: profiles.fullName,
        role: profiles.role,
        organisationId: profiles.organisationId,
      });

    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    res.json({ user: updated });
  } catch (error) {
    console.error('Admin role update error:', error);
    res.status(500).json({ error: 'Unable to update user role.' });
  }
});

// ============================================================================
// Organisation Representative Dashboard & Referral Acceptance Routes
// ============================================================================

app.get(
  '/api/organisation/dashboard',
  requireOrganisation,
  async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      const orgId = req.profile!.organisationId!;

      const [orgRow] = await db
        .select()
        .from(organisations)
        .where(eq(organisations.id, orgId))
        .limit(1);

      if (!orgRow) {
        res.status(404).json({ error: 'Linked organisation not found.' });
        return;
      }

      const assignedRows = await db
        .select({
          id: referrals.id,
          requestId: referrals.requestId,
          organisationId: referrals.organisationId,
          status: referrals.status,
          notes: referrals.notes,
          respondedAt: referrals.respondedAt,
          rejectionReason: referrals.rejectionReason,
          completionNote: referrals.completionNote,
          completionSubmittedAt: referrals.completionSubmittedAt,
          verifiedCompletedAt: referrals.verifiedCompletedAt,
          createdAt: referrals.createdAt,
          updatedAt: referrals.updatedAt,
          referenceCode: assistanceRequests.referenceCode,
          categorySlug: assistanceRequests.categorySlug,
          title: assistanceRequests.title,
          description: assistanceRequests.description,
          location: assistanceRequests.location,
          urgency: assistanceRequests.urgency,
          originalLanguage: assistanceRequests.originalLanguage,
          requestStatus: assistanceRequests.status,
          contactPhone: assistanceRequests.contactPhone,
          structuredData: assistanceRequests.structuredData,
          requestCreatedAt: assistanceRequests.createdAt,
          applicantName: profiles.fullName,
        })
        .from(referrals)
        .innerJoin(
          assistanceRequests,
          eq(referrals.requestId, assistanceRequests.id),
        )
        .innerJoin(profiles, eq(assistanceRequests.userId, profiles.id))
        .where(eq(referrals.organisationId, orgId))
        .orderBy(desc(referrals.createdAt));

      const formatted = assignedRows.map((row) => {
        const sd =
          row.structuredData && typeof row.structuredData === 'object'
            ? (row.structuredData as {
                assistanceDetails?: {
                  peopleCount?: number;
                  additionalInfo?: string | null;
                };
              })
            : {};
        return {
          id: row.id,
          requestId: row.requestId,
          organisationId: row.organisationId,
          status: row.status,
          notes: row.notes,
          respondedAt: row.respondedAt,
          rejectionReason: row.rejectionReason,
          completionNote: row.completionNote,
          completionSubmittedAt: row.completionSubmittedAt,
          verifiedCompletedAt: row.verifiedCompletedAt,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
          referenceCode: row.referenceCode,
          categorySlug: row.categorySlug,
          title: row.title,
          description: row.description,
          location: row.location,
          urgency: row.urgency,
          originalLanguage: row.originalLanguage,
          requestStatus: normalizeCanonicalStatus(row.requestStatus),
          contactPhone: row.contactPhone,
          peopleCount: sd.assistanceDetails?.peopleCount ?? null,
          additionalInfo: sd.assistanceDetails?.additionalInfo ?? null,
          requestCreatedAt: row.requestCreatedAt,
          applicantName: row.applicantName,
        };
      });

      const stats = {
        total: formatted.length,
        newReferrals: formatted.filter((r) => r.status === 'Referred').length,
        accepted: formatted.filter((r) => r.status === 'Accepted').length,
        rejected: formatted.filter((r) => r.status === 'Rejected').length,
        inProgress: formatted.filter((r) =>
          ['Accepted', 'In Progress', 'Completion Submitted'].includes(r.status),
        ).length,
        completionSubmitted: formatted.filter(
          (r) => r.status === 'Completion Submitted',
        ).length,
        completed: formatted.filter((r) => r.status === 'Completed').length,
      };

      res.json({
        organisation: {
          ...orgRow,
          isApprovedVerified: isApprovedVerifiedOrg(orgRow),
        },
        stats,
        referrals: formatted,
      });
    } catch (error) {
      console.error('Organisation dashboard error:', error);
      res.status(500).json({ error: 'Unable to load organisation dashboard.' });
    }
  },
);

app.post(
  '/api/organisation/referrals/:id/accept',
  requireOrganisation,
  async (req: AuthRequest, res) => {
    try {
      const referralId = Number(req.params.id);
      const note = String(req.body?.note ?? '').trim();
      if (!Number.isInteger(referralId) || referralId <= 0) {
        res.status(400).json({ error: 'Invalid referral ID.' });
        return;
      }

      const orgId = req.profile!.organisationId!;
      const [orgRow] = await db
        .select()
        .from(organisations)
        .where(eq(organisations.id, orgId))
        .limit(1);

      if (!orgRow || !isApprovedVerifiedOrg(orgRow)) {
        res.status(403).json({
          error:
            'Only verified, approved, and active organisations are permitted to accept assistance referrals.',
        });
        return;
      }

      const [refRow] = await db
        .select()
        .from(referrals)
        .where(eq(referrals.id, referralId))
        .limit(1);

      if (!refRow) {
        res.status(404).json({ error: 'Referral not found.' });
        return;
      }

      if (refRow.organisationId !== orgId) {
        res.status(403).json({
          error: 'You can only accept referrals assigned to your organisation.',
        });
        return;
      }

      if (refRow.status !== 'Referred') {
        res.status(400).json({
          error: `This referral cannot be accepted because its current status is "${refRow.status}".`,
        });
        return;
      }

      const [requestRow] = await db
        .select()
        .from(assistanceRequests)
        .where(eq(assistanceRequests.id, refRow.requestId))
        .limit(1);

      if (!requestRow) {
        res.status(404).json({ error: 'Linked request not found.' });
        return;
      }

      const adminProfiles = await db
        .select({ id: profiles.id })
        .from(profiles)
        .where(eq(profiles.role, 'admin'));

      const prevStatus = normalizeCanonicalStatus(requestRow.status);
      const now = new Date();
      const historyNote = note
        ? `Accepted by verified organisation ${orgRow.name}. Note: ${note}`
        : `Accepted by verified organisation ${orgRow.name}. Support delivery is now In Progress.`;

      const { updatedRef, updatedReq } = await db.transaction(async (tx) => {
        const [uRef] = await tx
          .update(referrals)
          .set({
            status: 'Accepted',
            respondedBy: req.profile!.id,
            respondedAt: now,
            updatedAt: now,
          })
          .where(eq(referrals.id, referralId))
          .returning();

        const [uReq] = await tx
          .update(assistanceRequests)
          .set({ status: 'In Progress', updatedAt: now })
          .where(eq(assistanceRequests.id, requestRow.id))
          .returning();

        await tx.insert(requestStatusHistory).values({
          requestId: requestRow.id,
          previousStatus: prevStatus,
          newStatus: 'In Progress',
          changedByUserId: req.profile!.id,
          changedByName: `${orgRow.name} (${req.profile!.fullName})`,
          changedByRole: 'organisation',
          note: historyNote,
          createdAt: now,
        });

        await tx.insert(notifications).values({
          userId: requestRow.userId,
          title: `${orgRow.name} Accepted Your Request`,
          message: `Good news! ${orgRow.name} accepted your request ${requestRow.referenceCode}. Your request status is now "In Progress".`,
          type: 'success',
          linkUrl: '/tracking',
        });

        if (adminProfiles.length > 0) {
          await tx.insert(notifications).values(
            adminProfiles.map((adm) => ({
              userId: adm.id,
              title: `Referral Accepted: ${requestRow.referenceCode}`,
              message: `${orgRow.name} (${req.profile!.fullName}) accepted referral ${requestRow.referenceCode}. Request status updated to "In Progress".`,
              type: 'success',
              linkUrl: '/admin',
            })),
          );
        }

        return { updatedRef: uRef, updatedReq: uReq };
      });

      const [owner] = await db
        .select({ email: profiles.email, fullName: profiles.fullName })
        .from(profiles)
        .where(eq(profiles.id, requestRow.userId))
        .limit(1);

      let emailSent = false;
      if (owner) {
        const emailRes = await sendRequestStatusUpdateEmail({
          to: owner.email,
          fullName: owner.fullName,
          referenceCode: requestRow.referenceCode,
          title: requestRow.title,
          newStatus: 'In Progress',
          reviewNote: historyNote,
        });
        emailSent = emailRes.ok;
      }

      res.json({
        referral: updatedRef,
        request: updatedReq,
        emailSent,
      });
    } catch (error) {
      console.error('Accept referral error:', error);
      res.status(500).json({ error: 'Unable to accept referral.' });
    }
  },
);

app.post(
  '/api/organisation/referrals/:id/reject',
  requireOrganisation,
  async (req: AuthRequest, res) => {
    try {
      const referralId = Number(req.params.id);
      const reason = String(req.body?.reason ?? '').trim();
      if (!Number.isInteger(referralId) || referralId <= 0) {
        res.status(400).json({ error: 'Invalid referral ID.' });
        return;
      }
      if (!reason || reason.length < 5) {
        res.status(400).json({
          error: 'Please provide a rejection reason (minimum 5 characters).',
        });
        return;
      }

      const orgId = req.profile!.organisationId!;
      const [orgRow] = await db
        .select()
        .from(organisations)
        .where(eq(organisations.id, orgId))
        .limit(1);

      if (!orgRow || !isApprovedVerifiedOrg(orgRow)) {
        res.status(403).json({
          error:
            'Only verified, approved, and active organisations can respond to referrals.',
        });
        return;
      }

      const [refRow] = await db
        .select()
        .from(referrals)
        .where(eq(referrals.id, referralId))
        .limit(1);

      if (!refRow) {
        res.status(404).json({ error: 'Referral not found.' });
        return;
      }

      if (refRow.organisationId !== orgId) {
        res.status(403).json({
          error: 'You can only reject referrals assigned to your organisation.',
        });
        return;
      }

      if (refRow.status !== 'Referred') {
        res.status(400).json({
          error: `This referral cannot be rejected because its current status is "${refRow.status}".`,
        });
        return;
      }

      const [requestRow] = await db
        .select()
        .from(assistanceRequests)
        .where(eq(assistanceRequests.id, refRow.requestId))
        .limit(1);

      if (!requestRow) {
        res.status(404).json({ error: 'Linked request not found.' });
        return;
      }

      const [otherActiveRefs, adminProfiles] = await Promise.all([
        db
          .select({ id: referrals.id })
          .from(referrals)
          .where(
            and(
              eq(referrals.requestId, requestRow.id),
              inArray(referrals.status, [
                'Referred',
                'Accepted',
                'In Progress',
                'Completion Submitted',
              ]),
            ),
          ),
        db
          .select({ id: profiles.id })
          .from(profiles)
          .where(eq(profiles.role, 'admin')),
      ]);

      const hasOtherActive = otherActiveRefs.some((r) => r.id !== referralId);
      const prevStatus = normalizeCanonicalStatus(requestRow.status);
      const nextRequestStatus =
        !hasOtherActive && prevStatus === 'Referred'
          ? 'Under Review'
          : prevStatus;
      const now = new Date();

      const updatedRef = await db.transaction(async (tx) => {
        const [uRef] = await tx
          .update(referrals)
          .set({
            status: 'Rejected',
            rejectionReason: reason,
            respondedBy: req.profile!.id,
            respondedAt: now,
            updatedAt: now,
          })
          .where(eq(referrals.id, referralId))
          .returning();

        await tx
          .update(assistanceRequests)
          .set({ status: nextRequestStatus, updatedAt: now })
          .where(eq(assistanceRequests.id, requestRow.id));

        await tx.insert(requestStatusHistory).values({
          requestId: requestRow.id,
          previousStatus: prevStatus,
          newStatus: nextRequestStatus,
          changedByUserId: req.profile!.id,
          changedByName: `${orgRow.name} (${req.profile!.fullName})`,
          changedByRole: 'organisation',
          note: `${orgRow.name} rejected the referral. Reason: ${reason}${!hasOtherActive ? ' — Returned to admin for reassignment.' : ''}`,
          createdAt: now,
        });

        if (adminProfiles.length > 0) {
          await tx.insert(notifications).values(
            adminProfiles.map((adm) => ({
              userId: adm.id,
              title: `Referral Rejected: ${requestRow.referenceCode}`,
              message: `${orgRow.name} rejected referral ${requestRow.referenceCode}. Reason: ${reason}. You can assign another verified organisation.`,
              type: 'warning',
              linkUrl: '/admin',
            })),
          );
        }

        await tx.insert(notifications).values({
          userId: requestRow.userId,
          title: `Update on Request ${requestRow.referenceCode}`,
          message: `Our coordination team is reviewing your request to assign another verified partner organisation.`,
          type: 'info',
          linkUrl: '/tracking',
        });

        return uRef;
      });

      res.json({
        referral: updatedRef,
        requestStatus: nextRequestStatus,
      });
    } catch (error) {
      console.error('Reject referral error:', error);
      res.status(500).json({ error: 'Unable to reject referral.' });
    }
  },
);

app.post(
  '/api/organisation/referrals/:id/complete',
  requireOrganisation,
  async (req: AuthRequest, res) => {
    try {
      const referralId = Number(req.params.id);
      const completionNote = String(req.body?.completionNote ?? '').trim();
      if (!Number.isInteger(referralId) || referralId <= 0) {
        res.status(400).json({ error: 'Invalid referral ID.' });
        return;
      }
      if (!completionNote || completionNote.length < 5) {
        res.status(400).json({
          error:
            'Please provide a brief completion update summary (minimum 5 characters).',
        });
        return;
      }

      const orgId = req.profile!.organisationId!;
      const [orgRow] = await db
        .select()
        .from(organisations)
        .where(eq(organisations.id, orgId))
        .limit(1);

      if (!orgRow || !isApprovedVerifiedOrg(orgRow)) {
        res.status(403).json({
          error:
            'Only verified, approved, and active organisations can submit completion updates.',
        });
        return;
      }

      const [refRow] = await db
        .select()
        .from(referrals)
        .where(eq(referrals.id, referralId))
        .limit(1);

      if (!refRow) {
        res.status(404).json({ error: 'Referral not found.' });
        return;
      }

      if (refRow.organisationId !== orgId) {
        res.status(403).json({
          error:
            'You can only submit completion updates for referrals assigned to your organisation.',
        });
        return;
      }

      if (!['Accepted', 'In Progress'].includes(refRow.status)) {
        res.status(400).json({
          error: `Completion update cannot be submitted while referral status is "${refRow.status}".`,
        });
        return;
      }

      const [requestRow] = await db
        .select()
        .from(assistanceRequests)
        .where(eq(assistanceRequests.id, refRow.requestId))
        .limit(1);

      if (!requestRow) {
        res.status(404).json({ error: 'Linked request not found.' });
        return;
      }

      const adminProfiles = await db
        .select({ id: profiles.id })
        .from(profiles)
        .where(eq(profiles.role, 'admin'));

      const now = new Date();
      const updatedRef = await db.transaction(async (tx) => {
        const [uRef] = await tx
          .update(referrals)
          .set({
            status: 'Completion Submitted',
            completionNote,
            completionSubmittedAt: now,
            updatedAt: now,
          })
          .where(eq(referrals.id, referralId))
          .returning();

        await tx
          .update(assistanceRequests)
          .set({ updatedAt: now })
          .where(eq(assistanceRequests.id, requestRow.id));

        await tx.insert(requestStatusHistory).values({
          requestId: requestRow.id,
          previousStatus: normalizeCanonicalStatus(requestRow.status),
          newStatus: normalizeCanonicalStatus(requestRow.status),
          changedByUserId: req.profile!.id,
          changedByName: `${orgRow.name} (${req.profile!.fullName})`,
          changedByRole: 'organisation',
          note: `Completion update submitted by ${orgRow.name} (awaiting admin verification): ${completionNote}`,
          createdAt: now,
        });

        if (adminProfiles.length > 0) {
          await tx.insert(notifications).values(
            adminProfiles.map((adm) => ({
              userId: adm.id,
              title: `Completion Awaiting Verification: ${requestRow.referenceCode}`,
              message: `${orgRow.name} submitted a completion update for ${requestRow.referenceCode}: ${completionNote}. Please verify and mark Completed.`,
              type: 'info',
              linkUrl: '/admin',
            })),
          );
        }

        await tx.insert(notifications).values({
          userId: requestRow.userId,
          title: `Completion Update Submitted (${requestRow.referenceCode})`,
          message: `${orgRow.name} submitted a completion update for your request. An administrator will verify and confirm completion shortly.`,
          type: 'info',
          linkUrl: '/tracking',
        });

        return uRef;
      });

      res.json({
        referral: updatedRef,
        requestStatus: normalizeCanonicalStatus(requestRow.status),
      });
    } catch (error) {
      console.error('Submit completion update error:', error);
      res.status(500).json({ error: 'Unable to submit completion update.' });
    }
  },
);

app.post('/api/admin/organisations', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const name = String(req.body?.name ?? '').trim();
    const categorySlug = String(req.body?.categorySlug ?? '').trim();
    const description = String(req.body?.description ?? '').trim();
    const address = String(req.body?.address ?? '').trim();
    const city = String(req.body?.city ?? '').trim();
    const state = String(req.body?.state ?? '').trim();
    const phone = String(req.body?.phone ?? '').trim();
    const email = String(req.body?.email ?? '').trim() || null;
    const website = String(req.body?.website ?? '').trim() || null;
    const rawLat = req.body?.latitude;
    const rawLng = req.body?.longitude;
    const latitude =
      rawLat !== undefined && String(rawLat).trim() !== '' ? Number(rawLat) : NaN;
    const longitude =
      rawLng !== undefined && String(rawLng).trim() !== '' ? Number(rawLng) : NaN;
    if (!isValidCoordinatePair(latitude, longitude)) {
      res.status(400).json({
        error:
          'Please provide valid latitude (-90 to 90) and longitude (-180 to 180) coordinates. Placeholder 0,0 coordinates are not allowed.',
      });
      return;
    }
    const servicesOffered = Array.isArray(req.body?.servicesOffered)
      ? req.body.servicesOffered.map(String).filter(Boolean)
      : String(req.body?.servicesOffered ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
    const eligibilityCriteria =
      String(req.body?.eligibilityCriteria ?? '').trim() ||
      'Open to eligible community members.';
    const isVerified = Boolean(req.body?.isVerified);

    if (!name || !categorySlug || !description || !address || !city || !state || !phone) {
      res.status(400).json({ error: 'Please complete all required organisation fields.' });
      return;
    }

    const [created] = await db
      .insert(organisations)
      .values({
        name,
        categorySlug,
        description,
        address,
        city,
        state,
        phone,
        email,
        website,
        latitude,
        longitude,
        servicesOffered: servicesOffered.length > 0 ? servicesOffered : ['General Assistance'],
        eligibilityCriteria,
        languagesSupported: ['en', 'hi'],
        isVerified,
        verificationStatus: isVerified ? 'approved' : 'pending',
        rejectionReason: null,
        verificationNotes: isVerified
          ? `Verified by ${req.profile!.fullName} on ${new Date().toISOString().slice(0, 10)}.`
          : 'Awaiting administrator verification.',
      })
      .returning();

    res.status(201).json({ organisation: created });
  } catch (error) {
    console.error('Admin create org error:', error);
    res.status(500).json({ error: 'Unable to add organisation.' });
  }
});

app.patch('/api/admin/organisations/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid organisation ID.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(organisations)
      .where(eq(organisations.id, id))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Organisation not found.' });
      return;
    }

    const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
    const categorySlug =
      req.body?.categorySlug !== undefined
        ? String(req.body.categorySlug).trim()
        : existing.categorySlug;
    const description =
      req.body?.description !== undefined
        ? String(req.body.description).trim()
        : existing.description;
    const address =
      req.body?.address !== undefined ? String(req.body.address).trim() : existing.address;
    const city = req.body?.city !== undefined ? String(req.body.city).trim() : existing.city;
    const state = req.body?.state !== undefined ? String(req.body.state).trim() : existing.state;
    const phone = req.body?.phone !== undefined ? String(req.body.phone).trim() : existing.phone;
    const email =
      req.body?.email !== undefined ? String(req.body.email).trim() || null : existing.email;
    const website =
      req.body?.website !== undefined
        ? String(req.body.website).trim() || null
        : existing.website;
    const latitude =
      req.body?.latitude !== undefined && String(req.body.latitude).trim() !== ''
        ? Number(req.body.latitude)
        : existing.latitude;
    const longitude =
      req.body?.longitude !== undefined && String(req.body.longitude).trim() !== ''
        ? Number(req.body.longitude)
        : existing.longitude;
    const eligibilityCriteria =
      req.body?.eligibilityCriteria !== undefined
        ? String(req.body.eligibilityCriteria).trim() || existing.eligibilityCriteria
        : existing.eligibilityCriteria;

    let servicesOffered = existing.servicesOffered;
    if (req.body?.servicesOffered !== undefined) {
      const parsed = Array.isArray(req.body.servicesOffered)
        ? req.body.servicesOffered.map(String).map((s: string) => s.trim()).filter(Boolean)
        : String(req.body.servicesOffered)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
      servicesOffered = parsed.length > 0 ? parsed : existing.servicesOffered;
    }

    if (!name || !categorySlug || !description || !address || !city || !state || !phone) {
      res.status(400).json({ error: 'All required organisation fields must be non-empty.' });
      return;
    }

    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      res.status(400).json({
        error: 'Please provide valid coordinates (latitude -90 to 90, longitude -180 to 180).',
      });
      return;
    }

    const [updated] = await db
      .update(organisations)
      .set({
        name,
        categorySlug,
        description,
        address,
        city,
        state,
        phone,
        email,
        website,
        latitude,
        longitude,
        servicesOffered,
        eligibilityCriteria,
      })
      .where(eq(organisations.id, id))
      .returning();

    res.json({ organisation: updated });
  } catch (error) {
    console.error('Admin update org error:', error);
    res.status(500).json({ error: 'Unable to update organisation.' });
  }
});

// Admin Government Schemes Management
const VALID_SCHEME_LEVELS = new Set(['central', 'andhra-pradesh']);
const VALID_SCHEME_CATEGORIES = new Set([
  'education',
  'healthcare',
  'women-child',
  'employment',
  'housing',
  'financial-social',
]);

function isSafeOfficialUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

app.post('/api/admin/schemes', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const name = String(req.body?.name ?? '').trim();
    const governmentLevel = String(req.body?.governmentLevel ?? '').trim().toLowerCase();
    const department = String(req.body?.department ?? '').trim();
    const categorySlug = String(req.body?.categorySlug ?? '').trim().toLowerCase();
    const description = String(req.body?.description ?? '').trim();
    const eligibilityCriteria = String(req.body?.eligibilityCriteria ?? '').trim();
    const benefits = String(req.body?.benefits ?? '').trim();
    const applicationProcess = String(req.body?.applicationProcess ?? '').trim();
    const applicationStatusInfo =
      String(req.body?.applicationStatusInfo ?? '').trim() || null;
    const officialUrl = String(req.body?.officialUrl ?? '').trim();
    const verificationStatus =
      req.body?.verificationStatus === 'needs-review' ? 'needs-review' : 'verified';
    const lastVerifiedDate =
      String(req.body?.lastVerifiedDate ?? '').trim() ||
      new Date().toISOString().slice(0, 10);

    const eligibilityTags = Array.isArray(req.body?.eligibilityTags)
      ? req.body.eligibilityTags.map(String).map((s: string) => s.trim()).filter(Boolean)
      : String(req.body?.eligibilityTags ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

    const requiredDocuments = Array.isArray(req.body?.requiredDocuments)
      ? req.body.requiredDocuments.map(String).map((s: string) => s.trim()).filter(Boolean)
      : String(req.body?.requiredDocuments ?? '')
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean);

    if (
      !name ||
      !VALID_SCHEME_LEVELS.has(governmentLevel) ||
      !department ||
      !VALID_SCHEME_CATEGORIES.has(categorySlug) ||
      !description ||
      !eligibilityCriteria ||
      !benefits ||
      !applicationProcess ||
      !isSafeOfficialUrl(officialUrl)
    ) {
      res.status(400).json({
        error:
          'Please complete all required scheme fields and provide a valid https:// official government URL.',
      });
      return;
    }

    const baseSlug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);
    const slug = `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`;

    const [created] = await db
      .insert(governmentSchemes)
      .values({
        slug,
        name,
        governmentLevel,
        department,
        categorySlug,
        description,
        eligibilityCriteria,
        eligibilityTags: eligibilityTags.length > 0 ? eligibilityTags : ['all-citizens'],
        benefits,
        requiredDocuments:
          requiredDocuments.length > 0 ? requiredDocuments : ['Check official portal for document list'],
        applicationProcess,
        applicationStatusInfo,
        officialUrl,
        verificationStatus,
        lastVerifiedDate,
        isActive: true,
        sortOrder: 99,
      })
      .returning();

    res.status(201).json({ scheme: created });
  } catch (error) {
    console.error('Admin create scheme error:', error);
    res.status(500).json({ error: 'Unable to create government scheme.' });
  }
});

app.patch('/api/admin/schemes/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid scheme ID.' });
      return;
    }
    const [existing] = await db
      .select()
      .from(governmentSchemes)
      .where(eq(governmentSchemes.id, id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Government scheme not found.' });
      return;
    }

    const officialUrl =
      req.body?.officialUrl !== undefined
        ? String(req.body.officialUrl).trim()
        : existing.officialUrl;
    if (!isSafeOfficialUrl(officialUrl)) {
      res.status(400).json({ error: 'Official URL must start with https://.' });
      return;
    }

    const verificationStatus =
      req.body?.verificationStatus === 'needs-review'
        ? 'needs-review'
        : req.body?.verificationStatus === 'verified'
          ? 'verified'
          : existing.verificationStatus;

    const governmentLevel =
      req.body?.governmentLevel !== undefined
        ? String(req.body.governmentLevel).trim().toLowerCase()
        : existing.governmentLevel;
    if (!VALID_SCHEME_LEVELS.has(governmentLevel)) {
      res.status(400).json({ error: 'Invalid government level.' });
      return;
    }

    const categorySlug =
      req.body?.categorySlug !== undefined
        ? String(req.body.categorySlug).trim().toLowerCase()
        : existing.categorySlug;
    if (!VALID_SCHEME_CATEGORIES.has(categorySlug)) {
      res.status(400).json({ error: 'Invalid scheme category.' });
      return;
    }

    const eligibilityTags =
      req.body?.eligibilityTags !== undefined
        ? Array.isArray(req.body.eligibilityTags)
          ? req.body.eligibilityTags.map(String).map((s: string) => s.trim()).filter(Boolean)
          : String(req.body.eligibilityTags)
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
        : existing.eligibilityTags;

    const requiredDocuments =
      req.body?.requiredDocuments !== undefined
        ? Array.isArray(req.body.requiredDocuments)
          ? req.body.requiredDocuments.map(String).map((s: string) => s.trim()).filter(Boolean)
          : String(req.body.requiredDocuments)
              .split('\n')
              .map((s) => s.trim())
              .filter(Boolean)
        : existing.requiredDocuments;

    const [updated] = await db
      .update(governmentSchemes)
      .set({
        name: req.body?.name !== undefined ? String(req.body.name).trim() || existing.name : existing.name,
        governmentLevel,
        department:
          req.body?.department !== undefined
            ? String(req.body.department).trim() || existing.department
            : existing.department,
        categorySlug,
        description:
          req.body?.description !== undefined
            ? String(req.body.description).trim() || existing.description
            : existing.description,
        eligibilityCriteria:
          req.body?.eligibilityCriteria !== undefined
            ? String(req.body.eligibilityCriteria).trim() || existing.eligibilityCriteria
            : existing.eligibilityCriteria,
        eligibilityTags,
        benefits:
          req.body?.benefits !== undefined
            ? String(req.body.benefits).trim() || existing.benefits
            : existing.benefits,
        requiredDocuments,
        applicationProcess:
          req.body?.applicationProcess !== undefined
            ? String(req.body.applicationProcess).trim() || existing.applicationProcess
            : existing.applicationProcess,
        applicationStatusInfo:
          req.body?.applicationStatusInfo !== undefined
            ? String(req.body.applicationStatusInfo).trim() || null
            : existing.applicationStatusInfo,
        officialUrl,
        verificationStatus,
        lastVerifiedDate:
          req.body?.lastVerifiedDate !== undefined
            ? String(req.body.lastVerifiedDate).trim() || existing.lastVerifiedDate
            : existing.lastVerifiedDate,
        isActive: typeof req.body?.isActive === 'boolean' ? req.body.isActive : existing.isActive,
        updatedAt: new Date(),
      })
      .where(eq(governmentSchemes.id, id))
      .returning();

    res.json({ scheme: updated });
  } catch (error) {
    console.error('Admin update scheme error:', error);
    res.status(500).json({ error: 'Unable to update government scheme.' });
  }
});

app.delete('/api/admin/schemes/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid scheme ID.' });
      return;
    }
    const [deleted] = await db
      .delete(governmentSchemes)
      .where(eq(governmentSchemes.id, id))
      .returning({ id: governmentSchemes.id });
    if (!deleted) {
      res.status(404).json({ error: 'Government scheme not found.' });
      return;
    }
    res.json({ deletedId: deleted.id });
  } catch (error) {
    console.error('Admin delete scheme error:', error);
    res.status(500).json({ error: 'Unable to delete government scheme.' });
  }
});

app.patch('/api/admin/organisations/:id/verify', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid organisation ID.' });
      return;
    }

    const rawDecision = String(req.body?.decision ?? '').trim().toLowerCase();
    let decision: 'approved' | 'rejected' | 'pending';
    if (rawDecision === 'approved' || rawDecision === 'rejected' || rawDecision === 'pending') {
      decision = rawDecision;
    } else if (typeof req.body?.isVerified === 'boolean') {
      decision = req.body.isVerified ? 'approved' : 'pending';
    } else {
      res.status(400).json({ error: 'Please specify a verification decision (approved, rejected, or pending).' });
      return;
    }

    const reason = String(req.body?.reason ?? req.body?.rejectionReason ?? '').trim();
    if (decision === 'rejected' && !reason) {
      res.status(400).json({ error: 'Please provide a rejection reason.' });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const isVerified = decision === 'approved';
    const verificationNotes =
      decision === 'approved'
        ? `Approved by ${req.profile!.fullName} on ${today}.`
        : decision === 'rejected'
          ? `Rejected by ${req.profile!.fullName} on ${today}: ${reason}`
          : 'Pending verification review.';

    const [updated] = await db
      .update(organisations)
      .set({
        isVerified,
        verificationStatus: decision,
        rejectionReason: decision === 'rejected' ? reason : null,
        verificationNotes,
      })
      .where(eq(organisations.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Organisation not found.' });
      return;
    }

    res.json({ organisation: updated });
  } catch (error) {
    console.error('Verify org error:', error);
    res.status(500).json({ error: 'Unable to update verification status.' });
  }
});

app.patch('/api/admin/categories/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid category ID.' });
      return;
    }

    const updates: Partial<typeof assistanceCategories.$inferInsert> = {};
    if (typeof req.body?.isActive === 'boolean') updates.isActive = req.body.isActive;
    if (typeof req.body?.description === 'string' && req.body.description.trim()) {
      updates.description = req.body.description.trim();
    }
    if (typeof req.body?.responseSla === 'string' && req.body.responseSla.trim()) {
      updates.responseSla = req.body.responseSla.trim();
    }

    const [updated] = await db
      .update(assistanceCategories)
      .set(updates)
      .where(eq(assistanceCategories.id, id))
      .returning();

    res.json({ category: updated });
  } catch (error) {
    console.error('Update category error:', error);
    res.status(500).json({ error: 'Unable to update category.' });
  }
});

app.patch('/api/admin/languages/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid language ID.' });
      return;
    }

    const updates: Partial<typeof supportedLanguages.$inferInsert> = {};
    if (typeof req.body?.isActive === 'boolean') updates.isActive = req.body.isActive;
    if (typeof req.body?.voiceInputSupported === 'boolean') {
      updates.voiceInputSupported = req.body.voiceInputSupported;
    }
    if (typeof req.body?.ttsSupported === 'boolean') {
      updates.ttsSupported = req.body.ttsSupported;
    }

    const [updated] = await db
      .update(supportedLanguages)
      .set(updates)
      .where(eq(supportedLanguages.id, id))
      .returning();

    res.json({ language: updated });
  } catch (error) {
    console.error('Update language error:', error);
    res.status(500).json({ error: 'Unable to update language configuration.' });
  }
});

app.patch('/api/admin/feedback/:id/testimonial', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const isPublicTestimonial = Boolean(req.body?.isPublicTestimonial);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid feedback ID.' });
      return;
    }

    const [updated] = await db
      .update(feedback)
      .set({ isPublicTestimonial })
      .where(eq(feedback.id, id))
      .returning();

    res.json({ feedback: updated });
  } catch (error) {
    console.error('Update feedback testimonial error:', error);
    res.status(500).json({ error: 'Unable to update feedback visibility.' });
  }
});

app.get('/api/admin/report', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const monthFilter =
      typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month.trim())
        ? req.query.month.trim()
        : '';

    let requests = await db
      .select({
        referenceCode: assistanceRequests.referenceCode,
        categorySlug: assistanceRequests.categorySlug,
        urgency: assistanceRequests.urgency,
        status: assistanceRequests.status,
        location: assistanceRequests.location,
        originalLanguage: assistanceRequests.originalLanguage,
        structuredData: assistanceRequests.structuredData,
        createdAt: assistanceRequests.createdAt,
      })
      .from(assistanceRequests)
      .orderBy(desc(assistanceRequests.createdAt));

    if (monthFilter) {
      requests = requests.filter((r) => {
        const d = new Date(r.createdAt);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        return key === monthFilter;
      });
    }

    const header =
      'ReferenceCode,Category,Urgency,Status,Location,Language,PeopleHelped,CreatedAt\n';
    const csvRows = requests
      .map((r) => {
        const sd = r.structuredData as
          | { assistanceDetails?: { peopleCount?: number } }
          | null
          | undefined;
        const peopleCount = sd?.assistanceDetails?.peopleCount ?? 1;
        return [
          r.referenceCode,
          r.categorySlug,
          r.urgency,
          r.status,
          `"${(r.location || 'Unspecified').replace(/"/g, '""')}"`,
          r.originalLanguage,
          String(peopleCount),
          new Date(r.createdAt).toISOString(),
        ].join(',');
      })
      .join('\n');

    const suffix = monthFilter || new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="helpbridge-report-${suffix}.csv"`,
    );
    res.send(header + csvRows);
  } catch (error) {
    console.error('Admin report error:', error);
    res.status(500).json({ error: 'Unable to generate report.' });
  }
});

app.use('/api', platformRouter);
app.use('/api', nearbyServicesRouter);

// ============================================================================
// Vite / Static Asset Serving
// ============================================================================

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HelpBridge AI server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
