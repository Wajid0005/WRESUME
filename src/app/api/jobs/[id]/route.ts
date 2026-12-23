import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';

const VALID_STATUSES = [
  'suggested',
  'saved',
  'waiting',
  'interview',
  'offer',
  'rejected',
  'archived',
] as const;

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const body = (await request.json()) as {
    status?: (typeof VALID_STATUSES)[number];
  };

  if (!body.status || !VALID_STATUSES.includes(body.status)) {
    return NextResponse.json({ error: 'Invalid job status.' }, { status: 400 });
  }

  const patch: Record<string, unknown> = { status: body.status };
  if (body.status === 'waiting') {
    patch.applied_at = new Date().toISOString();
  } else if (body.status === 'suggested') {
    patch.applied_at = null;
  }

  const { data, error } = await auth.supabase
    .from('jobs')
    .update(patch)
    .eq('id', id)
    .eq('user_id', auth.user.id)
    .select()
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: 'Job not found.' }, { status: 404 });
  }

  return NextResponse.json({ job: data });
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
  const { error } = await auth.supabase
    .from('jobs')
    .delete()
    .eq('id', id)
    .eq('user_id', auth.user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
