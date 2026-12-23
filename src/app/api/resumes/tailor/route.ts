import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import { runTailorAgent } from '@/lib/ai/agents';

export async function POST(request: Request) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      jobText?: string;
      resumeId?: string;
      jobId?: string;
    };

    if (!body.jobText?.trim()) {
      return NextResponse.json(
        { error: 'Paste a job post or target role first.' },
        { status: 400 },
      );
    }

    const result = await runTailorAgent(auth.supabase, auth.user.id, {
      jobText: body.jobText.trim(),
      resumeId: body.resumeId,
      jobId: body.jobId,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Tailor failed.' },
      { status: 400 },
    );
  }
}
