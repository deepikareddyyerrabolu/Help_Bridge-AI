import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { eq, or, sql } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { sendRegistrationConfirmedEmail } from '../lib/email-service.ts';
import { db } from '../db/index.ts';
import { notifications, profiles } from '../db/schema.ts';

const SESSION_SECRET =
  process.env['SESSION_SECRET'] || crypto.randomBytes(32).toString('hex');

export const INITIAL_ADMIN_EMAIL = 'yeeraboludeepikareddy09@gmail.com';
export const SESSION_COOKIE_NAME = 'hb_session';

const revokedTokenIds = new Set<string>();
const revokedUserBeforeMs = new Map<string, number>();
let lastTokenTimestampMs = 0;
let revocationTableReady: Promise<void> | null = null;

function ensureRevocationTable(): Promise<void> {
  if (!revocationTableReady) {
    revocationTableReady = db
      .execute(
        sql`CREATE TABLE IF NOT EXISTS session_revocations (
          uid TEXT PRIMARY KEY,
          revoked_before_ms BIGINT NOT NULL,
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      )
      .then(() => undefined)
      .catch((err) => {
        console.warn('Could not ensure session_revocations table:', err);
      });
  }
  return revocationTableReady;
}

export interface AuthenticatedProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string | null;
  location: string | null;
  latitude: number | null;
  longitude: number | null;
  preferredLanguage: string;
  role: string;
  organisationId: number | null;
  emailVerified: boolean;
}

export interface AuthRequest extends Request {
  profile?: AuthenticatedProfile;
}

interface SessionTokenPayload {
  uid: string;
  email: string;
  iat: number;
  jti: string;
  exp: number;
}

function toAuthenticatedProfile(
  row: typeof profiles.$inferSelect,
): AuthenticatedProfile {
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    fullName: row.fullName,
    phone: row.phone,
    location: row.location,
    latitude: row.latitude,
    longitude: row.longitude,
    preferredLanguage: row.preferredLanguage,
    role: row.role,
    organisationId: row.organisationId ?? null,
    emailVerified: row.emailVerified,
  };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  const derivedBuffer = crypto.scryptSync(password, salt, 64);
  const storedBuffer = Buffer.from(hashHex, 'hex');
  if (derivedBuffer.length !== storedBuffer.length) return false;
  return crypto.timingSafeEqual(derivedBuffer, storedBuffer);
}

export function signSessionToken(uid: string, email: string): string {
  const minAfterRevoke = revokedUserBeforeMs.get(uid) ?? 0;
  const now = Math.max(Date.now(), lastTokenTimestampMs + 1, minAfterRevoke + 1);
  lastTokenTimestampMs = now;

  const payload: SessionTokenPayload = {
    uid,
    email,
    iat: now,
    jti: crypto.randomUUID(),
    exp: now + 1000 * 60 * 60 * 24 * 7,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as SessionTokenPayload;
    if (!payload.uid || !payload.email || payload.exp < Date.now()) {
      return null;
    }
    if (payload.jti && revokedTokenIds.has(payload.jti)) {
      return null;
    }
    const revokedBefore = revokedUserBeforeMs.get(payload.uid);
    if (revokedBefore !== undefined && (payload.iat ?? 0) <= revokedBefore) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

async function isUserSessionRevokedInDb(
  uid: string,
  issuedAtMs: number,
): Promise<boolean> {
  try {
    await ensureRevocationTable();
    const res = await db.execute(
      sql`SELECT revoked_before_ms FROM session_revocations WHERE uid = ${uid} LIMIT 1`,
    );
    const rows = (res as { rows?: Array<{ revoked_before_ms?: string | number }> }).rows ?? [];
    if (rows.length === 0) return false;
    const revokedBefore = Number(rows[0].revoked_before_ms ?? 0);
    if (revokedBefore > 0) {
      revokedUserBeforeMs.set(uid, revokedBefore);
      return issuedAtMs <= revokedBefore;
    }
    return false;
  } catch {
    return false;
  }
}

export async function revokeSessionFromRequest(req: Request): Promise<void> {
  const tokensToInspect: string[] = [];
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const t = authHeader.slice('Bearer '.length).trim();
    if (t) tokensToInspect.push(t);
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    tokensToInspect.push(cookies[SESSION_COOKIE_NAME]);
  }

  const uidsToRevoke = new Set<string>();
  const now = Math.max(Date.now(), lastTokenTimestampMs + 1);
  lastTokenTimestampMs = now;

  for (const token of tokensToInspect) {
    const parts = token.split('.');
    if (parts.length === 2) {
      const payload = verifySessionToken(token);
      if (payload) {
        if (payload.jti) {
          revokedTokenIds.add(payload.jti);
        }
        uidsToRevoke.add(payload.uid);
      }
    } else if (parts.length === 3) {
      try {
        const decoded = await adminAuth.verifyIdToken(token);
        uidsToRevoke.add(decoded.uid);
        await adminAuth.revokeRefreshTokens(decoded.uid).catch(() => {});
      } catch {
        // ignore invalid/expired Firebase token during logout
      }
    }
  }

  if (uidsToRevoke.size > 0) {
    await ensureRevocationTable();
    for (const uid of uidsToRevoke) {
      revokedUserBeforeMs.set(uid, now);
      await db
        .execute(
          sql`INSERT INTO session_revocations (uid, revoked_before_ms, updated_at)
              VALUES (${uid}, ${now}, NOW())
              ON CONFLICT (uid) DO UPDATE
              SET revoked_before_ms = GREATEST(session_revocations.revoked_before_ms, ${now}),
                  updated_at = NOW()`,
        )
        .catch(() => {});
    }
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const key = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}

export function setSessionCookie(res: Response, token: string): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${60 * 60 * 24 * 7}`,
  );
}

export function clearSessionCookie(res: Response): void {
  res.setHeader('Set-Cookie', [
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`,
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`,
  ]);
}

export interface FirebaseProfileDefaults {
  fullName?: string;
  phone?: string;
  location?: string;
  preferredLanguage?: string;
}

export async function authenticateWithFirebaseIdToken(
  idToken: string,
  defaults?: FirebaseProfileDefaults,
): Promise<{ profile: AuthenticatedProfile; isNewUser: boolean }> {
  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(idToken);
  } catch (err) {
    console.error('Firebase verifyIdToken failed:', err);
    throw new Error('Invalid or expired Google authentication token.');
  }

  const email = (decoded.email ?? '').trim().toLowerCase() || `${decoded.uid}@firebase.local`;
  const fullName =
    (defaults?.fullName && defaults.fullName.trim()) ||
    decoded.name ||
    (email.includes('@') ? email.split('@')[0] : 'HelpBridge Member');

  const [existing] = await db
    .select()
    .from(profiles)
    .where(or(eq(profiles.uid, decoded.uid), eq(profiles.email, email)))
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(profiles)
      .set({
        uid: decoded.uid,
        email,
        fullName: existing.fullName || fullName,
        phone: existing.phone || defaults?.phone || null,
        location: existing.location || defaults?.location || null,
        preferredLanguage:
          existing.preferredLanguage || defaults?.preferredLanguage || 'en',
        role: existing.role,
        emailVerified: true,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, existing.id))
      .returning();

    return {
      profile: toAuthenticatedProfile(updated),
      isNewUser: false,
    };
  }

  try {
    const [created] = await db
      .insert(profiles)
      .values({
        uid: decoded.uid,
        email,
        fullName,
        phone: defaults?.phone || null,
        location: defaults?.location || null,
        preferredLanguage: defaults?.preferredLanguage || 'en',
        role: 'user',
        emailVerified: true,
      })
      .returning();

    await db.insert(notifications).values({
      userId: created.id,
      title: 'Welcome to HelpBridge AI',
      message:
        'Your Google account is connected. Use the AI Assistant or Need Assessment to find support services.',
      type: 'info',
      linkUrl: '/ai-assistant',
    });

    void sendRegistrationConfirmedEmail({
      to: created.email,
      fullName: created.fullName,
      authMethod: 'google',
    });

    return {
      profile: toAuthenticatedProfile(created),
      isNewUser: true,
    };
  } catch (err: unknown) {
    const pgCode =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';
    if (pgCode === '23505') {
      const [raced] = await db
        .select()
        .from(profiles)
        .where(or(eq(profiles.uid, decoded.uid), eq(profiles.email, email)))
        .limit(1);
      if (raced) {
        return {
          profile: toAuthenticatedProfile(raced),
          isNewUser: false,
        };
      }
    }
    throw err;
  }
}

