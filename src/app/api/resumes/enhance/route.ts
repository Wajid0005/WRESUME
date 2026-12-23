import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import { runResumeEnhanceAgent } from '@/lib/ai/agents';

export async function POST() {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const result = await runResumeEnhanceAgent(auth.supabase, auth.user.id);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Enhance failed.' },
      { status: 400 },
    );
  }
}
