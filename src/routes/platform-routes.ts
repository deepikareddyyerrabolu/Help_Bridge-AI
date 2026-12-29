import { Router } from 'express';
import { GoogleGenAI } from '@google/genai';
import { and, desc, eq, inArray, ne } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  adminActivityLogs,
  appointments,
  assistanceRequests,
  complaints,
  documentChecklists,
  governmentSchemes,
  notifications,
  organisations,
  profiles,
  savedSchemes,
  volunteers,
} from '../db/schema.ts';
import { ensureSeeded } from '../db/seed.ts';
import {
  optionalAuth,
  requireAdmin,
  requireAuth,
  type AuthRequest,
} from '../middleware/auth.ts';

export const APPOINTMENT_SLOTS = [
  '09:30 AM',
  '10:30 AM',
  '11:30 AM',
  '02:00 PM',
  '03:30 PM',
  '04:30 PM',
] as const;

const SCHEME_CATEGORY_MAP: Record<string, string[]> = {
  'medical-assistance': ['healthcare'],
  'education-support': ['education'],
  'employment-opportunities': ['employment'],
  'women-safety-support': ['women-child'],
  'shelter-and-housing': ['housing'],
  'financial-assistance': ['financial-social'],
  'food-assistance': ['financial-social'],
  'emergency-assistance': ['healthcare', 'women-child', 'financial-social'],
};

const KEYWORD_TO_SCHEME_CATEGORY: Array<{ words: string[]; category: string; orgCategory: string }> = [
  {
    words: ['education', 'school', 'college', 'scholarship', 'student', 'study', 'fees', 'tuition', 'vidya', 'చదువు', 'విద్య', 'స్కాలర్'],
    category: 'education',
    orgCategory: 'education-support',
  },
  {
    words: ['health', 'medical', 'hospital', 'doctor', 'medicine', 'surgery', 'treatment', 'fever', 'arogyasri', 'vaidyaseva', 'వైద్యం', 'ఆసుపత్రి', 'ఆరోగ్య'],
    category: 'healthcare',
    orgCategory: 'medical-assistance',
  },
  {
    words: ['women', 'mother', 'pregnant', 'maternity', 'child', 'girl', 'safety', 'harassment', 'violence', 'widow', 'మహిళ', 'పిల్లలు', 'గర్భ'],
    category: 'women-child',
    orgCategory: 'women-safety-support',
  },
  {
    words: ['job', 'work', 'employment', 'skill', 'training', 'business', 'loan', 'startup', 'youth', 'career', 'ఉద్యోగం', 'పని', 'నైపుణ్య'],
    category: 'employment',
    orgCategory: 'employment-opportunities',
  },
  {
    words: ['house', 'home', 'housing', 'shelter', 'rent', 'roof', 'homeless', 'pmay', 'ఇల్లు', 'నివాసం', 'ఆశ్రయం'],
    category: 'housing',
    orgCategory: 'shelter-and-housing',
  },
  {
    words: ['food', 'ration', 'meal', 'hungry', 'rice', 'grocery', 'pension', 'farmer', 'money', 'financial', 'cash', 'subsidy', 'ఆహారం', 'రేషన్', 'పెన్షన్', 'రైతు', 'డబ్బు'],
    category: 'financial-social',
    orgCategory: 'food-assistance',
  },
];

const AP_LOCATION_KEYWORDS = [
  'andhra',
  'ap ',
  'kadapa',
  'cuddapah',
  'vijayawada',
  'visakhapatnam',
  'vizag',
  'guntur',
  'tirupati',
  'kurnool',
  'nellore',
  'rajahmundry',
  'kakinada',
  'anantapur',
  'eluru',
  'ongole',
  'srikakulam',
  'vizianagaram',
  'chittoor',
  'machilipatnam',
  'nandyal',
  'కడప',
  'విజయవాడ',
  'విశాఖపట్నం',
  'గుంటూరు',
  'తిరుపతి',
  'కర్నూలు',
  'ఆంధ్ర',
];

const KNOWN_CITY_NAMES = [
  'kadapa',
  'vijayawada',
  'visakhapatnam',
  'vizag',
  'guntur',
  'tirupati',
  'kurnool',
  'nellore',
  'rajahmundry',
  'kakinada',
  'anantapur',
  'hyderabad',
  'warangal',
  'bengaluru',
  'bangalore',
  'chennai',
  'mumbai',
  'delhi',
];

const VALID_APPOINTMENT_STATUSES = new Set([
  'Requested',
  'Confirmed',
  'Rescheduled',
  'Cancelled',
  'Completed',
]);

const VALID_COMPLAINT_TYPES = new Set([
  'delayed_assistance',
  'referral_problem',
  'incorrect_org_info',
  'service_quality',
  'other',
]);

const VALID_COMPLAINT_STATUSES = new Set([
  'Open',
  'Under Review',
  'Resolved',
  'Closed',
]);

const VALID_VOLUNTEER_STATUSES = new Set([
  'Pending',
  'Verified',
  'Active',
  'Inactive',
]);

function generateCode(prefix: string): string {
  const year = new Date().getFullYear();
  const num = Math.floor(1000 + Math.random() * 9000);
  const rand = Math.random().toString(36).slice(2, 4).toUpperCase();
  return `${prefix}-${year}-${num}${rand}`;
}

