import { z } from 'zod';
import { generateStructuredJson } from '@/lib/ai/provider';
import type { AiProviderName } from '@/lib/ai/provider';

export interface JobPageGateInput {
  url: string;
  title?: string;
  hostname?: string;
  description?: string;
  htmlSnippet?: string;
  hasFileInput?: boolean;
  formFieldCount?: number;
}

export interface JobPageGateResult {
  isJobPage: boolean;
  confidence: number;
  pageType: 'job_posting' | 'application_form' | 'not_job';
  reason: string;
}

const NON_JOB_HOSTS = [
  'youtube.com',
  'youtu.be',
  'netflix.com',
  'spotify.com',
  'music.youtube.com',
  'instagram.com',
  'facebook.com',
  'twitter.com',
  'x.com',
  'reddit.com',
  'twitch.tv',
  'wikipedia.org',
  'chatgpt.com',
  'claude.ai',
  'gemini.google.com',
  'mail.google.com',
  'docs.google.com',
  'drive.google.com',
  'notion.so',
  'figma.com',
  'localhost',
  '127.0.0.1',
];

const KNOWN_ATS_HOSTS = [
  'greenhouse.io',
  'lever.co',
  'ashbyhq.com',
  'myworkdayjobs.com',
  'workable.com',
  'smartrecruiters.com',
  'bamboohr.com',
  'icims.com',
  'jobvite.com',
  'turing.com',
  'naukri.com',
  'internshala.com',
  'indeed.com',
  'wellfound.com',
  'unstop.com',
  'cutshort.io',
  'foundit.in',
  'hirist.com',
  'instahyre.com',
];

const JobGateSchema = z.object({
  isJobPage: z.boolean(),
  confidence: z.number(),
  pageType: z.enum(['job_posting', 'application_form', 'not_job']),
  reason: z.string(),
});

function hostMatches(hostname: string, list: string[]): boolean {
  const h = hostname.toLowerCase();
  return list.some((entry) => h === entry || h.endsWith(`.${entry}`));
}

/**
 * JEV HTML-Aware Job-Portal Classifier:
 * Reads actual sanitized HTML markup, forms, file inputs, JSON-LD, headings,
 * and URL signals so JEV decides reliably whether a webpage is an open role/apply page.
 */
export async function classifyJobPageWithJev(
  input: JobPageGateInput,
  preferredProvider: AiProviderName = 'gemini',
): Promise<JobPageGateResult> {
  const url = (input.url || '').trim();
  const host = (input.hostname || '').toLowerCase();
  const title = (input.title || '').trim();
  const desc = (input.description || '').trim();
  const htmlSnippet = (input.htmlSnippet || '').trim();
  const lowerAll = `${url} ${title} ${desc.slice(0, 1800)} ${htmlSnippet.slice(0, 1200)}`.toLowerCase();

  if (hostMatches(host, NON_JOB_HOSTS)) {
    return {
      isJobPage: false,
      confidence: 99,
      pageType: 'not_job',
      reason: `Excluded non-job domain (${host}).`,
    };
  }

  let parsedUrl: URL | null = null;
  try {
    parsedUrl = new URL(url);
  } catch {
    parsedUrl = null;
  }
  const path = (parsedUrl?.pathname || '').toLowerCase();
  const fullTarget = `${path}${parsedUrl?.search || ''}`.toLowerCase();

  const hasJobPath =
    /\/(jobs?|careers?|positions?|openings?|apply|application|opportunit|explore|roles?)/i.test(
      fullTarget,
    ) || /[?&](gh_jid|jk|jobid|job_id|ashby_jid|postingid)=/i.test(fullTarget);
  const isKnownAts = hostMatches(host, KNOWN_ATS_HOSTS);
  const hasSchemaJob = /"type"\s*:\s*"jobposting"|@type["']?\s*:\s*["']?jobposting/i.test(
    lowerAll,
  );

  // When HTML structure is provided cleanly, always let JEV judge the real DOM HTML directly
  // unless an explicit Schema.org JobPosting + apply form already confirms it 100%.
  if (hasSchemaJob && input.hasFileInput) {
    return {
      isJobPage: true,
      confidence: 98,
      pageType: 'application_form',
      reason: 'Schema.org JobPosting markup and upload form verified in HTML.',
    };
  }

  try {
    const ai = await generateStructuredJson({
      preferredProvider,
      temperature: 0.1,
      schema: JobGateSchema,
      systemPrompt: `You are JEV, WRESUME's strict HTML & DOM job-portal classifier.
Inspect the webpage URL, <title>, HTML structural snippet, form/upload inputs, buttons, and visible text.
Set isJobPage: true if the user can apply for a job, read a job description, upload a resume/cover letter, or browse an active job portal role board.
Set isJobPage: false for YouTube/video players, news articles, blogs, coding docs, shopping, social feeds, login walls without job content, or generic company marketing homepages.`,
      userPrompt: [
        `URL: ${url}`,
        `Host known job portal: ${isKnownAts}`,
        `Title: ${title}`,
        `Has file upload box: ${Boolean(input.hasFileInput)} | Form inputs: ${input.formFieldCount ?? 0}`,
        htmlSnippet
          ? `Sanitized HTML & DOM signals:\n${htmlSnippet.slice(0, 2200)}`
          : '',
        desc ? `Visible text excerpt:\n${desc.slice(0, 1200)}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    });

    return {
      isJobPage: ai.data.isJobPage,
      confidence: Math.max(
        0,
        Math.min(100, Math.round(ai.data.confidence || 0)),
      ),
      pageType: ai.data.pageType,
      reason: ai.data.reason.slice(0, 140),
    };
  } catch {
    const strongTerms = [
      'responsibilities',
      'qualifications',
      'requirements',
      'apply for this',
      'submit application',
      'job description',
      'about the role',
      'resume/cv',
    ];
    const termHits = strongTerms.filter((t) => lowerAll.includes(t)).length;
    const fallbackYes =
      isKnownAts ||
      Boolean(input.hasFileInput && termHits >= 1) ||
      (hasJobPath && termHits >= 2);
    return {
      isJobPage: fallbackYes,
      confidence: 70,
      pageType: fallbackYes ? 'job_posting' : 'not_job',
      reason: 'Fallback deterministic HTML signal check.',
    };
  }
}
