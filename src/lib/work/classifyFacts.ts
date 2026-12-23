import type { FactRow } from '@/lib/facts/mapper';

export type RoleEmploymentType = 'full_time' | 'part_time' | 'freelance';

const EVENT_PATTERN =
  /\b(hackathon|competition|contest|fest|volunteer|club|summit|case study|symposium|mun|organizer|finalist|participant|speaker|mentor|cohort|workshop|camp)\b/i;

/**
 * Classifies an achievement fact into hackathon/event participation vs awards/credentials.
 */
export function isEventFact(fact: FactRow): boolean {
  if (fact.fact_type !== 'achievement') return false;
  if (fact.metadata?.workCategory === 'event') return true;
  if (fact.metadata?.workCategory === 'credential') return false;
  return EVENT_PATTERN.test(
    `${fact.title} ${fact.subtitle} ${fact.organization}`,
  );
}

/**
 * Resolves whether an experience role belongs to Full-time, Part-time, or Freelance.
 */
export function getRoleEmploymentType(fact: FactRow): RoleEmploymentType {
  const explicit = fact.metadata?.employmentType;
  if (
    explicit === 'full_time' ||
    explicit === 'part_time' ||
    explicit === 'freelance'
  ) {
    return explicit;
  }
  const haystack = `${fact.title} ${fact.subtitle} ${fact.organization} ${fact.start_date} ${fact.end_date} ${(fact.bullets ?? []).join(' ')}`.toLowerCase();
  if (/\b(freelance|freelancer|contractor|contributor|consultant|self-employed|gig)\b/.test(haystack)) {
    return 'freelance';
  }
  if (/\b(part[-\s]?time|hourly|intern|internship|associate|trainee)\b/.test(haystack)) {
    return 'part_time';
  }
  return 'full_time';
}

export const EMPLOYMENT_TYPE_LABELS: Record<RoleEmploymentType, string> = {
  full_time: 'Full-time',
  part_time: 'Part-time',
  freelance: 'Freelance',
};