export async function logAdminAction(params: {
  adminId: number | null;
  adminName: string;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  summary: string;
}): Promise<void> {
  try {
    await db.insert(adminActivityLogs).values({
      adminId: params.adminId,
      adminName: params.adminName,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId != null ? String(params.entityId) : null,
      summary: params.summary,
    });
  } catch (err) {
    console.error('Failed to record admin activity log:', err);
  }
}

export const platformRouter = Router();

// ============================================================================
// MODULE 9: AI SMART WELFARE NAVIGATOR
// ============================================================================

platformRouter.post('/welfare-navigator', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const query = String(req.body?.query ?? '').trim();
    const language = String(req.body?.language ?? req.profile?.preferredLanguage ?? 'en').trim();
    const userLocationRaw = String(
      req.body?.location ?? req.profile?.location ?? '',
    ).trim();

    if (!query || query.length < 3) {
      res.status(400).json({ error: 'Please describe your need (at least 3 characters).' });
      return;
    }

    const qLower = `${query} ${userLocationRaw}`.toLowerCase();
    const isTeluguInput = /[\u0C00-\u0C7F]/.test(query) || language === 'te';

    // Detect matching scheme & org categories deterministically first
    const matchedSchemeCats = new Set<string>();
    const matchedOrgCats = new Set<string>();
    for (const entry of KEYWORD_TO_SCHEME_CATEGORY) {
      if (entry.words.some((w) => qLower.includes(w))) {
        matchedSchemeCats.add(entry.category);
        matchedOrgCats.add(entry.orgCategory);
      }
    }

    // Also allow explicit category slug from frontend quick chips
    const explicitCat = String(req.body?.category ?? '').trim();
    if (explicitCat && SCHEME_CATEGORY_MAP[explicitCat]) {
      SCHEME_CATEGORY_MAP[explicitCat].forEach((c) => matchedSchemeCats.add(c));
      matchedOrgCats.add(explicitCat);
    }

    const isAndhraPradesh = AP_LOCATION_KEYWORDS.some((w) => qLower.includes(w));
    const detectedCity =
      KNOWN_CITY_NAMES.find((city) => qLower.includes(city)) ||
      (userLocationRaw ? userLocationRaw.split(',')[0].trim() : '');

    // Fetch real active schemes and strictly verified organisations from PostgreSQL
    const [allSchemes, verifiedOrgs] = await Promise.all([
      db
        .select()
        .from(governmentSchemes)
        .where(eq(governmentSchemes.isActive, true))
        .orderBy(governmentSchemes.sortOrder, governmentSchemes.name),
      db
        .select()
        .from(organisations)
        .where(
          and(
            eq(organisations.isActive, true),
            eq(organisations.isVerified, true),
            eq(organisations.verificationStatus, 'approved'),
          ),
        )
        .orderBy(organisations.name),
    ]);

    // Score schemes strictly from real DB records
    const scoredSchemes = allSchemes
      .map((s) => {
        let score = 0;
        const reasons: string[] = [];
        if (matchedSchemeCats.size > 0 && matchedSchemeCats.has(s.categorySlug)) {
          score += 50;
          reasons.push(`Matches your need category (${s.categorySlug.replace('-', ' & ')})`);
        }
        if (isAndhraPradesh && s.governmentLevel === 'andhra-pradesh') {
          score += 25;
          reasons.push('Available for Andhra Pradesh residents');
        } else if (s.governmentLevel === 'central') {
          score += 10;
          reasons.push('Central Government scheme (nationwide eligibility)');
        }
        const textBlob =
          `${s.name} ${s.description} ${s.eligibilityCriteria} ${s.benefits} ${s.eligibilityTags.join(' ')}`.toLowerCase();
        const queryTokens = query
          .toLowerCase()
          .split(/\s+/)
          .filter((t) => t.length >= 4);
        let tokenHits = 0;
        for (const tok of queryTokens) {
          if (textBlob.includes(tok)) tokenHits += 1;
        }
        if (tokenHits > 0) {
          score += Math.min(30, tokenHits * 8);
          reasons.push('Matches keywords in your request');
        }
        if (qLower.includes('bpl') || qLower.includes('low income') || qLower.includes('poor') || qLower.includes('rice card')) {
          if (s.eligibilityTags.includes('bpl')) {
            score += 15;
            reasons.push('Supports low-income / BPL / Rice Card households');
          }
        }
        if (qLower.includes('student') && s.eligibilityTags.includes('students')) {
          score += 20;
          reasons.push('Specifically lists students under published criteria');
        }
        if ((qLower.includes('farmer') || qLower.includes('rythu')) && s.eligibilityTags.includes('farmers')) {
          score += 20;
          reasons.push('Specifically lists farmers under published criteria');
        }
        if ((qLower.includes('senior') || qLower.includes('elderly') || qLower.includes('old age')) && s.eligibilityTags.includes('senior-citizens')) {
          score += 20;
          reasons.push('Specifically lists senior citizens');
        }
        return {
          scheme: s,
          matchScore: Math.min(100, score),
          reason:
            reasons.length > 0
              ? reasons.slice(0, 2).join(' · ')
              : 'General welfare programme available for review',
        };
      })
      .filter((item) => item.matchScore >= (matchedSchemeCats.size > 0 ? 35 : 10))
      .sort((a, b) => b.matchScore - a.matchScore)
      .slice(0, 6);

    const finalSchemes =
      scoredSchemes.length > 0
        ? scoredSchemes
        : allSchemes.slice(0, 4).map((s) => ({
            scheme: s,
            matchScore: 20,
            reason: 'General official scheme for preliminary review',
          }));

    // Score verified organisations strictly from real DB records
    const scoredOrgs = verifiedOrgs
      .map((org) => {
        let score = 0;
        const reasons: string[] = [];
        if (matchedOrgCats.size > 0 && matchedOrgCats.has(org.categorySlug)) {
          score += 55;
          reasons.push(`Verified provider for ${org.categorySlug.replace(/-/g, ' ')}`);
        }
        if (detectedCity) {
          const cityLower = detectedCity.toLowerCase();
          if (
            org.city.toLowerCase().includes(cityLower) ||
            org.state.toLowerCase().includes(cityLower) ||
            org.address.toLowerCase().includes(cityLower)
          ) {
            score += 35;
            reasons.push(`Serves near ${detectedCity}`);
          }
        }
        if (isAndhraPradesh && org.state.toLowerCase().includes('andhra')) {
          score += 15;
          reasons.push('Located in Andhra Pradesh');
        }
        return {
          organisation: org,
          matchScore: Math.min(100, score),
          reason: reasons.length > 0 ? reasons.join(' · ') : 'Verified HelpBridge support partner',
        };
      })
      .sort((a, b) => b.matchScore - a.matchScore)
      .slice(0, 4);

    // Optional Gemini-generated concise plain-language guidance strictly grounded in DB results
    let guidanceSummary = '';
    const apiKey = process.env['GEMINI_API_KEY'];
    if (apiKey) {
      try {
        const ai = new GoogleGenAI({ apiKey });
        const schemeListText = finalSchemes
          .map(
            (i, idx) =>
              `${idx + 1}. ${i.scheme.name} (${i.scheme.governmentLevel}) — Eligibility: ${i.scheme.eligibilityCriteria}. Required documents: ${i.scheme.requiredDocuments.join(', ')}.`,
          )
          .join('\n');
        const orgListText = scoredOrgs
          .map((i, idx) => `${idx + 1}. ${i.organisation.name} (${i.organisation.city}, ${i.organisation.state})`)
          .join('\n');
        const response = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: `You are HelpBridge AI Smart Welfare Navigator. Write a short, helpful, factual guidance note (3-4 sentences max) in ${isTeluguInput ? 'Telugu (simple conversational Telugu)' : 'English'}.
User query: "${query}"
Detected location: "${detectedCity || userLocationRaw || 'Not specified'}"

ONLY reference the schemes and verified organisations listed below. Do NOT invent new schemes, benefits, phone numbers, or URLs. Do NOT guarantee approval — clearly state this is preliminary guidance and official eligibility is decided by the respective government department.

Matched official schemes:
${schemeListText}

Matched verified organisations:
${orgListText}`,
        });
        guidanceSummary = response.text?.trim() || '';
      } catch (aiErr) {
        console.warn('Welfare Navigator Gemini fallback engaged:', aiErr);
      }
    }

    if (!guidanceSummary) {
      const topSchemeNames = finalSchemes
        .slice(0, 3)
        .map((i) => i.scheme.name)
        .join(', ');
      guidanceSummary = isTeluguInput
        ? `మీ అవసరాన్ని బట్టి, ${topSchemeNames} వంటి అధికారిక ప్రభుత్వ పథకాలు మీకు ఉపయోగపడవచ్చు. దయచేసి దిగువ ఇచ్చిన అర్హత నియమాలు మరియు అవసరమైన పత్రాలను పరిశీలించి, అధికారిక వెబ్‌సైట్‌లో దరఖాస్తు చేయండి. ఇది ప్రాథమిక మార్గదర్శనం మాత్రమే; తుది ఆమోదం సంబంధిత ప్రభుత్వ శాఖ నిర్ణయిస్తుంది.`
        : `Based on your query${detectedCity ? ` in ${detectedCity}` : ''}, official programmes such as ${topSchemeNames} may be relevant to your needs. Review the published eligibility criteria, required documents, and verified support organisations below before applying on the official portal. This is preliminary guidance only—final approval rests with the respective government department.`;
    }

    // Collect combined unique document checklist
    const docSet = new Set<string>();
    for (const item of finalSchemes.slice(0, 4)) {
      for (const doc of item.scheme.requiredDocuments) {
        docSet.add(doc);
      }
    }

    res.json({
      query,
      detectedLocation: detectedCity || userLocationRaw || null,
      detectedCategories: Array.from(matchedSchemeCats),
      guidanceSummary,
      disclaimer:
        'Preliminary guidance based on published criteria only. Official eligibility and benefit approval are determined solely by the respective government department.',
      schemes: finalSchemes,
      organisations: scoredOrgs,
      combinedDocuments: Array.from(docSet),
      aiPowered: Boolean(apiKey),
    });
  } catch (error) {
    console.error('Welfare Navigator error:', error);
    res.status(500).json({ error: 'Unable to run Smart Welfare Navigator right now.' });
  }
});

