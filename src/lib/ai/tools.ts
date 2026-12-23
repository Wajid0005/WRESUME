import type { SupabaseClient } from '@supabase/supabase-js';
import type { FactRow, ProfileRow } from '@/lib/facts/mapper';
import type { AiProviderName } from './provider';

export async function readPreferredProvider(
  supabase: SupabaseClient,
  userId: string,
): Promise<AiProviderName> {
  const { data } = await supabase
    .from('settings')
    .select('preferred_ai_provider')
    .eq('user_id', userId)
    .maybeSingle();

  return data?.preferred_ai_provider === 'groq' ? 'groq' : 'gemini';
}

export async function readFacts(supabase: SupabaseClient, userId: string) {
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
      .eq('verified', true)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
  ]);

  if (profileRes.error) throw new Error(profileRes.error.message);
  if (factsRes.error) throw new Error(factsRes.error.message);

  return {
    profile: profileRes.data ?? null,
    facts: (factsRes.data ?? []) as FactRow[],
  };
}

export async function readJob(
  supabase: SupabaseClient,
  userId: string,
  jobId: string,
) {
  const { data, error } = await supabase
    .from('jobs')
    .select('*')
    .eq('id', jobId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data;
}

export async function readCommits(
  supabase: SupabaseClient,
  userId: string,
  projectId?: string,
) {
  let eventsQuery = supabase
    .from('project_events')
    .select('*')
    .eq('user_id', userId)
    .order('occurred_at', { ascending: false })
    .limit(25);

  let notesQuery = supabase
    .from('notes')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(25);

  if (projectId) {
    eventsQuery = eventsQuery.eq('project_id', projectId);
    notesQuery = notesQuery.eq('project_id', projectId);
  }

  const [eventsRes, notesRes] = await Promise.all([eventsQuery, notesQuery]);
  if (eventsRes.error) throw new Error(eventsRes.error.message);
  if (notesRes.error) throw new Error(notesRes.error.message);

  return {
    events: eventsRes.data ?? [],
    notes: notesRes.data ?? [],
  };
}

export async function draftEmailRecord(
  supabase: SupabaseClient,
  userId: string,
  input: {
    jobId?: string | null;
    recipient: string;
    subject: string;
    body: string;
  },
) {
  const { data, error } = await supabase
    .from('emails')
    .insert({
      user_id: userId,
      job_id: input.jobId ?? null,
      recipient: input.recipient,
      subject: input.subject,
      body: input.body,
      status: 'draft',
    })
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}
