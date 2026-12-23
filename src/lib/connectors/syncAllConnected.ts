import type { SupabaseClient } from '@supabase/supabase-js';
import {
  syncGitHubProfile,
  syncHuggingFaceProfile,
  syncKaggleProfile,
  syncLeetCodeProfile,
} from './syncPublic';
import {
  syncConnectedGoogleExtras,
  syncFigmaWorkspace,
  syncNotionWorkspace,
} from './syncWorkspaceApps';

export interface ConnectedAppSyncItem {
  provider: string;
  ok: boolean;
  importedCount: number;
  summary: string;
  error?: string;
}

/**
 * Reads every currently connected non-Gmail app from Postgres and refreshes its facts in parallel.
 */
export async function syncAllConnectedApps(
  supabase: SupabaseClient,
  userId: string,
): Promise<{
  syncedCount: number;
  totalImported: number;
  results: ConnectedAppSyncItem[];
}> {
  const { data: conns, error } = await supabase
    .from('connections')
    .select('provider, account_label, encrypted_tokens, status')
    .eq('user_id', userId)
    .eq('status', 'connected');

  if (error || !conns || conns.length === 0) {
    return { syncedCount: 0, totalImported: 0, results: [] };
  }

  const tasks: Promise<ConnectedAppSyncItem>[] = [];
  let hasGmail = false;
  let syncedNotion = false;
  let syncedFigma = false;

  for (const conn of conns) {
    const provider = conn.provider;
    const tokenObj = (conn.encrypted_tokens ?? {}) as { handle?: string };
    const handle = (tokenObj.handle || conn.account_label || '').trim();

    if (provider === 'gmail') {
      hasGmail = true;
    } else if (provider === 'github' && handle) {
      tasks.push(syncGitHubProfile(supabase, userId, handle));
    } else if (provider === 'leetcode' && handle) {
      tasks.push(syncLeetCodeProfile(supabase, userId, handle));
    } else if (provider === 'kaggle' && handle) {
      tasks.push(syncKaggleProfile(supabase, userId, handle));
    } else if (provider === 'huggingface' && handle) {
      tasks.push(syncHuggingFaceProfile(supabase, userId, handle));
    } else if (provider === 'notion' && !syncedNotion) {
      syncedNotion = true;
      tasks.push(syncNotionWorkspace(supabase, userId));
    } else if (provider === 'figma' && !syncedFigma) {
      syncedFigma = true;
      tasks.push(syncFigmaWorkspace(supabase, userId));
    }
  }

  const [directResults, googleResults] = await Promise.all([
    Promise.all(tasks),
    hasGmail
      ? syncConnectedGoogleExtras(supabase, userId)
      : Promise.resolve([]),
  ]);

  const results = [...directResults, ...googleResults];
  const syncedCount = results.filter((r) => r.ok).length;
  const totalImported = results.reduce(
    (sum, r) => sum + (r.ok ? r.importedCount : 0),
    0,
  );

  return { syncedCount, totalImported, results };
}
