import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { mapDatabaseToVault, type FactRow } from '@/lib/facts/mapper';
import {
  extractEmailAddress,
  isNoReplyEmail,
  type GmailMessageSummary,
} from '@/lib/gmail/client';
import { cleanDuplicateDatabaseRecords } from '@/lib/jev/deduplicate';
import { refineEmailClassification } from '@/lib/jev/emailRules';
import { enforceJevResumeHygiene } from '@/lib/jev/resumeDedup';
import { HUMAN_VOICE_RULES } from './humanVoice';
import {
  generateStructuredJson,
  generateStructuredJsonFromPdf,
} from './provider';
import {
  draftEmailRecord,
  readFacts,
  readJob,
  readPreferredProvider,
} from './tools';

const TailorOutputSchema = z.object({
  versionTitle: z.string().min(1),
  targetRole: z.string().min(1),
  summary: z.string().min(1),
  coverLetter: z.string(),
  selectedFacts: z
    .array(
      z.object({
        factId: z.string(),
        tailoredBullets: z.array(z.string()).optional(),
      }),
    )
    .min(1),
});

const FitOutputSchema = z.object({
  score: z.number(),
  verdict: z.enum(['Apply now', 'Worth a try', 'Stretch']),
  headline: z.string().min(1),
  matchedFacts: z.array(
    z.object({
      factId: z.string(),
      reason: z.string().min(1),
    }),
  ),
  gaps: z.array(z.string()),
});

const FollowUpEmailSchema = z.object({
  subject: z.string().min(1),
  body: z.string().min(1),
  factIdsUsed: z.array(z.string()),
});

function serializeFactsForPrompt(facts: FactRow[]) {
  return facts.map((f) => ({
    factId: f.id,
    type: f.fact_type,
    title: f.title,
    subtitle: f.subtitle,
    organization: f.organization,
    dates: [f.start_date, f.is_current ? 'Present' : f.end_date]
      .filter(Boolean)
      .join(' - '),
    bullets: f.bullets,
  }));
}

