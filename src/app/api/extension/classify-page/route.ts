import { NextResponse } from 'next/server';
import { getExtensionUser } from '@/lib/supabase/server';
import { readPreferredProvider } from '@/lib/ai/tools';
import { classifyJobPageWithJev } from '@/lib/jev/jobPageGate';

export async function POST(request: Request) {
  const auth = await getExtensionUser(request);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await request.json()) as {
    url?: string;
    title?: string;
    hostname?: string;
    description?: string;
    htmlSnippet?: string;
    hasFileInput?: boolean;
    formFieldCount?: number;
  };

  if (!body.url) {
    return NextResponse.json({ error: 'URL required.' }, { status: 400 });
  }

  const preferredProvider = await readPreferredProvider(
    auth.supabase,
    auth.user.id,
  );
  const verdict = await classifyJobPageWithJev(
    {
      url: body.url,
      title: body.title,
      hostname: body.hostname,
      description: body.description,
      htmlSnippet: body.htmlSnippet,
      hasFileInput: body.hasFileInput,
      formFieldCount: body.formFieldCount,
    },
    preferredProvider,
  );

  return NextResponse.json(verdict);
}