async function resolveProfileFromRequest(
  req: Request,
): Promise<AuthenticatedProfile | null> {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      const parts = token.split('.');
      if (parts.length === 2) {
        const customPayload = verifySessionToken(token);
        if (customPayload) {
          const revoked = await isUserSessionRevokedInDb(
            customPayload.uid,
            customPayload.iat ?? 0,
          );
          if (!revoked) {
            const [existing] = await db
              .select()
              .from(profiles)
              .where(eq(profiles.uid, customPayload.uid))
              .limit(1);
            if (existing) {
              return toAuthenticatedProfile(existing);
            }
          }
        }
      } else if (parts.length === 3) {
        try {
          const { profile } = await authenticateWithFirebaseIdToken(token);
          return profile;
        } catch (err) {
          console.warn('Bearer Firebase token rejected:', err);
        }
      }
    }
  }

  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
    if (isMutation) {
      const hasCustomHeader = req.headers['x-requested-with'] === 'XMLHttpRequest';
      const origin = req.headers.origin;
      const host = req.headers['x-forwarded-host'] || req.headers.host;
      let originValid = false;
      if (origin && host) {
        try {
          originValid = new URL(origin).host === host;
        } catch {
          originValid = false;
        }
      }
      if (!hasCustomHeader && !originValid) {
        return null;
      }
    }

    const payload = verifySessionToken(cookieToken);
    if (payload) {
      const revoked = await isUserSessionRevokedInDb(
        payload.uid,
        payload.iat ?? 0,
      );
      if (!revoked) {
        const [existing] = await db
          .select()
          .from(profiles)
          .where(eq(profiles.uid, payload.uid))
          .limit(1);
        if (existing) {
          return toAuthenticatedProfile(existing);
        }
      }
    }
  }

  return null;
}

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const profile = await resolveProfileFromRequest(req);
    if (profile) {
      req.profile = profile;
    }
  } catch (err) {
    console.error('Optional auth error:', err);
  }
  next();
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const profile = await resolveProfileFromRequest(req);
    if (!profile) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    req.profile = profile;
    next();
  } catch (err) {
    console.error('Auth verification failed:', err);
    res.status(401).json({ error: 'Authentication failed.' });
  }
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  await requireAuth(req, res, () => {
    if (!req.profile || req.profile.role !== 'admin') {
      res.status(403).json({ error: 'Administrator privileges required.' });
      return;
    }
    next();
  });
};

export const requireOrganisation = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  await requireAuth(req, res, () => {
    if (
      !req.profile ||
      req.profile.role !== 'organisation' ||
      !req.profile.organisationId
    ) {
      res.status(403).json({
        error: 'Authorized organisation representative privileges required.',
      });
      return;
    }
    next();
  });
};
