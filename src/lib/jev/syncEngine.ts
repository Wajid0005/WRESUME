import type { SupabaseClient } from '@supabase/supabase-js';
import { syncAllConnectedApps, type ConnectedAppSyncItem } from '@/lib/connectors/syncAllConnected';
import { mapDatabaseToVault, type FactRow, type ProfileRow } from '@/lib/facts/mapper';
import { syncAllGmailConnections, type GmailSyncReport } from '@/lib/gmail/syncService';
import {
  cleanDuplicateDatabaseRecords,
  evaluateJevResumeQuality,
  type JevCleanupSummary,
} from './deduplicate';

const HOURLY_COOLDOWN_MS = 55 * 60 * 1000;

export interface JevUnifiedSyncResult {
  ok: boolean;
  skippedCooldown: boolean;
  syncedAt: string;
  gmail: GmailSyncReport | null;
  apps: {
    syncedCount: number;
    totalImported: number;
    results: ConnectedAppSyncItem[];
  } | null;
  cleanup: JevCleanupSummary | null;
  readiness: {
    score: number;
    passesGate: boolean;
    reasons: string[];
  };
}

/**
 * Orchestrates JEV's unified hourly sync across Gmail, connected apps,
 * Postgres deduplication, and 85% resume quality checks.
 */
export async function runJevUnifiedSync(
  supabase: SupabaseClient,
  userId: string,
  options: { force?: boolean; reanalyzeGmail?: boolean } = {},
): Promise<JevUnifiedSyncResult> {
  const force = Boolean(options.force);

  // Check newest connection sync timestamp unless force-triggered
  if (!force) {
    const { data: recentConns } = await supabase
      .from('connections')
      .select('last_synced_at')
      .eq('user_id', userId)
      .eq('status', 'connected')
      .not('last_synced_at', 'is', null)
      .order('last_synced_at', { ascending: false })
      .limit(1);

    const lastIso = recentConns?.[0]?.last_synced_at as string | undefined;
    if (lastIso) {
      const elapsed = Date.now() - Date.parse(lastIso);
      if (elapsed >= 0 && elapsed < HOURLY_COOLDOWN_MS) {
        const [profileRes, factsRes] = await Promise.all([
          supabase.from('profiles').select('*').eq('user_id', userId).maybeSingle<ProfileRow>(),
          supabase.from('facts').select('*').eq('user_id', userId),
        ]);
        const vault = mapDatabaseToVault(
          profileRes.data ?? null,
          (factsRes.data ?? []) as FactRow[],
        );
        return {
          ok: true,
          skippedCooldown: true,
          syncedAt: lastIso,
          gmail: null,
          apps: null,
          cleanup: null,
          readiness: evaluateJevResumeQuality(vault),
        };
      }
    }
  }

  // 1. Run Gmail sync and connected-apps sync concurrently
  const [gmailReport, appsReport] = await Promise.all([
    syncAllGmailConnections(supabase, userId, {
      reanalyze: Boolean(options.reanalyzeGmail),
      maxAutoFitScores: 4,
    }).catch(() => null),
    syncAllConnectedApps(supabase, userId).catch(() => null),
  ]);

  // 2. Immediately merge/clean any duplicate facts, jobs, or projects across DB
  const cleanup = await cleanDuplicateDatabaseRecords(supabase, userId);

  // 3. Re-read deduplicated vault and run JEV 85% readiness check
  const [profileRes, factsRes] = await Promise.all([
    supabase
      .from('profiles')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle<ProfileRow>(),
    supabase
      .from('facts')
      .select('*')
      .eq('user_id', userId)
      .order('sort_order', { ascending: true }),
  ]);

  const vault = mapDatabaseToVault(
    profileRes.data ?? null,
    (factsRes.data ?? []) as FactRow[],
  );
  const readiness = evaluateJevResumeQuality(vault);

  const nowIso = new Date().toISOString();
  await supabase
    .from('settings')
    .update({ updated_at: nowIso })
    .eq('user_id', userId);

  return {
    ok: true,
    skippedCooldown: false,
    syncedAt: nowIso,
    gmail: gmailReport,
    apps: appsReport,
    cleanup,
    readiness,
  };
}
