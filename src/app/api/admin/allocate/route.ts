import { NextResponse } from 'next/server';
import { runCgpaPriorityAllocation } from '@/lib/allocation';
import { isAdminAuthenticated } from '@/lib/auth';
import {
  createSupabaseAdmin,
  fetchAdminDashboardData,
  fetchAllStudentProgress,
  fetchDepartments,
  fetchPortalSettings,
} from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
    }

    const [settings, departments, students] = await Promise.all([
      fetchPortalSettings(),
      fetchDepartments(),
      fetchAllStudentProgress(),
    ]);

    if (!settings.seatLimitsConfigured) {
      return NextResponse.json(
        {
          error:
            'Configure and save department seat limits before running the CGPA allocation engine.',
        },
        { status: 400 }
      );
    }

    const cgpaCount = students.filter((s) => s.cgpa !== null).length;
    if (cgpaCount === 0) {
      return NextResponse.json(
        {
          error:
            'No student CGPAs have been uploaded yet. Download the CGPA template, fill CGPAs, and upload it first.',
        },
        { status: 400 }
      );
    }

    const result = runCgpaPriorityAllocation(students, departments);
    const studentMap = new Map(students.map((s) => [s.regNo, s]));
    const nowIso = new Date().toISOString();

    const upsertRows = result.updates
      .map((u) => {
        const stu = studentMap.get(u.regNo);
        if (!stu) return null;
        return {
          reg_no: stu.regNo,
          sl_no: stu.slNo,
          section_sl_no: stu.sectionSlNo,
          name: stu.name,
          dept_code: stu.deptCode,
          dept_name: stu.deptName,
          section: stu.section,
          batch: stu.batch,
          email: stu.email,
          allocated_dept_code: u.allocatedDeptCode,
          allocated_preference_rank: u.allocatedPreferenceRank,
          allocation_status: u.allocationStatus,
          allocated_at: nowIso,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    const supabase = createSupabaseAdmin();
    const chunkSize = 350;
    for (let i = 0; i < upsertRows.length; i += chunkSize) {
      const chunk = upsertRows.slice(i, i + chunkSize);
      const { error } = await supabase
        .from('students')
        .upsert(chunk, { onConflict: 'reg_no' });
      if (error) throw error;
    }

    await supabase
      .from('portal_settings')
      .update({
        last_allocation_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', 1);

    const dashboard = await fetchAdminDashboardData();
    return NextResponse.json({
      allocated: true,
      result: {
        departmentSummary: result.departmentSummary,
        totals: result.totals,
      },
      dashboard,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Allocation failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