// Saved Schemes (User-scoped)
platformRouter.get('/saved-schemes', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        savedId: savedSchemes.id,
        notes: savedSchemes.notes,
        savedAt: savedSchemes.createdAt,
        scheme: governmentSchemes,
      })
      .from(savedSchemes)
      .innerJoin(governmentSchemes, eq(savedSchemes.schemeId, governmentSchemes.id))
      .where(eq(savedSchemes.userId, req.profile!.id))
      .orderBy(desc(savedSchemes.createdAt));

    res.json({ savedSchemes: rows });
  } catch (error) {
    console.error('Load saved schemes error:', error);
    res.status(500).json({ error: 'Unable to load saved schemes.' });
  }
});

platformRouter.post('/saved-schemes', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schemeId = Number(req.body?.schemeId);
    const notes = String(req.body?.notes ?? '').trim() || null;
    if (!Number.isInteger(schemeId) || schemeId <= 0) {
      res.status(400).json({ error: 'Invalid scheme ID.' });
      return;
    }

    const [scheme] = await db
      .select({ id: governmentSchemes.id })
      .from(governmentSchemes)
      .where(eq(governmentSchemes.id, schemeId))
      .limit(1);
    if (!scheme) {
      res.status(404).json({ error: 'Government scheme not found.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(savedSchemes)
      .where(
        and(
          eq(savedSchemes.userId, req.profile!.id),
          eq(savedSchemes.schemeId, schemeId),
        ),
      )
      .limit(1);
    if (existing) {
      res.json({ saved: existing, alreadySaved: true });
      return;
    }

    const [created] = await db
      .insert(savedSchemes)
      .values({ userId: req.profile!.id, schemeId, notes })
      .returning();

    res.status(201).json({ saved: created });
  } catch (error) {
    console.error('Save scheme error:', error);
    res.status(500).json({ error: 'Unable to save scheme.' });
  }
});

platformRouter.delete('/saved-schemes/:schemeId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schemeId = Number(req.params.schemeId);
    if (!Number.isInteger(schemeId) || schemeId <= 0) {
      res.status(400).json({ error: 'Invalid scheme ID.' });
      return;
    }
    await db
      .delete(savedSchemes)
      .where(
        and(
          eq(savedSchemes.userId, req.profile!.id),
          eq(savedSchemes.schemeId, schemeId),
        ),
      );
    res.json({ removedSchemeId: schemeId });
  } catch (error) {
    console.error('Remove saved scheme error:', error);
    res.status(500).json({ error: 'Unable to remove saved scheme.' });
  }
});

