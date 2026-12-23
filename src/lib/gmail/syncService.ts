import type { SupabaseClient } from '@supabase/supabase-js';
import { runEmailAnalysisAgent, runFitAgent } from '@/lib/ai/agents';
import {
  extractEmailAddress,
  fetchRecentJobEmails,
  isNoReplyEmail,
  refreshGmailTokenIfNeeded,
  type GmailMessageSummary,
  type GoogleTokens,
} from '@/lib/gmail/client';
import {
  normalizeCompanyKey,
  normalizeEntityKey,
} from '@/lib/jev/deduplicate';
import {
  decryptJson,
  encryptJson,
  type EncryptedPayload,
} from '@/lib/security/crypto';

function detectFolder(labelIds: string[]): string {
  if (labelIds.includes('SENT')) return 'SENT';
  if (labelIds.includes('CATEGORY_PROMOTIONS')) return 'PROMOTIONS';
  if (labelIds.includes('CATEGORY_UPDATES')) return 'UPDATES';
  return 'INBOX';
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

export interface ScanLogEntry {
  account: string;
  folder: string;
  subject: string;
  from: string;
  decision: string;
}

export interface AccountScanSummary {
  account: string;
  fetched: number;
  alreadyTracked: number;
  newlyAnalyzed: number;
  imported: number;
  folders: Record<string, number>;
}

export interface GmailSyncReport {
  accountsSynced: number;
  totalScanned: number;
  totalImported: number;
  providerUsed: string | null;
  accountSummaries: AccountScanSummary[];
  scanLog: ScanLogEntry[];
  errors: { account: string; error: string }[];
  noAccountsConnected?: boolean;
}

/**
 * Shared Gmail scan + AI + JEV segregation service used by `/api/sync/gmail` and hourly JEV autopilot.
 */
export async function syncAllGmailConnections(
  supabase: SupabaseClient,
  userId: string,
  options: { reanalyze?: boolean; maxAutoFitScores?: number } = {},
): Promise<GmailSyncReport> {
  const reanalyze = Boolean(options.reanalyze);
  const maxAutoFit = options.maxAutoFitScores ?? 6;

  const { data: connections, error: connErr } = await supabase
    .from('connections')
    .select('*')
    .eq('user_id', userId)
    .eq('provider', 'gmail')
    .eq('status', 'connected');

  if (connErr) {
    throw new Error(connErr.message);
  }

  if (!connections || connections.length === 0) {
    return {
      accountsSynced: 0,
      totalScanned: 0,
      totalImported: 0,
      providerUsed: null,
      accountSummaries: [],
      scanLog: [],
      errors: [],
      noAccountsConnected: true,
    };
  }

  const [existingEventsRes, existingJobsRes, factsCountRes] = await Promise.all([
    supabase
      .from('job_events')
      .select('external_message_id')
      .eq('user_id', userId)
      .not('external_message_id', 'is', null),
    supabase
      .from('jobs')
      .select('id, title, company, status, fit_score')
      .eq('user_id', userId),
    supabase
      .from('facts')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('verified', true),
  ]);

  const canAutoScore = (factsCountRes.count ?? 0) > 0;
  let autoScoredCount = 0;

  const seenMsgIds = new Set(
    (existingEventsRes.data ?? [])
      .map((r) => r.external_message_id as string | null)
      .filter(Boolean),
  );
  const existingJobs = existingJobsRes.data ?? [];

  let totalScanned = 0;
  let totalImported = 0;
  let providerUsed: string | null = null;
  const accountErrors: { account: string; error: string }[] = [];
  const accountSummaries: AccountScanSummary[] = [];
  const scanLog: ScanLogEntry[] = [];

  for (const conn of connections) {
    const accountLabel = conn.account_label || 'gmail';
    try {
      const payload = conn.encrypted_tokens as EncryptedPayload;
      const decrypted = decryptJson<GoogleTokens>(payload);
      const { tokens, refreshed } = await refreshGmailTokenIfNeeded(decrypted);

      if (refreshed) {
        await supabase
          .from('connections')
          .update({ encrypted_tokens: encryptJson(tokens) })
          .eq('id', conn.id)
          .eq('user_id', userId);
      }

      const rawMessages = await fetchRecentJobEmails(tokens.access_token, 160);
      const folders: Record<string, number> = {
        INBOX: 0,
        SENT: 0,
        UPDATES: 0,
        PROMOTIONS: 0,
      };
      for (const m of rawMessages) {
        const f = detectFolder(m.labelIds);
        folders[f] = (folders[f] ?? 0) + 1;
      }

      const targetMessages = reanalyze
        ? rawMessages
        : rawMessages.filter((m) => !seenMsgIds.has(m.id));
      const alreadyTracked = rawMessages.length - targetMessages.length;
      totalScanned += targetMessages.length;
      let accountImported = 0;

      const batches: GmailMessageSummary[][] = chunkArray(targetMessages, 15);
      for (const batch of batches) {
        const analysis = await runEmailAnalysisAgent(supabase, userId, batch);
        if (analysis.providerUsed) providerUsed = analysis.providerUsed;

        const msgById = new Map(batch.map((m) => [m.id, m]));

        for (const item of analysis.items) {
          const original = msgById.get(item.messageId);
          if (!original) continue;
          const wasAlreadySeen = seenMsgIds.has(item.messageId);
          seenMsgIds.add(item.messageId);
          const folder = detectFolder(original.labelIds);

          if (!item.isJobRelated) {
            scanLog.push({
              account: accountLabel,
              folder,
              subject: original.subject || '(no subject)',
              from: original.from,
              decision: 'Skipped (not job-related)',
            });
            continue;
          }

          const normCompany = normalizeCompanyKey(item.company || '');
          const normRole = normalizeEntityKey(item.roleTitle || '');
          const matchedJob = existingJobs.find(
            (j) =>
              normalizeCompanyKey(j.company || '') === normCompany &&
              normalizeEntityKey(j.title || '') === normRole,
          );

          let jobId = matchedJob?.id;
          const parsedDate = original.date
            ? new Date(original.date)
            : new Date();
          const occurredIso = Number.isNaN(parsedDate.getTime())
            ? new Date().toISOString()
            : parsedDate.toISOString();

          const cleanContact = extractEmailAddress(item.contactEmail);
          const safeContactEmail =
            cleanContact && !isNoReplyEmail(cleanContact) ? cleanContact : '';

          if (jobId) {
            await supabase
              .from('jobs')
              .update({
                status: item.status,
                last_contact_at: occurredIso,
                ...(item.status === 'suggested' ? { applied_at: null } : {}),
                ...(safeContactEmail
                  ? { contact_email: safeContactEmail }
                  : {}),
              })
              .eq('id', jobId)
              .eq('user_id', userId);
          } else {
            const isAppliedStatus =
              item.status === 'waiting' ||
              item.status === 'interview' ||
              item.status === 'offer' ||
              item.status === 'rejected';

            const { data: insertedJob, error: jobErr } = await supabase
              .from('jobs')
              .insert({
                user_id: userId,
                title: item.roleTitle || original.subject || 'Job Opportunity',
                company: item.company || 'Unknown Company',
                source: `gmail:${accountLabel}`,
                source_account: accountLabel,
                contact_email: safeContactEmail,
                description: item.summary,
                status: item.status,
                applied_at: isAppliedStatus ? occurredIso : null,
                last_contact_at: occurredIso,
              })
              .select('id, title, company, status, fit_score')
              .single();

            if (!jobErr && insertedJob) {
              jobId = insertedJob.id;
              existingJobs.push(insertedJob);
              totalImported += 1;
              accountImported += 1;
            }
          }

          if (jobId && canAutoScore && autoScoredCount < maxAutoFit) {
            const tracked = existingJobs.find((j) => j.id === jobId);
            if (tracked && tracked.fit_score == null) {
              try {
                const fit = await runFitAgent(supabase, userId, { jobId });
                tracked.fit_score = fit.score;
                autoScoredCount += 1;
              } catch {
                // Keep Gmail sync non-blocking if fit scorer hits rate limit
              }
            }
          }

          scanLog.push({
            account: accountLabel,
            folder,
            subject: original.subject || '(no subject)',
            from: original.from,
            decision: `Imported → ${item.status}`,
          });

          if (jobId && !wasAlreadySeen) {
            await supabase.from('job_events').insert({
              user_id: userId,
              job_id: jobId,
              event_type: item.eventType,
              external_message_id: original.id,
              occurred_at: occurredIso,
              detail: {
                account: accountLabel,
                folder,
                subject: original.subject,
                from: original.from,
                summary: item.summary,
              },
            });
          }
        }
      }

      accountSummaries.push({
        account: accountLabel,
        fetched: rawMessages.length,
        alreadyTracked,
        newlyAnalyzed: targetMessages.length,
        imported: accountImported,
        folders,
      });

      await supabase
        .from('connections')
        .update({ last_synced_at: new Date().toISOString(), status: 'connected' })
        .eq('id', conn.id)
        .eq('user_id', userId);
    } catch (err) {
      accountErrors.push({
        account: accountLabel,
        error: err instanceof Error ? err.message : 'Sync error',
      });
    }
  }

  return {
    accountsSynced: connections.length - accountErrors.length,
    totalScanned,
    totalImported,
    providerUsed,
    accountSummaries,
    scanLog,
    errors: accountErrors,
  };
}
