import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getApiUser } from '@/lib/supabase/server';
import { readFacts, readPreferredProvider } from '@/lib/ai/tools';
import { generateStructuredJson } from '@/lib/ai/provider';

const PortfolioIntroSchema = z.object({
  intro: z.string().min(1),
});

export async function POST() {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { supabase, user } = auth;
  const [{ profile, facts }, preferredProvider] = await Promise.all([
    readFacts(supabase, user.id),
    readPreferredProvider(supabase, user.id),
  ]);

  if (facts.length === 0 && !profile?.headline) {
    return NextResponse.json(
      { error: 'Add a headline or facts in Personal info first.' },
      { status: 400 },
    );
  }

  try {
    const compactFacts = facts.slice(0, 10).map((f) => ({
      type: f.fact_type,
      title: f.title,
      org: f.organization,
      subtitle: f.subtitle,
    }));

    const aiResult = await generateStructuredJson({
      preferredProvider,
      schema: PortfolioIntroSchema,
      systemPrompt: `You are WRESUME's Portfolio Writer.
Write a crisp, natural 2-sentence first-person portfolio intro (under 45 words) grounded ONLY in the user's verified facts. No buzzwords, no unverified claims.`,
      userPrompt: `Name: ${profile?.full_name || 'Applicant'}\nHeadline: ${profile?.headline || ''}\nCity: ${profile?.city || ''}\nVerified facts:\n${JSON.stringify(compactFacts, null, 2)}`,
    });

    const cleanIntro = aiResult.data.intro.trim().slice(0, 320);
    await supabase.from('portfolio').upsert(
      {
        user_id: user.id,
        intro: cleanIntro,
      },
      { onConflict: 'user_id' },
    );

    return NextResponse.json({
      intro: cleanIntro,
      providerUsed: aiResult.providerUsed,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to generate portfolio intro.',
      },
      { status: 400 },
    );
  }
}
