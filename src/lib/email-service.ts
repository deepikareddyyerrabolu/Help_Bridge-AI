import nodemailer from 'nodemailer';
import { db } from '../db/index.ts';
import { emailLogs } from '../db/schema.ts';

export type EmailProviderType = 'resend' | 'smtp' | 'unconfigured';

export interface EmailSendResult {
  ok: boolean;
  provider: EmailProviderType;
  error?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanEnvValue(raw: string | undefined): string {
  if (!raw) return '';
  let val = raw.trim();
  // Strip accidental surrounding single/double quotes pasted from .env examples
  if (
    (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
    (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
  ) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

function sanitizeResendApiKey(raw: string | undefined): {
  key: string;
  issue: string | null;
} {
  let key = cleanEnvValue(raw);
  if (!key || key === 'MY_RESEND_API_KEY') {
    return { key: '', issue: 'RESEND_API_KEY is missing or still set to a placeholder.' };
  }
  if (/^RESEND_API_KEY\s*=/i.test(key)) {
    key = cleanEnvValue(key.replace(/^RESEND_API_KEY\s*=/i, ''));
  }
  if (/^bearer\s+/i.test(key)) {
    key = key.replace(/^bearer\s+/i, '').trim();
  }
  // Remove any accidental whitespace or newlines inside the secret
  key = key.replace(/\s+/g, '');

  if (!key.startsWith('re_') || key.length < 16) {
    return {
      key,
      issue:
        'Configured RESEND_API_KEY format appears invalid. Resend API keys start with "re_". Please check Settings > Secrets.',
    };
  }
  return { key, issue: null };
}

function getAppBaseUrl(): string {
  const raw = cleanEnvValue(process.env['APP_URL']);
  if (raw.startsWith('https://') || raw.startsWith('http://')) {
    return raw.replace(/\/+$/, '');
  }
  return '';
}

export function getActiveEmailProvider(): EmailProviderType {
  const explicit = cleanEnvValue(process.env['EMAIL_PROVIDER']).toLowerCase();
  const { key: resendKey } = sanitizeResendApiKey(process.env['RESEND_API_KEY']);
  const hasResend = Boolean(resendKey);
  const hasSmtp = Boolean(
    cleanEnvValue(process.env['SMTP_HOST']) &&
      cleanEnvValue(process.env['SMTP_USER']) &&
      cleanEnvValue(process.env['SMTP_PASS']),
  );

  if (explicit === 'resend' && hasResend) return 'resend';
  if (explicit === 'smtp' && hasSmtp) return 'smtp';
  if (hasResend) return 'resend';
  if (hasSmtp) return 'smtp';
  return 'unconfigured';
}

export function isEmailProviderConfigured(): boolean {
  return getActiveEmailProvider() !== 'unconfigured';
}

function getFromAddress(): string {
  const configured = cleanEnvValue(process.env['EMAIL_FROM']);
  if (configured) return configured;
  const smtpUser = cleanEnvValue(process.env['SMTP_USER']);
  if (smtpUser && smtpUser.includes('@')) {
    return `HelpBridge AI <${smtpUser}>`;
  }
  return 'HelpBridge AI <onboarding@resend.dev>';
}

async function logEmailDelivery(params: {
  recipientEmail: string;
  emailType: string;
  subject: string;
  provider: EmailProviderType;
  status: 'sent' | 'failed';
  errorMessage?: string;
}) {
  try {
    await db.insert(emailLogs).values({
      recipientEmail: params.recipientEmail,
      emailType: params.emailType,
      subject: params.subject,
      provider: params.provider,
      status: params.status,
      errorMessage: params.errorMessage ?? null,
    });
  } catch (err) {
    console.error('Failed to record email delivery log:', err);
  }
}

export async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
  emailType: string;
}): Promise<EmailSendResult> {
  const provider = getActiveEmailProvider();
  const from = getFromAddress();

  if (provider === 'unconfigured') {
    const errMsg =
      'Resend free-tier email delivery is not configured yet. Add a free RESEND_API_KEY (starts with "re_", no paid plan needed) in Settings > Secrets.';
    await logEmailDelivery({
      recipientEmail: params.to,
      emailType: params.emailType,
      subject: params.subject,
      provider,
      status: 'failed',
      errorMessage: errMsg,
    });
    return { ok: false, provider, error: errMsg };
  }

  try {
    if (provider === 'resend') {
      const { key: apiKey, issue } = sanitizeResendApiKey(
        process.env['RESEND_API_KEY'],
      );
      if (issue) {
        throw new Error(issue);
      }

      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [params.to],
          subject: params.subject,
          html: params.html,
          text: params.text,
        }),
      });

