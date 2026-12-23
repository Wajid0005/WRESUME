import { NextResponse } from 'next/server';
import { getExtensionUser } from '@/lib/supabase/server';
import { runFitAgent } from '@/lib/ai/agents';
import { readPreferredProvider } from '@/lib/ai/tools';
import { classifyJobPageWithJev } from '@/lib/jev/jobPageGate';

export async function POST(request: Request) {
  const auth = await getExtensionUser(request);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await request.json()) as {
    title?: string;
    company?: string;
    url?: string;
    hostname?: string;
    description?: string;
    htmlSnippet?: string;
    hasFileInput?: boolean;
    formFieldCount?: number;
    save?: boolean;
  };

  const description = body.description?.trim() ?? '';
  if (description.length < 30) {
    return NextResponse.json(
      { error: 'Could not read enough job text from this page.' },
      { status: 400 },
    );
  }

  const { supabase, user } = auth;

  try {
    // JEV portal check: skip scoring if page is not an actual job post or apply form
    if (!body.save && body.url) {
      const preferred = await readPreferredProvider(supabase, user.id);
      const gate = await classifyJobPageWithJev(
        {
          url: body.url,
          title: body.title,
          hostname: body.hostname,
          description,
          htmlSnippet: body.htmlSnippet,
          hasFileInput: body.hasFileInput,
          formFieldCount: body.formFieldCount,
        },
        preferred,
      );
      if (!gate.isJobPage) {
        return NextResponse.json({
          isJobPage: false,
          reason: gate.reason,
        });
      }
    }
    let savedJobId: string | undefined;

    if (body.save) {
      const { data: created, error: createErr } = await supabase
        .from('jobs')
        .insert({
          user_id: user.id,
          title: body.title?.trim() || 'Saved Portal Job',
          company: body.company?.trim() || '',
          source: 'chrome_extension',
          job_url: body.url?.trim() ?? '',
          description: description.slice(0, 4000),
          status: 'saved',
        })
        .select('id')
        .single();

      if (createErr) throw new Error(createErr.message);
      savedJobId = created.id;
    }

    const fit = await runFitAgent(supabase, user.id, {
      jobId: savedJobId,
      jobText: `${body.title ? `Role: ${body.title}\n` : ''}${body.company ? `Company: ${body.company}\n` : ''}${description}`,
    });

    return NextResponse.json({
      ...fit,
      savedJobId: savedJobId ?? null,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Fit analysis failed.' },
      { status: 400 },
    );
  }
}
