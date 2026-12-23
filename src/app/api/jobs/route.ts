import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import { runFitAgent } from '@/lib/ai/agents';

export async function GET() {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { supabase, user } = auth;
  const [jobsRes, emailsRes, connRes, eventsRes] = await Promise.all([
    supabase
      .from('jobs')
      .select('*')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false }),
    supabase
      .from('emails')
      .select('*')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false }),
    supabase
      .from('connections')
      .select('id, provider, status, account_label, last_synced_at')
      .eq('user_id', user.id)
      .eq('provider', 'gmail')
      .order('created_at', { ascending: true }),
    supabase
      .from('job_events')
      .select('job_id, external_message_id, detail, occurred_at')
      .eq('user_id', user.id)
      .not('external_message_id', 'is', null)
      .order('occurred_at', { ascending: false }),
  ]);

  if (jobsRes.error || emailsRes.error || connRes.error) {
    return NextResponse.json(
      {
        error:
          jobsRes.error?.message ??
          emailsRes.error?.message ??
          connRes.error?.message,
      },
      { status: 500 },
    );
  }

  const gmailUrlByJobId = new Map<string, string>();
  for (const ev of eventsRes.data ?? []) {
    if (!ev.job_id || !ev.external_message_id || gmailUrlByJobId.has(ev.job_id)) {
      continue;
    }
    const detail = (ev.detail ?? {}) as { account?: string };
    const authUser = detail.account
      ? `authuser=${encodeURIComponent(detail.account)}`
      : '';
    const gmailUrl = authUser
      ? `https://mail.google.com/mail/?${authUser}#all/${encodeURIComponent(ev.external_message_id)}`
      : `https://mail.google.com/mail/u/0/#all/${encodeURIComponent(ev.external_message_id)}`;
    gmailUrlByJobId.set(ev.job_id, gmailUrl);
  }

  const enrichedJobs = (jobsRes.data ?? []).map((job) => ({
    ...job,
    gmail_url: gmailUrlByJobId.get(job.id) ?? null,
  }));

  return NextResponse.json({
    jobs: enrichedJobs,
    emails: emailsRes.data ?? [],
    gmailConnections: connRes.data ?? [],
  });
}

export async function POST(request: Request) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { supabase, user } = auth;
  const body = (await request.json()) as {
    title?: string;
    company?: string;
    source?: string;
    job_url?: string;
    description?: string;
    status?: 'saved' | 'waiting' | 'interview' | 'offer';
  };

  if (!body.title?.trim()) {
    return NextResponse.json(
      { error: 'Job title is required.' },
      { status: 400 },
    );
  }

  const { data, error } = await supabase
    .from('jobs')
    .insert({
      user_id: user.id,
      title: body.title.trim(),
      company: body.company?.trim() ?? '',
      source: body.source?.trim() || 'manual',
      job_url: body.job_url?.trim() ?? '',
      description: body.description?.trim() ?? '',
      status: body.status ?? 'saved',
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  let finalJob = data;
  if (data && body.description?.trim()) {
    try {
      const fit = await runFitAgent(supabase, user.id, { jobId: data.id });
      finalJob = {
        ...data,
        fit_score: fit.score,
        fit_summary: {
          verdict: fit.verdict,
          headline: fit.headline,
          gaps: fit.gaps,
          matchedFacts: fit.matchedFacts,
        },
      };
    } catch {
      // Ignore if user has no verified facts yet
    }
  }

  return NextResponse.json({ job: finalJob }, { status: 201 });
}
