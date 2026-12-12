import { NextRequest, NextResponse } from 'next/server';
import { generateSixDigitOtp, hashOtp } from '@/lib/auth';
import { normalizeStudentEmailOrRegNo } from '@/lib/departments';
import { sendOtpEmail } from '@/lib/mailer';
import {
  createSupabaseAdmin,
  ensureDatabaseSeeded,
  logPortalEvent,
} from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const OTP_EXPIRY_MINUTES = 10;
const RESEND_COOLDOWN_SECONDS = 45;

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as { identifier?: string };
    const normalized = normalizeStudentEmailOrRegNo(String(body.identifier || ''));
    if ('error' in normalized) {
      return NextResponse.json({ error: normalized.error }, { status: 400 });
    }

    const seed = await ensureDatabaseSeeded();
    if (seed.setupRequired) {
      return NextResponse.json({ error: seed.setupError }, { status: 503 });
    }

    const supabase = createSupabaseAdmin();
    const { data: student, error: stuErr } = await supabase
      .from('students')
      .select('reg_no, name, dept_code, dept_name, section, email, otp_request_count, last_otp_requested_at')
      .eq('reg_no', normalized.regNo)
      .maybeSingle();

    if (stuErr) throw stuErr;

    if (!student) {
      return NextResponse.json(
        {
          error: `Register number ${normalized.regNo} was not found in the B.Tech Batch 2025–2029 nominal roll.`,
        },
        { status: 404 }
      );
    }

    // Strict email match against <regNo>@ptuniv.edu.in
    if (student.email.toLowerCase() !== normalized.email.toLowerCase()) {
      return NextResponse.json(
        { error: 'Email does not match the student nominal roll record.' },
        { status: 400 }
      );
    }

    if (student.last_otp_requested_at) {
      const elapsedSec = Math.floor(
        (Date.now() - new Date(student.last_otp_requested_at).getTime()) / 1000
      );
      if (elapsedSec < RESEND_COOLDOWN_SECONDS) {
        const wait = RESEND_COOLDOWN_SECONDS - elapsedSec;
        return NextResponse.json(
          {
            error: `Please wait ${wait} seconds before requesting another OTP.`,
            cooldownRemaining: wait,
          },
          { status: 429 }
        );
      }
    }

    const nowIso = new Date().toISOString();
    const nextRequestCount = Number(student.otp_request_count ?? 0) + 1;

    await supabase
      .from('students')
      .update({
        otp_request_count: nextRequestCount,
        last_otp_requested_at: nowIso,
        last_otp_error: null,
      })
      .eq('reg_no', student.reg_no);

    await logPortalEvent({
      role: 'student',
      regNo: student.reg_no,
      eventType: 'otp_requested',
      detail: `OTP request #${nextRequestCount} to ${student.email}`,
    });

    const otpCode = generateSixDigitOtp();
    const challengeId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000).toISOString();

    const { error: challengeErr } = await supabase.from('otp_challenges').insert({
      id: challengeId,
      role: 'student',
      reg_no: student.reg_no,
      email: student.email,
      code_hash: hashOtp(challengeId, otpCode),
      expires_at: expiresAt,
    });

    if (challengeErr) throw challengeErr;

    try {
      await sendOtpEmail({
        to: student.email,
        portalTitle: 'Student Sign-In Verification',
        recipientName: student.name,
        accountId: `${student.reg_no} (${student.section})`,
        department: student.dept_name,
        otpCode,
        expiryMinutes: OTP_EXPIRY_MINUTES,
      });

      await logPortalEvent({
        role: 'student',
        regNo: student.reg_no,
        eventType: 'otp_sent',
        detail: `Delivered 6-digit OTP via Gmail SMTP to ${student.email}`,
      });
    } catch (smtpError) {
      const errMsg = smtpError instanceof Error ? smtpError.message : 'SMTP delivery failed.';
      await supabase
        .from('students')
        .update({ last_otp_error: errMsg })
        .eq('reg_no', student.reg_no);
      await logPortalEvent({
        role: 'student',
        regNo: student.reg_no,
        eventType: 'otp_failed',
        detail: errMsg,
      });
      return NextResponse.json(
        { error: `Failed to send OTP email: ${errMsg}` },
        { status: 502 }
      );
    }

    return NextResponse.json({
      challengeId,
      regNo: student.reg_no,
      email: student.email,
      deptCode: student.dept_code,
      section: student.section,
      expiresAt,
      cooldownSeconds: RESEND_COOLDOWN_SECONDS,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to send OTP.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
