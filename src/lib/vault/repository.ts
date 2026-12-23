import {
  EMPTY_VAULT,
  type AchievementItem,
  type Basics,
  type EducationItem,
  type ExperienceItem,
  type ProjectItem,
  type SkillGroup,
  type VaultData,
} from '@/types/vault';

/**
 * Storage contract for Vault data.
 * Today: LocalVaultRepository stores data in browser localStorage.
 * Next step: SupabaseVaultRepository implements this same interface against Postgres + RLS.
 */
export interface VaultRepository {
  load(): Promise<VaultData>;
  saveBasics(basics: Basics): Promise<VaultData>;
  upsertEducation(item: EducationItem): Promise<VaultData>;
  deleteEducation(id: string): Promise<VaultData>;
  upsertExperience(item: ExperienceItem): Promise<VaultData>;
  deleteExperience(id: string): Promise<VaultData>;
  upsertProject(item: ProjectItem): Promise<VaultData>;
  deleteProject(id: string): Promise<VaultData>;
  upsertSkillGroup(item: SkillGroup): Promise<VaultData>;
  deleteSkillGroup(id: string): Promise<VaultData>;
  upsertAchievement(item: AchievementItem): Promise<VaultData>;
  deleteAchievement(id: string): Promise<VaultData>;
}

const STORAGE_KEY = 'wresume_vault_v1';

function readStoredVault(): VaultData {
  if (typeof window === 'undefined') {
    return structuredClone(EMPTY_VAULT);
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(EMPTY_VAULT);
    const parsed = JSON.parse(raw) as Partial<VaultData>;
    return {
      basics: {
        ...EMPTY_VAULT.basics,
        ...(parsed.basics ?? {}),
        links: Array.isArray(parsed.basics?.links) ? parsed.basics.links : [],
      },
      education: Array.isArray(parsed.education) ? parsed.education : [],
      experience: Array.isArray(parsed.experience) ? parsed.experience : [],
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      skills: Array.isArray(parsed.skills) ? parsed.skills : [],
      achievements: Array.isArray(parsed.achievements) ? parsed.achievements : [],
    };
  } catch {
    return structuredClone(EMPTY_VAULT);
  }
}

function writeStoredVault(data: VaultData): VaultData {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }
  return data;
}

function upsertById<T extends { id: string }>(list: T[], item: T): T[] {
  const index = list.findIndex((existing) => existing.id === item.id);
  if (index === -1) return [...list, item];
  const next = [...list];
  next[index] = item;
  return next;
}

export class LocalVaultRepository implements VaultRepository {
  async load(): Promise<VaultData> {
    return readStoredVault();
  }

  async saveBasics(basics: Basics): Promise<VaultData> {
    const current = readStoredVault();
    return writeStoredVault({ ...current, basics });
  }

  async upsertEducation(item: EducationItem): Promise<VaultData> {
    const current = readStoredVault();
    return writeStoredVault({
      ...current,
      education: upsertById(current.education, item),
    });
  }

  async deleteEducation(id: string): Promise<VaultData> {
    const current = readStoredVault();
    return writeStoredVault({
      ...current,
      education: current.education.filter((item) => item.id !== id),
    });
  }

  async upsertExperience(item: ExperienceItem): Promise<VaultData> {
    const current = readStoredVault();
    return writeStoredVault({
      ...current,
      experience: upsertById(current.experience, item),
    });
  }

  async deleteExperience(id: string): Promise<VaultData> {
    const current = readStoredVault();
    return writeStoredVault({
      ...current,
      experience: current.experience.filter((item) => item.id !== id),
    });
  }

  async upsertProject(item: ProjectItem): Promise<VaultData> {
    const current = readStoredVault();
    return writeStoredVault({
      ...current,
      projects: upsertById(current.projects, item),
    });
  }

  async deleteProject(id: string): Promise<VaultData> {
    const current = readStoredVault();
    return writeStoredVault({
      ...current,
      projects: current.projects.filter((item) => item.id !== id),
    });
  }

  async upsertSkillGroup(item: SkillGroup): Promise<VaultData> {
    const current = readStoredVault();
    return writeStoredVault({
      ...current,
      skills: upsertById(current.skills, item),
    });
  }

  async deleteSkillGroup(id: string): Promise<VaultData> {
    const current = readStoredVault();
    return writeStoredVault({
      ...current,
      skills: current.skills.filter((item) => item.id !== id),
    });
  }

  async upsertAchievement(item: AchievementItem): Promise<VaultData> {
    const current = readStoredVault();
    return writeStoredVault({
      ...current,
      achievements: upsertById(current.achievements, item),
    });
  }

  async deleteAchievement(id: string): Promise<VaultData> {
    const current = readStoredVault();
    return writeStoredVault({
      ...current,
      achievements: current.achievements.filter((item) => item.id !== id),
    });
  }
}

export const defaultVaultRepository: VaultRepository = new LocalVaultRepository();

export function createClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `item_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}
