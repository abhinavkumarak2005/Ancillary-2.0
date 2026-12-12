import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { ensureDatabaseSeeded, fetchAdminDashboardData } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const seed = await ensureDatabaseSeeded();
    if (seed.setupRequired) {
      return NextResponse.json({
        authenticated: false,
        setupRequired: true,
        setupError: seed.setupError,
        schemaSql: seed.schemaSql,
      });
    }

    const authed = await isAdminAuthenticated();
    if (!authed) {
      return NextResponse.json({
        authenticated: false,
        setupRequired: false,
      });
    }

    const dashboard = await fetchAdminDashboardData();
    return NextResponse.json({
      authenticated: true,
      ...dashboard,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to load admin session.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
