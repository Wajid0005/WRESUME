'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AppShell, WBadge } from '@/components/AppShell';
import { ResumePdfImporter } from '@/components/ResumePdfImporter';
import { UnifiedActivityCalendar } from '@/components/UnifiedActivityCalendar';
import { useVault } from '@/components/VaultProvider';
import type { CompletenessSummary } from '@/lib/vault/completeness';

const emptySubscribe = () => () => {};

function formatTodayDate(): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());
}

function getTimeGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

interface NextMoveItem {
  id: string;
  title: string;
  body: string;
  cta: string;
  href: string;
}

interface GreetingState {
  archetype: string;
  headline: string;
  subline: string;
  isAiGenerated: boolean;
}

interface HomePayload {
  firstName: string;
  avatarUrl?: string;
  needsOnboarding?: boolean;
  greeting?: GreetingState;
  greetingNeedsRefresh?: boolean;
  gmailCount?: number;
  lastGmailSyncAt?: string | null;
  completeness: CompletenessSummary;
  counts: {
    suggested?: number;
    saved: number;
    waiting: number;
    interview: number;
    offer: number;
    total: number;
  };
  nextMoves?: NextMoveItem[];
  upcomingInterview?: {
    id: string;
    title: string;
    company: string;
    daysUntil: number | null;
  } | null;
  workCounts?: {
    roles: number;
    projects: number;
    events: number;
    credentials: number;
  };
  primaryResume: {
    id: string;
    title: string;
    status: string;
  } | null;
  activeProject: {
    id: string;
    name: string;
  } | null;
  projectCount: number;
}

