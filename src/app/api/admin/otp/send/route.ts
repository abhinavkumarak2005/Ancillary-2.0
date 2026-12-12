import { NextResponse } from 'next/server';
import { generateSixDigitOtp, hashOtp } from '@/lib/auth';
import { getAdminOtpEmail, sendOtpEmail } from '@/lib/mailer';
import {
  createSupabaseAdmin,
  ensureDatabaseSeeded,
  logPortalEvent,
} from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ADMIN_OTP_EXPIRY_MINUTES = 10;
const ADMIN_RESEND_COOLDOWN_SECONDS = 30;

export async function POST() {
  try {
    const seed = await ensureDatabaseSeeded();
    if (seed.setupRequired) {
      return NextResponse.json({ error: seed.setupError }, { status: 503 });
    }

    const adminEmail = getAdminOtpEmail();
    const supabase = createSupabaseAdmin();

    const { data: recentChallenge } = await supabase
      .from('otp_challenges')
      .select('created_at')
      .eq('role', 'admin')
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
      email: adminEmail,
      code_hash: hashOtp(challengeId, otpCode),
      expires_at: expiresAt,
    });

    if (insertErr) throw insertErr;

    await logPortalEvent({
      role: 'admin',
      eventType: 'otp_requested',
      detail: 'Admin console OTP requested',
    });

    try {
      await sendOtpEmail({
        to: adminEmail,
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
        detail: 'Admin OTP sent via Gmail SMTP',
      });
    } catch (smtpError) {
      const errMsg = smtpError instanceof Error ? smtpError.message : 'SMTP delivery failed.';
      await logPortalEvent({
        role: 'admin',
        eventType: 'otp_failed',
        detail: errMsg,
      });
      return NextResponse.json(
        { error: `Failed to send Admin OTP email: ${errMsg}` },
        { status: 502 }
      );
    }

    // Intentionally do NOT return the admin email address to the client UI.
    return NextResponse.json({
      challengeId,
      expiresAt,
      cooldownSeconds: ADMIN_RESEND_COOLDOWN_SECONDS,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to send Admin OTP.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
