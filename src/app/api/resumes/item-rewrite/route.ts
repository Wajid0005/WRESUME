import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getApiUser } from '@/lib/supabase/server';
import {
  describeRewriteLens,
  HUMAN_VOICE_RULES,
  type RewriteLens,
} from '@/lib/ai/humanVoice';
import { generateStructuredJson } from '@/lib/ai/provider';
import { readFacts, readPreferredProvider } from '@/lib/ai/tools';

const RewriteItemSchema = z.object({
  headline: z.string().optional(),
  title: z.string().optional(),
  subtitle: z.string().optional(),
  bullets: z.array(z.string()).max(6).optional(),
  skillsItems: z.array(z.string()).max(25).optional(),
  rationale: z.string().optional(),
});

export async function POST(request: Request) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await request.json()) as {
    section?:
      | 'headline'
      | 'experience'
      | 'project'
      | 'education'
      | 'skills'
      | 'achievement';
    mode?: RewriteLens;
    item?: {
      headline?: string;
      title?: string;
      subtitle?: string;
      extra?: string;
      startDate?: string;
      endDate?: string;
      bullets?: string[];
      skillsItems?: string[];
    };
    instruction?: string;
  };

  if (!body.section || !body.item) {
    return NextResponse.json(
      { error: 'Section and item payload are required.' },
      { status: 400 },
    );
  }

  const [{ facts }, preferredProvider] = await Promise.all([
    readFacts(auth.supabase, auth.user.id),
    readPreferredProvider(auth.supabase, auth.user.id),
  ]);

  const mode: RewriteLens =
    body.mode === 'depth' ||
    body.mode === 'concise' ||
    body.mode === 'replace'
      ? body.mode
      : 'enhance';

  const systemPrompt = [
    'You are WRESUME’s precision resume section editor.',
    HUMAN_VOICE_RULES,
    `OBJECTIVE: ${describeRewriteLens(mode)}`,
    'CRITICAL: Return genuinely improved phrasing that differs clearly from the input text (never return identical text). Do NOT modify dates/titles unless replacing with another verified item in replace mode.',
  ].join('\n\n');

  const userPrompt = [
    `Section: ${body.section}`,
    `Mode: ${mode}`,
    `Current item: ${JSON.stringify(body.item)}`,
    body.instruction?.trim()
      ? `User direction: ${body.instruction.trim()}`
      : '',
    '',
    'Verified user facts for strict grounding:',
    JSON.stringify(
      facts.map((f) => ({
        type: f.fact_type,
        title: f.title,
        subtitle: f.subtitle,
        organization: f.organization,
        startDate: f.start_date,
        endDate: f.is_current ? 'Present' : f.end_date,
        bullets: f.bullets,
      })),
    ),
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const result = await generateStructuredJson({
      preferredProvider,
      temperature: 0.62,
      schema: RewriteItemSchema,
      systemPrompt,
      userPrompt,
    });

    return NextResponse.json({
      updated: result.data,
      providerUsed: result.providerUsed,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to rewrite item with AI.',
      },
      { status: 500 },
    );
  }
}