export default function HomePage() {
  const router = useRouter();
  const todayLabel = useSyncExternalStore(
    emptySubscribe,
    formatTodayDate,
    () => '\u00A0',
  );
  const greetingPrefix = useSyncExternalStore(
    emptySubscribe,
    getTimeGreeting,
    () => 'Hello',
  );

  const { isJevSyncing, jevSummary, runJevSync } = useVault();
  const [data, setData] = useState<HomePayload | null>(null);
  const [greetingOverride, setGreetingOverride] = useState<GreetingState | null>(null);
  const [activityRefresh, setActivityRefresh] = useState(0);
  const [doneMoveIds, setDoneMoveIds] = useState<string[]>([]);
  const [moveCursor, setMoveCursor] = useState(0);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const SESSION_GREETING_KEY = 'wresume_session_greeting_v1';

  const loadAiGreeting = useCallback(async () => {
    try {
      const res = await fetch('/api/home/greeting?fresh=1', {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const json = (await res.json()) as { greeting?: GreetingState };
      if (json.greeting) {
        setGreetingOverride(json.greeting);
        try {
          window.sessionStorage.setItem(
            SESSION_GREETING_KEY,
            JSON.stringify(json.greeting),
          );
        } catch {
          // Ignore storage quota / privacy mode errors
        }
      }
    } catch {
      // Keep fallback greeting cleanly
    }
  }, []);

  const loadHome = useCallback(async () => {
    const res = await fetch('/api/home', { cache: 'no-store' });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? 'Failed to load Home');
    return json as HomePayload;
  }, []);

  useEffect(() => {
    let active = true;
    loadHome()
      .then((json) => {
        if (!active) return;
        if (json.needsOnboarding) {
          router.replace('/onboarding');
          return;
        }
        setData(json);
        let sessionGreeting: GreetingState | null = null;
        try {
          const raw = window.sessionStorage.getItem(SESSION_GREETING_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as GreetingState;
            if (parsed?.headline) sessionGreeting = parsed;
          }
        } catch {
          // Ignore storage errors
        }
        if (sessionGreeting) {
          setGreetingOverride(sessionGreeting);
        } else {
          void loadAiGreeting();
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load Home.');
        }
      });
    return () => {
      active = false;
    };
  }, [loadHome, loadAiGreeting, router]);

  const firstName = data?.firstName ?? 'Wajid';
  const initial = firstName.charAt(0).toUpperCase() || 'W';
  const counts = data?.counts ?? {
    saved: 0,
    waiting: 0,
    interview: 0,
    offer: 0,
    total: 0,
  };
  const pct = data?.completeness.percentage ?? 0;

  const allMoves = useMemo(() => data?.nextMoves ?? [], [data?.nextMoves]);
  const remainingMoves = useMemo(
    () => allMoves.filter((m) => !doneMoveIds.includes(m.id)),
    [allMoves, doneMoveIds],
  );
  const activeMoveIndex =
    remainingMoves.length > 0 ? moveCursor % remainingMoves.length : 0;
  const activeMove = remainingMoves[activeMoveIndex] ?? null;

  const totalMoves = Math.max(allMoves.length, 1);
  const doneCount = Math.min(allMoves.length, doneMoveIds.length);
  const ringCirc = 106.8;
  const ringDash = `${(ringCirc * doneCount) / totalMoves} ${ringCirc}`;

  const workCounts = data?.workCounts ?? {
    roles: 0,
    projects: data?.projectCount ?? 0,
    events: 0,
    credentials: 0,
  };

  const interviewCard = data?.upcomingInterview ?? null;
  const activeGreeting = greetingOverride ?? data?.greeting ?? null;

  return (
    <AppShell>
      <div className="flex flex-col gap-5 lg:gap-6">
        {/* Header: Date & Session-locked AI Greeting */}
        <header className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[13px] lg:text-[14px] text-[#5F5E5A]">
              {todayLabel}
            </p>
            <h1 className="font-heading text-[30px] lg:text-[38px] font-semibold leading-[1.15] text-[#1C1C1E] mt-1">
              {activeGreeting?.headline ?? `${greetingPrefix}, ${firstName}`}
            </h1>
          </div>
          <div className="md:hidden shrink-0">
            <WBadge initial={initial} />
          </div>
        </header>

        {error ? (
          <div className="rounded-[20px] bg-[#FFFFFF] border border-[#B7341F]/30 p-5 text-[14px] text-[#B7341F]">
            {error}
          </div>
        ) : null}

        {/* Asymmetric Redesign v3 Main Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-4 lg:gap-6 items-start">
          {/* LEFT COLUMN: YOUR NEXT MOVE + YOUR JOBS + WORK STRIP */}
          <div className="flex flex-col gap-4 lg:gap-6">
            {/* Dark Hero: Compact Daily Pulse when caught up, actionable queue when items need attention */}
            <section
              aria-label="Your next move"
              className={`rounded-[28px] lg:rounded-[32px] bg-[#1C1C1E] text-[#F7F5F0] flex flex-col gap-4 ${
                data && !activeMove ? 'p-5 lg:p-6' : 'p-6 lg:p-8'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-[12px] tracking-[1.4px] font-bold uppercase text-[#CFCBC2]">
                  {activeMove ? 'YOUR NEXT MOVE' : 'ALL CAUGHT UP · DAILY PULSE'}
                </span>

                <div
                  role="img"
                  aria-label={`${doneCount} of ${allMoves.length || 1} done today`}
                  className="relative w-[44px] h-[44px] shrink-0"
                >
                  <svg
                    width="44"
                    height="44"
                    viewBox="0 0 44 44"
                    aria-hidden="true"
                  >
                    <circle
                      cx="22"
                      cy="22"
                      r="17"
                      fill="none"
                      stroke="#3A3A3C"
                      strokeWidth="4"
                    />
                    <circle
                      cx="22"
                      cy="22"
                      r="17"
                      fill="none"
                      stroke="#7DB387"
                      strokeWidth="4"
                      strokeLinecap="round"
                      strokeDasharray={
                        activeMove ? ringDash : `${ringCirc} ${ringCirc}`
                      }
                      transform="rotate(-90 22 22)"
                      className="transition-all duration-300"
                    />
                  </svg>
                  <span className="absolute inset-0 flex items-center justify-center text-[11px] font-bold">
                    {activeMove ? `${doneCount}/${allMoves.length}` : '✓'}
                  </span>
                </div>
              </div>

              {!data ? (
                <div className="py-2 text-[15px] text-[#CFCBC2]">
                  Checking jobs, repos &amp; profile signals...
                </div>
              ) : activeMove ? (
                <>
                  <div>
                    <h2 className="font-heading text-[26px] lg:text-[34px] font-semibold leading-[1.15] text-[#F7F5F0]">
                      {activeMove.title}
                    </h2>
                    <p className="mt-2 text-[14.5px] lg:text-[15.5px] leading-[1.5] text-[#E4E0D7] max-w-[480px]">
                      {activeMove.body}
                    </p>
                  </div>

                  <div className="flex gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setDoneMoveIds((prev) =>
                          prev.includes(activeMove.id) ? prev : [...prev, activeMove.id],
                        );
                        setMoveCursor(0);
                        router.push(activeMove.href);
                      }}
                      className="flex-1 sm:flex-initial min-h-[48px] px-6 rounded-[15px] bg-[#B7341F] text-[#F7F5F0] text-[15px] font-semibold hover:bg-[#9E2B19] transition-colors cursor-pointer"
                    >
                      {activeMove.cta}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMoveCursor((c) => c + 1)}
                      className="min-w-[84px] min-h-[48px] px-4 rounded-[15px] border border-[#5F5E5A] bg-transparent text-[#F7F5F0] text-[14px] font-medium hover:border-[#CFCBC2] transition-colors cursor-pointer"
                    >
                      Skip
                    </button>
                  </div>

                  {remainingMoves.length > 1 ? (
                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#FFFFFF]/10">
                      <span className="text-[11px] uppercase tracking-wider text-[#A9A8A3]">
                        Up next:
                      </span>
                      {remainingMoves
                        .filter((m) => m.id !== activeMove.id)
                        .slice(0, 2)
                        .map((m) => (
                          <Link
                            key={m.id}
                            href={m.href}
                            className="inline-flex items-center gap-1 rounded-full bg-[#2C2C2E] px-2.5 py-1 text-[11.5px] text-[#E4E0D7] hover:bg-[#3A3A3C]"
                          >
                            <span>{m.title}</span>
                            <span>→</span>
                          </Link>
                        ))}
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#E4E0D7]">
                    <span className="rounded-full bg-[#2C2C2E] px-3 py-1">
                      {counts.waiting} waiting
                    </span>
                    <span className="rounded-full bg-[#2C2C2E] px-3 py-1">
                      {counts.suggested} suggested matches
                    </span>
                    <span className="rounded-full bg-[#2C2C2E] px-3 py-1">
                      {pct}% profile ready
                    </span>
                    {doneCount > 0 ? (
                      <button
                        type="button"
                        onClick={() => setDoneMoveIds([])}
                        className="rounded-full border border-[#5F5E5A] px-2.5 py-0.5 text-[11.5px] text-[#CFCBC2] hover:text-[#FFFFFF] cursor-pointer"
                      >
                        Reset
                      </button>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    <Link
                      href="/resume"
                      className="min-h-[38px] px-4 rounded-[12px] bg-[#B7341F] text-[#F7F5F0] text-[13px] font-semibold inline-flex items-center"
                    >
                      Resume Studio
                    </Link>
                    <Link
                      href="/work?tab=projects"
                      className="min-h-[38px] px-4 rounded-[12px] border border-[#5F5E5A] text-[#F7F5F0] text-[13px] font-medium inline-flex items-center"
                    >
                      Audit Repos
                    </Link>
                  </div>
                </div>
              )}
            </section>

            {/* Your jobs summary card */}
            <section className="rounded-[24px] lg:rounded-[28px] bg-[#FFFFFF] border border-[#E4E0D7]/60 p-5 lg:px-7 lg:py-6">
              <div className="flex items-center justify-between">
                <h2 className="font-heading text-[18px] lg:text-[20px] font-semibold text-[#1C1C1E]">
                  Your jobs
                </h2>
                <Link
                  href="/jobs"
                  className="text-[13px] lg:text-[14px] text-[#5F5E5A] hover:text-[#1C1C1E] font-medium"
                >
                  See all ›
                </Link>
              </div>

              <div className="grid grid-cols-3 gap-2 mt-3.5">
                <Link href="/jobs?status=saved" className="group">
                  <div className="font-heading text-[30px] lg:text-[36px] font-semibold leading-[1.1] text-[#1C1C1E]">
                    {counts.saved}
                  </div>
                  <div className="text-[13px] lg:text-[14px] text-[#5F5E5A] group-hover:underline">
                    Saved
                  </div>
                </Link>
                <Link href="/jobs?status=waiting" className="group">
                  <div className="font-heading text-[30px] lg:text-[36px] font-semibold leading-[1.1] text-[#1C1C1E]">
                    {counts.waiting}
                  </div>
                  <div className="text-[13px] lg:text-[14px] text-[#8A5A12] font-semibold group-hover:underline">
                    Waiting
                  </div>
                </Link>
                <Link href="/jobs?status=interview" className="group">
                  <div className="font-heading text-[30px] lg:text-[36px] font-semibold leading-[1.1] text-[#1C1C1E]">
                    {counts.interview}
                  </div>
                  <div className="text-[13px] lg:text-[14px] text-[#264A73] font-semibold group-hover:underline">
                    Interview
                  </div>
                </Link>
              </div>

              <div
                aria-hidden="true"
                className="flex gap-1 h-[8px] lg:h-[10px] mt-4 rounded-full overflow-hidden bg-[#EBE7DF]"
              >
                {counts.total > 0 ? (
                  <>
                    {counts.saved > 0 ? (
                      <div
                        style={{ flex: counts.saved }}
                        className="bg-[#CFCBC2] rounded-full"
                      />
                    ) : null}
                    {counts.waiting > 0 ? (
                      <div
                        style={{ flex: counts.waiting }}
                        className="bg-[#8A5A12] rounded-full"
                      />
                    ) : null}
                    {counts.interview > 0 ? (
                      <div
                        style={{ flex: counts.interview }}
                        className="bg-[#264A73] rounded-full"
                      />
                    ) : null}
                    {counts.offer > 0 ? (
                      <div
                        style={{ flex: counts.offer }}
                        className="bg-[#3D6B45] rounded-full"
                      />
                    ) : null}
                  </>
                ) : null}
              </div>
            </section>

            {/* Work and experience strip */}
            <Link
              href="/work"
              className="rounded-[24px] bg-[#FFFFFF] border border-[#E4E0D7]/60 px-5 py-4 flex items-center justify-between gap-3 min-h-[68px] hover:border-[#1C1C1E]/40 transition-colors"
            >
              <div>
                <div className="font-heading text-[18px] font-semibold text-[#1C1C1E]">
                  Work and experience
                </div>
                <div className="text-[13px] text-[#5F5E5A] mt-0.5">
                  {workCounts.roles} roles · {workCounts.projects} projects ·{' '}
                  {workCounts.events} events · {workCounts.credentials} awards
                </div>
              </div>
              <span aria-hidden="true" className="text-[18px] text-[#5F5E5A]">
                ›
              </span>
            </Link>
          </div>

          {/* RIGHT COLUMN: YOUR STREAK + RESUME & INTERVIEW MINI PAIR */}
          <div className="flex flex-col gap-4 lg:gap-6">
            <UnifiedActivityCalendar refreshSignal={activityRefresh} />

            <div className="grid grid-cols-2 gap-3.5 lg:gap-5">
              {/* Resume Card */}
              <div className="rounded-[24px] lg:rounded-[28px] bg-[#FFFFFF] border border-[#E4E0D7]/60 p-4 lg:p-5 flex flex-col justify-between gap-2">
                <Link href="/resume" className="flex flex-col gap-1 group">
                  <span className="text-[13px] text-[#5F5E5A]">Resume</span>
                  <span className="font-heading text-[30px] lg:text-[34px] font-semibold leading-[1.1] text-[#1C1C1E]">
                    {pct}%
                  </span>
                  <span
                    className={`text-[13px] font-semibold ${
                      pct >= 65 ? 'text-[#3D6B45]' : 'text-[#8A5A12]'
                    }`}
                  >
                    {pct >= 65 ? 'Ready to share' : 'Needs profile info'}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => setPdfModalOpen(true)}
                  className="text-left text-[12px] text-[#5F5E5A] hover:text-[#B7341F] font-medium mt-1 cursor-pointer"
                >
                  Update from a new PDF ↑
                </button>
              </div>

              {/* Interview / Matches Card */}
              <Link
                href={interviewCard ? '/jobs?status=interview' : '/jobs?status=suggested'}
                className="rounded-[24px] lg:rounded-[28px] bg-[#E8EEF6] p-4 lg:p-5 flex flex-col justify-between gap-2 hover:brightness-95 transition-all"
              >
                <div className="flex flex-col gap-1">
                  <span className="text-[13px] text-[#264A73] font-medium">
                    {interviewCard ? 'Interview' : 'AI Matches'}
                  </span>
                  <span className="font-heading text-[24px] lg:text-[26px] font-semibold leading-[1.2] text-[#1F3F63]">
                    {interviewCard
                      ? interviewCard.daysUntil !== null
                        ? interviewCard.daysUntil === 0
                          ? 'Today'
                          : `In ${interviewCard.daysUntil}d`
                        : `${counts.interview} active`
                      : `${counts.suggested ?? 0} fits`}
                  </span>
                  <span className="text-[13px] text-[#1F3F63] line-clamp-2">
                    {interviewCard
                      ? `${interviewCard.company || interviewCard.title}${interviewCard.company && interviewCard.title ? `, ${interviewCard.title}` : ''}`
                      : '80%+ fit jobs from Gmail'}
                  </span>
                </div>
                <span className="text-[12px] font-bold text-[#264A73] mt-1">
                  {interviewCard ? 'Prepare brief ›' : 'Inspect jobs ›'}
                </span>
              </Link>
            </div>
          </div>
        </div>

        {/* Minimal Footer Strip for Hourly JEV Sync */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[12px] text-[#5F5E5A]">
          <span>
            {isJevSyncing
              ? 'JEV Autopilot: syncing Gmail, apps & cleaning duplicates...'
              : jevSummary
                ? `JEV synced · Quality ${jevSummary.readinessScore}% · Cleaned ${jevSummary.duplicateFactsRemoved} dup facts`
                : 'JEV hourly sync active across Gmail, connected apps & streaks.'}
          </span>
          <button
            type="button"
            disabled={isJevSyncing}
            onClick={() => {
              runJevSync(true)
                .then(() => loadHome())
                .then((fresh) => {
                  setData(fresh);
                  setActivityRefresh((n) => n + 1);
                })
                .catch(() => {});
            }}
            className="text-[12px] font-semibold text-[#1C1C1E] hover:text-[#B7341F] disabled:opacity-50 cursor-pointer"
          >
            {isJevSyncing ? 'Syncing...' : 'Sync now ↻'}
          </button>
        </div>
      </div>

      {/* Collapsible PDF Upload Modal opened via "Update from a new PDF ↑" */}
      {pdfModalOpen ? (
        <div
          className="fixed inset-0 z-50 bg-[#1C1C1E]/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setPdfModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Update from resume PDF"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[640px] rounded-t-[24px] sm:rounded-[24px] bg-[#F7F5F0] border border-[#E4E0D7] p-5 shadow-2xl flex flex-col gap-3 max-h-[88vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-[22px] font-semibold text-[#1C1C1E]">
                Update from a new PDF
              </h3>
              <button
                type="button"
                onClick={() => setPdfModalOpen(false)}
                className="min-h-[38px] px-4 rounded-[12px] bg-[#1C1C1E] text-[#F7F5F0] text-[13px] font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
            <ResumePdfImporter
              onSuccess={() => {
                loadHome()
                  .then((fresh) => {
                    setData(fresh);
                    setActivityRefresh((n) => n + 1);
                  })
                  .catch(() => {});
              }}
            />
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