// ============================================================================
// MODULE 10: DOCUMENT CHECKLIST ASSISTANT
// ============================================================================

platformRouter.get('/document-checklists', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(documentChecklists)
      .where(eq(documentChecklists.userId, req.profile!.id))
      .orderBy(desc(documentChecklists.updatedAt));
    res.json({ checklists: rows });
  } catch (error) {
    console.error('Load checklists error:', error);
    res.status(500).json({ error: 'Unable to load document checklists.' });
  }
});

platformRouter.put('/document-checklists', requireAuth, async (req: AuthRequest, res) => {
  try {
    const targetType = String(req.body?.targetType ?? '').trim();
    const targetKey = String(req.body?.targetKey ?? '').trim();
    const targetLabel = String(req.body?.targetLabel ?? '').trim();
    const checkedDocs = Array.isArray(req.body?.checkedDocs)
      ? req.body.checkedDocs.map(String).map((s: string) => s.trim()).filter(Boolean)
      : [];

    if ((targetType !== 'scheme' && targetType !== 'category') || !targetKey || !targetLabel) {
      res.status(400).json({ error: 'Please provide valid checklist target details.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(documentChecklists)
      .where(
        and(
          eq(documentChecklists.userId, req.profile!.id),
          eq(documentChecklists.targetType, targetType),
          eq(documentChecklists.targetKey, targetKey),
        ),
      )
      .limit(1);

    if (existing) {
      const [updated] = await db
        .update(documentChecklists)
        .set({ targetLabel, checkedDocs, updatedAt: new Date() })
        .where(eq(documentChecklists.id, existing.id))
        .returning();
      res.json({ checklist: updated });
      return;
    }

    const [created] = await db
      .insert(documentChecklists)
      .values({
        userId: req.profile!.id,
        targetType,
        targetKey,
        targetLabel,
        checkedDocs,
      })
      .returning();

    res.status(201).json({ checklist: created });
  } catch (error) {
    console.error('Save checklist error:', error);
    res.status(500).json({ error: 'Unable to save checklist progress.' });
  }
});

// ============================================================================
// MODULE 13: APPOINTMENT BOOKING
// ============================================================================

platformRouter.get('/appointments/slots', async (req, res) => {
  try {
    const organisationId = Number(req.query.organisationId);
    const date = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    if (!Number.isInteger(organisationId) || organisationId <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ error: 'Please select a valid organisation and date (YYYY-MM-DD).' });
      return;
    }

    const [org] = await db
      .select({ id: organisations.id, isVerified: organisations.isVerified, verificationStatus: organisations.verificationStatus })
      .from(organisations)
      .where(eq(organisations.id, organisationId))
      .limit(1);

    if (!org || !org.isVerified || org.verificationStatus !== 'approved') {
      res.status(404).json({ error: 'Verified organisation not found.' });
      return;
    }

    const bookedRows = await db
      .select({ timeSlot: appointments.timeSlot })
      .from(appointments)
      .where(
        and(
          eq(appointments.organisationId, organisationId),
          eq(appointments.appointmentDate, date),
          ne(appointments.status, 'Cancelled'),
        ),
      );
    const bookedSet = new Set(bookedRows.map((r) => r.timeSlot));

    res.json({
      date,
      organisationId,
      slots: APPOINTMENT_SLOTS.map((slot) => ({
        timeSlot: slot,
        available: !bookedSet.has(slot),
      })),
    });
  } catch (error) {
    console.error('Load slots error:', error);
    res.status(500).json({ error: 'Unable to check appointment slot availability.' });
  }
});

platformRouter.get('/appointments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: appointments.id,
        referenceCode: appointments.referenceCode,
        organisationId: appointments.organisationId,
        organisationName: organisations.name,
        organisationCity: organisations.city,
        organisationAddress: organisations.address,
        organisationPhone: organisations.phone,
        serviceType: appointments.serviceType,
        appointmentDate: appointments.appointmentDate,
        timeSlot: appointments.timeSlot,
        notes: appointments.notes,
        status: appointments.status,
        responseNote: appointments.responseNote,
        createdAt: appointments.createdAt,
        updatedAt: appointments.updatedAt,
      })
      .from(appointments)
      .innerJoin(organisations, eq(appointments.organisationId, organisations.id))
      .where(eq(appointments.userId, req.profile!.id))
      .orderBy(desc(appointments.createdAt));

    res.json({ appointments: rows });
  } catch (error) {
    console.error('List appointments error:', error);
    res.status(500).json({ error: 'Unable to load appointments.' });
  }
});