      if (!res.ok) {
        const bodyText = await res.text().catch(() => '');
        let resendMessage = bodyText.slice(0, 200);
        try {
          const parsed = JSON.parse(bodyText) as { message?: string };
          if (parsed?.message) resendMessage = parsed.message;
        } catch {
          // keep raw snippet
        }

        if (/api key is invalid/i.test(resendMessage) || res.status === 401) {
          throw new Error(
            'Resend rejected RESEND_API_KEY ("API key is invalid"). Please update RESEND_API_KEY in Settings > Secrets with a valid free-tier Resend key starting with "re_" and restart the server.',
          );
        }
        if (res.status === 403 && /domain|testing|onboarding@resend\.dev/i.test(resendMessage)) {
          throw new Error(
            `Resend free-tier sender restriction: ${resendMessage}. With onboarding@resend.dev, emails can only be sent to your Resend account email unless you verify a sending domain in Resend (no paid Resend plan required).`,
          );
        }
        throw new Error(`Resend API error (HTTP ${res.status}): ${resendMessage}`);
      }
    } else {
      const host = cleanEnvValue(process.env['SMTP_HOST']);
      const port = Number(cleanEnvValue(process.env['SMTP_PORT']) || 587);
      const secure =
        cleanEnvValue(process.env['SMTP_SECURE']).toLowerCase() === 'true' ||
        port === 465;
      const user = cleanEnvValue(process.env['SMTP_USER']);
      const pass = cleanEnvValue(process.env['SMTP_PASS']);

      const transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
      });

      await transporter.sendMail({
        from,
        to: params.to,
        subject: params.subject,
        html: params.html,
        text: params.text,
      });
    }

    await logEmailDelivery({
      recipientEmail: params.to,
      emailType: params.emailType,
      subject: params.subject,
      provider,
      status: 'sent',
    });
    return { ok: true, provider };
  } catch (err) {
    const errMsg =
      err instanceof Error ? err.message : 'Unknown email delivery failure.';
    console.error(`Email delivery failed (${provider}) [${params.emailType}]:`, errMsg);
    await logEmailDelivery({
      recipientEmail: params.to,
      emailType: params.emailType,
      subject: params.subject,
      provider,
      status: 'failed',
      errorMessage: errMsg,
    });
    return { ok: false, provider, error: errMsg };
  }
}

