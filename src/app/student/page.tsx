import { StudentPortal } from '@/components/StudentPortal';
import { getAuthenticatedStudentRegNo } from '@/lib/auth';
import { getEligibleDepartments } from '@/lib/departments';
import {
  ensureDatabaseSeeded,
  fetchPortalSettings,
  fetchSingleStudentProgress,
  formatSupabaseError,
  readSchemaSql,
  redactUnpublishedAllocation,
} from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function StudentPage() {
  let initialState;

  try {
    const seed = await ensureDatabaseSeeded();
    if (seed.setupRequired) {
      initialState = {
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
      };
    } else {
      const settings = await fetchPortalSettings();
      const regNo = await getAuthenticatedStudentRegNo();
      const student = regNo ? await fetchSingleStudentProgress(regNo) : null;

      initialState = {
        authenticated: Boolean(student),
        setupRequired: false,
        settings,
        student: student ? redactUnpublishedAllocation(student, settings) : undefined,
        eligibleDepartments: student ? getEligibleDepartments(student.deptCode) : undefined,
      };
    }
  } catch (error) {
    initialState = {
      authenticated: false,
      setupRequired: true,
      setupError: formatSupabaseError(error),
      schemaSql: await readSchemaSql(),
      settings: {
        acceptingResponses: true,
        allowEdits: true,
        seatLimitsConfigured: false,
        resultsPublished: false,
        resultsPublishedAt: null,
        lastAllocationAt: null,
        lastCgpaUploadAt: null,
      },
    };
  }

  return <StudentPortal initialState={initialState} />;
}