platformRouter.post('/appointments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const organisationId = Number(req.body?.organisationId);
    const serviceType = String(req.body?.serviceType ?? '').trim();
    const appointmentDate = String(req.body?.appointmentDate ?? '').trim();
    const timeSlot = String(req.body?.timeSlot ?? '').trim();
    const notes = String(req.body?.notes ?? '').trim() || null;

    if (
      !Number.isInteger(organisationId) ||
      organisationId <= 0 ||
      !serviceType ||
      !/^\d{4}-\d{2}-\d{2}$/.test(appointmentDate) ||
      !(APPOINTMENT_SLOTS as readonly string[]).includes(timeSlot)
    ) {
      res.status(400).json({ error: 'Please select a verified organisation, service, date, and available time slot.' });
      return;
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    if (appointmentDate < todayStr) {
      res.status(400).json({ error: 'Please choose today or a future date.' });
      return;
    }

    const [org] = await db
      .select()
      .from(organisations)
      .where(
        and(
          eq(organisations.id, organisationId),
          eq(organisations.isActive, true),
          eq(organisations.isVerified, true),
          eq(organisations.verificationStatus, 'approved'),
        ),
      )
      .limit(1);

    if (!org) {
      res.status(404).json({ error: 'Only verified and approved organisations accept appointments.' });
      return;
    }

    // Prevent double-booking of already taken slots
    const [conflict] = await db
      .select({ id: appointments.id })
      .from(appointments)
      .where(
        and(
          eq(appointments.organisationId, organisationId),
          eq(appointments.appointmentDate, appointmentDate),
          eq(appointments.timeSlot, timeSlot),
          ne(appointments.status, 'Cancelled'),
        ),
      )
      .limit(1);

    if (conflict) {
      res.status(409).json({
        error: 'This time slot is no longer available. Please choose another slot.',
      });
      return;
    }

    const referenceCode = generateCode('APT');
    const [created] = await db
      .insert(appointments)
      .values({
        referenceCode,
        userId: req.profile!.id,
        organisationId,
        serviceType,
        appointmentDate,
        timeSlot,
        notes,
        status: 'Requested',
      })
      .returning();

    await db.insert(notifications).values({
      userId: req.profile!.id,
      title: `Appointment Requested: ${referenceCode}`,
      message: `Your appointment request with ${org.name} on ${appointmentDate} at ${timeSlot} is awaiting confirmation.`,
      type: 'appointment',
      linkUrl: '/appointments',
    });

    // Notify organisation representatives if any exist
    const orgReps = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(
        and(
          eq(profiles.role, 'organisation'),
          eq(profiles.organisationId, organisationId),
        ),
      );
    if (orgReps.length > 0) {
      await db.insert(notifications).values(
        orgReps.map((rep) => ({
          userId: rep.id,
          title: `New Appointment Request: ${referenceCode}`,
          message: `A citizen requested an appointment for ${serviceType} on ${appointmentDate} at ${timeSlot}.`,
          type: 'appointment',
          linkUrl: '/organisation',
        })),
      );
    }

    res.status(201).json({ appointment: created });
  } catch (error) {
    console.error('Create appointment error:', error);
    res.status(500).json({ error: 'Unable to submit appointment request.' });
  }
});

