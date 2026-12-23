import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import { ensureUserBootstrap } from '@/lib/supabase/bootstrap';
import { mapDatabaseToVault, type FactRow, type ProfileRow } from '@/lib/facts/mapper';

export async function GET() {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { supabase, user } = auth;
  await ensureUserBootstrap(supabase, user);

  const [portfolioRes, profileRes, factsRes, connsRes] = await Promise.all([
    supabase
      .from('portfolio')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle(),
    supabase
      .from('profiles')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle<ProfileRow>(),
    supabase
      .from('facts')
      .select('*')
      .eq('user_id', user.id)
      .eq('verified', true)
      .order('sort_order', { ascending: true }),
    supabase
      .from('connections')
      .select('provider, encrypted_tokens')
      .eq('user_id', user.id)
      .eq('status', 'connected'),
  ]);

  if (portfolioRes.error || profileRes.error || factsRes.error) {
    return NextResponse.json(
      {
        error:
          portfolioRes.error?.message ??
          profileRes.error?.message ??
          factsRes.error?.message,
      },
      { status: 500 },
    );
  }

  const vault = mapDatabaseToVault(
    profileRes.data ?? null,
    (factsRes.data ?? []) as FactRow[],
  );

  const conns = connsRes.data ?? [];
  let githubActions = 0;
  let leetcodeSolved = 0;
  for (const c of conns) {
    const tok = (c.encrypted_tokens ?? {}) as {
      calendar?: Record<string, number>;
      summary?: string;
    };
    if (c.provider === 'github' && tok.calendar) {
      githubActions = Object.values(tok.calendar).reduce(
        (s, n) => s + (Number(n) || 0),
        0,
      );
    }
    if (c.provider === 'leetcode' && tok.summary) {
      const m = tok.summary.match(/^(\d+)/);
      if (m) leetcodeSolved = Number(m[1]);
    }
  }

  return NextResponse.json({
    portfolio: portfolioRes.data,
    vault,
    sourcesCount: conns.length,
    liveStats: {
      githubActions,
      leetcodeSolved,
    },
  });
}

export async function PUT(request: Request) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { supabase, user } = auth;
  const body = (await request.json()) as {
    slug?: string | null;
    is_public?: boolean;
    intro?: string;
    show_projects?: boolean;
    show_experience?: boolean;
    show_education?: boolean;
    show_proof?: boolean;
  };

  const { data, error } = await supabase
    .from('portfolio')
    .upsert(
      {
        user_id: user.id,
        slug: body.slug?.trim() || null,
        is_public: Boolean(body.is_public),
        intro: body.intro ?? '',
        show_projects: body.show_projects ?? true,
        show_experience: body.show_experience ?? true,
        show_education: body.show_education ?? true,
        show_proof: body.show_proof ?? false,
      },
      { onConflict: 'user_id' },
    )
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ portfolio: data });
}
