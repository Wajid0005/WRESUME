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
  const body = (await request.json()) as {
    status?: 'draft' | 'approved';
    isBest?: boolean;
    title?: string;
    summary?: string;
    vault?: unknown;
    coverLetter?: string;
    styleId?: string;
    coverStyleId?: string;
    syncToMaster?: boolean;
    factIds?: string[];
  };

  if (
    body.status !== undefined &&
    body.status !== 'draft' &&
    body.status !== 'approved'
  ) {
    return NextResponse.json(
      { error: 'Status must be draft or approved.' },
      { status: 400 },
    );
  }

  if (
    body.status === undefined &&
    body.isBest === undefined &&
    body.vault === undefined &&
    body.coverLetter === undefined &&
    body.styleId === undefined &&
    body.coverStyleId === undefined &&
    body.title === undefined &&
    body.summary === undefined
  ) {
    return NextResponse.json(
      { error: 'Provide fields to update.' },
      { status: 400 },
    );
  }

  const { data: existing, error: fetchErr } =
    id === 'base-resume'
      ? { data: null, error: null }
      : await auth.supabase
          .from('resume_versions')
          .select('*')
          .eq('id', id)
          .eq('user_id', auth.user.id)
          .maybeSingle();

  if (fetchErr) {
    return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  }
  if (!existing && id !== 'base-resume') {
    return NextResponse.json({ error: 'Version not found.' }, { status: 404 });
  }

  if (!existing && id === 'base-resume' && body.vault) {
    const { data: primary } = await auth.supabase
      .from('resumes')
      .select('id')
      .eq('user_id', auth.user.id)
      .order('is_primary', { ascending: false })
      .limit(1)
      .maybeSingle();

    let resumeId = primary?.id as string | undefined;
    if (!resumeId) {
      const { data: createdRes } = await auth.supabase
        .from('resumes')
        .insert({
          user_id: auth.user.id,
          title: 'General Resume',
          is_primary: true,
          status: 'ready',
        })
        .select('id')
        .single();
      resumeId = createdRes?.id;
    }

    const { data: createdVer, error: insErr } = await auth.supabase
      .from('resume_versions')
      .insert({
        user_id: auth.user.id,
        resume_id: resumeId,
        title: 'Best version',
        summary: 'Edited live in Resume Studio',
        fact_ids: [],
        content: {
          vault: body.vault,
          best: true,
          kind: 'enhanced',
        },
        status: 'approved',
      })
      .select()
      .single();

    if (insErr) {
      return NextResponse.json({ error: insErr.message }, { status: 500 });
    }
    return NextResponse.json({ version: createdVer });
  }

  if (body.isBest) {
    const { data: allVersions } = await auth.supabase
      .from('resume_versions')
      .select('id, content')
      .eq('user_id', auth.user.id);

    for (const v of allVersions ?? []) {
      const contentObj = (v.content ?? {}) as Record<string, unknown>;
      if (v.id !== id && contentObj.best === true) {
        await auth.supabase
          .from('resume_versions')
          .update({ content: { ...contentObj, best: false } })
          .eq('id', v.id)
          .eq('user_id', auth.user.id);
      }
    }
  }

  const existingContent = (existing!.content ?? {}) as Record<string, unknown>;
  const updates: Record<string, unknown> = {};
  if (body.status !== undefined) updates.status = body.status;
  if (body.title !== undefined) updates.title = body.title;
  if (body.summary !== undefined) updates.summary = body.summary;
  if (Array.isArray(body.factIds)) updates.fact_ids = body.factIds;

  if (
    body.isBest !== undefined ||
    body.vault !== undefined ||
    body.coverLetter !== undefined ||
    body.styleId !== undefined ||
    body.coverStyleId !== undefined
  ) {
    updates.content = {
      ...existingContent,
      ...(body.isBest !== undefined ? { best: body.isBest } : {}),
      ...(body.vault !== undefined ? { vault: body.vault } : {}),
      ...(body.coverLetter !== undefined ? { coverLetter: body.coverLetter } : {}),
      ...(body.styleId !== undefined ? { styleId: body.styleId } : {}),
      ...(body.coverStyleId !== undefined
        ? { coverStyleId: body.coverStyleId }
        : {}),
    };
  }

  const { data, error } = await auth.supabase
    .from('resume_versions')
    .update(updates)
    .eq('id', id)
    .eq('user_id', auth.user.id)
    .select()
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: 'Version not found.' }, { status: 404 });
  }

  // Optional Answer #14 simple sync-to-master basics when requested by user
  if (body.syncToMaster && body.vault && typeof body.vault === 'object') {
    const v = body.vault as {
      basics?: {
        fullName?: string;
        headline?: string;
        city?: string;
        email?: string;
        phone?: string;
        links?: unknown[];
      };
    };
    if (v.basics) {
      await auth.supabase
        .from('profiles')
        .update({
          ...(v.basics.fullName !== undefined ? { full_name: v.basics.fullName } : {}),
          ...(v.basics.headline !== undefined ? { headline: v.basics.headline } : {}),
          ...(v.basics.city !== undefined ? { city: v.basics.city } : {}),
          ...(v.basics.email !== undefined ? { email: v.basics.email } : {}),
          ...(v.basics.phone !== undefined ? { phone: v.basics.phone } : {}),
          ...(Array.isArray(v.basics.links) ? { links: v.basics.links } : {}),
        })
        .eq('user_id', auth.user.id);
    }
  }

  return NextResponse.json({ version: data });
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
    .from('resume_versions')
    .delete()
    .eq('id', id)
    .eq('user_id', auth.user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
