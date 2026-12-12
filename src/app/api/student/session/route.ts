import { NextResponse } from 'next/server';
import { clearStudentSessionCookie, getAuthenticatedStudentRegNo } from '@/lib/auth';
import { getEligibleDepartments } from '@/lib/departments';
import {
  ensureDatabaseSeeded,
  fetchPortalSettings,
  fetchSingleStudentProgress,
  redactUnpublishedAllocation,
} from '@/lib/supabase/server';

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
        settings: {
          acceptingResponses: true,
          allowEdits: true,
          seatLimitsConfigured: false,
          resultsPublished: false,
          resultsPublishedAt: null,
          lastAllocationAt: null,
          lastCgpaUploadAt: null,
        },
      });
    }

    const settings = await fetchPortalSettings();
    const regNo = await getAuthenticatedStudentRegNo();

    if (!regNo) {
      return NextResponse.json({
        authenticated: false,
        setupRequired: false,
        settings,
      });
    }

    const student = await fetchSingleStudentProgress(regNo);
    if (!student) {
      await clearStudentSessionCookie();
      return NextResponse.json({
        authenticated: false,
        setupRequired: false,
        settings,
      });
    }

    return NextResponse.json({
      authenticated: true,
      setupRequired: false,
      student: redactUnpublishedAllocation(student, settings),
      eligibleDepartments: getEligibleDepartments(student.deptCode),
      settings,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to load student session.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
