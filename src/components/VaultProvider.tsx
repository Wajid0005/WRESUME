'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  computeVaultCompleteness,
  type CompletenessSummary,
} from '@/lib/vault/completeness';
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

export interface JevSyncBanner {
  syncedAt: string;
  duplicateFactsRemoved: number;
  duplicateJobsRemoved: number;
  gmailImported: number;
  appsImported: number;
  readinessScore: number;
  passesGate: boolean;
}

interface VaultContextValue {
  vault: VaultData;
  isLoaded: boolean;
  error: string | null;
  completeness: CompletenessSummary;
  isJevSyncing: boolean;
  jevSummary: JevSyncBanner | null;
  runJevSync: (force?: boolean) => Promise<JevSyncBanner | null>;
  refresh: () => Promise<void>;
  saveBasics: (basics: Basics) => Promise<void>;
  upsertEducation: (item: EducationItem) => Promise<void>;
  deleteEducation: (id: string) => Promise<void>;
  upsertExperience: (item: ExperienceItem) => Promise<void>;
  deleteExperience: (id: string) => Promise<void>;
  upsertProject: (item: ProjectItem) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  upsertSkillGroup: (item: SkillGroup) => Promise<void>;
  deleteSkillGroup: (id: string) => Promise<void>;
  upsertAchievement: (item: AchievementItem) => Promise<void>;
  deleteAchievement: (id: string) => Promise<void>;
}

const VaultContext = createContext<VaultContextValue | null>(null);

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error ?? `Request failed (${res.status})`);
  }
  return data as T;
}

const JEV_STORAGE_KEY = 'wresume_jev_last_sync';
const JEV_HOURLY_MS = 60 * 60 * 1000;