platformRouter.patch('/appointments/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid appointment ID.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(appointments)
      .where(eq(appointments.id, id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }

    const isOwner = existing.userId === req.profile!.id;
    const isAdmin = req.profile!.role === 'admin';
    const isOrgRep =
      req.profile!.role === 'organisation' &&
      req.profile!.organisationId === existing.organisationId;

    if (!isOwner && !isAdmin && !isOrgRep) {
      res.status(403).json({ error: 'You are not authorised to modify this appointment.' });
      return;
    }

    const requestedStatus =
      req.body?.status !== undefined ? String(req.body.status).trim() : existing.status;
    if (!VALID_APPOINTMENT_STATUSES.has(requestedStatus)) {
      res.status(400).json({ error: 'Invalid appointment status.' });
      return;
    }

    // Citizens may only Cancel or Reschedule their own appointment
    if (isOwner && !isAdmin && !isOrgRep) {
      if (requestedStatus !== 'Cancelled' && requestedStatus !== 'Rescheduled' && requestedStatus !== existing.status) {
        res.status(403).json({ error: 'Only administrators or organisation representatives can confirm or complete appointments.' });
        return;
      }
    }

    const newDate =
      req.body?.appointmentDate !== undefined
        ? String(req.body.appointmentDate).trim()
        : existing.appointmentDate;
    const newSlot =
      req.body?.timeSlot !== undefined
        ? String(req.body.timeSlot).trim()
        : existing.timeSlot;
    const responseNote =
      (isAdmin || isOrgRep) && req.body?.responseNote !== undefined
        ? String(req.body.responseNote).trim() || null
        : existing.responseNote;

    if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate) || !(APPOINTMENT_SLOTS as readonly string[]).includes(newSlot)) {
      res.status(400).json({ error: 'Invalid appointment date or time slot.' });
      return;
    }

    if (
      requestedStatus !== 'Cancelled' &&
      (newDate !== existing.appointmentDate || newSlot !== existing.timeSlot)
    ) {
      const [conflict] = await db
        .select({ id: appointments.id })
        .from(appointments)
        .where(
          and(
            eq(appointments.organisationId, existing.organisationId),
            eq(appointments.appointmentDate, newDate),
            eq(appointments.timeSlot, newSlot),
            ne(appointments.status, 'Cancelled'),
            ne(appointments.id, existing.id),
          ),
        )
        .limit(1);
      if (conflict) {
        res.status(409).json({ error: 'The requested new slot is already booked.' });
        return;
      }
    }

    const [updated] = await db
      .update(appointments)
      .set({
        appointmentDate: newDate,
        timeSlot: newSlot,
        status: requestedStatus,
        responseNote,
        confirmedBy:
          isAdmin || isOrgRep ? req.profile!.id : existing.confirmedBy,
        updatedAt: new Date(),
      })
      .where(eq(appointments.id, id))
      .returning();

    if (existing.userId !== req.profile!.id || requestedStatus !== existing.status) {
      await db.insert(notifications).values({
        userId: existing.userId,
        title: `Appointment ${requestedStatus}: ${existing.referenceCode}`,
        message: `Your appointment on ${newDate} at ${newSlot} is now ${requestedStatus}.${responseNote ? ` Note: ${responseNote}` : ''}`,
        type: 'appointment',
        linkUrl: '/appointments',
      });
    }

    if (isAdmin) {
      await logAdminAction({
        adminId: req.profile!.id,
        adminName: req.profile!.fullName,
        action: `appointment.${requestedStatus.toLowerCase()}`,
        entityType: 'appointment',
        entityId: existing.referenceCode,
        summary: `Updated appointment ${existing.referenceCode} to ${requestedStatus}`,
      });
    }

    res.json({ appointment: updated });
  } catch (error) {
    console.error('Update appointment error:', error);
    res.status(500).json({ error: 'Unable to update appointment.' });
  }
});

platformRouter.get('/admin/appointments', requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: appointments.id,
        referenceCode: appointments.referenceCode,
        userId: appointments.userId,
        userName: profiles.fullName,
        organisationId: appointments.organisationId,
        organisationName: organisations.name,
        serviceType: appointments.serviceType,
        appointmentDate: appointments.appointmentDate,
        timeSlot: appointments.timeSlot,
        notes: appointments.notes,
        status: appointments.status,
        responseNote: appointments.responseNote,
        createdAt: appointments.createdAt,
      })
      .from(appointments)
      .innerJoin(profiles, eq(appointments.userId, profiles.id))
      .innerJoin(organisations, eq(appointments.organisationId, organisations.id))
      .orderBy(desc(appointments.createdAt));

    res.json({ appointments: rows });
  } catch (error) {
    console.error('Admin appointments error:', error);
    res.status(500).json({ error: 'Unable to load appointments.' });
  }
});

// ============================================================================
// MODULE 14: COMPLAINT & GRIEVANCE SYSTEM
// ============================================================================

platformRouter.get('/complaints', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(complaints)
      .where(eq(complaints.userId, req.profile!.id))
      .orderBy(desc(complaints.createdAt));
    res.json({ complaints: rows });
  } catch (error) {
    console.error('Load complaints error:', error);
    res.status(500).json({ error: 'Unable to load your complaints.' });
  }
});

