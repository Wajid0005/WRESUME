import { z } from 'zod';
import {
  generateStructuredJson,
  type AiProviderName,
} from '@/lib/ai/provider';
import type { VaultData } from '@/types/vault';

export type TimeSlot = 'morning' | 'afternoon' | 'evening';

export interface PersonalizedGreeting {
  headline: string;
  subline: string;
  archetype: string;
  isAiGenerated: boolean;
  providerUsed?: AiProviderName;
}

interface CacheEntry {
  value: PersonalizedGreeting;
  ts: number;
}

const GreetingSchema = z.object({
  archetype: z.string().min(2).max(32),
  headline: z.string().min(4).max(76),
  subline: z.string().min(6).max(125),
});

const globalGreetingStore = globalThis as unknown as {
  __wresumeGreetingCache?: Map<string, CacheEntry>;
  __wresumeRecentHeadlines?: Map<string, string[]>;
};

function getCache(): Map<string, CacheEntry> {
  if (!globalGreetingStore.__wresumeGreetingCache) {
    globalGreetingStore.__wresumeGreetingCache = new Map();
  }
  return globalGreetingStore.__wresumeGreetingCache;
}

function getRecentHeadlines(userId: string): string[] {
  if (!globalGreetingStore.__wresumeRecentHeadlines) {
    globalGreetingStore.__wresumeRecentHeadlines = new Map();
  }
  return globalGreetingStore.__wresumeRecentHeadlines.get(userId) ?? [];
}

function pushRecentHeadline(userId: string, headline: string) {
  if (!globalGreetingStore.__wresumeRecentHeadlines) {
    globalGreetingStore.__wresumeRecentHeadlines = new Map();
  }
  const prev = globalGreetingStore.__wresumeRecentHeadlines.get(userId) ?? [];
  const next = [headline, ...prev.filter((h) => h !== headline)].slice(0, 6);
  globalGreetingStore.__wresumeRecentHeadlines.set(userId, next);
}

const CACHE_TTL_MS = 12 * 60 * 60 * 1000;

export function getTimeSlot(offsetMinutes = 330): TimeSlot {
  const shifted = new Date(Date.now() + offsetMinutes * 60_000);
  const hr = shifted.getUTCHours();
  if (hr < 12) return 'morning';
  if (hr < 17) return 'afternoon';
  return 'evening';
}

function shortHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export interface TrackerProjectBrief {
  name: string;
  status?: string;
  next_milestone?: string;
}

export function buildPersonaContext(
  firstName: string,
  vault: VaultData,
  trackerProjects: TrackerProjectBrief[],
): { summaryText: string; fingerprint: string } {
  const expLines = vault.experience.slice(0, 4).map((e) => {
    const b = (e.bullets ?? []).slice(0, 2).join('; ');
    return `- ${e.role}${e.company ? ` @ ${e.company}` : ''}${b ? `: ${b}` : ''}`;
  });

  const projSeen = new Set<string>();
  const projLines: string[] = [];
  for (const p of vault.projects.slice(0, 5)) {
    projSeen.add(p.title.trim().toLowerCase());
    projLines.push(
      `- ${p.title}${p.stack ? ` (${p.stack})` : ''}${p.bullets?.[0] ? `: ${p.bullets[0]}` : ''}`,
    );
  }
  for (const tp of trackerProjects.slice(0, 4)) {
    const key = tp.name.trim().toLowerCase();
    if (projSeen.has(key)) continue;
    projLines.push(
      `- ${tp.name}${tp.next_milestone ? `: ${tp.next_milestone}` : ''}`,
    );
  }

  const eduLines = vault.education
    .slice(0, 2)
    .map((ed) => `- ${ed.degree}${ed.field ? ` in ${ed.field}` : ''} @ ${ed.institution}`);
  const skillsFlat = vault.skills
    .flatMap((g) => g.items)
    .slice(0, 12)
    .join(', ');
  const awardsFlat = vault.achievements
    .slice(0, 3)
    .map((a) => `${a.title}${a.issuer ? ` (${a.issuer})` : ''}`)
    .join('; ');

  const summaryText = [
    `First name: ${firstName}`,
    `Headline: ${vault.basics.headline || 'Not set yet'}`,
    `City: ${vault.basics.city || 'Not set'}`,
    expLines.length ? `Work Experience:\n${expLines.join('\n')}` : '',
    projLines.length ? `Projects:\n${projLines.join('\n')}` : '',
    eduLines.length ? `Education:\n${eduLines.join('\n')}` : '',
    skillsFlat ? `Top Skills: ${skillsFlat}` : '',
    awardsFlat ? `Achievements/Awards: ${awardsFlat}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return {
    summaryText,
    fingerprint: shortHash(summaryText),
  };
}

export function buildFallbackGreeting(
  firstName: string,
  vault: VaultData,
  trackerProjects: TrackerProjectBrief[],
  slot: TimeSlot,
): PersonalizedGreeting {
  const topProj =
    vault.projects[0]?.title || trackerProjects[0]?.name || '';
  const topRole = vault.experience[0];
  const slotWord =
    slot === 'morning' ? 'Early shift' : slot === 'afternoon' ? 'Midday build' : 'Night shift';

  if (topProj && topRole) {
    return {
      archetype: 'Hands-on Builder',
      headline: `${slotWord} mode, ${firstName}.`,
      subline: `From ${topRole.company || topRole.role} to shipping ${topProj} — let's keep the streak sharp.`,
      isAiGenerated: false,
    };
  }
  if (topProj) {
    return {
      archetype: 'Product Shipper',
      headline: `Back in build mode, ${firstName}.`,
      subline: `Keep compounding on ${topProj} and push one step closer today.`,
      isAiGenerated: false,
    };
  }
  if (topRole) {
    return {
      archetype: `${topRole.role}`,
      headline: `${slotWord} focus, ${firstName}.`,
      subline: `Bringing your ${topRole.company || topRole.role} experience into today's applications.`,
      isAiGenerated: false,
    };
  }
  return {
    archetype: 'Getting Started',
    headline: `Ready to build momentum, ${firstName}.`,
    subline: 'Add your resume PDF or a project so WRESUME tailors your daily focus.',
    isAiGenerated: false,
  };
}