async function getOrCreatePrimaryResumeId(
  supabase: SupabaseClient,
  userId: string,
): Promise<string> {
  const { data: primary } = await supabase
    .from('resumes')
    .select('id')
    .eq('user_id', userId)
    .order('is_primary', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (primary?.id) {
    return primary.id;
  }

  const { data: created, error: createErr } = await supabase
    .from('resumes')
    .insert({
      user_id: userId,
      title: 'General Resume',
      is_primary: true,
      status: 'ready',
    })
    .select('id')
    .single();

  if (createErr) throw new Error(createErr.message);
  return created.id;
}

export async function runTailorAgent(
  supabase: SupabaseClient,
  userId: string,
  input: {
    jobText: string;
    resumeId?: string;
    jobId?: string;
    uploadedVaultContext?: string;
    userThoughts?: string;
    coverTone?: 'concise-direct' | 'builder-pitch' | 'executive-formal';
  },
) {
  const [{ profile, facts }, preferredProvider] = await Promise.all([
    readFacts(supabase, userId),
    readPreferredProvider(supabase, userId),
  ]);

  if (facts.length === 0) {
    throw new Error(
      'Add at least one verified fact in Facts vault before tailoring a resume.',
    );
  }

  const factMap = new Map(facts.map((f) => [f.id, f]));
  const extraContextBlock = input.uploadedVaultContext
    ? `\n\nAdditional context from user's Best & Last Uploaded resumes (prefer strongest relevant wording, never invent claims):\n${input.uploadedVaultContext.slice(0, 2600)}`
    : '';
  const thoughtsBlock = input.userThoughts?.trim()
    ? `\n\nApplicant's own mindset & points to emphasize in Cover Letter:\n${input.userThoughts.trim().slice(0, 800)}`
    : '';
  const toneNote =
    input.coverTone === 'concise-direct'
      ? 'Keep coverLetter ultra-punchy (115-145 words, direct builder/startup pitch).'
      : input.coverTone === 'executive-formal'
        ? 'Write coverLetter as a crisp 3-paragraph formal note (150-190 words).'
        : 'Write coverLetter as an authentic, grounded 140-175 word builder pitch.';

  const aiResult = await generateStructuredJson({
    preferredProvider,
    temperature: 0.6,
    schema: TailorOutputSchema,
    systemPrompt: `You are WRESUME's Lead Resume Strategist & Creative Tailor agent.
${HUMAN_VOICE_RULES}

TAILORING RULES:
1. Grounding: Select from the user's verified facts provided below. Every selectedFacts item MUST reference an exact factId from the input list. NEVER invent companies, degrees, metrics, or tools not supported by that fact.
2. Richness (1 or 2 pages OK): NEVER drop experience roles, projects, education, or skills! Rank and include ALL verified experience roles (up to 5) and ALL verified projects (up to 5) in relevance order so nothing impressive gets erased.
3. Smart Framing (never obvious/forced): Put the most relevant experience/projects first and rewrite bullets with clear, natural human English highlighting the exact overlapping skills & architectural work. Never force awkward connections to unrelated hobbies or buzzwords.
4. Cover Letter: ${toneNote} Address to the hiring team (body paragraphs only without date/signature headers).`,
    userPrompt: `Applicant name: ${profile?.full_name || 'Applicant'}\nJob posting or target role:\n${input.jobText.slice(0, 4200)}${extraContextBlock}${thoughtsBlock}\n\nVerified user facts:\n${JSON.stringify(serializeFactsForPrompt(facts))}`,
  });

  // Grounding guard: strip any factId not present in the user's verified Postgres facts
  const tailoredById = new Map<string, string[] | undefined>();
  const orderedSelectedIds: string[] = [];

  for (const item of aiResult.data.selectedFacts) {
    if (factMap.has(item.factId) && !tailoredById.has(item.factId)) {
      tailoredById.set(item.factId, item.tailoredBullets);
      orderedSelectedIds.push(item.factId);
    }
  }

  // Keep user-approved included facts intact so projects, experience roles, education & skills are NEVER dropped
  const includedFacts = facts.filter(
    (f) => f.metadata?.includeInResume !== 'false',
  );
  const rankIdx = new Map(orderedSelectedIds.map((id, i) => [id, i]));

  const prioritizedExp = includedFacts
    .filter((f) => f.fact_type === 'experience')
    .sort((a, b) => (rankIdx.get(a.id) ?? 999) - (rankIdx.get(b.id) ?? 999))
    .slice(0, 5);
  const prioritizedProj = includedFacts
    .filter((f) => f.fact_type === 'project')
    .sort((a, b) => (rankIdx.get(a.id) ?? 999) - (rankIdx.get(b.id) ?? 999))
    .slice(0, 5);
  const preservedOthers = includedFacts.filter(
    (f) => f.fact_type !== 'experience' && f.fact_type !== 'project',
  );

  const selectedRows: FactRow[] = [
    ...preservedOthers,
    ...prioritizedExp,
    ...prioritizedProj,
  ].map((f) => {
    const rewritten = tailoredById.get(f.id);
    return {
      ...f,
      bullets:
        rewritten && rewritten.length > 0 && f.fact_type !== 'skill'
          ? rewritten.map((b) => b.trim()).filter(Boolean)
          : f.bullets,
    };
  });

  const verifiedFactIds = selectedRows.map((f) => f.id);
  const rowsForSheet = selectedRows.length > 0 ? selectedRows : facts;
  const tailoredVault = mapDatabaseToVault(
    profile
      ? { ...profile, headline: aiResult.data.targetRole || profile.headline }
      : null,
    rowsForSheet,
  );

  const targetResumeId =
    input.resumeId ?? (await getOrCreatePrimaryResumeId(supabase, userId));

  const { data: version, error: insertErr } = await supabase
    .from('resume_versions')
    .insert({
      user_id: userId,
      resume_id: targetResumeId,
      job_id: input.jobId ?? null,
      title: aiResult.data.versionTitle,
      summary: aiResult.data.summary,
      fact_ids: verifiedFactIds,
      content: {
        vault: tailoredVault,
        kind: 'tailored',
        coverLetter: aiResult.data.coverLetter.trim(),
        providerUsed: aiResult.providerUsed,
        modelUsed: aiResult.modelUsed,
      },
      status: 'draft',
    })
    .select()
    .single();

  if (insertErr) throw new Error(insertErr.message);

  await enforceJevResumeHygiene(supabase, userId).catch(() => {});

  return {
    version,
    providerUsed: aiResult.providerUsed,
    modelUsed: aiResult.modelUsed,
  };
}

export async function runFitAgent(
  supabase: SupabaseClient,
  userId: string,
  input: {
    jobId?: string;
    jobText?: string;
  },
) {
  const [{ facts }, preferredProvider] = await Promise.all([
    readFacts(supabase, userId),
    readPreferredProvider(supabase, userId),
  ]);

  if (facts.length === 0) {
    throw new Error(
      'Add verified facts in Facts vault before checking job fit.',
    );
  }

  let jobText = input.jobText?.trim() ?? '';
  if (input.jobId) {
    const job = await readJob(supabase, userId, input.jobId);
    if (!job) throw new Error('Job not found.');
    jobText =
      jobText ||
      `${job.title} at ${job.company}\n${job.description || job.job_url}`;
  }

  if (!jobText) {
    throw new Error('Provide a job post or saved jobId.');
  }

  const validIds = new Set(facts.map((f) => f.id));

  const aiResult = await generateStructuredJson({
    preferredProvider,
    schema: FitOutputSchema,
    systemPrompt: `You are WRESUME's Fit agent.
Compare the job posting strictly against the user's verified facts.
Every matchedFacts item MUST cite an exact factId from the input list. Never claim the user has a skill or project absent from the facts list. Put missing requirements in gaps.`,
    userPrompt: `Job posting:\n${jobText.slice(0, 4200)}\n\nVerified user facts:\n${JSON.stringify(serializeFactsForPrompt(facts))}`,
  });

  const groundedMatches = aiResult.data.matchedFacts.filter((m) =>
    validIds.has(m.factId),
  );

  const score = Math.max(0, Math.min(100, Math.round(aiResult.data.score || 0)));

  const summary = {
    verdict: aiResult.data.verdict,
    headline: aiResult.data.headline.trim().slice(0, 200),
    matchedFacts: groundedMatches,
    gaps: aiResult.data.gaps.map((g) => g.trim()).filter(Boolean).slice(0, 5),
    providerUsed: aiResult.providerUsed,
    modelUsed: aiResult.modelUsed,
  };

  if (input.jobId) {
    await supabase
      .from('jobs')
      .update({
        fit_score: score,
        fit_summary: summary,
      })
      .eq('id', input.jobId)
      .eq('user_id', userId);
  }

  return {
    score,
    ...summary,
  };
}

export async function runFollowUpEmailAgent(
  supabase: SupabaseClient,
  userId: string,
  input: {
    jobId: string;
    recipient?: string;
  },
) {
  const [job, { profile, facts }, preferredProvider] = await Promise.all([
    readJob(supabase, userId, input.jobId),
    readFacts(supabase, userId),
    readPreferredProvider(supabase, userId),
  ]);

  if (!job) {
    throw new Error('Job not found.');
  }

  const validIds = new Set(facts.map((f) => f.id));

  const aiResult = await generateStructuredJson({
    preferredProvider,
    schema: FollowUpEmailSchema,
    systemPrompt: `You are WRESUME's Follow-up agent.
Write a concise, polite, non-pushy follow-up email (under 110 words) signed with the user's real name.
Only mention verified facts from the provided list and cite their factIds in factIdsUsed.`,
    userPrompt: `Applicant name: ${profile?.full_name || 'Applicant'}\nJob title: ${job.title}\nCompany: ${job.company || 'Hiring Team'}\nApplied at: ${job.applied_at || 'recently'}\n\nVerified user facts:\n${JSON.stringify(serializeFactsForPrompt(facts).slice(0, 8), null, 2)}`,
  });

  const groundedIds = aiResult.data.factIdsUsed.filter((id) =>
    validIds.has(id),
  );

  const rawRecipient = (input.recipient ?? job.contact_email ?? '').trim();
  const cleanRecipient = extractEmailAddress(rawRecipient);
  const blockedNoReply = Boolean(cleanRecipient && isNoReplyEmail(cleanRecipient));
  const finalRecipient =
    cleanRecipient && !blockedNoReply ? cleanRecipient : '';

  const companyQuery = (job.company || '').trim();
  const hrSearchHint =
    !finalRecipient && companyQuery
      ? `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${companyQuery} HR recruiter`)}`
      : null;

  const email = await draftEmailRecord(supabase, userId, {
    jobId: job.id,
    recipient: finalRecipient,
    subject: aiResult.data.subject,
    body: aiResult.data.body,
  });

  return {
    email,
    hrSearchHint,
    blockedNoReply,
    factIdsUsed: groundedIds,
    providerUsed: aiResult.providerUsed,
    modelUsed: aiResult.modelUsed,
  };
}

const EmailAnalysisSchema = z.object({
  items: z.array(
    z.object({
      messageId: z.string(),
      isJobRelated: z.boolean(),
      company: z.string(),
      roleTitle: z.string(),
      status: z.enum([
        'suggested',
        'saved',
        'waiting',
        'interview',
        'offer',
        'rejected',
      ]),
      eventType: z.enum([
        'portal_suggestion',
        'confirmation',
        'assessment',
        'interview_invite',
        'offer',
        'rejection',
        'other',
      ]),
      contactEmail: z.string(),
      summary: z.string(),
    }),
  ),
});

export async function runEmailAnalysisAgent(
  supabase: SupabaseClient,
  userId: string,
  messages: GmailMessageSummary[],
) {
  if (messages.length === 0) {
    return { items: [], providerUsed: null, modelUsed: null };
  }

  const preferredProvider = await readPreferredProvider(supabase, userId);

  const compact = messages.map((m) => ({
    messageId: m.id,
    folder: m.labelIds.includes('SENT')
      ? 'SENT'
      : m.labelIds.includes('CATEGORY_PROMOTIONS')
        ? 'PROMOTIONS'
        : m.labelIds.includes('CATEGORY_UPDATES')
          ? 'UPDATES'
          : 'INBOX',
    from: m.from,
    replyTo: m.replyTo,
    to: m.to,
    subject: m.subject,
    date: m.date,
    snippet: m.snippet.slice(0, 280),
  }));

  const aiResult = await generateStructuredJson({
    preferredProvider,
    schema: EmailAnalysisSchema,
    systemPrompt: `You are WRESUME's Gmail Analyzer agent.
