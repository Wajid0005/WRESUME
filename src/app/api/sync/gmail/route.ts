import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import { syncAllGmailConnections } from '@/lib/gmail/syncService';

export async function POST(request: Request) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let reanalyze = false;
  try {
    const body = (await request.json()) as { reanalyze?: boolean };
    reanalyze = Boolean(body?.reanalyze);
  } catch {
    // Empty body is valid for standard sync
  }

  try {
    const report = await syncAllGmailConnections(auth.supabase, auth.user.id, {
      reanalyze,
      maxAutoFitScores: 6,
    });

    if (report.noAccountsConnected) {
      return NextResponse.json(
        { error: 'No Gmail accounts connected yet. Connect one in Settings.' },
        { status: 400 },
      );
    }

    return NextResponse.json(report);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Gmail sync failed.' },
      { status: 500 },
    );
  }
}
