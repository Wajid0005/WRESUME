import type { GmailMessageSummary } from '@/lib/gmail/client';

export type JobPipelineStatus =
  | 'suggested'
  | 'saved'
  | 'waiting'
  | 'interview'
  | 'offer'
  | 'rejected';

export type JobEventKind =
  | 'portal_suggestion'
  | 'confirmation'
  | 'assessment'
  | 'interview_invite'
  | 'offer'
  | 'rejection'
  | 'other';

export interface AnalyzedEmailItem {
  messageId: string;
  isJobRelated: boolean;
  company: string;
  roleTitle: string;
  status: JobPipelineStatus;
  eventType: JobEventKind;
  contactEmail: string;
  summary: string;
}

const PORTAL_SENDERS = [
  'linkedin.com',
  'internshala.com',
  'naukri.com',
  'indeed.com',
  'unstop.com',
  'wellfound.com',
  'angel.co',
  'glassdoor.com',
  'cutshort.io',
  'foundit.in',
  'monsterindia.com',
  'hirist.com',
  'instahyre.com',
  'cuvette.tech',
  'turing.com',
  'remotive.com',
  'himalayas.app',
  'ziprecruiter.com',
];

const SUGGESTION_PHRASES = [
  'jobs for you',
  'new jobs matching',
  'recommended jobs',
  'top job picks',
  'top openings',
  'job alert',
  'daily jobs',
  'weekly job',
  'invite to apply',
  'you might be a good fit',
  'we think you would be a fit',
  'jobs you may like',
  'hiring now',
  'featured opportunities',
  'apply before',
];

const APPLIED_CONFIRMATION_PHRASES = [
  'thank you for applying',
  'thanks for applying',
  'we received your application',
  'your application has been received',
  'application submitted',
  'application for the',
  'your application to ',
  'successfully applied',
];

const ASSESSMENT_PHRASES = [
  'online assessment',
  'coding assessment',
  'coding challenge',
  'hackerrank',
  'codility',
  'mettl',
  'take-home',
  'technical test',
];

const INTERVIEW_PHRASES = [
  'schedule your interview',
  'interview invitation',
  'invite you to an interview',
  'interview round',
  'calendly.com',
  'phone screen',
];

const OFFER_PHRASES = [
  'offer letter',
  'pleased to offer',
  'congratulations on your offer',
  'formal offer of employment',
];

const REJECTION_PHRASES = [
  'unfortunately',
  'not moving forward',
  'other candidates',
  'regret to inform',
  'decided not to proceed',
];

/**
 * JEV deterministic mail segregation guard.
 * Guarantees job-portal alerts / digests stay strictly in `suggested`
 * and never pollute the `waiting` (applied) pipeline.
 */
export function refineEmailClassification(
  item: AnalyzedEmailItem,
  original: GmailMessageSummary | undefined,
): AnalyzedEmailItem {
  if (!original || !item.isJobRelated) return item;

  const isSent = original.labelIds.includes('SENT');
  const isPromo = original.labelIds.includes('CATEGORY_PROMOTIONS');
  const senderLower = (original.from || '').toLowerCase();
  const textBlob = `${original.subject} ${original.snippet}`.toLowerCase();

  const hasAppliedConfirmation =
    isSent ||
    APPLIED_CONFIRMATION_PHRASES.some((phrase) => textBlob.includes(phrase));

  const isFromPortal = PORTAL_SENDERS.some((domain) =>
    senderLower.includes(domain),
  );
  const looksLikeDigest = SUGGESTION_PHRASES.some((phrase) =>
    textBlob.includes(phrase),
  );

  // Never classify unapplied portal alerts or promotions as already-applied waiting roles
  if (
    !hasAppliedConfirmation &&
    (looksLikeDigest || (isFromPortal && isPromo) || item.eventType === 'portal_suggestion')
  ) {
    return {
      ...item,
      status: 'suggested',
      eventType: 'portal_suggestion',
    };
  }

  // Upgrade clear confirmation / assessment / interview / offer / rejection signals
  if (!isFromPortal || hasAppliedConfirmation) {
    if (OFFER_PHRASES.some((p) => textBlob.includes(p))) {
      return { ...item, status: 'offer', eventType: 'offer' };
    }
    if (INTERVIEW_PHRASES.some((p) => textBlob.includes(p))) {
      return { ...item, status: 'interview', eventType: 'interview_invite' };
    }
    if (REJECTION_PHRASES.some((p) => textBlob.includes(p))) {
      return { ...item, status: 'rejected', eventType: 'rejection' };
    }
    if (ASSESSMENT_PHRASES.some((p) => textBlob.includes(p))) {
      return { ...item, status: 'waiting', eventType: 'assessment' };
    }
    if (hasAppliedConfirmation && item.status === 'suggested') {
      return { ...item, status: 'waiting', eventType: 'confirmation' };
    }
  }

  return item;
}