Inspect each email (from INBOX, UPDATES, PROMOTIONS, or SENT) and reason carefully about whether the user actually applied or whether a job portal is only suggesting an opening:
1. If folder is SENT and the user sent a job application, cold email, or resume to a company/recruiter:
   -> isJobRelated: true, status: "waiting", eventType: "confirmation" (use "to" as contactEmail).
2. If the email is from a job portal/newsletter/recruiter suggesting roles the user has NOT applied to yet (e.g. LinkedIn, Internshala, Naukri, Indeed, Unstop, Glassdoor, Wellfound alerts like "jobs for you", "new openings", "recommended", "apply now", "we think you'd be a good fit", "invite to apply", or promo tab job digests):
   -> isJobRelated: true, status: "suggested", eventType: "portal_suggestion"
   IMPORTANT: Never put an unapplied portal suggestion or invitation-to-apply into "waiting".
3. ONLY put into "waiting" (eventType: "confirmation" or "assessment") if the email explicitly confirms the user ALREADY SUBMITTED an application (e.g. "thank you for applying", "we received your application", "your application for...", "application submitted") OR invites them to an assessment/coding test for a submitted application.
4. Interview invite / scheduling email -> status: "interview", eventType: "interview_invite".
5. Job offer -> status: "offer", eventType: "offer".
6. Rejection -> status: "rejected", eventType: "rejection".
7. Pure non-job spam/marketing/receipts/college admin notices -> isJobRelated: false.
Extract a clean company name (or portal name if multiple roles), roleTitle, and ONLY a real human/recruiting contactEmail (prefer replyTo or recruiter address in body/from; NEVER return noreply@, no-reply@, donotreply@, notifications@, or automated mailer addresses—use empty string "" instead).`,
    userPrompt: `Emails to classify:\n${JSON.stringify(compact, null, 2)}`,
  });

  const msgById = new Map(messages.map((m) => [m.id, m]));
  const cleanedItems = aiResult.data.items.map((item) => {
    const original = msgById.get(item.messageId);
    const candidates = [
      item.contactEmail,
      original?.replyTo ?? '',
      original?.labelIds.includes('SENT') ? (original?.to ?? '') : (original?.from ?? ''),
    ];
    let safeContact = '';
    for (const candidate of candidates) {
      const addr = extractEmailAddress(candidate);
      if (addr && !isNoReplyEmail(addr)) {
        safeContact = addr;
        break;
      }
    }
    return refineEmailClassification(
      {
        ...item,
        contactEmail: safeContact,
      },
      original,
    );
  });

  return {
    items: cleanedItems,
    providerUsed: aiResult.providerUsed,
    modelUsed: aiResult.modelUsed,
  };
}

const ResumeImportSchema = z.object({
  basics: z.object({
    fullName: z.string(),
    headline: z.string(),
    city: z.string(),
    email: z.string(),
    phone: z.string(),
    links: z.array(
      z.object({
        label: z.string(),
        url: z.string(),
      }),
    ),
  }),
  education: z.array(
    z.object({
      institution: z.string(),
      degree: z.string(),
      field: z.string(),
      startYear: z.string(),
      endYear: z.string(),
      grade: z.string(),
      notes: z.string(),
    }),
  ),
  experience: z.array(
    z.object({
      role: z.string(),
      company: z.string(),
      location: z.string(),
      startDate: z.string(),
      endDate: z.string(),
      isCurrent: z.boolean(),
      bullets: z.array(z.string()),
    }),
  ),
  projects: z.array(
    z.object({
      title: z.string(),
      stack: z.string(),
      link: z.string(),
      period: z.string(),
      bullets: z.array(z.string()),
    }),
  ),
  skills: z.array(
    z.object({
      category: z.string(),
      items: z.array(z.string()),
    }),
  ),
  achievements: z.array(
    z.object({
      title: z.string(),
      issuer: z.string(),
      date: z.string(),
      description: z.string(),
    }),
  ),
  firstImpression: z.object({
    score: z.number(),
    verdict: z.string(),
    strengths: z.array(z.string()),
    improvements: z.array(z.string()),
  }),
});

export async function runResumeImportAgent(
  supabase: SupabaseClient,
  userId: string,
  pdfBase64: string,
) {
  const aiResult = await generateStructuredJsonFromPdf({
    pdfBase64,
    schema: ResumeImportSchema,
    systemPrompt: `You are WRESUME's Resume Importer & Reviewer.
