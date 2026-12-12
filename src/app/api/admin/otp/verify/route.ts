import { NextRequest, NextResponse } from 'next/server';
import { setAdminSessionCookie, verifyOtpHash } from '@/lib/auth';
import {
  createSupabaseAdmin,
  fetchAdminDashboardData,
  logPortalEvent,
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
        { error: 'Enter the complete 6-digit Admin verification code.' },
        { status: 400 }
      );
    }

    const supabase = createSupabaseAdmin();
    const { data: challenge, error: chErr } = await supabase
      .from('otp_challenges')
      .select('*')
      .eq('id', challengeId)
      .eq('role', 'admin')
      .maybeSingle();

    if (chErr) throw chErr;
    if (!challenge) {
      return NextResponse.json(
        { error: 'Admin verification session not found. Request a new code.' },
        { status: 404 }
      );
    }

    if (challenge.consumed_at) {
      return NextResponse.json(
        { error: 'This Admin OTP has already been used. Request a new code.' },
        { status: 400 }
      );
    }

    if (new Date(challenge.expires_at).getTime() < Date.now()) {
      return NextResponse.json(
        { error: 'Admin OTP expired. Please request a fresh code.' },
        { status: 410 }
      );
    }

    if (challenge.attempts >= challenge.max_attempts) {
      return NextResponse.json(
        { error: 'Maximum attempts reached. Request a new Admin OTP.' },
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
        role: 'admin',
        eventType: 'login_rejected',
        detail: `Invalid Admin OTP attempt #${nextAttempts}`,
      });

      const left = Math.max(0, Number(challenge.max_attempts) - nextAttempts);
      return NextResponse.json(
        {
          error:
            left > 0
              ? `Incorrect Admin OTP. ${left} ${left === 1 ? 'attempt' : 'attempts'} remaining.`
              : 'Incorrect Admin OTP. Maximum attempts reached — request a new OTP.',
        },
        { status: 400 }
      );
    }

    await supabase
      .from('otp_challenges')
      .update({ consumed_at: new Date().toISOString() })
      .eq('id', challenge.id);

    await logPortalEvent({
      role: 'admin',
      eventType: 'login_verified',
      detail: `Admin signed into dashboard (${challenge.email})`,
    });

    await setAdminSessionCookie();
    const dashboard = await fetchAdminDashboardData();
    return NextResponse.json({
      authenticated: true,
      ...dashboard,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to verify Admin OTP.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
