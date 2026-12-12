import { readFile } from 'node:fs/promises';
import path from 'node:path';
import nodemailer from 'nodemailer';

const FALLBACK_TEMPLATE = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:28px 16px;background-color:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
    <div style="max-width:540px;margin:0 auto;background:#ffffff;border-radius:22px;padding:32px 28px;border:1px solid rgba(17,24,39,0.08);">
      <div style="font-size:11px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#6b7280;">Puducherry Technological University · B.Tech Batch 2025–2029</div>
      <h1 style="margin:10px 0 8px;font-size:22px;font-weight:600;color:#111827;">{{PORTAL_TITLE}}</h1>
      <p style="margin:0 0 20px;font-size:15px;line-height:1.55;color:#374151;">Hello <strong>{{RECIPIENT_NAME}}</strong>, use the 6-digit verification code below to sign in to the PTU Ancillary Choice Portal.</p>
      <div style="margin:0 0 20px;background:#fafafa;border:1px solid rgba(17,24,39,0.07);border-radius:12px;padding:12px 16px;font-size:12.5px;color:#4b5563;">
        <div>Register / Account ID: <strong style="color:#111827;">{{ACCOUNT_ID}}</strong></div>
        <div>Department: <strong style="color:#111827;">{{DEPARTMENT}}</strong></div>
      </div>
      <div style="margin:0 0 22px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:16px;padding:22px 16px;text-align:center;">
        <div style="font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.08em;color:#64748b;margin-bottom:10px;">Your 6-Digit Verification Code</div>
        <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:36px;font-weight:700;letter-spacing:0.28em;color:#0f172a;">{{OTP_CODE}}</div>
        <div style="margin-top:10px;font-size:12px;color:#64748b;">Expires in <strong style="color:#0066cc;">{{EXPIRY_MINUTES}} minutes</strong></div>
      </div>
      <p style="margin:0;font-size:12.5px;color:#6b7280;">Requested for {{EMAIL}}. Do not share this code with anyone.</p>
    </div>
  </body>
</html>`;

let cachedTemplate: string | null = null;

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

async function getEmailTemplate(): Promise<string> {
  if (cachedTemplate) return cachedTemplate;
  try {
    const filePath = path.join(process.cwd(), 'supabase', 'email-otp-template.html');
    const content = await readFile(filePath, 'utf8');
    cachedTemplate = content;
    return content;
  } catch {
    return FALLBACK_TEMPLATE;
  }
}

function getTransporter() {
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_APP_PASSWORD;

  if (!user || !pass) {
    throw new Error('Missing Gmail SMTP credentials (SMTP_USER / SMTP_APP_PASSWORD).');
  }

  return nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
      user,
      pass,
    },
  });
}

export interface SendOtpEmailParams {
  to: string;
  portalTitle: string;
  recipientName: string;
  accountId: string;
  department: string;
  otpCode: string;
  expiryMinutes: number;
}

export async function renderOtpEmailHtml(params: SendOtpEmailParams): Promise<string> {
  const template = await getEmailTemplate();
  return template
    .replaceAll('{{PORTAL_TITLE}}', escapeHtml(params.portalTitle))
    .replaceAll('{{RECIPIENT_NAME}}', escapeHtml(params.recipientName))
    .replaceAll('{{ACCOUNT_ID}}', escapeHtml(params.accountId))
    .replaceAll('{{DEPARTMENT}}', escapeHtml(params.department))
    .replaceAll('{{OTP_CODE}}', escapeHtml(params.otpCode))
    .replaceAll('{{EXPIRY_MINUTES}}', String(params.expiryMinutes))
    .replaceAll('{{EMAIL}}', escapeHtml(params.to));
}

export async function sendOtpEmail(params: SendOtpEmailParams): Promise<void> {
  const fromEmail = process.env.SMTP_USER || 'icaisda2026@ptuniv.edu.in';
  const html = await renderOtpEmailHtml(params);
  const text = [
    `Puducherry Technological University — ${params.portalTitle}`,
    '',
    `Hello ${params.recipientName},`,
    `Your 6-digit verification code is: ${params.otpCode}`,
    `Expires in ${params.expiryMinutes} minutes.`,
    '',
    `Account ID: ${params.accountId}`,
    `Department: ${params.department}`,
    `Requested for: ${params.to}`,
    '',
    'Do not share this code with anyone.',
  ].join('\n');

  const transporter = getTransporter();
  await transporter.sendMail({
    from: `"PTU Ancillary Portal" <${fromEmail}>`,
    to: params.to,
    subject: `[PTU Ancillary] Verification Code: ${params.otpCode}`,
    text,
    html,
  });
}

export function getAllowedAdminEmails(): string[] {
  const raw =
    process.env.ADMIN_OTP_EMAILS ||
    process.env.ADMIN_OTP_EMAIL ||
    '2301107036@ptuniv.edu.in,salini@ptuniv.edu.in';
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
    )
  );
}

export function normalizeAdminEmailInput(input: string): string | null {
  const raw = input.trim().toLowerCase();
  if (!raw) return null;
  if (raw.includes('@')) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw) ? raw : null;
  }
  if (/^[a-z0-9._-]+$/.test(raw)) {
    return `${raw}@ptuniv.edu.in`;
  }
  return null;
}

export function isAllowedAdminEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return getAllowedAdminEmails().includes(normalized);
}
