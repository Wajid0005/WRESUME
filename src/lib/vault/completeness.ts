import type { VaultData, VaultSectionKey } from '@/types/vault';

export interface CompletenessSummary {
  percentage: number;
  statusLabel: string;
  nextHint: string;
  sections: {
    key: VaultSectionKey;
    label: string;
    count: number;
    complete: boolean;
  }[];
}

/**
 * Computes profile completeness across the 6 Vault sections.
 * Weights reflect core single-page resume readiness.
 */
export function computeVaultCompleteness(vault: VaultData): CompletenessSummary {
  const { basics, education, experience, projects, skills, achievements } = vault;

  const hasName = basics.fullName.trim().length > 0;
  const hasContact =
    basics.email.trim().length > 0 ||
    basics.phone.trim().length > 0 ||
    basics.links.length > 0;
  const basicsComplete = hasName && hasContact;

  const checks: {
    key: VaultSectionKey;
    label: string;
    weight: number;
    count: number;
    complete: boolean;
  }[] = [
    {
      key: 'basics',
      label: 'Basics',
      weight: 25,
      count: hasName ? 1 : 0,
      complete: basicsComplete,
    },
    {
      key: 'education',
      label: 'Education',
      weight: 20,
      count: education.length,
      complete: education.length > 0,
    },
    {
      key: 'experience',
      label: 'Experience',
      weight: 15,
      count: experience.length,
      complete: experience.length > 0,
    },
    {
      key: 'projects',
      label: 'Projects',
      weight: 20,
      count: projects.length,
      complete: projects.length > 0,
    },
    {
      key: 'skills',
      label: 'Skills',
      weight: 15,
      count: skills.length,
      complete: skills.length > 0,
    },
    {
      key: 'achievements',
      label: 'Achievements',
      weight: 5,
      count: achievements.length,
      complete: achievements.length > 0,
    },
  ];

  // Partial credit inside Basics when only name or only contact is filled
  let percentage = checks.reduce((sum, item) => {
    if (item.key === 'basics' && !item.complete && (hasName || hasContact)) {
      return sum + 12;
    }
    return sum + (item.complete ? item.weight : 0);
  }, 0);

  percentage = Math.min(100, Math.max(0, percentage));

  const firstMissing = checks.find((item) => !item.complete);

  let statusLabel = 'Start your Vault';
  if (percentage >= 95) {
    statusLabel = 'Profile ready';
  } else if (percentage >= 65) {
    statusLabel = 'Profile almost ready';
  } else if (percentage > 0) {
    statusLabel = 'Profile in progress';
  }

  const nextHint = firstMissing
    ? `Add ${firstMissing.label.toLowerCase()} to strengthen your resume`
    : 'All core sections filled';

  return {
    percentage,
    statusLabel,
    nextHint,
    sections: checks.map(({ key, label, count, complete }) => ({
      key,
      label,
      count,
      complete,
    })),
  };
}