export function VaultProvider({
  children,
  initialVault,
}: {
  children: React.ReactNode;
  initialVault?: VaultData;
}) {
  const [vault, setVault] = useState<VaultData>(initialVault ?? EMPTY_VAULT);
  const [isLoaded, setIsLoaded] = useState(Boolean(initialVault));
  const [error, setError] = useState<string | null>(null);
  const [isJevSyncing, setIsJevSyncing] = useState(false);
  const [jevSummary, setJevSummary] = useState<JevSyncBanner | null>(null);
  const syncInFlightRef = useRef(false);

  const refresh = useCallback(async () => {
    const data = await apiJson<{ vault: VaultData }>('/api/facts');
    setVault(data.vault);
    setError(null);
  }, []);

  const runJevSync = useCallback(
    async (force = false): Promise<JevSyncBanner | null> => {
      if (syncInFlightRef.current) return null;
      syncInFlightRef.current = true;
      setIsJevSyncing(true);

      try {
        const res = await fetch('/api/jev/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ force }),
        });
        if (!res.ok) return null;
        const json = (await res.json()) as {
          skippedCooldown?: boolean;
          syncedAt: string;
          gmail?: { totalImported?: number } | null;
          apps?: { totalImported?: number } | null;
          cleanup?: {
            duplicateFactsRemoved?: number;
            duplicateJobsRemoved?: number;
          } | null;
          readiness?: { score: number; passesGate: boolean };
        };

        if (typeof window !== 'undefined' && json.syncedAt) {
          window.localStorage.setItem(JEV_STORAGE_KEY, json.syncedAt);
        }

        const banner: JevSyncBanner = {
          syncedAt: json.syncedAt,
          duplicateFactsRemoved: json.cleanup?.duplicateFactsRemoved ?? 0,
          duplicateJobsRemoved: json.cleanup?.duplicateJobsRemoved ?? 0,
          gmailImported: json.gmail?.totalImported ?? 0,
          appsImported: json.apps?.totalImported ?? 0,
          readinessScore: json.readiness?.score ?? 0,
          passesGate: Boolean(json.readiness?.passesGate),
        };
        setJevSummary(banner);

        if (
          !json.skippedCooldown &&
          (banner.duplicateFactsRemoved > 0 || banner.appsImported > 0)
        ) {
          await refresh();
        }
        return banner;
      } catch {
        return null;
      } finally {
        syncInFlightRef.current = false;
        setIsJevSyncing(false);
      }
    },
    [refresh],
  );

  // Silent hourly background sync: waits 1.5s after mount so first paint stays instant (~150ms)
  useEffect(() => {
    const checkAndSync = () => {
      if (typeof window === 'undefined') return;
      const lastRaw = window.localStorage.getItem(JEV_STORAGE_KEY);
      const lastMs = lastRaw ? Date.parse(lastRaw) : 0;
      if (!lastMs || Date.now() - lastMs >= JEV_HOURLY_MS) {
        void runJevSync(false);
      }
    };

    const bootTimer = setTimeout(checkAndSync, 1500);
    const interval = setInterval(checkAndSync, 15 * 60 * 1000);
    return () => {
      clearTimeout(bootTimer);
      clearInterval(interval);
    };
  }, [runJevSync]);

  useEffect(() => {
    if (initialVault) return;
    let active = true;
    apiJson<{ vault: VaultData }>('/api/facts')
      .then((data) => {
        if (active) {
          setVault(data.vault);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Failed to load facts.',
          );
        }
      })
      .finally(() => {
        if (active) setIsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [initialVault]);

  const saveBasics = useCallback(
    async (basics: Basics) => {
      await apiJson('/api/facts', {
        method: 'PUT',
        body: JSON.stringify(basics),
      });
      await refresh();
    },
    [refresh],
  );

  const saveFact = useCallback(
    async (
      existingIds: string[],
      id: string,
      payload: Record<string, unknown>,
    ) => {
      const exists = existingIds.includes(id);
      if (exists) {
        await apiJson(`/api/facts/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiJson('/api/facts', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      await refresh();
    },
    [refresh],
  );

  const removeFact = useCallback(
    async (id: string) => {
      await apiJson(`/api/facts/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      await refresh();
    },
    [refresh],
  );

  const upsertEducation = useCallback(
    async (item: EducationItem) => {
      await saveFact(
        vault.education.map((e) => e.id),
        item.id,
        {
          fact_type: 'education',
          organization: item.institution,
          title: item.degree || item.institution,
          subtitle: item.field,
          start_date: item.startYear,
          end_date: item.endYear,
          bullets: item.notes ? [item.notes] : [],
          metadata: { grade: item.grade, notes: item.notes },
        },
      );
    },
    [saveFact, vault.education],
  );

  const upsertExperience = useCallback(
    async (item: ExperienceItem) => {
      await saveFact(
        vault.experience.map((e) => e.id),
        item.id,
        {
          fact_type: 'experience',
          title: item.role,
          organization: item.company,
          location: item.location,
          start_date: item.startDate,
          end_date: item.endDate,
          is_current: item.isCurrent,
          bullets: item.bullets,
        },
      );
    },
    [saveFact, vault.experience],
  );

  const upsertProject = useCallback(
    async (item: ProjectItem) => {
      await saveFact(
        vault.projects.map((p) => p.id),
        item.id,
        {
          fact_type: 'project',
          title: item.title,
          subtitle: item.stack,
          start_date: item.period,
          bullets: item.bullets,
          metadata: { link: item.link },
        },
      );
    },
    [saveFact, vault.projects],
  );

  const upsertSkillGroup = useCallback(
    async (item: SkillGroup) => {
      await saveFact(
        vault.skills.map((s) => s.id),
        item.id,
        {
          fact_type: 'skill',
          title: item.category,
          bullets: item.items,
        },
      );
    },
    [saveFact, vault.skills],
  );

  const upsertAchievement = useCallback(
    async (item: AchievementItem) => {
      await saveFact(
        vault.achievements.map((a) => a.id),
        item.id,
        {
          fact_type: 'achievement',
          title: item.title,
          organization: item.issuer,
          start_date: item.date,
          subtitle: item.description,
        },
      );
    },
    [saveFact, vault.achievements],
  );

  const completeness = useMemo(() => computeVaultCompleteness(vault), [vault]);

  const value = useMemo<VaultContextValue>(
    () => ({
      vault,
      isLoaded,
      error,
      completeness,
      isJevSyncing,
      jevSummary,
      runJevSync,
      refresh,
      saveBasics,
      upsertEducation,
      deleteEducation: removeFact,
      upsertExperience,
      deleteExperience: removeFact,
      upsertProject,
      deleteProject: removeFact,
      upsertSkillGroup,
      deleteSkillGroup: removeFact,
      upsertAchievement,
      deleteAchievement: removeFact,
    }),
    [
      vault,
      isLoaded,
      error,
      completeness,
      isJevSyncing,
      jevSummary,
      runJevSync,
      refresh,
      saveBasics,
      upsertEducation,
      upsertExperience,
      upsertProject,
      upsertSkillGroup,
      upsertAchievement,
      removeFact,
    ],
  );

  return (
    <VaultContext.Provider value={value}>{children}</VaultContext.Provider>
  );
}

export function useVault(): VaultContextValue {
  const ctx = useContext(VaultContext);
  if (!ctx) {
    throw new Error('useVault must be used within a VaultProvider');
  }
  return ctx;
}
