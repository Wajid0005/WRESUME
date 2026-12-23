import type {
  AchievementItem,
  Basics,
  EducationItem,
  ExperienceItem,
  ProfileLink,
  ProjectItem,
  SkillGroup,
  VaultData,
} from '@/types/vault';
import { deduplicateVaultData } from '@/lib/jev/deduplicate';

export interface ProfileRow {
  id: string;
  user_id: string;
  full_name: string;
  headline: string;
  city: string;
  email: string;
  phone: string;
  avatar_url: string;
  links: ProfileLink[];
}

export type FactType =
  | 'education'
  | 'experience'
  | 'project'
  | 'skill'
  | 'achievement';

export interface FactRow {
  id: string;
  user_id: string;
  fact_type: FactType;
  title: string;
  subtitle: string;
  organization: string;
  location: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
  bullets: string[];
  metadata: Record<string, string>;
  source: string;
  verified: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export function mapDatabaseToVault(
  profile: Partial<ProfileRow> | null,
  facts: FactRow[],
): VaultData {
  const basics: Basics = {
    fullName: profile?.full_name ?? '',
    headline: profile?.headline ?? '',
    city: profile?.city ?? '',
    email: profile?.email ?? '',
    phone: profile?.phone ?? '',
    avatarUrl: profile?.avatar_url ?? '',
    links: Array.isArray(profile?.links) ? profile.links : [],
  };

  const education: EducationItem[] = [];
  const experience: ExperienceItem[] = [];
  const projects: ProjectItem[] = [];
  const skills: SkillGroup[] = [];
  const achievements: AchievementItem[] = [];

  for (const row of facts) {
    const bullets = Array.isArray(row.bullets) ? row.bullets : [];
    const meta = row.metadata ?? {};
    if (meta.includeInResume === 'false') {
      continue;
    }

    switch (row.fact_type) {
      case 'education':
        education.push({
          id: row.id,
          institution: row.organization || row.title,
          degree: row.title,
          field: row.subtitle,
          startYear: row.start_date,
          endYear: row.end_date,
          grade: meta.grade ?? '',
          notes: meta.notes ?? bullets[0] ?? '',
        });
        break;
      case 'experience':
        experience.push({
          id: row.id,
          role: row.title,
          company: row.organization,
          location: row.location,
          startDate: row.start_date,
          endDate: row.end_date,
          isCurrent: Boolean(row.is_current),
          bullets,
        });
        break;
      case 'project':
        projects.push({
          id: row.id,
          title: row.title,
          stack: row.subtitle,
          link: meta.link ?? '',
          period: row.start_date,
          bullets,
        });
        break;
      case 'skill':
        skills.push({
          id: row.id,
          category: row.title,
          items: bullets,
        });
        break;
      case 'achievement':
        achievements.push({
          id: row.id,
          title: row.title,
          issuer: row.organization,
          date: row.start_date,
          description: row.subtitle,
        });
        break;
    }
  }

  return deduplicateVaultData({
    basics,
    education,
    experience,
    projects,
    skills,
    achievements,
  });
}
