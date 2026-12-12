import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { buildCgpaTemplateWorkbook } from '@/lib/excel-reports';
import { fetchAllStudentProgress } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
    }

    const students = await fetchAllStudentProgress();
    const buffer = await buildCgpaTemplateWorkbook(students);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition':
          'attachment; filename="PTU-Batch-2025-2029-CGPA-Template.xlsx"',
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to generate CGPA template.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
