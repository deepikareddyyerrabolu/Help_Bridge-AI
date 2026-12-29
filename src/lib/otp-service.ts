import crypto from 'node:crypto';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  emailOtps,
  passwordResetTokens,
  type PendingRegistrationPayload,
} from '../db/schema.ts';

export const OTP_EXPIRY_SECONDS = 300; // 5 minutes
export const OTP_RESEND_COOLDOWN_SECONDS = 60; // 60 seconds
export const OTP_MAX_ATTEMPTS = 5;
export const RESET_TOKEN_EXPIRY_SECONDS = 600; // 10 minutes after OTP verification

export type OtpPurpose = 'registration' | 'password_reset';
export type OtpChannel = 'email' | 'mobile';

export function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOtp(otp: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const digest = crypto.scryptSync(otp, salt, 32).toString('hex');
  return `${salt}:${digest}`;
}

export function verifyOtpHash(otp: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(otp, salt, 32);
  const stored = Buffer.from(hashHex, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function hashResetToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export async function checkResendCooldown(
  identifier: string,
  purpose: OtpPurpose,
  channel: OtpChannel = 'email',
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const [latest] = await db
    .select()
    .from(emailOtps)
    .where(
      and(
        eq(emailOtps.email, identifier),
        eq(emailOtps.purpose, purpose),
        eq(emailOtps.channel, channel),
        isNull(emailOtps.consumedAt),
      ),
    )
    .orderBy(desc(emailOtps.createdAt))
    .limit(1);

  if (!latest) {
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const elapsedSeconds = Math.floor(
    (Date.now() - new Date(latest.lastSentAt).getTime()) / 1000,
  );
  if (elapsedSeconds < OTP_RESEND_COOLDOWN_SECONDS) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, OTP_RESEND_COOLDOWN_SECONDS - elapsedSeconds),
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export async function createOrReplaceOtp(params: {
  email: string;
  purpose: OtpPurpose;
  channel?: OtpChannel;
  userId?: number | null;
  pendingPayload?: PendingRegistrationPayload | null;
}): Promise<{ id: number; otp: string; expiresAt: Date }> {
  const channel: OtpChannel = params.channel ?? 'email';
  const otp = generateSixDigitOtp();
  const otpHash = hashOtp(otp);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + OTP_EXPIRY_SECONDS * 1000);

  // Invalidate any previous unconsumed OTPs for this identifier, purpose & channel
  await db
    .update(emailOtps)
    .set({ consumedAt: now })
    .where(
      and(
        eq(emailOtps.email, params.email),
        eq(emailOtps.purpose, params.purpose),
        eq(emailOtps.channel, channel),
        isNull(emailOtps.consumedAt),
      ),
    );

  const [created] = await db
    .insert(emailOtps)
    .values({
      email: params.email,
      channel,
      userId: params.userId ?? null,
      purpose: params.purpose,
      otpHash,
      pendingPayload: params.pendingPayload ?? null,
      attempts: 0,
      maxAttempts: OTP_MAX_ATTEMPTS,
      expiresAt,
      lastSentAt: now,
    })
    .returning();

  return { id: created.id, otp, expiresAt };
}

export async function getLatestPendingRegistrationPayload(
  email: string,
): Promise<PendingRegistrationPayload | null> {
  const [latest] = await db
    .select()
    .from(emailOtps)
    .where(
      and(
        eq(emailOtps.email, email),
        eq(emailOtps.purpose, 'registration'),
        eq(emailOtps.channel, 'email'),
        isNull(emailOtps.consumedAt),
      ),
    )
    .orderBy(desc(emailOtps.createdAt))
    .limit(1);

  return latest?.pendingPayload ?? null;
}

export async function rollbackOtpRecord(id: number): Promise<void> {
  await db.delete(emailOtps).where(eq(emailOtps.id, id));
}

export type VerifyOtpResult =
  | {
      ok: true;
      userId: number | null;
      pendingPayload: PendingRegistrationPayload | null;
    }
  | {
      ok: false;
      code: 'not_found' | 'expired' | 'max_attempts' | 'invalid';
      error: string;
      remainingAttempts?: number;
    };

export async function verifyAndConsumeOtp(params: {
  email: string;
  purpose: OtpPurpose;
  channel?: OtpChannel;
  otp: string;
}): Promise<VerifyOtpResult> {
  const channel: OtpChannel = params.channel ?? 'email';
  const cleanOtp = params.otp.trim();
  const [record] = await db
    .select()
    .from(emailOtps)
    .where(
      and(
        eq(emailOtps.email, params.email),
        eq(emailOtps.purpose, params.purpose),
        eq(emailOtps.channel, channel),
        isNull(emailOtps.consumedAt),
      ),
    )
    .orderBy(desc(emailOtps.createdAt))
    .limit(1);

  if (!record) {
    return {
      ok: false,
      code: 'not_found',
      error: 'Invalid or expired verification code. Please request a new code.',
    };
  }

  if (new Date(record.expiresAt).getTime() <= Date.now()) {
    await db
      .update(emailOtps)
      .set({ consumedAt: new Date() })
      .where(eq(emailOtps.id, record.id));
    return {
      ok: false,
      code: 'expired',
      error: 'Verification code has expired. Please request a new code.',
    };
  }

  if (record.attempts >= record.maxAttempts) {
    await db
      .update(emailOtps)
      .set({ consumedAt: new Date() })
      .where(eq(emailOtps.id, record.id));
    return {
      ok: false,
      code: 'max_attempts',
      error:
        'Maximum verification attempts exceeded. Please request a new verification code.',
    };
  }

  const isMatch =
    /^\d{6}$/.test(cleanOtp) && verifyOtpHash(cleanOtp, record.otpHash);

  if (!isMatch) {
    const nextAttempts = record.attempts + 1;
    const locked = nextAttempts >= record.maxAttempts;
    await db
      .update(emailOtps)
      .set({
        attempts: nextAttempts,
        ...(locked ? { consumedAt: new Date() } : {}),
      })
      .where(eq(emailOtps.id, record.id));

    if (locked) {
      return {
        ok: false,
        code: 'max_attempts',
        remainingAttempts: 0,
        error:
          'Too many incorrect OTP attempts. This code has been invalidated—please request a new code.',
      };
    }

    const remaining = record.maxAttempts - nextAttempts;
    return {
      ok: false,
      code: 'invalid',
      remainingAttempts: remaining,
      error: `Incorrect verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
    };
  }

  // Atomic consumption check prevents concurrent reuse of the same OTP
  const [consumed] = await db
    .update(emailOtps)
    .set({ consumedAt: new Date() })
    .where(and(eq(emailOtps.id, record.id), isNull(emailOtps.consumedAt)))
    .returning();

  if (!consumed) {
    return {
      ok: false,
      code: 'not_found',
      error: 'This verification code has already been used.',
    };
  }

  return {
    ok: true,
    userId: consumed.userId ?? null,
    pendingPayload: consumed.pendingPayload ?? null,
  };
}

export async function issuePasswordResetToken(params: {
  userId: number;
  channel: OtpChannel;
}): Promise<{ resetToken: string; expiresInSeconds: number }> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + RESET_TOKEN_EXPIRY_SECONDS * 1000);
  const resetToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashResetToken(resetToken);

  // Invalidate any prior unused reset tokens for this user
  await db
    .update(passwordResetTokens)
    .set({ consumedAt: now })
    .where(
      and(
        eq(passwordResetTokens.userId, params.userId),
        isNull(passwordResetTokens.consumedAt),
      ),
    );

  await db.insert(passwordResetTokens).values({
    userId: params.userId,
    tokenHash,
    channel: params.channel,
    expiresAt,
  });

  return {
    resetToken,
    expiresInSeconds: RESET_TOKEN_EXPIRY_SECONDS,
  };
}

export async function consumePasswordResetToken(rawToken: string): Promise<
  | { ok: true; userId: number; channel: string }
  | { ok: false; error: string }
> {
  const clean = rawToken.trim();
  if (!clean || clean.length < 32) {
    return {
      ok: false,
      error: 'Invalid or missing password reset authorization. Please verify your OTP again.',
    };
  }

  const tokenHash = hashResetToken(clean);
  const [record] = await db
    .select()
    .from(passwordResetTokens)
    .where(
      and(
        eq(passwordResetTokens.tokenHash, tokenHash),
        isNull(passwordResetTokens.consumedAt),
      ),
    )
    .limit(1);

  if (!record) {
    return {
      ok: false,
      error: 'This password reset link or session has already been used or is invalid.',
    };
  }

  if (new Date(record.expiresAt).getTime() <= Date.now()) {
    await db
      .update(passwordResetTokens)
      .set({ consumedAt: new Date() })
      .where(eq(passwordResetTokens.id, record.id));
    return {
      ok: false,
      error: 'Your password reset session has expired. Please request a new OTP.',
    };
  }

  const [consumed] = await db
    .update(passwordResetTokens)
    .set({ consumedAt: new Date() })
    .where(
      and(
        eq(passwordResetTokens.id, record.id),
        isNull(passwordResetTokens.consumedAt),
      ),
    )
    .returning();

  if (!consumed) {
    return {
      ok: false,
      error: 'This password reset token has already been used.',
    };
  }

  return {
    ok: true,
    userId: consumed.userId,
    channel: consumed.channel,
  };
}

export async function invalidateUserResetCredentials(
  userId: number,
): Promise<void> {
  const now = new Date();
  await Promise.all([
    db
      .update(emailOtps)
      .set({ consumedAt: now })
      .where(
        and(
          eq(emailOtps.userId, userId),
          eq(emailOtps.purpose, 'password_reset'),
          isNull(emailOtps.consumedAt),
        ),
      ),
    db
      .update(passwordResetTokens)
      .set({ consumedAt: now })
      .where(
        and(
          eq(passwordResetTokens.userId, userId),
          isNull(passwordResetTokens.consumedAt),
        ),
      ),
  ]);
}
