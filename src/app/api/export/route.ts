import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';

export async function GET() {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { supabase, user } = auth;
  const [profile, facts, resumes, resumeVersions, jobs, projects, notes, portfolio, settings] =
    await Promise.all([
      supabase.from('profiles').select('*').eq('user_id', user.id).maybeSingle(),
      supabase.from('facts').select('*').eq('user_id', user.id),
      supabase.from('resumes').select('*').eq('user_id', user.id),
      supabase.from('resume_versions').select('*').eq('user_id', user.id),
      supabase.from('jobs').select('*').eq('user_id', user.id),
      supabase.from('projects').select('*').eq('user_id', user.id),
      supabase.from('notes').select('*').eq('user_id', user.id),
      supabase.from('portfolio').select('*').eq('user_id', user.id).maybeSingle(),
      supabase.from('settings').select('*').eq('user_id', user.id).maybeSingle(),
    ]);

  return new NextResponse(
    JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        profile: profile.data,
        facts: facts.data ?? [],
        resumes: resumes.data ?? [],
        resumeVersions: resumeVersions.data ?? [],
        jobs: jobs.data ?? [],
        projects: projects.data ?? [],
        notes: notes.data ?? [],
        portfolio: portfolio.data,
        settings: settings.data,
      },
      null,
      2,
    ),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Content-Disposition': 'attachment; filename="wresume-export.json"',
      },
    },
  );
}
