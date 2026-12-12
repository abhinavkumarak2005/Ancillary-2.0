import { NextRequest, NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { DEPARTMENTS } from '@/lib/departments';
import {
  createSupabaseAdmin,
  fetchDepartments,
  fetchPortalSettings,
} from '@/lib/supabase/server';
import type { DeptCode } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      seatLimits?: Partial<Record<DeptCode, number | string>>;
    };

    const seatLimits = body.seatLimits || {};
    const updates: { code: DeptCode; seat_limit: number; updated_at: string }[] = [];
    const nowIso = new Date().toISOString();
    let totalSeats = 0;

    for (const dept of DEPARTMENTS) {
      const rawVal = seatLimits[dept.code];
      if (rawVal === undefined || rawVal === null || String(rawVal).trim() === '') {
        return NextResponse.json(
          { error: `Enter a seat limit for ${dept.code} (${dept.name}).` },
          { status: 400 }
        );
      }
      const parsed = Number(rawVal);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 1000) {
        return NextResponse.json(
          { error: `Seat limit for ${dept.code} must be a whole number between 0 and 1000.` },
          { status: 400 }
        );
      }
      totalSeats += parsed;
      updates.push({
        code: dept.code,
        seat_limit: parsed,
        updated_at: nowIso,
      });
    }

    if (totalSeats <= 0) {
      return NextResponse.json(
        { error: 'Total seat capacity across departments must be greater than zero.' },
        { status: 400 }
      );
    }

    const supabase = createSupabaseAdmin();
    for (const item of updates) {
      const { error } = await supabase
        .from('departments')
        .update({ seat_limit: item.seat_limit, updated_at: item.updated_at })
        .eq('code', item.code);
      if (error) throw error;
    }

    const { error: settingsErr } = await supabase
      .from('portal_settings')
      .update({
        seat_limits_configured: true,
        updated_at: nowIso,
      })
      .eq('id', 1);

    if (settingsErr) throw settingsErr;

    const [departments, settings] = await Promise.all([
      fetchDepartments(),
      fetchPortalSettings(),
    ]);

    return NextResponse.json({ departments, settings });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to save seat limits.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
