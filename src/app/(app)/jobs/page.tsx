'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { AppShell, WBadge } from '@/components/AppShell';

const STALE_SYNC_MS = 30 * 60 * 1000;

interface FitSummary {
  verdict?: string;
  headline?: string;
  matchedFacts?: { factId: string; reason: string }[];
  gaps?: string[];
  providerUsed?: string;
}

interface JobRow {
  id: string;
  title: string;
  company: string;
  source: string;
  source_account: string;
  contact_email: string;
  description: string;
  status:
    | 'suggested'
    | 'saved'
    | 'waiting'
    | 'interview'
    | 'offer'
    | 'rejected'
    | 'archived';
  fit_score: number | null;
  fit_summary: FitSummary | null;
  applied_at?: string | null;
  last_contact_at?: string | null;
  job_url?: string;
  gmail_url?: string | null;
  created_at: string;
}

function getWaitingDays(job: JobRow): number {
  const refIso = job.applied_at || job.last_contact_at || job.created_at;
  const ms = Date.parse(refIso);
  if (Number.isNaN(ms)) return 0;
  return Math.max(0, Math.floor((Date.now() - ms) / (1000 * 60 * 60 * 24)));
}

interface EmailRow {
  id: string;
  job_id: string | null;
  recipient: string;
  subject: string;
  body: string;
  status: string;
}

interface GmailConnection {
  id: string;
  account_label: string;
  status: string;
  last_synced_at: string | null;
}

interface ScanReport {
  accountSummaries: {
    account: string;
    fetched: number;
    alreadyTracked: number;
    newlyAnalyzed: number;
    imported: number;
    folders: Record<string, number>;
  }[];
  scanLog: {
    account: string;
    folder: string;
    subject: string;
    from: string;
    decision: string;
  }[];
}

const STATUS_BADGE: Record<string, { label: string; classes: string }> = {
  suggested: { label: 'Suggested', classes: 'bg-[#264A73]/10 text-[#264A73]' },
  saved: { label: 'Saved', classes: 'bg-[#F7F5F0] text-[#5F5E5A]' },
  waiting: { label: 'Waiting', classes: 'bg-[#8A5A12]/12 text-[#8A5A12]' },
  interview: { label: 'Interview', classes: 'bg-[#264A73]/15 text-[#264A73]' },
  offer: { label: 'Offer', classes: 'bg-[#3D6B45]/12 text-[#3D6B45]' },
  rejected: { label: 'Rejected', classes: 'bg-[#B7341F]/10 text-[#B7341F]' },
};

