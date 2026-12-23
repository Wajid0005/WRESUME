import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';

export async function GET() {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { supabase, user } = auth;
  const [projectsRes, notesRes, eventsRes] = await Promise.all([
    supabase
      .from('projects')
      .select('*')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false }),
    supabase
      .from('notes')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false }),
    supabase
      .from('project_events')
      .select('*')
      .eq('user_id', user.id)
      .order('occurred_at', { ascending: false }),
  ]);

  if (projectsRes.error || notesRes.error || eventsRes.error) {
    return NextResponse.json(
      {
        error:
          projectsRes.error?.message ??
          notesRes.error?.message ??
          eventsRes.error?.message,
      },
      { status: 500 },
    );
  }

  return NextResponse.json({
    projects: projectsRes.data ?? [],
    notes: notesRes.data ?? [],
    events: eventsRes.data ?? [],
  });
}

export async function POST(request: Request) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { supabase, user } = auth;
  const body = (await request.json()) as {
    name?: string;
    repo_url?: string;
    next_milestone?: string;
  };

  if (!body.name?.trim()) {
    return NextResponse.json(
      { error: 'Project name is required.' },
      { status: 400 },
    );
  }

  const slug = body.name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  const { data, error } = await supabase
    .from('projects')
    .insert({
      user_id: user.id,
      name: body.name.trim(),
      slug,
      repo_url: body.repo_url?.trim() ?? '',
      next_milestone: body.next_milestone?.trim() ?? '',
      status: 'active',
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ project: data }, { status: 201 });
}
