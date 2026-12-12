import { NextRequest, NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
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

    const body = (await request.json().catch(() => ({}))) as { publish?: boolean };
    const publish = typeof body.publish === 'boolean' ? body.publish : true;
    const settings = await fetchPortalSettings();

    if (publish) {
      if (!settings.seatLimitsConfigured) {
        return NextResponse.json(
          { error: 'Configure department seat limits before publishing results.' },
          { status: 400 }
        );
      }
      if (!settings.lastAllocationAt) {
        return NextResponse.json(
          { error: 'Run the Allocation Engine before publishing results to students.' },
          { status: 400 }
        );
      }

      const students = await fetchAllStudentProgress();
      const allocatedCount = students.filter((s) => s.allocationStatus === 'allocated').length;
      if (allocatedCount === 0) {
        return NextResponse.json(
          {
            error:
              'No students are allocated yet. Ensure student choices and CGPAs are uploaded and run the Allocation Engine first.',
          },
          { status: 400 }
        );
      }
    }

    const nowIso = new Date().toISOString();
    const supabase = createSupabaseAdmin();
    const { error } = await supabase
      .from('portal_settings')
      .update({
        results_published: publish,
        results_published_at: publish ? nowIso : null,
        updated_at: nowIso,
      })
      .eq('id', 1);

    if (error) throw error;

    const updated = await fetchPortalSettings();
    return NextResponse.json({ settings: updated });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to update publish status.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