platformRouter.post('/complaints', requireAuth, async (req: AuthRequest, res) => {
  try {
    const complaintType = String(req.body?.complaintType ?? 'other').trim();
    const subject = String(req.body?.subject ?? '').trim();
    const description = String(req.body?.description ?? '').trim();
    const rawRequestCode = String(req.body?.requestReferenceCode ?? '').trim().toUpperCase();
    const organisationId = req.body?.organisationId ? Number(req.body.organisationId) : null;

    if (!VALID_COMPLAINT_TYPES.has(complaintType) || subject.length < 3 || description.length < 10) {
      res.status(400).json({
        error: 'Please select a complaint type, enter a subject, and describe the issue (at least 10 characters).',
      });
      return;
    }

    let requestId: number | null = null;
    if (rawRequestCode) {
      const [found] = await db
        .select({ id: assistanceRequests.id, userId: assistanceRequests.userId })
        .from(assistanceRequests)
        .where(eq(assistanceRequests.referenceCode, rawRequestCode))
        .limit(1);
      if (found && (found.userId === req.profile!.id || req.profile!.role === 'admin')) {
        requestId = found.id;
      }
    }

    let safeOrgId: number | null = null;
    if (organisationId && Number.isInteger(organisationId) && organisationId > 0) {
      const [org] = await db
        .select({ id: organisations.id })
        .from(organisations)
        .where(eq(organisations.id, organisationId))
        .limit(1);
      if (org) safeOrgId = org.id;
    }

    const referenceCode = generateCode('CMP');
    const [created] = await db
      .insert(complaints)
      .values({
        referenceCode,
        userId: req.profile!.id,
        requestId,
        organisationId: safeOrgId,
        complaintType,
        subject,
        description,
        status: 'Open',
      })
      .returning();

    await db.insert(notifications).values({
      userId: req.profile!.id,
      title: `Complaint Logged: ${referenceCode}`,
      message: `We have received your grievance "${subject}". An administrator will review it and update you here.`,
      type: 'complaint',
      linkUrl: '/complaints',
    });

    res.status(201).json({ complaint: created });
  } catch (error) {
    console.error('Create complaint error:', error);
    res.status(500).json({ error: 'Unable to submit complaint.' });
  }
});

platformRouter.get('/admin/complaints', requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: complaints.id,
        referenceCode: complaints.referenceCode,
        userId: complaints.userId,
        userName: profiles.fullName,
        complaintType: complaints.complaintType,
        subject: complaints.subject,
        description: complaints.description,
        status: complaints.status,
        adminResponse: complaints.adminResponse,
        resolutionDetails: complaints.resolutionDetails,
        resolvedAt: complaints.resolvedAt,
        createdAt: complaints.createdAt,
        updatedAt: complaints.updatedAt,
      })
      .from(complaints)
      .innerJoin(profiles, eq(complaints.userId, profiles.id))
      .orderBy(desc(complaints.createdAt));

    res.json({ complaints: rows });
  } catch (error) {
    console.error('Admin complaints error:', error);
    res.status(500).json({ error: 'Unable to load complaints.' });
  }
});

platformRouter.patch('/admin/complaints/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid complaint ID.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(complaints)
      .where(eq(complaints.id, id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }

    const status =
      req.body?.status !== undefined ? String(req.body.status).trim() : existing.status;
    if (!VALID_COMPLAINT_STATUSES.has(status)) {
      res.status(400).json({ error: 'Invalid complaint status.' });
      return;
    }

    const adminResponse =
      req.body?.adminResponse !== undefined
        ? String(req.body.adminResponse).trim() || null
        : existing.adminResponse;
    const resolutionDetails =
      req.body?.resolutionDetails !== undefined
        ? String(req.body.resolutionDetails).trim() || null
        : existing.resolutionDetails;

    const resolvedNow =
      (status === 'Resolved' || status === 'Closed') && !existing.resolvedAt;

    const [updated] = await db
      .update(complaints)
      .set({
        status,
        adminResponse,
        resolutionDetails,
        resolvedBy: resolvedNow ? req.profile!.id : existing.resolvedBy,
        resolvedAt: resolvedNow ? new Date() : existing.resolvedAt,
        updatedAt: new Date(),
      })
      .where(eq(complaints.id, id))
      .returning();

    await db.insert(notifications).values({
      userId: existing.userId,
      title: `Complaint ${status}: ${existing.referenceCode}`,
      message: adminResponse
        ? `Update on "${existing.subject}": ${adminResponse}`
        : `Your complaint "${existing.subject}" status changed to ${status}.`,
      type: 'complaint',
      linkUrl: '/complaints',
    });

    await logAdminAction({
      adminId: req.profile!.id,
      adminName: req.profile!.fullName,
      action: `complaint.${status.toLowerCase().replace(/\s+/g, '_')}`,
      entityType: 'complaint',
      entityId: existing.referenceCode,
      summary: `Updated complaint ${existing.referenceCode} to ${status}`,
    });

    res.json({ complaint: updated });
  } catch (error) {
    console.error('Admin update complaint error:', error);
    res.status(500).json({ error: 'Unable to update complaint.' });
  }
});

// ============================================================================
// MODULE 15: VOLUNTEER CONNECT (Private — No Public PII)
// ============================================================================

platformRouter.get('/volunteers/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [row] = await db
      .select()
      .from(volunteers)
      .where(eq(volunteers.userId, req.profile!.id))
      .limit(1);
    res.json({ volunteer: row ?? null });
  } catch (error) {
    console.error('Load volunteer profile error:', error);
    res.status(500).json({ error: 'Unable to load volunteer profile.' });
  }
});