function renderHelpBridgeEmail(opts: {
  preheader: string;
  badge: string;
  title: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaPath?: string;
  footerNote?: string;
}): string {
  const baseUrl = getAppBaseUrl();
  const ctaUrl =
    opts.ctaLabel && opts.ctaPath && baseUrl
      ? `${baseUrl}${opts.ctaPath.startsWith('/') ? opts.ctaPath : `/${opts.ctaPath}`}`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(opts.title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(opts.preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 4px 24px rgba(15,23,42,0.06);">
          <tr>
            <td style="background:linear-gradient(135deg,#2563eb 0%,#4f46e5 55%,#7c3aed 100%);padding:28px 32px;color:#ffffff;">
              <div style="font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#dbeafe;margin-bottom:8px;">
                ${escapeHtml(opts.badge)}
              </div>
              <div style="font-size:22px;font-weight:700;letter-spacing:-0.02em;margin:0;">
                HelpBridge AI
              </div>
              <div style="font-size:12px;color:#e0e7ff;margin-top:4px;">
                Understand Needs, Connect People, Create Hope.
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <h1 style="margin:0 0 16px 0;font-size:20px;line-height:1.35;font-weight:700;color:#0f172a;">
                ${escapeHtml(opts.title)}
              </h1>
              <div style="font-size:14px;line-height:1.65;color:#334155;">
                ${opts.bodyHtml}
              </div>
              ${
                ctaUrl && opts.ctaLabel
                  ? `<div style="margin-top:24px;">
                      <a href="${escapeHtml(ctaUrl)}" style="display:inline-block;background:linear-gradient(135deg,#2563eb 0%,#7c3aed 100%);color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 24px;border-radius:10px;">
                        ${escapeHtml(opts.ctaLabel)}
                      </a>
                    </div>`
                  : ''
              }
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:20px 32px;font-size:12px;line-height:1.5;color:#64748b;">
              <div>${escapeHtml(opts.footerNote || 'This is an automated security and support notification from HelpBridge AI.')}</div>
              <div style="margin-top:6px;">National Emergency: 112 &middot; Medical Helpline: 108 &middot; Women Safety: 7827170170</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendVerificationOtpEmail(params: {
  to: string;
  fullName: string;
  otp: string;
}): Promise<EmailSendResult> {
  const safeName = escapeHtml(params.fullName || 'there');
  const safeOtp = escapeHtml(params.otp);

  const html = renderHelpBridgeEmail({
    preheader: `Your HelpBridge AI verification code is ${params.otp} (expires in 5 minutes).`,
    badge: 'Email Verification',
    title: 'Verify your HelpBridge AI email address',
    bodyHtml: `
      <p style="margin:0 0 14px 0;">Hello ${safeName},</p>
      <p style="margin:0 0 18px 0;">
        Thank you for registering with HelpBridge AI. Enter the 6-digit verification code below to activate your account:
      </p>
      <div style="background-color:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:18px;text-align:center;margin:18px 0;">
        <span style="font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace;font-size:32px;font-weight:700;letter-spacing:0.25em;color:#4f46e5;">
          ${safeOtp}
        </span>
      </div>
      <p style="margin:0 0 10px 0;">
        <strong>This code expires in 5 minutes</strong> and can only be used once.
      </p>
      <p style="margin:0;color:#64748b;font-size:13px;">
        For your security, never share this code with anyone. If you did not request this registration, you can safely ignore this email.
      </p>
    `,
  });

  const text = `Hello ${params.fullName || 'there'},\n\nYour HelpBridge AI email verification code is: ${params.otp}\n\nThis code expires in 5 minutes and can only be used once. Never share this code with anyone.\n\n- HelpBridge AI`;

  return sendTransactionalEmail({
    to: params.to,
    subject: `${params.otp} is your HelpBridge AI verification code`,
    html,
    text,
    emailType: 'otp_verification',
  });
}

export async function sendRegistrationConfirmedEmail(params: {
  to: string;
  fullName: string;
  authMethod: 'email_otp' | 'google';
}): Promise<EmailSendResult> {
  const safeName = escapeHtml(params.fullName);
  const methodLabel =
    params.authMethod === 'google'
      ? 'Google Sign-In'
      : 'verified email address';

  const html = renderHelpBridgeEmail({
    preheader: 'Welcome to HelpBridge AI. Your account is verified and active.',
    badge: 'Welcome & Verified',
    title: 'Your HelpBridge AI account is ready',
    bodyHtml: `
      <p style="margin:0 0 14px 0;">Hello ${safeName},</p>
      <p style="margin:0 0 14px 0;">
        Your email has been verified via <strong>${escapeHtml(methodLabel)}</strong> and your HelpBridge AI account is now active.
      </p>
      <p style="margin:0 0 12px 0;">You can now:</p>
      <ul style="margin:0 0 16px 0;padding-left:20px;">
        <li>Chat with the 23-language AI Assistant using text or voice.</li>
        <li>Complete an Intelligent Need Assessment to match with verified NGOs.</li>
        <li>Locate nearby support centres on Google Maps and track every request status.</li>
      </ul>
    `,
    ctaLabel: 'Open Your Dashboard',
    ctaPath: '/dashboard',
  });

  const text = `Hello ${params.fullName},\n\nYour email has been verified and your HelpBridge AI account is now active.\n\nVisit your dashboard to access the 23-language AI Assistant, Need Assessment, and Nearby Help Finder.\n\n- HelpBridge AI`;

  return sendTransactionalEmail({
    to: params.to,
    subject: 'Welcome to HelpBridge AI — Account Verified',
    html,
    text,
    emailType: 'welcome_verified',
  });
}

export async function sendExistingAccountNoticeEmail(params: {
  to: string;
  fullName: string;
}): Promise<EmailSendResult> {
  const safeName = escapeHtml(params.fullName);
  const html = renderHelpBridgeEmail({
    preheader: 'Registration attempt detected for your existing HelpBridge AI account.',
    badge: 'Account Notice',
    title: 'You already have a HelpBridge AI account',
    bodyHtml: `
      <p style="margin:0 0 14px 0;">Hello ${safeName},</p>
      <p style="margin:0 0 14px 0;">
        Someone attempted to register a new HelpBridge AI account using this email address. Your account is already active.
      </p>
      <p style="margin:0;">
        If this was you, please sign in using your existing password or Google Sign-In, or use Reset Password on the login page.
      </p>
    `,
    ctaLabel: 'Sign In to HelpBridge AI',
    ctaPath: '/login',
  });

  const text = `Hello ${params.fullName},\n\nSomeone attempted to create a new HelpBridge AI account with this email address, which is already registered.\n\nIf this was you, please sign in or use Reset Password on the login page.\n\n- HelpBridge AI`;

  return sendTransactionalEmail({
    to: params.to,
    subject: 'HelpBridge AI — Existing Account Notice',
    html,
    text,
    emailType: 'existing_account_notice',
  });
}

export async function sendLoginAlertEmail(params: {
  to: string;
  fullName: string;
  method: string;
}): Promise<EmailSendResult> {
  const safeName = escapeHtml(params.fullName);
  const timestamp = new Date().toUTCString();

  const html = renderHelpBridgeEmail({
    preheader: 'New sign-in to your HelpBridge AI account.',
    badge: 'Security Notification',
    title: 'New sign-in to your account',
    bodyHtml: `
      <p style="margin:0 0 14px 0;">Hello ${safeName},</p>
      <p style="margin:0 0 14px 0;">
        Your HelpBridge AI account was signed in via <strong>${escapeHtml(params.method)}</strong> on <strong>${escapeHtml(timestamp)}</strong>.
      </p>
      <p style="margin:0;color:#64748b;font-size:13px;">
        If this was you, no action is needed. If you do not recognize this sign-in, please reset your password immediately.
      </p>
    `,
    ctaLabel: 'Review Dashboard',
    ctaPath: '/dashboard',
  });

  const text = `Hello ${params.fullName},\n\nYour HelpBridge AI account was signed in via ${params.method} at ${timestamp}.\nIf this wasn't you, reset your password immediately.\n\n- HelpBridge AI`;

  return sendTransactionalEmail({
    to: params.to,
    subject: 'HelpBridge AI — New Sign-In Security Notice',
    html,
    text,
    emailType: 'login_alert',
  });
}

export async function sendRequestSubmittedEmail(params: {
  to: string;
  fullName: string;
  referenceCode: string;
  title: string;
  categoryName: string;
  urgency: string;
  matchedCount: number;
}): Promise<EmailSendResult> {
  const html = renderHelpBridgeEmail({
    preheader: `Assistance request ${params.referenceCode} has been submitted.`,
    badge: 'Request Confirmation',
    title: `Request ${params.referenceCode} Received`,
    bodyHtml: `
      <p style="margin:0 0 14px 0;">Hello ${escapeHtml(params.fullName)},</p>
      <p style="margin:0 0 16px 0;">
        We have received your assistance request and matched it with <strong>${params.matchedCount}</strong> support organisations.
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;font-size:13px;">
        <tr><td style="padding:4px 0;color:#64748b;">Reference Code</td><td style="padding:4px 0;font-weight:700;color:#0f172a;">${escapeHtml(params.referenceCode)}</td></tr>
        <tr><td style="padding:4px 0;color:#64748b;">Request Title</td><td style="padding:4px 0;font-weight:600;color:#0f172a;">${escapeHtml(params.title)}</td></tr>
        <tr><td style="padding:4px 0;color:#64748b;">Category</td><td style="padding:4px 0;color:#0f172a;">${escapeHtml(params.categoryName)}</td></tr>
        <tr><td style="padding:4px 0;color:#64748b;">Urgency</td><td style="padding:4px 0;text-transform:uppercase;font-weight:600;color:#4f46e5;">${escapeHtml(params.urgency)}</td></tr>
        <tr><td style="padding:4px 0;color:#64748b;">Current Status</td><td style="padding:4px 0;font-weight:600;color:#b45309;">Pending (Awaiting Admin Review)</td></tr>
      </table>
    `,
    ctaLabel: 'Track Your Request',
    ctaPath: '/tracking',
  });

  const text = `Hello ${params.fullName},\n\nYour assistance request (${params.referenceCode}) "${params.title}" under ${params.categoryName} has been received with status "Pending" (awaiting admin review) and matched with ${params.matchedCount} organisations.\n\n- HelpBridge AI`;

  return sendTransactionalEmail({
    to: params.to,
    subject: `HelpBridge AI — Request ${params.referenceCode} Received (Pending)`,
    html,
    text,
    emailType: 'request_submitted',
  });
}

export async function sendRequestStatusUpdateEmail(params: {
  to: string;
  fullName: string;
  referenceCode: string;
  title: string;
  newStatus: string;
  reviewNote?: string | null;
}): Promise<EmailSendResult> {
  const safeNote = params.reviewNote?.trim();
  const statusBg =
    params.newStatus === 'Rejected'
      ? '#fef2f2'
      : params.newStatus === 'Completed' || params.newStatus === 'Approved'
        ? '#ecfdf5'
        : '#eef2ff';
  const statusBorder =
    params.newStatus === 'Rejected'
      ? '#fecaca'
      : params.newStatus === 'Completed' || params.newStatus === 'Approved'
        ? '#a7f3d0'
        : '#c7d2fe';
  const statusColor =
    params.newStatus === 'Rejected'
      ? '#b91c1c'
      : params.newStatus === 'Completed' || params.newStatus === 'Approved'
        ? '#047857'
        : '#3730a3';

  const html = renderHelpBridgeEmail({
    preheader: `Request ${params.referenceCode} is now ${params.newStatus}.`,
    badge: 'Status Update',
    title: `Request ${params.referenceCode} Status Updated`,
    bodyHtml: `
      <p style="margin:0 0 14px 0;">Hello ${escapeHtml(params.fullName)},</p>
      <p style="margin:0 0 16px 0;">
        An administrator has updated the status of your assistance request <strong>${escapeHtml(params.title)}</strong> (${escapeHtml(params.referenceCode)}).
      </p>
      <div style="background-color:${statusBg};border:1px solid ${statusBorder};border-radius:12px;padding:14px 18px;font-size:15px;font-weight:700;color:${statusColor};">
        New Status: ${escapeHtml(params.newStatus)}
      </div>
      ${
        safeNote
          ? `<div style="margin-top:14px;background-color:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:14px 16px;font-size:13px;color:#334155;">
              <strong style="display:block;margin-bottom:4px;color:#0f172a;">Coordinator Note:</strong>
              ${escapeHtml(safeNote)}
            </div>`
          : ''
      }
    `,
    ctaLabel: 'View Request Tracking',
    ctaPath: '/tracking',
  });

  const text = `Hello ${params.fullName},\n\nYour assistance request ${params.referenceCode} ("${params.title}") status is now: ${params.newStatus}.${safeNote ? `\n\nCoordinator Note: ${safeNote}` : ''}\n\n- HelpBridge AI`;

  return sendTransactionalEmail({
    to: params.to,
    subject: `HelpBridge AI — ${params.referenceCode} Status: ${params.newStatus}`,
    html,
    text,
    emailType: 'status_update',
  });
}

export async function sendReferralUpdateEmail(params: {
  to: string;
  fullName: string;
  referenceCode: string;
  organisationName: string;
  organisationCity: string;
  organisationPhone: string;
  isVerified: boolean;
  notes?: string | null;
}): Promise<EmailSendResult> {
  const html = renderHelpBridgeEmail({
    preheader: `Your request ${params.referenceCode} has been referred to ${params.organisationName}.`,
    badge: 'Organisation Referral',
    title: `Referred to ${params.organisationName}`,
    bodyHtml: `
      <p style="margin:0 0 14px 0;">Hello ${escapeHtml(params.fullName)},</p>
      <p style="margin:0 0 16px 0;">
        Your assistance request <strong>${escapeHtml(params.referenceCode)}</strong> has been referred to the following support organisation:
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;font-size:13px;">
        <tr><td style="padding:4px 0;color:#64748b;">Organisation</td><td style="padding:4px 0;font-weight:700;color:#0f172a;">${escapeHtml(params.organisationName)}</td></tr>
        <tr><td style="padding:4px 0;color:#64748b;">Verification</td><td style="padding:4px 0;font-weight:600;color:${params.isVerified ? '#059669' : '#d97706'};">${params.isVerified ? 'Verified Partner' : 'Community Listing'}</td></tr>
        <tr><td style="padding:4px 0;color:#64748b;">Location</td><td style="padding:4px 0;color:#0f172a;">${escapeHtml(params.organisationCity)}</td></tr>
        <tr><td style="padding:4px 0;color:#64748b;">Contact Phone</td><td style="padding:4px 0;font-weight:600;color:#0f172a;">${escapeHtml(params.organisationPhone)}</td></tr>
        ${
          params.notes
            ? `<tr><td style="padding:4px 0;color:#64748b;">Coordinator Notes</td><td style="padding:4px 0;color:#0f172a;">${escapeHtml(params.notes)}</td></tr>`
            : ''
        }
      </table>
    `,
    ctaLabel: 'View Referral Details',
    ctaPath: '/tracking',
  });

  const text = `Hello ${params.fullName},\n\nYour request ${params.referenceCode} has been referred to ${params.organisationName} (${params.organisationCity}). Phone: ${params.organisationPhone}.${params.notes ? `\nCoordinator notes: ${params.notes}` : ''}\n\n- HelpBridge AI`;

  return sendTransactionalEmail({
    to: params.to,
    subject: `HelpBridge AI — Referral Assigned (${params.referenceCode})`,
    html,
    text,
    emailType: 'referral_update',
  });
}

export async function sendOrganisationReferralAssignedEmail(params: {
  to: string;
  organisationName: string;
  referenceCode: string;
  categoryName: string;
  urgency: string;
  location: string;
  notes?: string | null;
}): Promise<EmailSendResult> {
  const html = renderHelpBridgeEmail({
    preheader: `New referral ${params.referenceCode} assigned to ${params.organisationName}.`,
    badge: 'New Partner Referral',
    title: `Referral ${params.referenceCode} Awaiting Review`,
    bodyHtml: `
      <p style="margin:0 0 14px 0;">Hello ${escapeHtml(params.organisationName)} Team,</p>
      <p style="margin:0 0 16px 0;">
        A HelpBridge AI administrator has assigned a new assistance request referral to your organisation. Please sign in to the Organisation Dashboard to review and accept or reject this referral.
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;font-size:13px;">
        <tr><td style="padding:4px 0;color:#64748b;">Request ID</td><td style="padding:4px 0;font-weight:700;color:#0f172a;">${escapeHtml(params.referenceCode)}</td></tr>
        <tr><td style="padding:4px 0;color:#64748b;">Category</td><td style="padding:4px 0;color:#0f172a;">${escapeHtml(params.categoryName)}</td></tr>
        <tr><td style="padding:4px 0;color:#64748b;">Urgency</td><td style="padding:4px 0;font-weight:600;color:#0f172a;text-transform:uppercase;">${escapeHtml(params.urgency)}</td></tr>
        <tr><td style="padding:4px 0;color:#64748b;">Location</td><td style="padding:4px 0;color:#0f172a;">${escapeHtml(params.location || 'Not specified')}</td></tr>
        ${
          params.notes
            ? `<tr><td style="padding:4px 0;color:#64748b;">Coordinator Notes</td><td style="padding:4px 0;color:#0f172a;">${escapeHtml(params.notes)}</td></tr>`
            : ''
        }
      </table>
    `,
    ctaLabel: 'Open Organisation Dashboard',
    ctaPath: '/organisation',
  });

  const text = `Hello ${params.organisationName},\n\nNew HelpBridge AI referral ${params.referenceCode} (${params.categoryName}, urgency: ${params.urgency}, location: ${params.location || 'Not specified'}) awaits your review in the Organisation Dashboard.${params.notes ? `\nCoordinator notes: ${params.notes}` : ''}\n\n- HelpBridge AI`;

  return sendTransactionalEmail({
    to: params.to,
    subject: `HelpBridge AI — New Referral ${params.referenceCode} Assigned`,
    html,
    text,
    emailType: 'org_referral_assigned',
  });
}

export async function sendAdminResponseEmail(params: {
  to: string;
  fullName: string;
  subjectContext: string;
  responseMessage: string;
  adminName: string;
}): Promise<EmailSendResult> {
  const html = renderHelpBridgeEmail({
    preheader: `Response from HelpBridge AI coordinator regarding ${params.subjectContext}.`,
    badge: 'Administrator Response',
    title: `Update regarding ${params.subjectContext}`,
    bodyHtml: `
      <p style="margin:0 0 14px 0;">Hello ${escapeHtml(params.fullName)},</p>
      <p style="margin:0 0 14px 0;">
        A HelpBridge AI coordinator (<strong>${escapeHtml(params.adminName)}</strong>) sent you a response:
      </p>
      <div style="background-color:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:16px;color:#0f172a;white-space:pre-wrap;">${escapeHtml(params.responseMessage)}</div>
    `,
    ctaLabel: 'Open Tracking & Messages',
    ctaPath: '/tracking',
  });

  const text = `Hello ${params.fullName},\n\nCoordinator (${params.adminName}) response regarding ${params.subjectContext}:\n\n${params.responseMessage}\n\n- HelpBridge AI`;

  return sendTransactionalEmail({
    to: params.to,
    subject: `HelpBridge AI — Coordinator Response (${params.subjectContext})`,
    html,
    text,
    emailType: 'admin_response',
  });
}

export async function sendPasswordResetOtpEmail(params: {
  to: string;
  fullName: string;
  otp: string;
}): Promise<EmailSendResult> {
  const html = renderHelpBridgeEmail({
    preheader: `Your HelpBridge AI password reset code is ${params.otp}.`,
    badge: 'Password Reset',
    title: 'Reset your HelpBridge AI password',
    bodyHtml: `
      <p style="margin:0 0 14px 0;">Hello ${escapeHtml(params.fullName)},</p>
      <p style="margin:0 0 16px 0;">
        We received a password reset request for your HelpBridge AI account. Use the 6-digit verification code below within <strong>5 minutes</strong>:
      </p>
      <div style="background-color:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:18px;text-align:center;margin:18px 0;">
        <span style="font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace;font-size:32px;font-weight:700;letter-spacing:0.25em;color:#4f46e5;">
          ${escapeHtml(params.otp)}
        </span>
      </div>
      <p style="margin:0;color:#64748b;font-size:13px;">
        If you did not request a password reset, you can safely ignore this email and your password will remain unchanged.
      </p>
    `,
  });

  const text = `Hello ${params.fullName},\n\nYour HelpBridge AI password reset code is: ${params.otp}\n\nThis code expires in 5 minutes. If you did not request this, please ignore this email.\n\n- HelpBridge AI`;

  return sendTransactionalEmail({
    to: params.to,
    subject: `${params.otp} is your HelpBridge AI password reset code`,
    html,
    text,
    emailType: 'password_reset',
  });
}

export async function sendPasswordChangedEmail(params: {
  to: string;
  fullName: string;
}): Promise<EmailSendResult> {
  const html = renderHelpBridgeEmail({
    preheader: 'Your HelpBridge AI password was changed.',
    badge: 'Security Update',
    title: 'Your password has been updated',
    bodyHtml: `
      <p style="margin:0 0 14px 0;">Hello ${escapeHtml(params.fullName)},</p>
      <p style="margin:0;">
        Your HelpBridge AI account password was updated successfully. If you did not make this change, contact support immediately.
      </p>
    `,
    ctaLabel: 'Sign In',
    ctaPath: '/login',
  });

  const text = `Hello ${params.fullName},\n\nYour HelpBridge AI password was updated successfully.\n\n- HelpBridge AI`;

  return sendTransactionalEmail({
    to: params.to,
    subject: 'HelpBridge AI — Password Updated',
    html,
    text,
    emailType: 'password_changed',
  });
}
