import { db } from '../db/index.ts';
import { smsLogs } from '../db/schema.ts';

export type SmsProviderType = 'twilio' | 'demo' | 'unconfigured';
export type MobileVerificationMode = 'twilio' | 'demo' | 'disabled';

export interface SmsSendResult {
  ok: boolean;
  provider: SmsProviderType;
  error?: string;
}

function cleanEnvValue(raw: string | undefined): string {
  if (!raw) return '';
  let val = raw.trim();
  if (
    (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
    (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
  ) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

export function isSmsProviderConfigured(): boolean {
  const sid = cleanEnvValue(process.env['TWILIO_ACCOUNT_SID']);
  const token = cleanEnvValue(process.env['TWILIO_AUTH_TOKEN']);
  const from = cleanEnvValue(process.env['TWILIO_PHONE_NUMBER']);
  const messagingServiceSid = cleanEnvValue(
    process.env['TWILIO_MESSAGING_SERVICE_SID'],
  );
  return Boolean(sid && token && (from || messagingServiceSid));
}

export function getActiveSmsProvider(): SmsProviderType {
  if (isSmsProviderConfigured()) return 'twilio';
  return getMobileVerificationMode() === 'demo' ? 'demo' : 'unconfigured';
}

export function getMobileVerificationMode(): MobileVerificationMode {
  if (isSmsProviderConfigured()) {
    return 'twilio';
  }
  const configuredMode = cleanEnvValue(
    process.env['MOBILE_OTP_MODE'],
  ).toLowerCase();
  if (configuredMode === 'disabled' || configuredMode === 'off') {
    return 'disabled';
  }
  return 'demo';
}

/**
 * Normalizes a phone number and requires an explicit international country code (+...).
 * Returns null if the phone number is missing a country code or invalid E.164 format.
 */
export function normalizePhoneWithCountryCode(raw: string): string | null {
  const cleaned = raw.replace(/[\s\-().]/g, '').trim();
  const withPlus = cleaned.startsWith('00')
    ? `+${cleaned.slice(2)}`
    : cleaned;
  if (!/^\+[1-9]\d{7,14}$/.test(withPlus)) {
    return null;
  }
  return withPlus;
}

/**
 * Checks whether a stored user phone string matches a normalized E.164 input phone.
 */
export function doesStoredPhoneMatch(
  storedPhone: string | null | undefined,
  normalizedInputE164: string,
): boolean {
  if (!storedPhone) return false;
  const cleaned = storedPhone.replace(/[\s\-().]/g, '').trim();
  if (!cleaned) return false;
  const normalizedStored = cleaned.startsWith('00')
    ? `+${cleaned.slice(2)}`
    : cleaned.startsWith('+')
      ? cleaned
      : `+${cleaned}`;
  return normalizedStored === normalizedInputE164;
}

async function logSmsDelivery(params: {
  recipientPhone: string;
  smsType: string;
  provider: SmsProviderType;
  status: 'sent' | 'failed' | 'demo_no_sms';
  errorMessage?: string;
}) {
  try {
    await db.insert(smsLogs).values({
      recipientPhone: params.recipientPhone,
      smsType: params.smsType,
      provider: params.provider,
      status: params.status,
      errorMessage: params.errorMessage ?? null,
    });
  } catch (err) {
    console.error('Failed to record SMS delivery log:', err);
  }
}

export async function recordDemoMobileOtpLog(
  recipientPhone: string,
): Promise<void> {
  await logSmsDelivery({
    recipientPhone,
    smsType: 'password_reset_demo_otp',
    provider: 'demo',
    status: 'demo_no_sms',
    errorMessage:
      'Development/Demo verification mode active — no real SMS sent (Twilio not configured).',
  });
}

export async function sendPasswordResetSmsOtp(params: {
  to: string;
  fullName: string;
  otp: string;
}): Promise<SmsSendResult> {
  if (!isSmsProviderConfigured()) {
    const errMsg =
      'SMS delivery provider (Twilio) is not configured. Real SMS cannot be sent without Twilio credentials.';
    await logSmsDelivery({
      recipientPhone: params.to,
      smsType: 'password_reset_otp',
      provider: 'unconfigured',
      status: 'failed',
      errorMessage: errMsg,
    });
    return { ok: false, provider: 'unconfigured', error: errMsg };
  }
  const provider: SmsProviderType = 'twilio';

  const accountSid = cleanEnvValue(process.env['TWILIO_ACCOUNT_SID']);
  const authToken = cleanEnvValue(process.env['TWILIO_AUTH_TOKEN']);
  const fromNumber = cleanEnvValue(process.env['TWILIO_PHONE_NUMBER']);
  const messagingServiceSid = cleanEnvValue(
    process.env['TWILIO_MESSAGING_SERVICE_SID'],
  );

  const bodyText = `HelpBridge AI: Your password reset OTP is ${params.otp}. It expires in 5 minutes and is single-use. Never share this code with anyone.`;

  const form = new URLSearchParams();
  form.set('To', params.to);
  if (messagingServiceSid) {
    form.set('MessagingServiceSid', messagingServiceSid);
  } else {
    form.set('From', fromNumber);
  }
  form.set('Body', bodyText);

  try {
    const authHeader = Buffer.from(`${accountSid}:${authToken}`).toString(
      'base64',
    );
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      },
    );

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(
        `Twilio SMS API returned HTTP ${res.status}: ${errBody.slice(0, 200)}`,
      );
    }

    await logSmsDelivery({
      recipientPhone: params.to,
      smsType: 'password_reset_otp',
      provider,
      status: 'sent',
    });
    return { ok: true, provider };
  } catch (err) {
    const errMsg =
      err instanceof Error ? err.message : 'Unknown Twilio SMS delivery error.';
    console.error('SMS OTP delivery failed:', errMsg);
    await logSmsDelivery({
      recipientPhone: params.to,
      smsType: 'password_reset_otp',
      provider,
      status: 'failed',
      errorMessage: errMsg,
    });
    return { ok: false, provider, error: errMsg };
  }
}
