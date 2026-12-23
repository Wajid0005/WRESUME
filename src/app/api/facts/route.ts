import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import { ensureUserBootstrap } from '@/lib/supabase/bootstrap';
import { mapDatabaseToVault, type FactRow, type FactType, type ProfileRow } from '@/lib/facts/mapper';
import { computeVaultCompleteness } from '@/lib/vault/completeness';
import type { Basics } from '@/types/vault';

export async function GET() {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { supabase, user } = auth;
  await ensureUserBootstrap(supabase, user);

  const [profileRes, factsRes] = await Promise.all([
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

  if (profileRes.error || factsRes.error) {
    return NextResponse.json(
      { error: profileRes.error?.message ?? factsRes.error?.message },
      { status: 500 },
    );
  }

  const facts = (factsRes.data ?? []) as FactRow[];
  const vault = mapDatabaseToVault(profileRes.data ?? null, facts);
  const completeness = computeVaultCompleteness(vault);

  return NextResponse.json({
    profile: profileRes.data ?? null,
    facts,
    vault,
    completeness,
  });
}

export async function PUT(request: Request) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { supabase, user } = auth;
  const body = (await request.json()) as Partial<Basics>;

  const { data, error } = await supabase
    .from('profiles')
    .upsert(
      {
        user_id: user.id,
        full_name: body.fullName ?? '',
        headline: body.headline ?? '',
        city: body.city ?? '',
        email: body.email ?? '',
        phone: body.phone ?? '',
        ...(typeof body.avatarUrl === 'string'
          ? { avatar_url: body.avatarUrl }
          : {}),
        links: Array.isArray(body.links) ? body.links : [],
      },
      { onConflict: 'user_id' },
    )
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ profile: data });
}

interface CreateFactBody {
  fact_type: FactType;
  title: string;
  subtitle?: string;
  organization?: string;
  location?: string;
  start_date?: string;
  end_date?: string;
  is_current?: boolean;
  bullets?: string[];
  metadata?: Record<string, string>;
  verified?: boolean;
}

export async function POST(request: Request) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { supabase, user } = auth;
  const body = (await request.json()) as CreateFactBody;

  if (!body.fact_type || !body.title?.trim()) {
    return NextResponse.json(
      { error: 'fact_type and title are required.' },
      { status: 400 },
    );
  }

  const { data, error } = await supabase
    .from('facts')
    .insert({
      user_id: user.id,
      fact_type: body.fact_type,
      title: body.title.trim(),
      subtitle: body.subtitle ?? '',
      organization: body.organization ?? '',
      location: body.location ?? '',
      start_date: body.start_date ?? '',
      end_date: body.end_date ?? '',
      is_current: Boolean(body.is_current),
      bullets: Array.isArray(body.bullets) ? body.bullets : [],
      metadata: body.metadata ?? {},
      source: 'manual',
      verified: body.verified ?? true,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ fact: data }, { status: 201 });
}