platformRouter.post('/volunteers/register', requireAuth, async (req: AuthRequest, res) => {
  try {
    const skills = Array.isArray(req.body?.skills)
      ? req.body.skills.map(String).map((s: string) => s.trim()).filter(Boolean)
      : String(req.body?.skills ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
    const availability = String(req.body?.availability ?? '').trim();
    const city = String(req.body?.city ?? '').trim();
    const state = String(req.body?.state ?? '').trim();
    const preferredCategory = String(req.body?.preferredCategory ?? '').trim();
    const bio = String(req.body?.bio ?? '').trim() || null;

    if (skills.length === 0 || !availability || !city || !state || !preferredCategory) {
      res.status(400).json({
        error: 'Please provide your skills, availability, city, state, and preferred category.',
      });
      return;
    }

    const [existing] = await db
      .select()
      .from(volunteers)
      .where(eq(volunteers.userId, req.profile!.id))
      .limit(1);

    if (existing) {
      const [updated] = await db
        .update(volunteers)
        .set({ skills, availability, city, state, preferredCategory, bio, updatedAt: new Date() })
        .where(eq(volunteers.id, existing.id))
        .returning();
      res.json({ volunteer: updated, updated: true });
      return;
    }

    const [created] = await db
      .insert(volunteers)
      .values({
        userId: req.profile!.id,
        skills,
        availability,
        city,
        state,
        preferredCategory,
        bio,
        status: 'Pending',
      })
      .returning();

    await db.insert(notifications).values({
      userId: req.profile!.id,
      title: 'Volunteer Application Received',
      message: 'Thank you for volunteering with HelpBridge AI. Your profile is pending administrator verification.',
      type: 'volunteer',
      linkUrl: '/volunteers',
    });

    res.status(201).json({ volunteer: created });
  } catch (error) {
    console.error('Register volunteer error:', error);
    res.status(500).json({ error: 'Unable to save volunteer registration.' });
  }
});

platformRouter.get('/admin/volunteers', requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: volunteers.id,
        userId: volunteers.userId,
        fullName: profiles.fullName,
        email: profiles.email,
        phone: profiles.phone,
        skills: volunteers.skills,
        availability: volunteers.availability,
        city: volunteers.city,
        state: volunteers.state,
        preferredCategory: volunteers.preferredCategory,
        bio: volunteers.bio,
        status: volunteers.status,
        assignedActivity: volunteers.assignedActivity,
        activitiesCompleted: volunteers.activitiesCompleted,
        verifiedAt: volunteers.verifiedAt,
        createdAt: volunteers.createdAt,
      })
      .from(volunteers)
      .innerJoin(profiles, eq(volunteers.userId, profiles.id))
      .orderBy(desc(volunteers.createdAt));

    res.json({ volunteers: rows });
  } catch (error) {
    console.error('Admin volunteers error:', error);
    res.status(500).json({ error: 'Unable to load volunteers.' });
  }
});

platformRouter.patch('/admin/volunteers/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid volunteer ID.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(volunteers)
      .where(eq(volunteers.id, id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Volunteer not found.' });
      return;
    }

    const status =
      req.body?.status !== undefined ? String(req.body.status).trim() : existing.status;
    if (!VALID_VOLUNTEER_STATUSES.has(status)) {
      res.status(400).json({ error: 'Invalid volunteer status.' });
      return;
    }

    const assignedActivity =
      req.body?.assignedActivity !== undefined
        ? String(req.body.assignedActivity).trim() || null
        : existing.assignedActivity;

    const activitiesCompleted =
      req.body?.activitiesCompleted !== undefined &&
      Number.isInteger(Number(req.body.activitiesCompleted)) &&
      Number(req.body.activitiesCompleted) >= 0
        ? Number(req.body.activitiesCompleted)
        : existing.activitiesCompleted;

    const justVerified =
      (status === 'Verified' || status === 'Active') && !existing.verifiedAt;

    const [updated] = await db
      .update(volunteers)
      .set({
        status,
        assignedActivity,
        activitiesCompleted,
        verifiedBy: justVerified ? req.profile!.id : existing.verifiedBy,
        verifiedAt: justVerified ? new Date() : existing.verifiedAt,
        updatedAt: new Date(),
      })
      .where(eq(volunteers.id, id))
      .returning();

    await db.insert(notifications).values({
      userId: existing.userId,
      title: `Volunteer Status: ${status}`,
      message: assignedActivity
        ? `Your volunteer status is ${status}. Assigned activity: ${assignedActivity}.`
        : `Your volunteer profile status has been updated to ${status}.`,
      type: 'volunteer',
      linkUrl: '/volunteers',
    });

    await logAdminAction({
      adminId: req.profile!.id,
      adminName: req.profile!.fullName,
      action: `volunteer.${status.toLowerCase()}`,
      entityType: 'volunteer',
      entityId: String(id),
      summary: `Updated volunteer #${id} to ${status}${assignedActivity ? ` (assigned: ${assignedActivity})` : ''}`,
    });

    res.json({ volunteer: updated });
  } catch (error) {
    console.error('Admin update volunteer error:', error);
    res.status(500).json({ error: 'Unable to update volunteer.' });
  }
});

// ============================================================================
// MODULE 18: ADMIN ACTIVITY LOGS
// ============================================================================

platformRouter.get('/admin/activity-logs', requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const logs = await db
      .select()
      .from(adminActivityLogs)
      .orderBy(desc(adminActivityLogs.createdAt))
      .limit(100);
    res.json({ logs });
  } catch (error) {
    console.error('Admin activity logs error:', error);
    res.status(500).json({ error: 'Unable to load admin activity logs.' });
  }
});
