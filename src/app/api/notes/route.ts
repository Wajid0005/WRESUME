import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { supabase, user } = auth;
  const body = (await request.json()) as {
    project_id?: string | null;
    body?: string;
  };

  if (!body.body?.trim()) {
    return NextResponse.json(
      { error: 'Note text is required.' },
      { status: 400 },
    );
  }

  const { data, error } = await supabase
    .from('notes')
    .insert({
      user_id: user.id,
      project_id: body.project_id ?? null,
      body: body.body.trim(),
      source: 'manual',
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ note: data }, { status: 201 });
}