1. Extract ONLY facts explicitly written in the attached PDF resume.
Never invent metrics, dates, companies, links, or skills not present in the resume. Use empty string "" for missing optional fields.
2. Score firstImpression (0-100) honestly on a recruiter's 10-second scan: visual clarity, quantified impact, concise bullets, ATS keyword match, and 1-page density. Give 2-3 specific strengths and 2-3 actionable improvements.`,
    userPrompt:
      'Extract all basics, education, experience, projects, skill groups, and achievements from this resume PDF, and score its first impression.',
  });

  const parsed = aiResult.data;

  // Read existing profile so we preserve avatar_url and avoid clobbering existing fields with blanks
  const { data: existingProfile } = await supabase
    .from('profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  const mergedLinks = parsed.basics.links
    .filter((l) => l.label.trim() || l.url.trim())
    .map((l, idx) => ({
      id: `imp_${Date.now()}_${idx}`,
      label: l.label.trim() || 'Link',
      url: l.url.trim(),
    }));

  await supabase.from('profiles').upsert(
    {
      user_id: userId,
      full_name: parsed.basics.fullName.trim() || existingProfile?.full_name || '',
      headline: parsed.basics.headline.trim() || existingProfile?.headline || '',
      city: parsed.basics.city.trim() || existingProfile?.city || '',
      email: parsed.basics.email.trim() || existingProfile?.email || '',
      phone: parsed.basics.phone.trim() || existingProfile?.phone || '',
      links: mergedLinks.length > 0 ? mergedLinks : (existingProfile?.links ?? []),
    },
    { onConflict: 'user_id' },
  );

  const makeFactRow = (
    order: number,
    fields: {
      fact_type: 'education' | 'experience' | 'project' | 'skill' | 'achievement';
      title: string;
      subtitle?: string;
      organization?: string;
      location?: string;
      start_date?: string;
      end_date?: string;
      is_current?: boolean;
      bullets?: string[];
      metadata?: Record<string, string>;
    },
  ) => ({
    user_id: userId,
    fact_type: fields.fact_type,
    title: fields.title,
    subtitle: fields.subtitle ?? '',
    organization: fields.organization ?? '',
    location: fields.location ?? '',
    start_date: fields.start_date ?? '',
    end_date: fields.end_date ?? '',
    is_current: fields.is_current ?? false,
    bullets: fields.bullets ?? [],
    metadata: fields.metadata ?? {},
    source: 'resume_pdf',
    verified: true,
    sort_order: order,
  });

  const rowsToInsert: Record<string, unknown>[] = [];
  let sortOrder = 0;

  for (const edu of parsed.education) {
    if (!edu.institution.trim() && !edu.degree.trim()) continue;
    rowsToInsert.push(
      makeFactRow(sortOrder++, {
        fact_type: 'education',
        organization: edu.institution.trim(),
        title: edu.degree.trim() || edu.institution.trim(),
        subtitle: edu.field.trim(),
        start_date: edu.startYear.trim(),
        end_date: edu.endYear.trim(),
        bullets: edu.notes.trim() ? [edu.notes.trim()] : [],
        metadata: { grade: edu.grade.trim(), notes: edu.notes.trim() },
      }),
    );
  }

  for (const exp of parsed.experience) {
    if (!exp.role.trim() && !exp.company.trim()) continue;
    rowsToInsert.push(
      makeFactRow(sortOrder++, {
        fact_type: 'experience',
        title: exp.role.trim(),
        organization: exp.company.trim(),
        location: exp.location.trim(),
        start_date: exp.startDate.trim(),
        end_date: exp.isCurrent ? 'Present' : exp.endDate.trim(),
        is_current: exp.isCurrent,
        bullets: exp.bullets.map((b) => b.trim()).filter(Boolean),
      }),
    );
  }

  for (const proj of parsed.projects) {
    if (!proj.title.trim()) continue;
    rowsToInsert.push(
      makeFactRow(sortOrder++, {
        fact_type: 'project',
        title: proj.title.trim(),
        subtitle: proj.stack.trim(),
        start_date: proj.period.trim(),
        bullets: proj.bullets.map((b) => b.trim()).filter(Boolean),
        metadata: { link: proj.link.trim() },
      }),
    );
  }

  for (const skill of parsed.skills) {
    const items = skill.items.map((i) => i.trim()).filter(Boolean);
    if (items.length === 0) continue;
    rowsToInsert.push(
      makeFactRow(sortOrder++, {
        fact_type: 'skill',
        title: skill.category.trim() || 'Skills',
        bullets: items,
      }),
    );
  }

  for (const ach of parsed.achievements) {
    if (!ach.title.trim()) continue;
    rowsToInsert.push(
      makeFactRow(sortOrder++, {
        fact_type: 'achievement',
        title: ach.title.trim(),
        organization: ach.issuer.trim(),
        start_date: ach.date.trim(),
        subtitle: ach.description.trim(),
      }),
    );
  }

  if (rowsToInsert.length > 0) {
    const { error: insertErr } = await supabase.from('facts').insert(rowsToInsert);
    if (insertErr) throw new Error(insertErr.message);
  }

  // Run JEV deduplication immediately so repeated uploads merge instead of duplicating
  await cleanDuplicateDatabaseRecords(supabase, userId);

  await supabase.from('settings').upsert(
    {
      user_id: userId,
      onboarding_completed: true,
    },
    { onConflict: 'user_id' },
  );

  const { profile: refreshedProfile, facts: refreshedFacts } = await readFacts(
    supabase,
    userId,
  );
  const previewVault = mapDatabaseToVault(refreshedProfile, refreshedFacts);

  const normalizedFirstImpression = {
    score: Math.max(
      0,
      Math.min(100, Math.round(aiResult.data.firstImpression.score || 0)),
    ),
    verdict: aiResult.data.firstImpression.verdict.trim().slice(0, 140),
    strengths: aiResult.data.firstImpression.strengths
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4),
    improvements: aiResult.data.firstImpression.improvements
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4),
  };

  let uploadedVersionId: string | null = null;
  if (refreshedFacts.length > 0) {
    const targetResumeId = await getOrCreatePrimaryResumeId(supabase, userId);

    // Keep strictly one "Last uploaded" resume version slot per user
    const { data: existingUploaded } = await supabase
      .from('resume_versions')
      .select('id, content')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false });

    const uploadedRows = (existingUploaded ?? []).filter(
      (v) => (v.content as Record<string, unknown> | null)?.kind === 'uploaded',
    );
    const keepId = uploadedRows[0]?.id ?? null;
    const staleUploadedIds = uploadedRows.slice(1).map((v) => v.id);

    if (staleUploadedIds.length > 0) {
      await supabase
        .from('resume_versions')
        .delete()
        .in('id', staleUploadedIds)
        .eq('user_id', userId);
    }

    const versionPayload = {
      resume_id: targetResumeId,
      job_id: null,
      title: 'Last uploaded',
      summary: normalizedFirstImpression.verdict,
      fact_ids: refreshedFacts.map((f) => f.id),
      content: {
        vault: previewVault,
        kind: 'uploaded',
        firstImpression: normalizedFirstImpression,
        providerUsed: aiResult.providerUsed,
        modelUsed: aiResult.modelUsed,
      },
      status: 'approved',
    };

    if (keepId) {
      const { data: updatedVer } = await supabase
        .from('resume_versions')
        .update(versionPayload)
        .eq('id', keepId)
        .eq('user_id', userId)
        .select('id')
        .single();
      uploadedVersionId = updatedVer?.id ?? keepId;
    } else {
      const { data: uploadedVer } = await supabase
        .from('resume_versions')
        .insert({ user_id: userId, ...versionPayload })
        .select('id')
        .single();
      uploadedVersionId = uploadedVer?.id ?? null;
    }
  }

  return {
    importedCount: rowsToInsert.length,
    firstImpression: normalizedFirstImpression,
    previewVault,
    uploadedVersionId,
    providerUsed: aiResult.providerUsed,
    modelUsed: aiResult.modelUsed,
  };
}