export default function JobsPage() {
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [emails, setEmails] = useState<EmailRow[]>([]);
  const [gmailConnections, setGmailConnections] = useState<GmailConnection[]>(
    [],
  );
  const [isLoaded, setIsLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<
    'all' | 'suggested' | 'saved' | 'waiting' | 'interview'
  >('all');
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [company, setCompany] = useState('');
  const [description, setDescription] = useState('');
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [scanReport, setScanReport] = useState<ScanReport | null>(null);
  const [showScanReport, setShowScanReport] = useState(false);
  const [recipientDraft, setRecipientDraft] = useState<Record<string, string>>(
    {},
  );
  const [sendAccountDraft, setSendAccountDraft] = useState<
    Record<string, string>
  >({});
  const [draftHints, setDraftHints] = useState<
    Record<string, { hrSearchHint?: string | null; blockedNoReply?: boolean }>
  >({});
  const autoSyncedRef = useRef(false);
  const autoScoredRef = useRef(false);

  const loadJobs = useCallback(async () => {
    const res = await fetch('/api/jobs');
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? 'Failed to load jobs');
    return {
      jobs: (json.jobs ?? []) as JobRow[],
      emails: (json.emails ?? []) as EmailRow[],
      gmailConnections: (json.gmailConnections ?? []) as GmailConnection[],
    };
  }, []);

  useEffect(() => {
    let active = true;
    loadJobs()
      .then((res) => {
        if (!active) return;
        const rawStatus = new URLSearchParams(window.location.search).get('status');
        if (
          rawStatus === 'suggested' ||
          rawStatus === 'saved' ||
          rawStatus === 'waiting' ||
          rawStatus === 'interview'
        ) {
          setFilter(rawStatus);
        }
        setJobs(res.jobs);
        setEmails(res.emails);
        setGmailConnections(res.gmailConnections);
        setError(null);

        if (!autoScoredRef.current) {
          const unscored = [...res.jobs]
            .filter((j) => j.fit_score === null)
            .sort((a, b) => {
              if (a.status === 'suggested' && b.status !== 'suggested') return -1;
              if (a.status !== 'suggested' && b.status === 'suggested') return 1;
              return 0;
            })
            .slice(0, 2);
          if (unscored.length > 0) {
            autoScoredRef.current = true;
            void (async () => {
              let updatedAny = false;
              for (const item of unscored) {
                try {
                  const fitRes = await fetch('/api/fit', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ jobId: item.id }),
                  });
                  if (!fitRes.ok) break;
                  updatedAny = true;
                } catch {
                  break;
                }
              }
              if (active && updatedAny) {
                try {
                  const fresh = await loadJobs();
                  if (active) {
                    setJobs(fresh.jobs);
                    setEmails(fresh.emails);
                    setGmailConnections(fresh.gmailConnections);
                  }
                } catch {
                  // Ignore background refresh errors
                }
              }
            })();
          }
        }

        if (!autoSyncedRef.current && res.gmailConnections.length > 0) {
          const latestSync = res.gmailConnections.reduce<number>((max, c) => {
            const ms = c.last_synced_at ? Date.parse(c.last_synced_at) : 0;
            return ms > max ? ms : max;
          }, 0);
          if (!latestSync || Date.now() - latestSync > STALE_SYNC_MS) {
            autoSyncedRef.current = true;
            fetch('/api/sync/gmail', { method: 'POST' })
              .then((r) => (r.ok ? loadJobs() : null))
              .then((fresh) => {
                if (active && fresh) {
                  setJobs(fresh.jobs);
                  setEmails(fresh.emails);
                  setGmailConnections(fresh.gmailConnections);
                }
              })
              .catch(() => {});
          }
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load jobs.');
        }
      })
      .finally(() => {
        if (active) setIsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [loadJobs]);

  const refreshAll = async () => {
    const fresh = await loadJobs();
    setJobs(fresh.jobs);
    setEmails(fresh.emails);
    setGmailConnections(fresh.gmailConnections);
  };

  const handleSyncGmails = async (reanalyze = false) => {
    setIsSyncing(true);
    setActionMsg(null);
    try {
      const res = await fetch('/api/sync/gmail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reanalyze }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Gmail sync failed.');
      await refreshAll();
      setScanReport({
        accountSummaries: json.accountSummaries ?? [],
        scanLog: json.scanLog ?? [],
      });
      setShowScanReport(true);
      const errNote =
        json.errors && json.errors.length > 0
          ? ` (${json.errors.length} account error: ${json.errors[0].error})`
          : '';
      setActionMsg(
        `${reanalyze ? 'Re-analyzed' : 'Synced'} ${json.accountsSynced} Gmail(s): analyzed ${json.totalScanned} emails, imported ${json.totalImported} new jobs${json.providerUsed ? ` via ${json.providerUsed}` : ''}.${errNote}`,
      );
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Gmail sync failed.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleAddJob = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const res = await fetch('/api/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: title.trim(),
        company: company.trim(),
        description: description.trim(),
      }),
    });
    if (res.ok) {
      setTitle('');
      setCompany('');
      setDescription('');
      setShowForm(false);
      await refreshAll();
    }
  };

  const handleFitCheck = async (jobId: string) => {
    setBusyJobId(jobId);
    setActionMsg(null);
    try {
      const res = await fetch('/api/fit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Fit check failed.');
      await refreshAll();
      setActionMsg(
        `Fit scored (${json.score}% — ${json.verdict}) via ${json.providerUsed}.`,
      );
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Fit check failed.');
    } finally {
      setBusyJobId(null);
    }
  };

  const handleDraftEmail = async (job: JobRow) => {
    setBusyJobId(job.id);
    setActionMsg(null);
    try {
      const res = await fetch('/api/emails/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId: job.id,
          recipient: job.contact_email,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Email draft failed.');
      await refreshAll();
      setDraftHints((prev) => ({
        ...prev,
        [job.id]: {
          hrSearchHint: json.hrSearchHint ?? null,
          blockedNoReply: Boolean(json.blockedNoReply),
        },
      }));
      setActionMsg(
        json.email?.recipient
          ? `Follow-up draft ready for ${json.email.recipient} via ${json.providerUsed}.`
          : `Follow-up draft created via ${json.providerUsed}. Enter an HR email (noreply blocked) before sending.`,
      );
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Email draft failed.');
    } finally {
      setBusyJobId(null);
    }
  };

  const handleSendDraft = async (job: JobRow, draft: EmailRow) => {
    const connId =
      sendAccountDraft[draft.id] ||
      gmailConnections.find((c) => c.account_label === job.source_account)
        ?.id ||
      gmailConnections[0]?.id;
    const recipient =
      (recipientDraft[draft.id] ?? draft.recipient) || job.contact_email;

    if (!connId) {
      setActionMsg('Connect a Gmail account in Settings first.');
      return;
    }
    if (!recipient.trim()) {
      setActionMsg('Enter a recipient email address before sending.');
      return;
    }

    setBusyJobId(job.id);
    setActionMsg(null);
    try {
      const res = await fetch('/api/emails/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          emailId: draft.id,
          connectionId: connId,
          recipient: recipient.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Failed to send email.');
      await refreshAll();
      setActionMsg(`Follow-up sent to ${recipient.trim()}!`);
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Failed to send.');
    } finally {
      setBusyJobId(null);
    }
  };

  const handleStatusChange = async (
    jobId: string,
    status: JobRow['status'],
  ) => {
    setBusyJobId(jobId);
    setActionMsg(null);
    try {
      const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Failed to update job.');
      await refreshAll();
    } catch (err) {
      setActionMsg(
        err instanceof Error ? err.message : 'Unable to update job.',
      );
    } finally {
      setBusyJobId(null);
    }
  };

  const handleDeleteJob = async (jobId: string) => {
    setBusyJobId(jobId);
    try {
      const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, {
        method: 'DELETE',
      });
      if (res.ok) await refreshAll();
    } finally {
      setBusyJobId(null);
    }
  };

  const suggestedQualified = jobs.filter(
    (j) =>
      j.status === 'suggested' &&
      j.fit_score !== null &&
      j.fit_score >= 80,
  );
  const suggestedAll = jobs.filter((j) => j.status === 'suggested');
  const suggestedUnscoredCount = suggestedAll.filter(
    (j) => j.fit_score === null,
  ).length;
  const suggestedBelow80Count = suggestedAll.filter(
    (j) => j.fit_score !== null && j.fit_score < 80,
  ).length;

  const counts = {
    all: jobs.filter((j) => j.status !== 'suggested').length,
    suggested: suggestedQualified.length,
    saved: jobs.filter((j) => j.status === 'saved').length,
    waiting: jobs.filter((j) => j.status === 'waiting').length,
    interview: jobs.filter((j) => j.status === 'interview').length,
  };

  const filtered =
    filter === 'all'
      ? jobs.filter((j) => j.status !== 'suggested')
      : filter === 'suggested'
        ? suggestedQualified
        : jobs.filter((j) => j.status === filter);

  return (
    <AppShell>
      <div className="flex flex-col gap-5">
        <header className="flex items-start justify-between gap-4">
          <div>
            <h1 className="font-heading text-[34px] md:text-[42px] font-semibold leading-tight text-[#1C1C1E]">
              Jobs
            </h1>
            <p className="text-[13px] text-[#5F5E5A] mt-1 flex items-center gap-2">
              <span
                className={`w-2 h-2 rounded-full ${
                  gmailConnections.length > 0 ? 'bg-[#3D6B45]' : 'bg-[#8A5A12]'
                }`}
                aria-hidden="true"
              />
              {gmailConnections.length > 0 ? (
                <span>
                  {gmailConnections.length} Gmail{' '}
                  {gmailConnections.length === 1 ? 'inbox' : 'inboxes'} connected
                </span>
              ) : (
                <Link href="/settings" className="text-[#B7341F] hover:underline">
                  Connect your 3 Gmail accounts in Settings →
                </Link>
              )}
            </p>
          </div>
          <WBadge />
        </header>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap rounded-[14px] bg-[#E9E6DE] p-1 gap-1">
            {(
              [
                ['all', `All ${counts.all}`],
                ['waiting', `Waiting ${counts.waiting}`],
                ['suggested', `Suggested ${counts.suggested}`],
                ['saved', `Saved ${counts.saved}`],
                ['interview', `Interview ${counts.interview}`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`min-h-[40px] px-3.5 rounded-[10px] text-[13px] font-semibold transition-colors cursor-pointer ${
                  filter === key
                    ? 'bg-[#FFFFFF] text-[#1C1C1E]'
                    : 'text-[#5F5E5A] hover:text-[#1C1C1E]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {gmailConnections.length > 0 ? (
              <>
                <button
                  type="button"
                  onClick={() => handleSyncGmails(false)}
                  disabled={isSyncing}
                  className="min-h-[44px] px-4 rounded-[14px] border border-[#1C1C1E] text-[#1C1C1E] text-[14px] font-semibold hover:bg-[#1C1C1E] hover:text-[#F7F5F0] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {isSyncing ? 'Analyzing mails...' : 'Sync Gmails'}
                </button>
                <button
                  type="button"
                  onClick={() => handleSyncGmails(true)}
                  disabled={isSyncing}
                  title="Re-run AI over the last 200 days to separate Suggested vs Waiting"
                  className="min-h-[44px] px-3.5 rounded-[14px] border border-[#D8D4CA] text-[#5F5E5A] text-[13px] font-medium hover:border-[#1C1C1E] hover:text-[#1C1C1E] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  Re-analyze (200d)
                </button>
              </>
            ) : null}
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="min-h-[44px] px-4 rounded-[14px] bg-[#1C1C1E] text-[#F7F5F0] text-[14px] font-semibold cursor-pointer"
            >
              {showForm ? 'Close' : '+ Save job'}
            </button>
          </div>
        </div>

        {showForm ? (
          <form
            onSubmit={handleAddJob}
            className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7] p-5 flex flex-col gap-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="job-title" className="text-[12px] text-[#5F5E5A]">
                  Role
                </label>
                <input
                  id="job-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Data Science Intern"
                  required
                  className="h-[46px] rounded-[14px] border border-[#D8D4CA] px-3.5 text-[14px]"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="job-company"
                  className="text-[12px] text-[#5F5E5A]"
                >
                  Company
                </label>
                <input
                  id="job-company"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="e.g. Acme Analytics"
                  className="h-[46px] rounded-[14px] border border-[#D8D4CA] px-3.5 text-[14px]"
                />
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="job-desc" className="text-[12px] text-[#5F5E5A]">
                Job description (optional, used by AI Fit)
              </label>
              <textarea
                id="job-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Paste key requirements or job post..."
                className="rounded-[14px] border border-[#D8D4CA] p-3.5 text-[14px]"
              />
            </div>
            <button
              type="submit"
              className="self-end h-[46px] px-5 rounded-[14px] bg-[#1C1C1E] text-[#F7F5F0] text-[14px] font-semibold cursor-pointer"
            >
              Save job
            </button>
          </form>
        ) : null}

        {actionMsg ? (
          <div className="rounded-[16px] bg-[#FFFFFF] border border-[#E4E0D7] px-4 py-3 text-[13px] text-[#1C1C1E] flex flex-wrap items-center justify-between gap-2">
            <span>{actionMsg}</span>
            {scanReport ? (
              <button
                type="button"
                onClick={() => setShowScanReport((v) => !v)}
                className="text-[12px] font-semibold text-[#B7341F] hover:underline cursor-pointer"
              >
                {showScanReport ? 'Hide scan report' : 'View scan report'}
              </button>
            ) : null}
          </div>
        ) : null}

        {showScanReport && scanReport ? (
          <section className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7] p-5 flex flex-col gap-3 text-[13px]">
            <div className="font-semibold text-[#1C1C1E]">
              Gmail Scan Report (last 200 days · up to 160 emails per inbox)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {scanReport.accountSummaries.map((acc) => (
                <div
                  key={acc.account}
                  className="rounded-[14px] bg-[#F7F5F0] p-3 flex flex-col gap-1"
                >
                  <div className="font-semibold text-[#1C1C1E] truncate">
                    {acc.account}
                  </div>
                  <div className="text-[12px] text-[#5F5E5A]">
                    Matched {acc.fetched} · Already tracked{' '}
                    {acc.alreadyTracked} · Analyzed {acc.newlyAnalyzed} ·
                    Imported {acc.imported}
                  </div>
                  <div className="text-[11px] text-[#5F5E5A]">
                    INBOX {acc.folders.INBOX ?? 0} · SENT{' '}
                    {acc.folders.SENT ?? 0} · UPDATES {acc.folders.UPDATES ?? 0}{' '}
                    · PROMO {acc.folders.PROMOTIONS ?? 0}
                  </div>
                </div>
              ))}
            </div>

            {scanReport.scanLog.length > 0 ? (
              <div className="max-h-[220px] overflow-y-auto divide-y divide-[#E4E0D7] border-t border-[#E4E0D7] pt-2">
                {scanReport.scanLog.map((entry, idx) => (
                  <div
                    key={idx}
                    className="py-2 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#1C1C1E] truncate">
                        {entry.subject}
                      </div>
                      <div className="text-[11px] text-[#5F5E5A] truncate">
                        [{entry.folder}] {entry.account} · {entry.from}
                      </div>
                    </div>
                    <span className="text-[11px] font-medium text-[#5F5E5A] shrink-0">
                      {entry.decision}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-[12px] text-[#5F5E5A]">
                All matched emails were already synced previously.
              </div>
            )}
          </section>
        ) : null}

        {error ? (
          <div className="rounded-[20px] bg-[#FFFFFF] border border-[#B7341F]/30 p-5 text-[14px] text-[#B7341F]">
            {error}
          </div>
        ) : null}

        {filter === 'suggested' ? (
          <div className="rounded-[16px] bg-[#FFFFFF] border border-[#E4E0D7]/80 px-4 py-3 text-[13px] text-[#5F5E5A] flex flex-wrap items-center justify-between gap-2">
            <span>
              Showing only suggested roles with <strong>80%+ resume fit</strong>.
              {suggestedBelow80Count > 0
                ? ` (${suggestedBelow80Count} below 80% hidden)`
                : ''}
              {suggestedUnscoredCount > 0
                ? ` · ${suggestedUnscoredCount} scoring against your resume...`
                : ''}
            </span>
          </div>
        ) : null}

        {!isLoaded ? (
          <div className="rounded-[20px] bg-[#FFFFFF] p-8 text-[14px] text-[#5F5E5A]">
            Loading jobs...
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-[20px] border border-dashed border-[#D8D4CA] bg-[#FFFFFF]/60 p-8 text-center text-[15px] text-[#5F5E5A]">
            {filter === 'suggested'
              ? 'No suggested jobs with 80%+ fit yet. Upload your full resume or sync Gmails to score matches.'
              : 'No jobs here yet. Save a job above or sync your connected Gmails.'}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {filtered.map((job) => {
              const badge = STATUS_BADGE[job.status] ?? STATUS_BADGE.saved;
              const jobDraft = emails.find((e) => e.job_id === job.id);
              const isBusy = busyJobId === job.id;
              const waitingDays =
                job.status === 'waiting' ? getWaitingDays(job) : null;

              return (
                <div
                  key={job.id}
                  className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7]/70 p-5 flex flex-col gap-3"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="font-semibold text-[16px] text-[#1C1C1E]">
                        {job.title}
                      </div>
                      <div className="text-[13px] text-[#5F5E5A] mt-0.5">
                        {job.company || 'Company not set'} ·{' '}
                        {job.source_account || job.source}
                      </div>
                      {job.description ? (
                        <p className="text-[13px] text-[#5F5E5A] mt-1 line-clamp-2">
                          {job.description}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {job.fit_score !== null ? (
                        <span className="rounded-full bg-[#3D6B45]/12 text-[#3D6B45] px-3 py-1 text-[12px] font-semibold">
                          {job.fit_score}% fit
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleFitCheck(job.id)}
                          className="rounded-full bg-[#F7F5F0] border border-[#E4E0D7] text-[#5F5E5A] hover:text-[#1C1C1E] px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                        >
                          {isBusy ? 'Scoring...' : '% fit pending'}
                        </button>
                      )}
                      <span
                        className={`rounded-full px-3 py-1 text-[12px] font-medium ${badge.classes}`}
                      >
                        {badge.label}
                      </span>
                      {waitingDays !== null ? (
                        <span
                          className={`rounded-full px-2.5 py-1 text-[12px] font-semibold ${
                            waitingDays >= 14
                              ? 'bg-[#B7341F]/12 text-[#B7341F]'
                              : waitingDays >= 7
                                ? 'bg-[#8A5A12]/12 text-[#8A5A12]'
                                : 'bg-[#F7F5F0] text-[#5F5E5A]'
                          }`}
                          title="Days passed since applied / received"
                        >
                          {waitingDays === 0
                            ? 'Today'
                            : waitingDays === 1
                              ? '1 day'
                              : `${waitingDays} days`}
                        </span>
                      ) : null}
                      {job.gmail_url ? (
                        <a
                          href={job.gmail_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={`Open original email in ${job.source_account || 'Gmail'}`}
                          aria-label={`Open ${job.title} email in Gmail`}
                          className="w-[34px] h-[34px] rounded-[10px] border border-[#D8D4CA] bg-[#FFFFFF] text-[#1C1C1E] hover:border-[#B7341F] hover:text-[#B7341F] inline-flex items-center justify-center text-[15px] font-semibold transition-colors"
                        >
                          ↗
                        </a>
                      ) : job.job_url ? (
                        <a
                          href={job.job_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Open job link"
                          aria-label={`Open ${job.title} link`}
                          className="w-[34px] h-[34px] rounded-[10px] border border-[#D8D4CA] bg-[#FFFFFF] text-[#1C1C1E] hover:border-[#B7341F] hover:text-[#B7341F] inline-flex items-center justify-center text-[15px] font-semibold transition-colors"
                        >
                          ↗
                        </a>
                      ) : null}
                    </div>
                  </div>

                  {job.fit_summary?.headline ? (
                    <div className="rounded-[14px] bg-[#F7F5F0] p-3.5 text-[13px] flex flex-col gap-1">
                      <div className="font-semibold text-[#1C1C1E]">
                        {job.fit_summary.verdict}: {job.fit_summary.headline}
                      </div>
                      {job.fit_summary.gaps && job.fit_summary.gaps.length > 0 ? (
                        <div className="text-[#8A5A12]">
                          Gaps: {job.fit_summary.gaps.join(', ')}
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {jobDraft ? (
                    <div className="rounded-[14px] border border-[#E4E0D7] p-4 text-[13px] flex flex-col gap-2.5">
                      <div className="text-[11px] uppercase tracking-wider text-[#5F5E5A]">
                        Follow-up ({jobDraft.status})
                      </div>
                      <div className="font-semibold text-[#1C1C1E]">
                        {jobDraft.subject}
                      </div>
                      <p className="text-[#5F5E5A] whitespace-pre-line">
                        {jobDraft.body}
                      </p>

                      {jobDraft.status === 'draft' &&
                      gmailConnections.length > 0 ? (
                        <div className="pt-2 border-t border-[#E4E0D7] flex flex-col gap-2">
                          {!(
                            recipientDraft[jobDraft.id] ??
                            (jobDraft.recipient || job.contact_email)
                          ) ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-[#8A5A12]/10 px-3 py-2 text-[12px] text-[#8A5A12]">
                              <span>
                                {draftHints[job.id]?.blockedNoReply
                                  ? 'Blocked noreply@ address — no human HR email was found in that thread.'
                                  : 'No direct HR email found yet (noreply@ addresses are blocked).'}
                              </span>
                              {job.company ? (
                                <a
                                  href={
                                    draftHints[job.id]?.hrSearchHint ??
                                    `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${job.company} HR recruiter`)}`
                                  }
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-semibold underline text-[#1C1C1E]"
                                >
                                  Find HR on LinkedIn ↗
                                </a>
                              ) : null}
                            </div>
                          ) : null}
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="email"
                              placeholder="Enter real HR / recruiter email (noreply blocked)"
                              value={
                                recipientDraft[jobDraft.id] ??
                                (jobDraft.recipient || job.contact_email)
                              }
                              onChange={(e) =>
                                setRecipientDraft((prev) => ({
                                  ...prev,
                                  [jobDraft.id]: e.target.value,
                                }))
                              }
                              className="flex-1 h-[42px] rounded-[12px] border border-[#D8D4CA] px-3 text-[13px]"
                            />
                            <select
                              aria-label="Send from Gmail account"
                              value={
                                sendAccountDraft[jobDraft.id] ||
                                gmailConnections.find(
                                  (c) => c.account_label === job.source_account,
                                )?.id ||
                                gmailConnections[0]?.id
                              }
                              onChange={(e) =>
                                setSendAccountDraft((prev) => ({
                                  ...prev,
                                  [jobDraft.id]: e.target.value,
                                }))
                              }
                              className="h-[42px] rounded-[12px] border border-[#D8D4CA] px-3 text-[13px] bg-[#FFFFFF]"
                            >
                              {gmailConnections.map((c) => (
                                <option key={c.id} value={c.id}>
                                  From {c.account_label}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleSendDraft(job, jobDraft)}
                              className="h-[42px] px-4 rounded-[12px] bg-[#1C1C1E] text-[#F7F5F0] text-[13px] font-semibold cursor-pointer shrink-0"
                            >
                              Send from Gmail
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="flex flex-wrap gap-2 pt-1">
                    {job.status === 'suggested' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(job.id, 'waiting')}
                        className="min-h-[40px] px-4 rounded-[12px] bg-[#3D6B45] text-[#FFFFFF] text-[13px] font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        Mark applied
                      </button>
                    ) : null}
                    {job.status === 'waiting' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(job.id, 'suggested')}
                        className="min-h-[40px] px-3.5 rounded-[12px] border border-[#E4E0D7] text-[13px] font-medium text-[#5F5E5A] hover:border-[#1C1C1E] disabled:opacity-50 cursor-pointer"
                      >
                        Move to Suggested
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleFitCheck(job.id)}
                      className="min-h-[40px] px-4 rounded-[12px] border border-[#D8D4CA] text-[13px] font-semibold text-[#1C1C1E] hover:border-[#1C1C1E] disabled:opacity-50 cursor-pointer"
                    >
                      {isBusy ? 'Working...' : 'Check fit'}
                    </button>
                    {job.status !== 'suggested' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDraftEmail(job)}
                        className="min-h-[40px] px-4 rounded-[12px] bg-[#1C1C1E] text-[#F7F5F0] text-[13px] font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        Draft follow-up
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDeleteJob(job.id)}
                      className="min-h-[40px] px-3 rounded-[12px] text-[13px] text-[#B7341F] hover:bg-[#B7341F]/5 disabled:opacity-50 cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
