import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getExtensionUser } from '@/lib/supabase/server';
import { generateStructuredJson } from '@/lib/ai/provider';
import { readFacts, readPreferredProvider } from '@/lib/ai/tools';

const DraftAnswersSchema = z.object({
  answers: z.array(
    z.object({
      id: z.string(),
      answer: z.string(),
    }),
  ),
});

export async function POST(request: Request) {
  const auth = await getExtensionUser(request);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await request.json()) as {
    title?: string;
    company?: string;
    description?: string;
    questions?: { id: string; label: string }[];
  };

  const questions = (body.questions ?? [])
    .filter((q) => q.id && q.label.trim().length > 2)
    .slice(0, 6);

  if (questions.length === 0) {
    return NextResponse.json({ answers: [] });
  }

  const { supabase, user } = auth;
  const [{ profile, facts }, preferredProvider] = await Promise.all([
    readFacts(supabase, user.id),
    readPreferredProvider(supabase, user.id),
  ]);

  if (facts.length === 0) {
    return NextResponse.json({ answers: [] });
  }

  try {
    const aiResult = await generateStructuredJson({
      preferredProvider,
      schema: DraftAnswersSchema,
      systemPrompt: `You draft concise, truthful job-application answers for open-ended form questions.
STRICT RULES:
1. Base EVERY claim strictly on the user's verified facts below. Never invent years of experience, companies, or skills absent from the facts.
2. Keep each answer practical, natural, and crisp (2-4 sentences).
3. Return exact matching question ids.`,
      userPrompt: `Applicant: ${profile?.full_name || 'Applicant'} (${profile?.headline || ''})
Role: ${body.title || 'Open Role'} at ${body.company || 'Company'}
Job post excerpt: ${(body.description || '').slice(0, 2200)}

Questions to answer:
${JSON.stringify(questions, null, 2)}

Verified facts:
${JSON.stringify(
  facts.slice(0, 18).map((f) => ({
    type: f.fact_type,
    title: f.title,
    org: f.organization,
    bullets: f.bullets.slice(0, 3),
  })),
  null,
  2,
)}`,
    });

    return NextResponse.json({
      answers: aiResult.data.answers,
      providerUsed: aiResult.providerUsed,
    });
  } catch {
    return NextResponse.json({ answers: [] });
  }
}
