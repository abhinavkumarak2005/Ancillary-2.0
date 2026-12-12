import { NextRequest, NextResponse } from 'next/server';
import { setStudentSessionCookie, verifyOtpHash } from '@/lib/auth';
import { getEligibleDepartments } from '@/lib/departments';
import {
  createSupabaseAdmin,
  fetchPortalSettings,
  fetchSingleStudentProgress,
  logPortalEvent,
  redactUnpublishedAllocation,
} from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      challengeId?: string;
      otp?: string;
    };

    const challengeId = String(body.challengeId || '').trim();
    const otp = String(body.otp || '').trim();

    if (!challengeId || !/^\d{6}$/.test(otp)) {
      return NextResponse.json(
        { error: 'Enter the complete 6-digit verification code.' },
        { status: 400 }
      );
    }

    const supabase = createSupabaseAdmin();
    const { data: challenge, error: chErr } = await supabase
      .from('otp_challenges')
      .select('*')
      .eq('id', challengeId)
      .eq('role', 'student')
      .maybeSingle();

    if (chErr) throw chErr;
    if (!challenge) {
      return NextResponse.json(
        { error: 'OTP verification session not found. Please request a new code.' },
        { status: 404 }
      );
    }

    if (challenge.consumed_at) {
      return NextResponse.json(
        { error: 'This OTP has already been used. Please request a new code.' },
        { status: 400 }
      );
    }

    if (new Date(challenge.expires_at).getTime() < Date.now()) {
      return NextResponse.json(
        { error: 'This OTP has expired. Please request a fresh verification code.' },
        { status: 410 }
      );
    }

    if (challenge.attempts >= challenge.max_attempts) {
      return NextResponse.json(
        { error: 'Too many failed attempts. Please request a new OTP.' },
        { status: 429 }
      );
    }

    const ok = verifyOtpHash(challenge.id, otp, challenge.code_hash);
    if (!ok) {
      const nextAttempts = Number(challenge.attempts) + 1;
      await supabase
        .from('otp_challenges')
        .update({ attempts: nextAttempts })
        .eq('id', challenge.id);

      await logPortalEvent({
        role: 'student',
        regNo: challenge.reg_no,
        eventType: 'login_rejected',
        detail: `Incorrect OTP attempt #${nextAttempts}`,
      });

      const left = Math.max(0, Number(challenge.max_attempts) - nextAttempts);
      return NextResponse.json(
        {
          error:
            left > 0
              ? `Incorrect OTP code. ${left} ${left === 1 ? 'attempt' : 'attempts'} remaining.`
              : 'Incorrect OTP code. Maximum attempts reached — please request a new OTP.',
        },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    await supabase
      .from('otp_challenges')
      .update({ consumed_at: nowIso })
      .eq('id', challenge.id);

    const regNo = String(challenge.reg_no);
    const { data: stuRow } = await supabase
      .from('students')
      .select('login_count, first_login_at')
      .eq('reg_no', regNo)
      .single();

    const nextLoginCount = Number(stuRow?.login_count ?? 0) + 1;
    await supabase
      .from('students')
      .update({
        login_count: nextLoginCount,
        first_login_at: stuRow?.first_login_at || nowIso,
        last_login_at: nowIso,
      })
      .eq('reg_no', regNo);

    await logPortalEvent({
      role: 'student',
      regNo,
      eventType: 'login_verified',
      detail: `Student signed in (login #${nextLoginCount})`,
    });

    await setStudentSessionCookie(regNo);

    const [student, settings] = await Promise.all([
      fetchSingleStudentProgress(regNo),
      fetchPortalSettings(),
    ]);

    if (!student) {
      return NextResponse.json({ error: 'Student record not found.' }, { status: 404 });
    }

    return NextResponse.json({
      authenticated: true,
      student: redactUnpublishedAllocation(student, settings),
      eligibleDepartments: getEligibleDepartments(student.deptCode),
      settings,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to verify OTP.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