export function getCachedPersonalizedGreeting(
  userId: string,
  fingerprint: string,
  slot: TimeSlot,
): PersonalizedGreeting | null {
  const cache = getCache();
  const key = `${userId}::${slot}::${fingerprint}`;
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.ts > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return hit.value;
}

export async function getOrGeneratePersonalizedGreeting(params: {
  userId: string;
  firstName: string;
  vault: VaultData;
  trackerProjects: TrackerProjectBrief[];
  preferredProvider: AiProviderName;
  forceRefresh?: boolean;
}): Promise<PersonalizedGreeting> {
  const slot = getTimeSlot();
  const { summaryText, fingerprint } = buildPersonaContext(
    params.firstName,
    params.vault,
    params.trackerProjects,
  );

  if (!params.forceRefresh) {
    const cached = getCachedPersonalizedGreeting(params.userId, fingerprint, slot);
    if (cached) return cached;
  }

  const fallback = buildFallbackGreeting(
    params.firstName,
    params.vault,
    params.trackerProjects,
    slot,
  );

  const hasCareerSignal =
    params.vault.experience.length > 0 ||
    params.vault.projects.length > 0 ||
    params.trackerProjects.length > 0 ||
    Boolean(params.vault.basics.headline.trim());

  if (!hasCareerSignal) {
    return fallback;
  }

  const recent = params.forceRefresh ? getRecentHeadlines(params.userId) : [];

  try {
    const aiRes = await generateStructuredJson({
      preferredProvider: params.preferredProvider,
      temperature: params.forceRefresh ? 0.9 : 0.7,
      schema: GreetingSchema,
      systemPrompt: [
        'You analyze a candidate resume, projects, and work experience to infer their distinct working personality and write a personal dashboard greeting.',
        'Rules:',
        '1. NEVER output generic greetings like "Good morning", "Good afternoon", "Good evening", "Hello", or corporate buzzwords like "unlock your potential" / "elevate your journey".',
        '2. Match the time of day subtly in tone (morning = crisp kick-off, afternoon = deep execution momentum, evening = late builder/closer energy).',
        '3. "archetype": 2 to 3 words capturing their style.',
        `4. "headline": 4 to 7 words max, clean Title/Sentence case (NEVER all-caps a name), warm and punchy, naturally including "${params.firstName}" (max 56 chars so it fits cleanly on 1 line).`,
        '5. "subline": 1 short grounded sentence referencing real facts (max 90 chars).',
      ].join('\n'),
      userPrompt: `Time of day: ${slot}\n${
        recent.length > 0
          ? `Avoid repeating these recent greetings:\n- ${recent.join('\n- ')}\n`
          : ''
      }${params.forceRefresh ? `Session variation seed: ${Date.now()}\n` : ''}\nCandidate Profile:\n${summaryText}`,
    });

    const result: PersonalizedGreeting = {
      archetype: aiRes.data.archetype.trim(),
      headline: aiRes.data.headline.trim(),
      subline: aiRes.data.subline.trim(),
      isAiGenerated: true,
      providerUsed: aiRes.providerUsed,
    };

    pushRecentHeadline(params.userId, result.headline);

    const cache = getCache();
    if (cache.size > 200) cache.clear();
    cache.set(`${params.userId}::${slot}::${fingerprint}`, {
      value: result,
      ts: Date.now(),
    });
    return result;
  } catch {
    return fallback;
  }
}
