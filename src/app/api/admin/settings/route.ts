import { NextRequest, NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { createSupabaseAdmin, fetchPortalSettings } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      acceptingResponses?: boolean;
      allowEdits?: boolean;
    };

    const current = await fetchPortalSettings();
    const acceptingResponses =
      typeof body.acceptingResponses === 'boolean'
        ? body.acceptingResponses
        : current.acceptingResponses;
    const allowEdits =
      typeof body.allowEdits === 'boolean' ? body.allowEdits : current.allowEdits;

    const supabase = createSupabaseAdmin();
    const { error } = await supabase
      .from('portal_settings')
      .update({
        accepting_responses: acceptingResponses,
        allow_edits: allowEdits,
        updated_at: new Date().toISOString(),
      })
      .eq('id', 1);

    if (error) throw error;

    const updated = await fetchPortalSettings();
    return NextResponse.json({ settings: updated });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to update portal settings.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
