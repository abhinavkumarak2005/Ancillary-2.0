import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { buildAllocationReportWorkbook } from '@/lib/excel-reports';
import { fetchAllStudentProgress, fetchDepartments } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
    }

    const [students, departments] = await Promise.all([
      fetchAllStudentProgress(),
      fetchDepartments(),
    ]);

    const buffer = await buildAllocationReportWorkbook(students, departments);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition':
          'attachment; filename="PTU-Ancillary-Allocation-Report.xlsx"',
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to build allocation Excel.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
