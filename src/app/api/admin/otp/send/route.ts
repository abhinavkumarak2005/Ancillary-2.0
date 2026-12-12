import { NextRequest, NextResponse } from 'next/server';
import { generateSixDigitOtp, hashOtp } from '@/lib/auth';
import { isAllowedAdminEmail, normalizeAdminEmailInput, sendOtpEmail } from '@/lib/mailer';
import {
  createSupabaseAdmin,
  ensureDatabaseSeeded,
  logPortalEvent,
} from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ADMIN_OTP_EXPIRY_MINUTES = 10;
const ADMIN_RESEND_COOLDOWN_SECONDS = 30;

export async function POST(request: NextRequest) {
  try {
    const seed = await ensureDatabaseSeeded();
    if (seed.setupRequired) {
      return NextResponse.json({ error: seed.setupError }, { status: 503 });
    }

    const body = (await request.json().catch(() => ({}))) as { email?: string };
    const normalizedEmail = normalizeAdminEmailInput(String(body.email || ''));
    if (!normalizedEmail) {
      return NextResponse.json(
        { error: 'Enter a valid administrator @ptuniv.edu.in email address.' },
        { status: 400 }
      );
    }

    if (!isAllowedAdminEmail(normalizedEmail)) {
      await logPortalEvent({
        role: 'admin',
        eventType: 'login_rejected',
        detail: `Unauthorized admin OTP email attempt: ${normalizedEmail}`,
      });
      return NextResponse.json(
        { error: 'This email address is not authorized for Admin console access.' },
        { status: 403 }
      );
    }

    const supabase = createSupabaseAdmin();

    const { data: recentChallenge } = await supabase
      .from('otp_challenges')
      .select('created_at')
      .eq('role', 'admin')
      .eq('email', normalizedEmail)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (recentChallenge?.created_at) {
      const elapsedSec = Math.floor(
        (Date.now() - new Date(recentChallenge.created_at).getTime()) / 1000
      );
      if (elapsedSec < ADMIN_RESEND_COOLDOWN_SECONDS) {
        const wait = ADMIN_RESEND_COOLDOWN_SECONDS - elapsedSec;
        return NextResponse.json(
          {
            error: `Please wait ${wait} seconds before requesting another Admin OTP.`,
            cooldownRemaining: wait,
          },
          { status: 429 }
        );
      }
    }

    const otpCode = generateSixDigitOtp();
    const challengeId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + ADMIN_OTP_EXPIRY_MINUTES * 60 * 1000).toISOString();

    const { error: insertErr } = await supabase.from('otp_challenges').insert({
      id: challengeId,
      role: 'admin',
      reg_no: null,
      email: normalizedEmail,
      code_hash: hashOtp(challengeId, otpCode),
      expires_at: expiresAt,
    });

    if (insertErr) throw insertErr;

    await logPortalEvent({
      role: 'admin',
      eventType: 'otp_requested',
      detail: `Admin console OTP requested for ${normalizedEmail}`,
    });

    try {
      await sendOtpEmail({
        to: normalizedEmail,
        portalTitle: 'Admin Console Verification',
        recipientName: 'Portal Administrator',
        accountId: 'ADMIN-CONSOLE',
        department: 'PTU Academic Administration',
        otpCode,
        expiryMinutes: ADMIN_OTP_EXPIRY_MINUTES,
      });

      await logPortalEvent({
        role: 'admin',
        eventType: 'otp_sent',
        detail: `Admin OTP delivered via Gmail SMTP to ${normalizedEmail}`,
      });
    } catch (smtpError) {
      const errMsg = smtpError instanceof Error ? smtpError.message : 'SMTP delivery failed.';
      await logPortalEvent({
        role: 'admin',
        eventType: 'otp_failed',
        detail: `${normalizedEmail}: ${errMsg}`,
      });
      return NextResponse.json(
        { error: `Failed to send Admin OTP email: ${errMsg}` },
        { status: 502 }
      );
    }

    return NextResponse.json({
      challengeId,
      email: normalizedEmail,
      expiresAt,
      cooldownSeconds: ADMIN_RESEND_COOLDOWN_SECONDS,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to send Admin OTP.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
