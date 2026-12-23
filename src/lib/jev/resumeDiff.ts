import { deduplicateVaultData, normalizeCompanyKey, normalizeEntityKey } from './deduplicate';
import type { VaultData } from '@/types/vault';

export interface VaultDiffItem {
  id: string;
  section: 'Basics' | 'Projects' | 'Experience' | 'Education' | 'Skills' | 'Achievements';
  action: 'added' | 'updated';
  label: string;
}

export interface BestVersionSyncDiff {
  hasUpdates: boolean;
  totalChanges: number;
  items: VaultDiffItem[];
}

/**
 * Compares the currently pinned Best Version snapshot against the latest
 * synced & deduplicated live VaultData (from Gmail, GitHub, LeetCode, etc.)
 * and returns a clear, human-readable list of changes awaiting approval.
 */
export function computeBestVersionDiff(
  pinnedVault: VaultData | null | undefined,
  liveVault: VaultData,
): BestVersionSyncDiff {
  if (!pinnedVault) {
    return { hasUpdates: false, totalChanges: 0, items: [] };
  }

  const cur = deduplicateVaultData(pinnedVault);
  const live = deduplicateVaultData(liveVault);
  const items: VaultDiffItem[] = [];

  // 1. Projects added in live vault
  const curProjects = new Set(cur.projects.map((p) => normalizeEntityKey(p.title)));
  for (const proj of live.projects) {
    const key = normalizeEntityKey(proj.title);
    if (key && !curProjects.has(key)) {
      items.push({
        id: `proj-${key}`,
        section: 'Projects',
        action: 'added',
        label: `+ Project: ${proj.title}`,
      });
    }
  }

  // 2. Experience added in live vault
  const curExp = new Set(
    cur.experience.map((e) => `${normalizeCompanyKey(e.company)}::${normalizeEntityKey(e.role)}`),
  );
  for (const exp of live.experience) {
    const key = `${normalizeCompanyKey(exp.company)}::${normalizeEntityKey(exp.role)}`;
    if (!curExp.has(key)) {
      items.push({
        id: `exp-${key}`,
        section: 'Experience',
        action: 'added',
        label: `+ Experience: ${exp.role}${exp.company ? ` @ ${exp.company}` : ''}`,
      });
    }
  }

  // 3. Education added in live vault
  const curEdu = new Set(
    cur.education.map((e) => `${normalizeEntityKey(e.institution)}::${normalizeEntityKey(e.degree)}`),
  );
  for (const edu of live.education) {
    const key = `${normalizeEntityKey(edu.institution)}::${normalizeEntityKey(edu.degree)}`;
    if (!curEdu.has(key)) {
      items.push({
        id: `edu-${key}`,
        section: 'Education',
        action: 'added',
        label: `+ Education: ${edu.institution}`,
      });
    }
  }

  // 4. Individual skills added
  const curSkills = new Set(
    cur.skills.flatMap((g) => g.items.map((i) => normalizeEntityKey(i))),
  );
  const newSkills: string[] = [];
  for (const group of live.skills) {
    for (const s of group.items) {
      const k = normalizeEntityKey(s);
      if (k && !curSkills.has(k)) {
        curSkills.add(k);
        newSkills.push(s);
      }
    }
  }
  if (newSkills.length > 0) {
    const preview = newSkills.slice(0, 4).join(', ');
    const more = newSkills.length > 4 ? ` +${newSkills.length - 4} more` : '';
    items.push({
      id: `skills-${newSkills.length}`,
      section: 'Skills',
      action: 'added',
      label: `+ Skills: ${preview}${more}`,
    });
  }

  // 5. Achievements added
  const curAch = new Set(
    cur.achievements.map((a) => `${normalizeEntityKey(a.title)}::${normalizeEntityKey(a.issuer)}`),
  );
  for (const ach of live.achievements) {
    const key = `${normalizeEntityKey(ach.title)}::${normalizeEntityKey(ach.issuer)}`;
    if (!curAch.has(key)) {
      items.push({
        id: `ach-${key}`,
        section: 'Achievements',
        action: 'added',
        label: `+ Achievement: ${ach.title}`,
      });
    }
  }

  // 6. Links added
  const curLinks = new Set(
    cur.basics.links.map((l) => l.url.trim().toLowerCase().replace(/\/+$/, '')),
  );
  for (const link of live.basics.links) {
    const key = link.url.trim().toLowerCase().replace(/\/+$/, '');
    if (key && !curLinks.has(key)) {
      items.push({
        id: `link-${key}`,
        section: 'Basics',
        action: 'updated',
        label: `+ Link: ${link.label || link.url}`,
      });
    }
  }

  return {
    hasUpdates: items.length > 0,
    totalChanges: items.length,
    items,
  };
}

/**
 * Merges newly synced items from liveVault into pinnedVault without clobbering
 * tailored/polished bullet copy already in pinnedVault.
 */
export function mergeLiveSyncIntoBestVault(
  pinnedVault: VaultData,
  liveVault: VaultData,
): VaultData {
  const cur = deduplicateVaultData(pinnedVault);
  const live = deduplicateVaultData(liveVault);

  const mergedLinks = deduplicateVaultData({
    ...cur,
    basics: {
      ...cur.basics,
      fullName: cur.basics.fullName.trim() || live.basics.fullName,
      headline: cur.basics.headline.trim() || live.basics.headline,
      city: cur.basics.city.trim() || live.basics.city,
      email: cur.basics.email.trim() || live.basics.email,
      phone: cur.basics.phone.trim() || live.basics.phone,
      avatarUrl: live.basics.avatarUrl || cur.basics.avatarUrl,
      links: [...cur.basics.links, ...live.basics.links],
    },
    education: [...cur.education, ...live.education],
    experience: [...cur.experience, ...live.experience],
    projects: [...cur.projects, ...live.projects],
    skills: [...cur.skills, ...live.skills],
    achievements: [...cur.achievements, ...live.achievements],
  });

  return mergedLinks;
}
