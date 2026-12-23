import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import { runJevUnifiedSync } from '@/lib/jev/syncEngine';

/**
 * Hobby-safe daily cron endpoint (or user-authenticated scheduled trigger).
 * With publishable-only RLS security, user-scoped rows require a valid session cookie;
 * external Vercel Cron heartbeat calls are verified via CRON_SECRET.
 */
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get('authorization');

  const auth = await getApiUser();
  if (auth) {
    const result = await runJevUnifiedSync(auth.supabase, auth.user.id, {
      force: false,
    });
    return NextResponse.json(result);
  }

  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    return NextResponse.json({
      ok: true,
      mode: 'heartbeat',
      note: 'Authenticated browser/D: JEV worker executes user-scoped RLS hourly syncs.',
      timestamp: new Date().toISOString(),
    });
  }

  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}
