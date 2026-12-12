import { NextResponse } from 'next/server';
import { fetchPublicOverview } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const data = await fetchPublicOverview();
    return NextResponse.json(data);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to load portal overview.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
