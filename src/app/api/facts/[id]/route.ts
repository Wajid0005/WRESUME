import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const { supabase, user } = auth;
  const body = (await request.json()) as Record<string, unknown>;

  const allowedFields = [
    'title',
    'subtitle',
    'organization',
    'location',
    'start_date',
    'end_date',
    'is_current',
    'bullets',
    'metadata',
    'verified',
    'sort_order',
  ];

  const patch: Record<string, unknown> = {};
  for (const key of allowedFields) {
    if (key in body) {
      patch[key] = body[key];
    }
  }

  const { data, error } = await supabase
    .from('facts')
    .update(patch)
    .eq('id', id)
    .eq('user_id', user.id)
    .select()
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (!data) {
    return NextResponse.json({ error: 'Fact not found' }, { status: 404 });
  }

  return NextResponse.json({ fact: data });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const { supabase, user } = auth;

  const { error } = await supabase
    .from('facts')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
