import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import { ensureUserBootstrap } from '@/lib/supabase/bootstrap';
import { mapDatabaseToVault, type FactRow, type ProfileRow } from '@/lib/facts/mapper';
import {
  enforceJevResumeHygiene,
  type ResumeVersionDbRow,
} from '@/lib/jev/resumeDedup';
import { computeVaultCompleteness } from '@/lib/vault/completeness';

export async function GET() {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { supabase, user } = auth;
  await ensureUserBootstrap(supabase, user);

  const [resumesRes, versionsRes, profileRes, factsRes] = await Promise.all([
    supabase
      .from('resumes')
      .select('*')
      .eq('user_id', user.id)
      .order('is_primary', { ascending: false })
      .order('updated_at', { ascending: false }),
    supabase
      .from('resume_versions')
      .select('*')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false }),
    supabase
      .from('profiles')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle<ProfileRow>(),
    supabase
      .from('facts')
      .select('*')
      .eq('user_id', user.id)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
  ]);

  if (resumesRes.error || versionsRes.error || profileRes.error || factsRes.error) {
    return NextResponse.json(
      {
        error:
          resumesRes.error?.message ??
          versionsRes.error?.message ??
          profileRes.error?.message ??
          factsRes.error?.message,
      },
      { status: 500 },
    );
  }

  const facts = (factsRes.data ?? []) as FactRow[];
  const vault = mapDatabaseToVault(profileRes.data ?? null, facts);
  const completeness = computeVaultCompleteness(vault);
  const cleanVersions = await enforceJevResumeHygiene(
    supabase,
    user.id,
    (versionsRes.data ?? []) as ResumeVersionDbRow[],
  );

  return NextResponse.json({
    resumes: resumesRes.data ?? [],
    versions: cleanVersions,
    vault,
    completeness,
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
    target_role?: string;
    is_primary?: boolean;
  };

  if (!body.title?.trim()) {
    return NextResponse.json(
      { error: 'Resume title is required.' },
      { status: 400 },
    );
  }

  const { data, error } = await supabase
    .from('resumes')
    .insert({
      user_id: user.id,
      title: body.title.trim(),
      target_role: body.target_role?.trim() ?? '',
      is_primary: Boolean(body.is_primary),
      status: 'ready',
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ resume: data }, { status: 201 });
}
