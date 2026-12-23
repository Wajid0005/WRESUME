import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import { runFitAgent } from '@/lib/ai/agents';

export async function POST(request: Request) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      jobId?: string;
      jobText?: string;
    };

    const result = await runFitAgent(auth.supabase, auth.user.id, {
      jobId: body.jobId,
      jobText: body.jobText,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Fit check failed.' },
      { status: 400 },
    );
  }
}
