import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';

export const STUDENT_COOKIE_NAME = 'ancillary_student_session';
export const ADMIN_COOKIE_NAME = 'ancillary_admin_session';

const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

interface SessionPayload {
  role: 'student' | 'admin';
  regNo?: string;
  iat: number;
  exp: number;
}

function getSecret(): string {
  const secret =
    process.env.SESSION_SECRET ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SMTP_APP_PASSWORD;
  if (!secret) {
    throw new Error('Missing server signing secret (SESSION_SECRET or SUPABASE_SECRET_KEY).');
  }
  return secret;
}

function sign(data: string): string {
  return createHmac('sha256', getSecret()).update(data).digest('base64url');
}

export function generateSixDigitOtp(): string {
  return String(randomInt(100000, 1000000));
}

export function hashOtp(challengeId: string, otp: string): string {
  return createHmac('sha256', getSecret())
    .update(`${challengeId}:${otp.trim()}`)
    .digest('hex');
}

export function verifyOtpHash(challengeId: string, otp: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashOtp(challengeId, otp), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

export function createSessionToken(payload: Omit<SessionPayload, 'iat' | 'exp'>): string {
  const now = Math.floor(Date.now() / 1000);
  const full: SessionPayload = {
    ...payload,
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url');
  const sig = sign(encoded);
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined): SessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, providedSig] = token.split('.');
  if (!encoded || !providedSig) return null;

  const expectedSig = sign(encoded);
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    const now = Math.floor(Date.now() / 1000);
    if (!parsed.exp || parsed.exp < now) return null;
    if (parsed.role !== 'student' && parsed.role !== 'admin') return null;
    if (parsed.role === 'student' && !parsed.regNo) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function setStudentSessionCookie(regNo: string): Promise<void> {
  const store = await cookies();
  store.set(STUDENT_COOKIE_NAME, createSessionToken({ role: 'student', regNo }), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearStudentSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(STUDENT_COOKIE_NAME);
}

export async function getAuthenticatedStudentRegNo(): Promise<string | null> {
  const store = await cookies();
  const token = store.get(STUDENT_COOKIE_NAME)?.value;
  const parsed = verifySessionToken(token);
  return parsed?.role === 'student' && parsed.regNo ? parsed.regNo : null;
}

export async function setAdminSessionCookie(): Promise<void> {
  const store = await cookies();
  store.set(ADMIN_COOKIE_NAME, createSessionToken({ role: 'admin' }), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearAdminSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(ADMIN_COOKIE_NAME);
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const store = await cookies();
  const token = store.get(ADMIN_COOKIE_NAME)?.value;
  const parsed = verifySessionToken(token);
  return parsed?.role === 'admin';
}
