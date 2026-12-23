import type { SupabaseClient } from '@supabase/supabase-js';
import type { FactRow } from '@/lib/facts/mapper';
import type {
  AchievementItem,
  EducationItem,
  ExperienceItem,
  ProfileLink,
  ProjectItem,
  SkillGroup,
  VaultData,
} from '@/types/vault';

/** Collapses casing, punctuation, and whitespace for reliable entity matching. */
export function normalizeEntityKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Strips common corporate suffixes so cross-inbox job records merge accurately. */
export function normalizeCompanyKey(company: string): string {
  return company
    .toLowerCase()
    .replace(/\b(pvt|private|ltd|limited|inc|llc|corp|corporation|india|technologies|technology|tech|solutions|systems)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function mergeUniqueStrings(...lists: string[][]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    for (const raw of list) {
      const cleaned = raw.trim();
      if (!cleaned) continue;
      const key = normalizeEntityKey(cleaned);
      if (key && !seen.has(key)) {
        seen.add(key);
        out.push(cleaned);
      }
    }
  }
  return out;
}

function pickRicherText(a: string, b: string): string {
  const left = a.trim();
  const right = b.trim();
  if (!left) return right;
  if (!right) return left;
  return right.length > left.length ? right : left;
}

function deduplicateLinks(links: ProfileLink[]): ProfileLink[] {
  const seen = new Set<string>();
  const out: ProfileLink[] = [];
  for (const link of links) {
    const key = link.url.trim().toLowerCase().replace(/\/+$/, '');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(link);
  }
  return out;
}

function deduplicateEducation(items: EducationItem[]): EducationItem[] {
  const byKey = new Map<string, EducationItem>();
  for (const item of items) {
    const instKey = normalizeEntityKey(item.institution || item.degree);
    const degreeKey = normalizeEntityKey(item.degree || '');
    const key = `${instKey}::${degreeKey.slice(0, 18)}`;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, item);
      continue;
    }
    byKey.set(key, {
      ...prev,
      institution: pickRicherText(prev.institution, item.institution),
      degree: pickRicherText(prev.degree, item.degree),
      field: pickRicherText(prev.field, item.field),
      startYear: prev.startYear.trim() || item.startYear.trim(),
      endYear: prev.endYear.trim() || item.endYear.trim(),
      grade: pickRicherText(prev.grade, item.grade),
      notes: pickRicherText(prev.notes, item.notes),
    });
  }
  return Array.from(byKey.values());
}

function deduplicateExperience(items: ExperienceItem[]): ExperienceItem[] {
  const byKey = new Map<string, ExperienceItem>();
  for (const item of items) {
    const key = `${normalizeCompanyKey(item.company)}::${normalizeEntityKey(item.role)}`;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, item);
      continue;
    }
    byKey.set(key, {
      ...prev,
      role: pickRicherText(prev.role, item.role),
      company: pickRicherText(prev.company, item.company),
      location: pickRicherText(prev.location, item.location),
      startDate: prev.startDate.trim() || item.startDate.trim(),
      endDate: prev.endDate.trim() || item.endDate.trim(),
      isCurrent: prev.isCurrent || item.isCurrent,
      bullets: mergeUniqueStrings(prev.bullets, item.bullets),
    });
  }
  return Array.from(byKey.values());
}

function deduplicateProjects(items: ProjectItem[]): ProjectItem[] {
  const byKey = new Map<string, ProjectItem>();
  for (const item of items) {
    const key = normalizeEntityKey(item.title);
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, item);
      continue;
    }
    byKey.set(key, {
      ...prev,
      title: pickRicherText(prev.title, item.title),
      stack: pickRicherText(prev.stack, item.stack),
      link: prev.link.trim() || item.link.trim(),
      period: prev.period.trim() || item.period.trim(),
      bullets: mergeUniqueStrings(prev.bullets, item.bullets),
    });
  }
  return Array.from(byKey.values());
}

function deduplicateSkills(groups: SkillGroup[]): SkillGroup[] {
  const seenSkills = new Set<string>();
  const byCategory = new Map<string, SkillGroup>();

  for (const group of groups) {
    const catKey = normalizeEntityKey(group.category || 'Skills');
    const uniqueItems: string[] = [];

    for (const rawSkill of group.items) {
      const cleaned = rawSkill.trim();
      const skillKey = normalizeEntityKey(cleaned);
      if (!skillKey || seenSkills.has(skillKey)) continue;
      seenSkills.add(skillKey);
      uniqueItems.push(cleaned);
    }

    if (uniqueItems.length === 0) continue;

    const existing = byCategory.get(catKey);
    if (!existing) {
      byCategory.set(catKey, { ...group, items: uniqueItems });
    } else {
      existing.items.push(...uniqueItems);
    }
  }

  return Array.from(byCategory.values());
}

