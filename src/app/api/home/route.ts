import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import { ensureUserBootstrap } from '@/lib/supabase/bootstrap';
import { mapDatabaseToVault, type FactRow, type ProfileRow } from '@/lib/facts/mapper';
import { computeVaultCompleteness } from '@/lib/vault/completeness';
import {
  buildFallbackGreeting,
  buildPersonaContext,
  getCachedPersonalizedGreeting,
  getTimeSlot,
} from '@/lib/ai/greeting';
import { isEventFact } from '@/lib/work/classifyFacts';

export async function GET() {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { supabase, user } = auth;
  await ensureUserBootstrap(supabase, user);

  const [
    profileRes,
    factsRes,
    jobsRes,
    resumesRes,
    projectsRes,
    settingsRes,
    gmailConnRes,
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle<ProfileRow>(),
    supabase.from('facts').select('*').eq('user_id', user.id),
    supabase
      .from('jobs')
      .select('id, title, company, status, fit_score, applied_at, deadline_at')
      .eq('user_id', user.id),
    supabase
      .from('resumes')
      .select('id, title, target_role, is_primary, status, updated_at')
      .eq('user_id', user.id)
      .order('is_primary', { ascending: false })
      .order('updated_at', { ascending: false }),
    supabase
      .from('projects')
      .select('id, name, repo_url, status, next_milestone, readme_draft, updated_at')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false }),
    supabase
      .from('settings')
      .select('nudge_after_days, onboarding_completed')
      .eq('user_id', user.id)
      .maybeSingle(),
    supabase
      .from('connections')
      .select('id, last_synced_at')
      .eq('user_id', user.id)
      .eq('provider', 'gmail')
      .eq('status', 'connected'),
  ]);

  const facts = (factsRes.data ?? []) as FactRow[];
  const vault = mapDatabaseToVault(profileRes.data ?? null, facts);
  const completeness = computeVaultCompleteness(vault);

  const jobs = jobsRes.data ?? [];
  const activeJobs = jobs.filter((j) => j.status !== 'suggested');
  const counts = {
    suggested: jobs.filter((j) => j.status === 'suggested').length,
    saved: activeJobs.filter((j) => j.status === 'saved').length,
    waiting: activeJobs.filter((j) => j.status === 'waiting').length,
    interview: activeJobs.filter((j) => j.status === 'interview').length,
    offer: activeJobs.filter((j) => j.status === 'offer').length,
    total: activeJobs.length,
  };

  const nudgeDays = settingsRes.data?.nudge_after_days ?? 14;
  const nowMs = Date.now();
  const todayItems: { id: string; tone: 'red' | 'amber' | 'green'; text: string; href: string }[] = [];
  const nextMoves: { id: string; title: string; body: string; cta: string; href: string }[] = [];

  for (const job of jobs) {
    if (job.status === 'waiting' && job.applied_at) {
      const days = Math.floor(
        (nowMs - new Date(job.applied_at).getTime()) / (1000 * 60 * 60 * 24),
      );
      if (days >= nudgeDays) {
        const labelName = job.company || job.title;
        todayItems.push({
          id: `stuck-${job.id}`,
          tone: 'red',
          text: `${labelName}: ${days} days, no reply.`,
          href: '/jobs?status=waiting',
        });
        if (nextMoves.length < 2) {
          nextMoves.push({
            id: `move-nudge-${job.id}`,
            title: `Nudge ${labelName}`,
            body: `${days} days, no reply. Draft or review an HR follow-up email.`,
            cta: 'Review follow-up',
            href: '/jobs?status=waiting',
          });
        }
      }
    }
    if (job.deadline_at) {
      const daysLeft = Math.ceil(
        (new Date(job.deadline_at).getTime() - nowMs) / (1000 * 60 * 60 * 24),
      );
      if (daysLeft >= 0 && daysLeft <= 5) {
        todayItems.push({
          id: `deadline-${job.id}`,
          tone: 'amber',
          text: `${job.company || job.title} closes in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}.`,
          href: '/jobs',
        });
      }
    }
  }

  const topSuggested = jobs
    .filter((j) => j.status === 'suggested' && (j.fit_score ?? 0) >= 80)
    .sort((a, b) => (b.fit_score ?? 0) - (a.fit_score ?? 0))[0];

  if (topSuggested && nextMoves.length < 3) {
    nextMoves.push({
      id: `move-match-${topSuggested.id}`,
      title: `Review a ${topSuggested.fit_score}% match`,
      body: `${topSuggested.title}${topSuggested.company ? ` at ${topSuggested.company}` : ''} arrived in Gmail Suggested.`,
      cta: 'Inspect match',
      href: '/jobs?status=suggested',
    });
  }

  const repoMissingReadme = (projectsRes.data ?? []).find(
    (p) =>
      typeof p.repo_url === 'string' &&
      p.repo_url.includes('github.com') &&
      (!p.readme_draft || p.readme_draft.trim().length < 80),
  );

  if (repoMissingReadme && nextMoves.length < 3) {
    nextMoves.push({
      id: `move-readme-${repoMissingReadme.id}`,
      title: `Audit ${repoMissingReadme.name} README`,
      body: 'JEV can inspect the repo code, review missing pieces, and draft an honest README to push to GitHub.',
      cta: 'Audit & fix README',
      href: '/work?tab=projects',
    });
  }

  if (completeness.percentage < 100) {
    todayItems.push({
      id: 'complete-facts',
      tone: completeness.percentage === 0 ? 'red' : 'amber',
      text:
        completeness.percentage === 0
          ? 'Add your profile facts to build your resume.'
          : `${completeness.nextHint} (${completeness.percentage}% ready).`,
      href: '/personal-info',
    });
    if (nextMoves.length < 3) {
      nextMoves.push({
        id: 'move-profile',
        title: completeness.percentage === 0 ? 'Upload your resume PDF' : completeness.nextHint,
        body: `Lifts your profile readiness from ${completeness.percentage}% closer to 100%.`,
        cta: 'Open Work & info',
        href: completeness.percentage === 0 ? '/personal-info' : '/work',
      });
    }
  } else {
    todayItems.push({
      id: 'resume-ready',
      tone: 'green',
      text: 'Your verified facts are ready for A4 PDF export.',
      href: '/resume',
    });
  }

  const interviewJobs = jobs.filter((j) => j.status === 'interview');
  const firstInterview = interviewJobs[0] ?? null;
  let upcomingInterview: {
    id: string;
    title: string;
    company: string;
    daysUntil: number | null;
  } | null = null;
  if (firstInterview) {
    const daysUntil = firstInterview.deadline_at
      ? Math.max(
          0,
          Math.ceil(
            (new Date(firstInterview.deadline_at).getTime() - nowMs) /
              (1000 * 60 * 60 * 24),
          ),
        )
      : null;
    upcomingInterview = {
      id: firstInterview.id,
      title: firstInterview.title,
      company: firstInterview.company,
      daysUntil,
    };
  }

  const workCounts = {
    roles: facts.filter((f) => f.fact_type === 'experience').length,
    projects: Math.max(
      projectsRes.data?.length ?? 0,
      facts.filter((f) => f.fact_type === 'project').length,
    ),
    events: facts.filter((f) => isEventFact(f)).length,
    credentials: facts.filter(
      (f) => f.fact_type === 'achievement' && !isEventFact(f),
    ).length,
  };

  const primaryResume = resumesRes.data?.[0] ?? null;
  const activeProject = projectsRes.data?.[0] ?? null;
  const gmailConns = gmailConnRes.data ?? [];
  const lastGmailSyncAt = gmailConns.reduce<string | null>((latest, c) => {
    if (!c.last_synced_at) return latest;
    if (!latest) return c.last_synced_at;
    return new Date(c.last_synced_at) > new Date(latest)
      ? c.last_synced_at
      : latest;
  }, null);

  const firstName =
    profileRes.data?.full_name?.trim().split(/\s+/)[0] ||
    user.email?.split('@')[0] ||
    'Wajid';

  const trackerBriefs = projectsRes.data ?? [];
  const timeSlot = getTimeSlot();
  const { fingerprint } = buildPersonaContext(firstName, vault, trackerBriefs);
  const cachedGreeting = getCachedPersonalizedGreeting(
    user.id,
    fingerprint,
    timeSlot,
  );
  const greeting =
    cachedGreeting ??
    buildFallbackGreeting(firstName, vault, trackerBriefs, timeSlot);
  const greetingNeedsRefresh = !cachedGreeting;

  const needsOnboarding =
    facts.length === 0 && !settingsRes.data?.onboarding_completed;

  return NextResponse.json({
    firstName,
    avatarUrl: profileRes.data?.avatar_url ?? '',
    needsOnboarding,
    greeting,
    greetingNeedsRefresh,
    gmailCount: gmailConns.length,
    lastGmailSyncAt,
    completeness,
    counts,
    todayItems: todayItems.slice(0, 3),
    nextMoves: nextMoves.slice(0, 3),
    upcomingInterview,
    workCounts,
    primaryResume,
    activeProject,
    projectCount: projectsRes.data?.length ?? 0,
  });
}
