import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import { runResumeImportAgent } from '@/lib/ai/agents';

const MAX_PDF_BYTES = 6 * 1024 * 1024;

export async function POST(request: Request) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get('file');

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: 'Please select a PDF resume file.' },
        { status: 400 },
      );
    }

    if (
      file.type !== 'application/pdf' &&
      !file.name.toLowerCase().endsWith('.pdf')
    ) {
      return NextResponse.json(
        { error: 'Only PDF files are supported right now.' },
        { status: 400 },
      );
    }

    if (file.size > MAX_PDF_BYTES) {
      return NextResponse.json(
        { error: 'PDF must be smaller than 6 MB.' },
        { status: 400 },
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await runResumeImportAgent(
      auth.supabase,
      auth.user.id,
      buffer.toString('base64'),
    );

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    console.error('[parse-resume] error:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to extract facts from resume.',
      },
      { status: 400 },
    );
  }
}