function deduplicateAchievements(items: AchievementItem[]): AchievementItem[] {
  const byKey = new Map<string, AchievementItem>();
  for (const item of items) {
    const key = `${normalizeEntityKey(item.title)}::${normalizeEntityKey(item.issuer)}`;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, item);
      continue;
    }
    byKey.set(key, {
      ...prev,
      title: pickRicherText(prev.title, item.title),
      issuer: pickRicherText(prev.issuer, item.issuer),
      date: prev.date.trim() || item.date.trim(),
      description: pickRicherText(prev.description, item.description),
    });
  }
  return Array.from(byKey.values());
}

/**
 * Pure read-level deduplication so every UI screen (Home, Personal info, Resume, Portfolio)
 * shows clean unique entries even before a database cleanup pass executes.
 */
export function deduplicateVaultData(vault: VaultData): VaultData {
  return {
    basics: {
      ...vault.basics,
      links: deduplicateLinks(vault.basics.links ?? []),
    },
    education: deduplicateEducation(vault.education),
    experience: deduplicateExperience(vault.experience),
    projects: deduplicateProjects(vault.projects),
    skills: deduplicateSkills(vault.skills),
    achievements: deduplicateAchievements(vault.achievements),
  };
}

/** Builds a stable deduplication key for any Postgres `facts` row. */
export function factDedupeKey(row: Pick<FactRow, 'fact_type' | 'title' | 'subtitle' | 'organization'>): string {
  switch (row.fact_type) {
    case 'education': {
      const org = normalizeEntityKey(row.organization || row.title);
      const deg = normalizeEntityKey(row.title || row.subtitle).slice(0, 18);
      return `education::${org}::${deg}`;
    }
    case 'experience':
      return `experience::${normalizeCompanyKey(row.organization)}::${normalizeEntityKey(row.title)}`;
    case 'project':
      return `project::${normalizeEntityKey(row.title)}`;
    case 'skill':
      return `skill::${normalizeEntityKey(row.title || 'Skills')}`;
    case 'achievement':
      return `achievement::${normalizeEntityKey(row.title)}::${normalizeEntityKey(row.organization)}`;
  }
}

export interface JevCleanupSummary {
  duplicateFactsRemoved: number;
  mergedSkillGroups: number;
  duplicateJobsRemoved: number;
  duplicateProjectsRemoved: number;
  remainingFactsCount: number;
}

const JOB_STAGE_RANK: Record<string, number> = {
  suggested: 0,
  saved: 1,
  waiting: 2,
  interview: 3,
  offer: 4,
  rejected: 5,
  archived: 6,
};

/**
 * Permanently merges and removes duplicate `facts`, `jobs`, and `projects` rows in Postgres
 * while preserving the richest fields and repointing dependent events/emails/versions.
 */
