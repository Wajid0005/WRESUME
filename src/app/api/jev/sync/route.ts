import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import { mapDatabaseToVault, type FactRow, type ProfileRow } from '@/lib/facts/mapper';
import {
  countVaultDuplicates,
  evaluateJevResumeQuality,
} from '@/lib/jev/deduplicate';
import { runJevUnifiedSync } from '@/lib/jev/syncEngine';

export async function GET() {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { supabase, user } = auth;
  const [profileRes, factsRes, connsRes] = await Promise.all([
    supabase
      .from('profiles')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle<ProfileRow>(),
    supabase.from('facts').select('*').eq('user_id', user.id),
    supabase
      .from('connections')
      .select('provider, status, last_synced_at')
      .eq('user_id', user.id)
      .eq('status', 'connected'),
  ]);

  const rawFacts = (factsRes.data ?? []) as FactRow[];
  const vault = mapDatabaseToVault(profileRes.data ?? null, rawFacts);
  const readiness = evaluateJevResumeQuality(vault);
  const duplicateCount = countVaultDuplicates(rawFacts);

  const conns = connsRes.data ?? [];
  const lastSyncedAt = conns.reduce<string | null>((latest, c) => {
    if (!c.last_synced_at) return latest;
    if (!latest) return c.last_synced_at;
    return new Date(c.last_synced_at) > new Date(latest)
      ? c.last_synced_at
      : latest;
  }, null);

  return NextResponse.json({
    ok: true,
    connectedCount: conns.length,
    duplicateCount,
    readiness,
    lastSyncedAt,
  });
}

export async function POST(request: Request) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let force = false;
  let reanalyzeGmail = false;
  try {
    const body = (await request.json()) as {
      force?: boolean;
      reanalyzeGmail?: boolean;
    };
    force = Boolean(body?.force);
    reanalyzeGmail = Boolean(body?.reanalyzeGmail);
  } catch {
    // Empty body triggers standard cooldown-aware hourly sync
  }

  try {
    const result = await runJevUnifiedSync(auth.supabase, auth.user.id, {
      force,
      reanalyzeGmail,
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'JEV sync failed.' },
      { status: 500 },
    );
  }
}
