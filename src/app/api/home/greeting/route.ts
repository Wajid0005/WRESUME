import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import { readFacts, readPreferredProvider } from '@/lib/ai/tools';
import { getOrGeneratePersonalizedGreeting } from '@/lib/ai/greeting';
import { mapDatabaseToVault } from '@/lib/facts/mapper';

export async function GET(request: Request) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { supabase, user } = auth;
  const { searchParams } = new URL(request.url);
  const forceRefresh = searchParams.get('fresh') === '1';

  try {
    const [{ profile, facts }, projectsRes, preferredProvider] = await Promise.all([
      readFacts(supabase, user.id),
      supabase
        .from('projects')
        .select('name, status, next_milestone')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false })
        .limit(8),
      readPreferredProvider(supabase, user.id),
    ]);

    const vault = mapDatabaseToVault(profile, facts);
    const firstName =
      vault.basics.fullName.trim().split(/\s+/)[0] ||
      user.email?.split('@')[0] ||
      'Wajid';

    const greeting = await getOrGeneratePersonalizedGreeting({
      userId: user.id,
      firstName,
      vault,
      trackerProjects: projectsRes.data ?? [],
      preferredProvider,
      forceRefresh,
    });

    return NextResponse.json({ greeting });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to generate personalized greeting.',
      },
      { status: 500 },
    );
  }
}
