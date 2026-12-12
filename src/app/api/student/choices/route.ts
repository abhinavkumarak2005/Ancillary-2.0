import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedStudentRegNo } from '@/lib/auth';
import { validateStudentPreferences } from '@/lib/departments';
import {
  createSupabaseAdmin,
  fetchPortalSettings,
  fetchSingleStudentProgress,
  logPortalEvent,
  redactUnpublishedAllocation,
} from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const regNo = await getAuthenticatedStudentRegNo();
    if (!regNo) {
      return NextResponse.json(
        { error: 'Please sign in with your email OTP first.' },
        { status: 401 }
      );
    }

    const [student, settings] = await Promise.all([
      fetchSingleStudentProgress(regNo),
      fetchPortalSettings(),
    ]);

    if (!student) {
      return NextResponse.json({ error: 'Student record not found.' }, { status: 404 });
    }

    if (!settings.acceptingResponses) {
      return NextResponse.json(
        {
          error:
            'Accepting responses is currently paused by the Admin. New submissions and edits are disabled.',
        },
        { status: 403 }
      );
    }

    const isEdit = Boolean(student.submittedAt);
    if (isEdit && !settings.allowEdits) {
      return NextResponse.json(
        {
          error: 'Editing submitted choices has been paused by the Admin.',
        },
        { status: 403 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as { preferences?: unknown };
    const validation = validateStudentPreferences(student.deptCode, body.preferences);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const supabase = createSupabaseAdmin();
    const nowIso = new Date().toISOString();

    if (isEdit) {
      const { error: updateErr } = await supabase
        .from('student_choices')
        .update({
          preferences: validation.normalized,
          updated_at: nowIso,
          edit_count: student.editCount + 1,
        })
        .eq('reg_no', regNo);
      if (updateErr) throw updateErr;

      await logPortalEvent({
        role: 'student',
        regNo,
        eventType: 'choices_updated',
        detail: `Updated priority order (edit #${student.editCount + 1}): ${validation.normalized.join(' > ')}`,
      });
    } else {
      const { error: insertErr } = await supabase.from('student_choices').insert({
        reg_no: regNo,
        preferences: validation.normalized,
        submitted_at: nowIso,
        updated_at: nowIso,
        edit_count: 0,
      });
      if (insertErr) throw insertErr;

      await logPortalEvent({
        role: 'student',
        regNo,
        eventType: 'choices_submitted',
        detail: `Submitted priority order: ${validation.normalized.join(' > ')}`,
      });
    }

    const updatedStudent = await fetchSingleStudentProgress(regNo);
    return NextResponse.json({
      saved: true,
      isEdit,
      student: updatedStudent ? redactUnpublishedAllocation(updatedStudent, settings) : null,
      settings,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to save choices.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