const ResumeEnhanceSchema = z.object({
  headline: z.string(),
  summary: z.string(),
  redFlagsFixed: z.array(z.string()).max(4),
  rewrittenFacts: z.array(
    z.object({
      factId: z.string(),
      bullets: z.array(z.string()),
    }),
  ),
  firstImpressionAfter: z.number(),
});

export async function runResumeEnhanceAgent(
  supabase: SupabaseClient,
  userId: string,
) {
  const [{ profile, facts }, preferredProvider] = await Promise.all([
    readFacts(supabase, userId),
    readPreferredProvider(supabase, userId),
  ]);

  if (facts.length === 0) {
    throw new Error(
      'Upload a resume or add at least one verified fact in Personal info before enhancing.',
    );
  }

  const aiResult = await generateStructuredJson({
    preferredProvider,
    temperature: 0.65,
    schema: ResumeEnhanceSchema,
    systemPrompt: `You are WRESUME's Lead Human-Voice Resume Strategist.
Your job is to transform a candidate's raw resume bullets into noticeably sharper, natural, recruiter-respecting writing — NEVER echo original sentences untouched!
${HUMAN_VOICE_RULES}

ENHANCE REQUIREMENTS:
1. Craft a crisp, confident human role headline (4-8 words, clean & accurate).
2. For EVERY experience and project factId in the input list, rewrite its bullets cleanly so a busy technical or hiring lead understands WHAT was built, HOW it works, and WHY it mattered — without sounding like a thesaurus or ChatGPT template.
3. Preserve ALL roles, projects, education, skills, and achievements (1 or 2 pages OK when content is rich).
4. List 2-4 specific weak phrasing issues/red flags you fixed in redFlagsFixed, and write a concise summary of what changed + projected firstImpressionAfter (0-100).`,
    userPrompt: `Current headline: ${profile?.headline || 'Not set'}\nVerified user facts:\n${JSON.stringify(serializeFactsForPrompt(facts))}`,
  });

  const rewrittenMap = new Map(
    aiResult.data.rewrittenFacts.map((r) => [r.factId, r.bullets]),
  );

  const sampleDiffs: { title: string; before: string; after: string }[] = [];

  const enhancedRows: FactRow[] = facts.map((f) => {
    const rewritten = rewrittenMap.get(f.id);
    if (
      rewritten &&
      rewritten.length > 0 &&
      (f.fact_type === 'experience' || f.fact_type === 'project')
    ) {
      const cleanRewritten = rewritten.map((b) => b.trim()).filter(Boolean);
      const beforeFirst = f.bullets[0]?.trim() ?? '';
      const afterFirst = cleanRewritten[0] ?? '';
      if (
        sampleDiffs.length < 3 &&
        beforeFirst &&
        afterFirst &&
        beforeFirst.toLowerCase() !== afterFirst.toLowerCase()
      ) {
        sampleDiffs.push({
          title: f.title,
          before: beforeFirst,
          after: afterFirst,
        });
      }
      return {
        ...f,
        bullets: cleanRewritten,
      };
    }
    return f;
  });

  const enhancedVault = mapDatabaseToVault(
    profile
      ? { ...profile, headline: aiResult.data.headline.trim() || profile.headline }
      : null,
    enhancedRows,
  );

  const targetResumeId = await getOrCreatePrimaryResumeId(supabase, userId);

  const projectedScore = Math.max(
    0,
    Math.min(100, Math.round(aiResult.data.firstImpressionAfter || 0)),
  );

  // Replace previous standalone 'enhanced' draft slot so versions never pile up beyond 3-4
  await supabase
    .from('resume_versions')
    .delete()
    .eq('user_id', userId)
    .contains('content', { kind: 'enhanced' })
    .not('content', 'cs', JSON.stringify({ best: true }));

  const { data: version, error: insertErr } = await supabase
    .from('resume_versions')
    .insert({
      user_id: userId,
      resume_id: targetResumeId,
      job_id: null,
      title: `AI Polished (${new Date().toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })})`,
      summary: aiResult.data.summary.trim().slice(0, 320),
      fact_ids: facts.map((f) => f.id),
      content: {
        vault: enhancedVault,
        kind: 'enhanced',
        projectedScore,
        redFlagsFixed: aiResult.data.redFlagsFixed ?? [],
        sampleDiffs,
        providerUsed: aiResult.providerUsed,
        modelUsed: aiResult.modelUsed,
      },
      status: 'draft',
    })
    .select()
    .single();

  if (insertErr) throw new Error(insertErr.message);

  await enforceJevResumeHygiene(supabase, userId).catch(() => {});

  return {
    version,
    projectedScore,
    redFlagsFixed: aiResult.data.redFlagsFixed ?? [],
    sampleDiffs,
    providerUsed: aiResult.providerUsed,
    modelUsed: aiResult.modelUsed,
  };
}


