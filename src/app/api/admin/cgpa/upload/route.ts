import { NextRequest, NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { parseCgpaUploadFile } from '@/lib/excel-reports';
import {
  createSupabaseAdmin,
  fetchAllStudentProgress,
  fetchPortalSettings,
} from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
    }

    const settings = await fetchPortalSettings();
    if (!settings.seatLimitsConfigured) {
      return NextResponse.json(
        {
          error:
            'Configure and save seat limits for all 9 departments before uploading CGPA data.',
        },
        { status: 400 }
      );
    }

    const formData = await request.formData();
    const file = formData.get('file');
    const dryRun = String(formData.get('dryRun') || '') === 'true';
    const clearBlanks = String(formData.get('clearBlanks') || '') === 'true';

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: 'Attach an .xlsx or .csv CGPA file.' },
        { status: 400 }
      );
    }

    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith('.xlsx') && !lowerName.endsWith('.csv')) {
      return NextResponse.json(
        { error: 'Unsupported file type. Upload an .xlsx Excel workbook or .csv file.' },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const students = await fetchAllStudentProgress();
    const studentMap = new Map(students.map((s) => [s.regNo, s]));
    const knownRegs = new Set(students.map((s) => s.regNo));

    const parsed = await parseCgpaUploadFile(buffer, file.name, knownRegs);

    if (dryRun) {
      return NextResponse.json({
        preview: true,
        filename: file.name,
        scannedRows: parsed.scannedRows,
        matchedCount: parsed.matchedUpdates.length,
        blankCount: parsed.blankRegNos.length,
        unknownRegNos: parsed.unknownRegNos.slice(0, 20),
        unknownCount: parsed.unknownRegNos.length,
        invalidRows: parsed.invalidRows.slice(0, 20),
        invalidCount: parsed.invalidRows.length,
        sample: parsed.matchedUpdates.slice(0, 8).map((u) => {
          const stu = studentMap.get(u.regNo);
          return {
            regNo: u.regNo,
            name: stu?.name ?? u.regNo,
            deptCode: stu?.deptCode ?? '',
            section: stu?.section ?? '',
            previousCgpa: stu?.cgpaDisplay ?? null,
            newCgpa: u.cgpaDisplay,
          };
        }),
      });
    }

    if (parsed.invalidRows.length > 0) {
      return NextResponse.json(
        {
          error: `Found ${parsed.invalidRows.length} invalid CGPA row(s) (e.g. ${parsed.invalidRows[0].rowLabel}: "${parsed.invalidRows[0].value}"). Fix them and re-upload.`,
          invalidRows: parsed.invalidRows.slice(0, 20),
        },
        { status: 400 }
      );
    }

    if (parsed.matchedUpdates.length === 0 && !(clearBlanks && parsed.blankRegNos.length > 0)) {
      return NextResponse.json(
        { error: 'No valid CGPA entries found to update in the uploaded file.' },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const upsertRows = parsed.matchedUpdates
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
          cgpa: u.cgpa,
          cgpa_display: u.cgpaDisplay,
          cgpa_updated_at: nowIso,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    if (clearBlanks) {
      for (const regNo of parsed.blankRegNos) {
        const stu = studentMap.get(regNo);
        if (!stu) continue;
        upsertRows.push({
          reg_no: stu.regNo,
          sl_no: stu.slNo,
          section_sl_no: stu.sectionSlNo,
          name: stu.name,
          dept_code: stu.deptCode,
          dept_name: stu.deptName,
          section: stu.section,
          batch: stu.batch,
          email: stu.email,
          cgpa: null,
          cgpa_display: null,
          cgpa_updated_at: nowIso,
        });
      }
    }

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
        last_cgpa_upload_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', 1);

    return NextResponse.json({
      uploaded: true,
      updatedCount: upsertRows.length,
      blankSkippedCount: clearBlanks ? 0 : parsed.blankRegNos.length,
      unknownCount: parsed.unknownRegNos.length,
      lastCgpaUploadAt: nowIso,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to process CGPA file.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
