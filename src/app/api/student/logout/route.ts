import { NextResponse } from 'next/server';
import { clearStudentSessionCookie } from '@/lib/auth';

export const runtime = 'nodejs';

export async function POST() {
  await clearStudentSessionCookie();
  return NextResponse.json({ ok: true });
}