export async function cleanDuplicateDatabaseRecords(
  supabase: SupabaseClient,
  userId: string,
): Promise<JevCleanupSummary> {
  const [factsRes, jobsRes, projectsRes] = await Promise.all([
    supabase
      .from('facts')
      .select('*')
      .eq('user_id', userId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    supabase
      .from('jobs')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true }),
    supabase
      .from('projects')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true }),
  ]);

  const facts = (factsRes.data ?? []) as FactRow[];
  const deleteFactIds: string[] = [];
  const updateFactPromises: PromiseLike<unknown>[] = [];

  // 1. Deduplicate non-skill rows and group skill rows by category + cross-group unique pills
  const nonSkillWinners = new Map<string, FactRow>();
  const skillRows: FactRow[] = [];

  for (const row of facts) {
    if (row.fact_type === 'skill') {
      skillRows.push(row);
      continue;
    }

    const key = factDedupeKey(row);
    const winner = nonSkillWinners.get(key);
    if (!winner) {
      nonSkillWinners.set(key, { ...row });
      continue;
    }

    deleteFactIds.push(row.id);

    winner.title = pickRicherText(winner.title, row.title);
    winner.subtitle = pickRicherText(winner.subtitle, row.subtitle);
    winner.organization = pickRicherText(winner.organization, row.organization);
    winner.location = pickRicherText(winner.location, row.location);
    winner.start_date = winner.start_date.trim() || row.start_date.trim();
    winner.end_date = winner.end_date.trim() || row.end_date.trim();
    winner.is_current = Boolean(winner.is_current || row.is_current);
    winner.bullets = mergeUniqueStrings(winner.bullets ?? [], row.bullets ?? []);
    winner.metadata = {
      ...(row.metadata ?? {}),
      ...(winner.metadata ?? {}),
      ...(row.metadata?.grade &&
      row.metadata.grade.trim().length > (winner.metadata?.grade?.trim().length ?? 0)
        ? { grade: row.metadata.grade.trim() }
        : {}),
      ...(row.metadata?.link && !winner.metadata?.link
        ? { link: row.metadata.link.trim() }
        : {}),
    };

    updateFactPromises.push(
      supabase
        .from('facts')
        .update({
          title: winner.title,
          subtitle: winner.subtitle,
          organization: winner.organization,
          location: winner.location,
          start_date: winner.start_date,
          end_date: winner.end_date,
          is_current: winner.is_current,
          bullets: winner.bullets,
          metadata: winner.metadata,
        })
        .eq('id', winner.id)
        .eq('user_id', userId),
    );
  }

  // Deduplicate skill pills globally across all skill rows
  const seenSkillPills = new Set<string>();
  const skillWinners = new Map<string, FactRow>();
  let mergedSkillGroups = 0;

  for (const row of skillRows) {
    const uniqueBullets: string[] = [];
    for (const pill of row.bullets ?? []) {
      const cleaned = pill.trim();
      const k = normalizeEntityKey(cleaned);
      if (!k || seenSkillPills.has(k)) continue;
      seenSkillPills.add(k);
      uniqueBullets.push(cleaned);
    }

    const catKey = normalizeEntityKey(row.title || 'Skills');
    const winner = skillWinners.get(catKey);
    if (!winner) {
      if (uniqueBullets.length === 0) {
        deleteFactIds.push(row.id);
        mergedSkillGroups += 1;
      } else {
        const changed = uniqueBullets.length !== (row.bullets ?? []).length;
        skillWinners.set(catKey, { ...row, bullets: uniqueBullets });
        if (changed) {
          mergedSkillGroups += 1;
          updateFactPromises.push(
            supabase
              .from('facts')
              .update({ bullets: uniqueBullets })
              .eq('id', row.id)
              .eq('user_id', userId),
          );
        }
      }
    } else {
      deleteFactIds.push(row.id);
      mergedSkillGroups += 1;
      if (uniqueBullets.length > 0) {
        winner.bullets = [...(winner.bullets ?? []), ...uniqueBullets];
        updateFactPromises.push(
          supabase
            .from('facts')
            .update({ bullets: winner.bullets })
            .eq('id', winner.id)
            .eq('user_id', userId),
        );
      }
    }
  }

  if (updateFactPromises.length > 0) {
    await Promise.all(updateFactPromises);
  }
  if (deleteFactIds.length > 0) {
    await supabase
      .from('facts')
      .delete()
      .in('id', deleteFactIds)
      .eq('user_id', userId);
  }

  // 2. Deduplicate jobs (cross-inbox or repeated portal entries)
  const jobs = jobsRes.data ?? [];
  const jobsByKey = new Map<string, (typeof jobs)[number]>();
  const deleteJobIds: string[] = [];

  for (const job of jobs) {
    const compKey = normalizeCompanyKey(job.company || '');
    const titleKey = normalizeEntityKey(job.title || '');
    if (!titleKey) continue;
    const key = `${compKey}::${titleKey}`;
    const winner = jobsByKey.get(key);

    if (!winner) {
      jobsByKey.set(key, { ...job });
      continue;
    }

    const winnerRank = JOB_STAGE_RANK[winner.status] ?? 0;
    const curRank = JOB_STAGE_RANK[job.status] ?? 0;
    const bestStatus = curRank > winnerRank ? job.status : winner.status;
    const bestApplied = winner.applied_at || job.applied_at || null;
    const bestContact = winner.contact_email || job.contact_email || '';
    const bestFitScore =
      winner.fit_score != null ? winner.fit_score : (job.fit_score ?? null);
    const bestFitSummary =
      winner.fit_score != null ? winner.fit_summary : job.fit_summary;

    await Promise.all([
      supabase
        .from('jobs')
        .update({
          status: bestStatus,
          applied_at: bestApplied,
          contact_email: bestContact,
          fit_score: bestFitScore,
          fit_summary: bestFitSummary,
          description: pickRicherText(
            winner.description ?? '',
            job.description ?? '',
          ),
        })
        .eq('id', winner.id)
        .eq('user_id', userId),
      supabase
        .from('job_events')
        .update({ job_id: winner.id })
        .eq('job_id', job.id)
        .eq('user_id', userId),
      supabase
        .from('emails')
        .update({ job_id: winner.id })
        .eq('job_id', job.id)
        .eq('user_id', userId),
      supabase
        .from('resume_versions')
        .update({ job_id: winner.id })
        .eq('job_id', job.id)
        .eq('user_id', userId),
    ]);

    deleteJobIds.push(job.id);
  }

  if (deleteJobIds.length > 0) {
    await supabase
      .from('jobs')
      .delete()
      .in('id', deleteJobIds)
      .eq('user_id', userId);
  }

  // 3. Deduplicate projects table rows
  const projectRows = projectsRes.data ?? [];
  const projectsByKey = new Map<string, (typeof projectRows)[number]>();
  const deleteProjectIds: string[] = [];

  for (const proj of projectRows) {
    const key = normalizeEntityKey(proj.name || '');
    if (!key) continue;
    const winner = projectsByKey.get(key);
    if (!winner) {
      projectsByKey.set(key, proj);
      continue;
    }

    await Promise.all([
      supabase
        .from('notes')
        .update({ project_id: winner.id })
        .eq('project_id', proj.id)
        .eq('user_id', userId),
      supabase
        .from('project_events')
        .update({ project_id: winner.id })
        .eq('project_id', proj.id)
        .eq('user_id', userId),
    ]);
    deleteProjectIds.push(proj.id);
  }

  if (deleteProjectIds.length > 0) {
    await supabase
      .from('projects')
      .delete()
      .in('id', deleteProjectIds)
      .eq('user_id', userId);
  }

  return {
    duplicateFactsRemoved: deleteFactIds.length,
    mergedSkillGroups,
    duplicateJobsRemoved: deleteJobIds.length,
    duplicateProjectsRemoved: deleteProjectIds.length,
    remainingFactsCount: Math.max(0, facts.length - deleteFactIds.length),
  };
}

