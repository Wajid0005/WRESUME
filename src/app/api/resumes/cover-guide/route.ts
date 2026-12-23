import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getExtensionUser } from '@/lib/supabase/server';
import { HUMAN_VOICE_RULES } from '@/lib/ai/humanVoice';
import { generateStructuredJson } from '@/lib/ai/provider';
import { readFacts, readPreferredProvider } from '@/lib/ai/tools';
import { mapDatabaseToVault } from '@/lib/facts/mapper';
import { getCoverStyle } from '@/lib/resume/coverStyles';

const AnalyzeSchema = z.object({
  roleBrief: z.array(z.string()).min(2).max(4),
  promptQuestions: z.array(z.string()).min(1).max(3),
  suggestedTone: z.enum([
    'concise-direct',
    'builder-pitch',
    'executive-formal',
  ]),
});

const GenerateSchema = z.object({
  coverLetter: z.string().min(60),
});

export async function POST(request: Request) {
  const auth = await getExtensionUser(request);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await request.json()) as {
    step?: 'analyze' | 'generate';
    jobText?: string;
    userThoughts?: string;
    tone?: 'concise-direct' | 'builder-pitch' | 'executive-formal';
    coverStyleId?: string;
    versionId?: string | null;
  };

  const jobText = body.jobText?.trim() ?? '';
  if (jobText.length < 20) {
    return NextResponse.json(
      { error: 'Paste at least a short job description first.' },
      { status: 400 },
    );
  }

  const [{ profile, facts }, preferredProvider] = await Promise.all([
    readFacts(auth.supabase, auth.user.id),
    readPreferredProvider(auth.supabase, auth.user.id),
  ]);

  if (body.step === 'analyze') {
    const res = await generateStructuredJson({
      preferredProvider,
      temperature: 0.4,
      schema: AnalyzeSchema,
      systemPrompt: `You explain job descriptions in plain human terms so the applicant understands the role in 10 seconds before writing a cover letter.
Return:
1. roleBrief: 2-4 crisp bullet lines summarizing what this company/team actually wants built or solved (no corporate fluff).
2. promptQuestions: 2 sharp questions asking the candidate what they genuinely care about or built for this role ("mind state" check).
3. suggestedTone: best default tone ('concise-direct' | 'builder-pitch' | 'executive-formal').`,
      userPrompt: `Job posting:\n${jobText.slice(0, 4500)}\n\nCandidate background summary: ${profile?.headline ?? ''}`,
    });

    return NextResponse.json({
      ...res.data,
      providerUsed: res.providerUsed,
    });
  }

  const tone =
    body.tone ??
    (body.coverStyleId ? getCoverStyle(body.coverStyleId).recommendedTone : 'concise-direct');

  const lengthRule =
    tone === 'concise-direct'
      ? 'Keep it ultra-crisp: 110-145 words across 2-3 short paragraphs (startup/cold-email energy).'
      : tone === 'executive-formal'
        ? 'Write 3 balanced paragraphs (~160-200 words) in polished formal correspondence style.'
        : 'Write 2-3 energetic builder paragraphs (~135-175 words) connecting shipped projects cleanly to their stack.';

  const genRes = await generateStructuredJson({
    preferredProvider,
    temperature: 0.68,
    schema: GenerateSchema,
    systemPrompt: `You are WRESUME's Human Cover Letter Writer.
${HUMAN_VOICE_RULES}

COVER LETTER RULES:
1. MANDATORY MINDSET ANCHOR: When the applicant provides "Applicant's own thoughts / focus", your VERY FIRST paragraph MUST directly center and elevate those exact ideas, projects, or personal reasons in natural polished human prose. NEVER ignore their input or write generic "I am writing to express my strong interest..." boilerplate.
2. Connect ONLY real verified experience/projects/metrics from the candidate's Personal Info below.
3. ${lengthRule}
4. Body paragraphs ONLY (do NOT add "Dear Hiring Team", date, or signature blocks — the template renders those).`,
    userPrompt: [
      `Applicant: ${profile?.full_name || 'Applicant'} (${profile?.headline || ''})`,
      body.userThoughts?.trim()
        ? `APPLICANT'S OWN THOUGHTS / MIND STATE (MUST CENTER THESE FIRST):\n"""\n${body.userThoughts.trim().slice(0, 1200)}\n"""`
        : 'Applicant left thoughts blank — draw naturally from their strongest verified projects/roles matching this job.',
      `Job description:\n${jobText.slice(0, 4200)}`,
      `\nVerified candidate facts:\n${JSON.stringify(
        facts.map((f) => ({
          type: f.fact_type,
          title: f.title,
          organization: f.organization,
          bullets: f.bullets,
        })),
      )}`,
    ].join('\n'),
  });

  const cleanLetter = genRes.data.coverLetter
    .replace(/^\s*(dear|hello|hi)\s+[^\n,]{1,40},?\s*\n+/i, '')
    .replace(/\n+\s*(regards|sincerely|best|warm regards),?[\s\S]*$/i, '')
    .trim();

  let savedVersionId: string | null = null;
  const isRealUuid = Boolean(
    body.versionId &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        body.versionId,
      ),
  );

  if (isRealUuid && body.versionId) {
    const { data: existingVer } = await auth.supabase
      .from('resume_versions')
      .select('id, content')
      .eq('id', body.versionId)
      .eq('user_id', auth.user.id)
      .maybeSingle();

    if (existingVer) {
      await auth.supabase
        .from('resume_versions')
        .update({
          content: {
            ...((existingVer.content ?? {}) as Record<string, unknown>),
            coverLetter: cleanLetter,
            ...(body.coverStyleId ? { coverStyleId: body.coverStyleId } : {}),
          },
          updated_at: new Date().toISOString(),
        })
        .eq('id', existingVer.id)
        .eq('user_id', auth.user.id);
      savedVersionId = existingVer.id;
    }
  }

  // Ensure a real resume_versions row holds the crafted letter even if user hadn't generated one yet
  if (!savedVersionId) {
    const { data: primaryRes } = await auth.supabase
      .from('resumes')
      .select('id')
      .eq('user_id', auth.user.id)
      .order('is_primary', { ascending: false })
      .limit(1)
      .maybeSingle();

    let resumeId = primaryRes?.id as string | undefined;
    if (!resumeId) {
      const { data: createdRes } = await auth.supabase
        .from('resumes')
        .insert({
          user_id: auth.user.id,
          title: 'General Resume',
          is_primary: true,
          status: 'ready',
        })
        .select('id')
        .single();
      resumeId = createdRes?.id;
    }

    const baseVault = mapDatabaseToVault(profile, facts);
    const { data: createdVer } = await auth.supabase
      .from('resume_versions')
      .insert({
        user_id: auth.user.id,
        resume_id: resumeId,
        title: 'Guided Cover Letter',
        summary: body.userThoughts?.trim()
          ? body.userThoughts.trim().slice(0, 140)
          : 'Human-guided cover letter',
        fact_ids: facts.map((f) => f.id),
        content: {
          vault: baseVault,
          kind: 'tailored',
          coverLetter: cleanLetter,
          ...(body.coverStyleId ? { coverStyleId: body.coverStyleId } : {}),
        },
        status: 'draft',
      })
      .select('id')
      .single();

    savedVersionId = createdVer?.id ?? null;
  }

  return NextResponse.json({
    coverLetter: cleanLetter,
    versionId: savedVersionId,
    providerUsed: genRes.providerUsed,
  });
}
