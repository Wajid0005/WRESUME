import type { SupabaseClient } from '@supabase/supabase-js';
import type { VaultData } from '@/types/vault';

export interface ResumeVersionDbRow {
  id: string;
  user_id: string;
  resume_id: string;
  job_id: string | null;
  title: string;
  summary: string;
  fact_ids: string[];
  content: Record<string, unknown> | null;
  status: string;
  created_at: string;
  updated_at: string;
}

const MAX_RESUMES_TOTAL = 4;

function tokenizeVault(vault: VaultData | undefined): Set<string> {
  if (!vault) return new Set();
  const chunks: string[] = [
    vault.basics?.headline ?? '',
    ...vault.experience.flatMap((e) => [e.role, e.company, ...e.bullets]),
    ...vault.projects.flatMap((p) => [p.title, p.stack, ...p.bullets]),
    ...vault.skills.flatMap((s) => [s.category, ...s.items]),
    ...vault.education.map((ed) => `${ed.institution} ${ed.degree} ${ed.field}`),
    ...vault.achievements.map((a) => `${a.title} ${a.description}`),
  ];
  const tokens = chunks
    .join(' ')
    .toLowerCase()
    .replace(/[^a-z0-9+.# ]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  return new Set(tokens);
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) {
    if (b.has(t)) inter += 1;
  }
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

function exactBodySignature(vault: VaultData | undefined): string {
  if (!vault) return '';
  return JSON.stringify({
    h: (vault.basics?.headline ?? '').trim().toLowerCase(),
    e: vault.experience.map((e) => ({
      r: e.role.trim().toLowerCase(),
      b: e.bullets.map((x) => x.trim().toLowerCase()),
    })),
    p: vault.projects.map((p) => ({
      t: p.title.trim().toLowerCase(),
      b: p.bullets.map((x) => x.trim().toLowerCase()),
    })),
  });
}

function isEssentiallyDuplicate(
  candidate: ResumeVersionDbRow,
  kept: ResumeVersionDbRow[],
): boolean {
  const candVault = candidate.content?.vault as VaultData | undefined;
  const candSig = exactBodySignature(candVault);
  const candTokens = tokenizeVault(candVault);

  for (const existing of kept) {
    const exVault = existing.content?.vault as VaultData | undefined;
    const exSig = exactBodySignature(exVault);
    if (candSig && exSig && candSig === exSig) {
      return true;
    }
    const sim = jaccardSimilarity(candTokens, tokenizeVault(exVault));
    if (sim >= 0.94 && candTokens.size >= 15) {
      return true;
    }
  }
  return false;
}

/**
 * Runs JEV's duplicate detector and enforces the strict 4-resume cap
 * (`Best` + `Last uploaded` + up to 2 most recent distinct AI versions),
 * deleting redundant or overflow rows from `resume_versions`.
 */
export async function enforceJevResumeHygiene(
  supabase: SupabaseClient,
  userId: string,
  rows?: ResumeVersionDbRow[],
): Promise<ResumeVersionDbRow[]> {
  let versions = rows;
  if (!versions) {
    const { data } = await supabase
      .from('resume_versions')
      .select('*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false });
    versions = (data ?? []) as ResumeVersionDbRow[];
  }

  if (versions.length === 0) return [];

  const sorted = [...versions].sort(
    (a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at),
  );

  const kept: ResumeVersionDbRow[] = [];
  const toDeleteIds = new Set<string>();

  // 1. Keep pinned Best version
  const bestRow = sorted.find((v) => Boolean(v.content?.best));
  if (bestRow) kept.push(bestRow);

  // 2. Keep newest Last uploaded slot (distinct id from Best if different, still keep slot even if user just uploaded)
  const uploadedRows = sorted.filter((v) => v.content?.kind === 'uploaded');
  if (uploadedRows[0] && !kept.some((k) => k.id === uploadedRows[0].id)) {
    kept.push(uploadedRows[0]);
  }
  for (const staleUp of uploadedRows.slice(1)) {
    toDeleteIds.add(staleUp.id);
  }

  // 3. Evaluate remaining versions against JEV duplicate check + max 4 total cap
  for (const row of sorted) {
    if (kept.some((k) => k.id === row.id) || toDeleteIds.has(row.id)) continue;
    if (kept.length >= MAX_RESUMES_TOTAL) {
      toDeleteIds.add(row.id);
      continue;
    }
    if (isEssentiallyDuplicate(row, kept)) {
      toDeleteIds.add(row.id);
      continue;
    }
    kept.push(row);
  }

  if (toDeleteIds.size > 0) {
    await supabase
      .from('resume_versions')
      .delete()
      .in('id', Array.from(toDeleteIds))
      .eq('user_id', userId);
  }

  return kept;
}