/** Counts how many duplicate items currently exist inside uncleaned vault/database facts. */
export function countVaultDuplicates(rawFacts: FactRow[]): number {
  const dedupedKeys = new Set<string>();
  const seenSkills = new Set<string>();
  let dupes = 0;

  for (const row of rawFacts) {
    if (row.fact_type === 'skill') {
      let rowAdded = 0;
      for (const pill of row.bullets ?? []) {
        const k = normalizeEntityKey(pill);
        if (!k) continue;
        if (seenSkills.has(k)) {
          dupes += 1;
        } else {
          seenSkills.add(k);
          rowAdded += 1;
        }
      }
      if (rowAdded === 0 && (row.bullets ?? []).length === 0) {
        dupes += 1;
      }
      continue;
    }
    const key = factDedupeKey(row);
    if (dedupedKeys.has(key)) {
      dupes += 1;
    } else {
      dedupedKeys.add(key);
    }
  }
  return dupes;
}

/** Evaluates whether the user's current resume/vault hits the 85% JEV quality bar. */
export function evaluateJevResumeQuality(vault: VaultData): {
  score: number;
  passesGate: boolean;
  reasons: string[];
} {
  let score = 0;
  const reasons: string[] = [];

  if (vault.basics.fullName.trim() && vault.basics.email.trim()) score += 15;
  else reasons.push('Add full name and email in Personal info.');

  if (vault.basics.headline.trim()) score += 10;
  else reasons.push('Add a clear role headline.');

  if (vault.education.length > 0) score += 15;
  else reasons.push('Add your degree/education.');

  const expWithBullets = vault.experience.filter((e) => e.bullets.length >= 2);
  if (expWithBullets.length > 0) score += 20;
  else if (vault.experience.length > 0) {
    score += 10;
    reasons.push('Add 2+ quantified bullet points per experience.');
  } else {
    reasons.push('Add internship or work experience.');
  }

  const strongProjects = vault.projects.filter((p) => p.bullets.length > 0);
  if (strongProjects.length >= 2) score += 20;
  else if (strongProjects.length === 1) {
    score += 10;
    reasons.push('Add at least 2 projects with impact bullets.');
  } else {
    reasons.push('Add shipped projects with tech stack and impact.');
  }

  const skillCount = vault.skills.reduce((acc, g) => acc + g.items.length, 0);
  if (skillCount >= 6) score += 10;
  else if (skillCount > 0) {
    score += 5;
    reasons.push('List at least 6 core technical skills.');
  }

  if (vault.basics.links.length > 0) score += 10;
  else reasons.push('Add GitHub or LinkedIn link.');

  return {
    score: Math.min(100, score),
    passesGate: score >= 85,
    reasons,
  };
}
