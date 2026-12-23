import type { ProfileLink, VaultData } from '@/types/vault';

export type AppProviderId =
  | 'github'
  | 'leetcode'
  | 'kaggle'
  | 'huggingface'
  | 'gmail'
  | 'google_drive'
  | 'google_calendar'
  | 'notion'
  | 'figma';

export interface ConnectorCatalogItem {
  id: AppProviderId;
  name: string;
  category: 'IT' | 'Non-IT' | 'Both';
  authKind: 'public_batch' | 'google_bundle' | 'token_batch';
  costLabel: string;
  tagline: string;
  placeholder?: string;
  helpUrl?: string;
  helpLabel?: string;
}

export const FREE_CONNECTOR_CATALOG: ConnectorCatalogItem[] = [
  {
    id: 'github',
    name: 'GitHub',
    category: 'IT',
    authKind: 'public_batch',
    costLabel: 'Free',
    tagline: 'Pull repositories, tech stack, stars & project descriptions.',
    placeholder: 'GitHub username (e.g. Wajid0005)',
  },
  {
    id: 'leetcode',
    name: 'LeetCode',
    category: 'IT',
    authKind: 'public_batch',
    costLabel: 'Free',
    tagline: 'Pull solved DSA count, contest rating & top coding languages.',
    placeholder: 'LeetCode username',
  },
  {
    id: 'kaggle',
    name: 'Kaggle',
    category: 'IT',
    authKind: 'public_batch',
    costLabel: 'Free',
    tagline: 'Verify Kaggle profile & import data science portfolio link.',
    placeholder: 'Kaggle username (e.g. reeno005)',
  },
  {
    id: 'huggingface',
    name: 'Hugging Face',
    category: 'IT',
    authKind: 'public_batch',
    costLabel: 'Free',
    tagline: 'Pull published AI models, Spaces demos & datasets.',
    placeholder: 'Hugging Face username',
  },
  {
    id: 'gmail',
    name: 'Gmail',
    category: 'Both',
    authKind: 'google_bundle',
    costLabel: 'Free',
    tagline: 'Track job applications, suggested alerts & send follow-ups.',
  },
  {
    id: 'google_drive',
    name: 'Google Drive & Docs',
    category: 'Both',
    authKind: 'google_bundle',
    costLabel: 'Free',
    tagline: 'List resumes, certificates & project docs in your Drive.',
  },
  {
    id: 'google_calendar',
    name: 'Google Calendar',
    category: 'Both',
    authKind: 'google_bundle',
    costLabel: 'Free',
    tagline: 'Read upcoming interview events for Home alerts.',
  },
  {
    id: 'notion',
    name: 'Notion',
    category: 'Both',
    authKind: 'token_batch',
    costLabel: 'Free',
    tagline: 'Pull shared project pages, study logs & achievements.',
    placeholder: 'Notion Internal Integration Secret (ntn_...)',
    helpUrl: 'https://www.notion.so/profile/integrations',
    helpLabel: 'Create free secret in Notion',
  },
  {
    id: 'figma',
    name: 'Figma',
    category: 'Non-IT',
    authKind: 'token_batch',
    costLabel: 'Free',
    tagline: 'Verify your Figma designer profile & UI/UX credentials.',
    placeholder: 'Figma Personal Access Token (figd_...)',
    helpUrl: 'https://www.figma.com/developers/api#access-tokens',
    helpLabel: 'Generate free token in Figma',
  },
];

const IT_KEYWORDS = [
  'software',
  'developer',
  'engineer',
  'data science',
  'machine learning',
  'ai ',
  'artificial intelligence',
  'python',
  'javascript',
  'typescript',
  'react',
  'next.js',
  'node',
  'sql',
  'java',
  'c++',
  'pytorch',
  'tensorflow',
  'langchain',
  'rag',
  'backend',
  'frontend',
  'full stack',
  'devops',
  'cloud',
  'computer science',
  'github',
  'leetcode',
  'kaggle',
];

const NON_IT_KEYWORDS = [
  'marketing',
  'sales',
  'finance',
  'accounting',
  'human resources',
  'hr ',
  'recruiter',
  'ui/ux',
  'graphic design',
  'product design',
  'figma',
  'canva',
  'operations',
  'supply chain',
  'business development',
  'content writer',
  'copywriter',
  'mba',
  'commerce',
];

export function detectUserTrack(vault: VaultData): 'IT' | 'Non-IT' {
  const haystack = [
    vault.basics.headline,
    ...vault.education.map((e) => `${e.degree} ${e.field} ${e.notes}`),
    ...vault.experience.map(
      (e) => `${e.role} ${e.company} ${e.bullets.join(' ')}`,
    ),
    ...vault.projects.map(
      (p) => `${p.title} ${p.stack} ${p.bullets.join(' ')}`,
    ),
    ...vault.skills.map((s) => `${s.category} ${s.items.join(' ')}`),
    ...vault.basics.links.map((l) => `${l.label} ${l.url}`),
  ]
    .join(' ')
    .toLowerCase();

  let itScore = 0;
  let nonItScore = 0;

  for (const kw of IT_KEYWORDS) {
    if (haystack.includes(kw)) itScore += 1;
  }
  for (const kw of NON_IT_KEYWORDS) {
    if (haystack.includes(kw)) nonItScore += 1;
  }

  return nonItScore > itScore ? 'Non-IT' : 'IT';
}

export function extractHandleFromUrl(raw: string, hostPart: string): string {
  const clean = raw.trim();
  if (!clean) return '';
  if (!clean.includes('/') && !clean.includes('.')) return clean.replace(/^@/, '');
  try {
    const normalized = clean.startsWith('http') ? clean : `https://${clean}`;
    const u = new URL(normalized);
    if (!u.hostname.toLowerCase().includes(hostPart)) return '';
    const segments = u.pathname
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean);
    return (segments[0] ?? '').replace(/^@/, '');
  } catch {
    return '';
  }
}

export function inferHandlesFromLinks(
  links: ProfileLink[],
): Partial<Record<AppProviderId, string>> {
  const out: Partial<Record<AppProviderId, string>> = {};
  for (const link of links) {
    const url = link.url || '';
    if (!out.github) {
      const h = extractHandleFromUrl(url, 'github.com');
      if (h) out.github = h;
    }
    if (!out.leetcode) {
      const h =
        extractHandleFromUrl(
          url.replace('/u/', '/'),
          'leetcode.com',
        );
      if (h) out.leetcode = h;
    }
    if (!out.kaggle) {
      const h = extractHandleFromUrl(url, 'kaggle.com');
      if (h) out.kaggle = h;
    }
    if (!out.huggingface) {
      const h = extractHandleFromUrl(url, 'huggingface.co');
      if (h) out.huggingface = h;
    }
  }
  return out;
}
