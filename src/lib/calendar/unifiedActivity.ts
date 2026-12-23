import type { SupabaseClient } from '@supabase/supabase-js';
import { syncGitHubProfile, syncLeetCodeProfile } from '@/lib/connectors/syncPublic';

export type ActivityLevel = 'blank' | 'red' | 'orange' | 'green' | 'future';

export interface ActivitySourceCount {
  id: string;
  name: string;
  count: number;
}

export interface ActivityDay {
  date: string;
  weekday: number; // 0 = Mon .. 6 = Sun
  label: string;
  totalCount: number;
  level: ActivityLevel;
  isToday: boolean;
  isFuture: boolean;
  sources: ActivitySourceCount[];
}

export interface ConnectedAppSummary {
  id: string;
  name: string;
  accountLabel: string;
  lastSyncedAt: string | null;
  totalLast56Days: number;
}

export interface UnifiedActivitySummary {
  todayDate: string;
  currentStreak: number;
  bestStreak: number;
  activeDays56: number;
  greenDays56: number;
  totalActions56: number;
  weeklyDeltaPct: number | null;
  connectedApps: ConnectedAppSummary[];
  weeks8: ActivityDay[][];
  weeks52: ActivityDay[][];
}

const PROVIDER_LABELS: Record<string, string> = {
  github: 'GitHub',
  leetcode: 'LeetCode',
  kaggle: 'Kaggle',
  huggingface: 'Hugging Face',
  gmail: 'Gmail',
  google_drive: 'Google Drive',
  google_calendar: 'Google Calendar',
  notion: 'Notion',
  figma: 'Figma',
  wresume: 'WRESUME',
};

function toLocalDateKey(input: Date | string, offsetMinutes = 330): string {
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return '';
  const shifted = new Date(d.getTime() + offsetMinutes * 60_000);
  return shifted.toISOString().slice(0, 10);
}

function addDays(dateKey: string, delta: number): string {
  const base = new Date(`${dateKey}T12:00:00Z`);
  base.setUTCDate(base.getUTCDate() + delta);
  return base.toISOString().slice(0, 10);
}

function monBasedWeekday(dateKey: string): number {
  const day = new Date(`${dateKey}T12:00:00Z`).getUTCDay(); // 0=Sun..6=Sat
  return (day + 6) % 7;
}

function formatDayLabel(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00Z`);
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(d);
}

export function computeActivityLevel(
  totalCount: number,
  sourceCount: number,
): Exclude<ActivityLevel, 'future'> {
  if (totalCount <= 0) return 'blank';
  if (totalCount === 1 && sourceCount <= 1) return 'red';
  if (totalCount >= 5 || (sourceCount >= 2 && totalCount >= 3)) return 'green';
  return 'orange';
}

export async function buildUnifiedActivityCalendar(
  supabase: SupabaseClient,
  userId: string,
  options?: { refreshPublic?: boolean },
): Promise<UnifiedActivitySummary> {
  if (options?.refreshPublic) {
    const { data: pubConns } = await supabase
      .from('connections')
      .select('provider, account_label, encrypted_tokens')
      .eq('user_id', userId)
      .in('provider', ['github', 'leetcode'])
      .eq('status', 'connected');

    await Promise.all(
      (pubConns ?? []).map((c) => {
        const tokenObj = (c.encrypted_tokens ?? {}) as { handle?: string };
        const handle = (tokenObj.handle || c.account_label || '').trim();
        if (!handle) return Promise.resolve();
        if (c.provider === 'github') {
          return syncGitHubProfile(supabase, userId, handle);
        }
        return syncLeetCodeProfile(supabase, userId, handle);
      }),
    );
  }

  const todayKey = toLocalDateKey(new Date());
  const cutoffIso = `${addDays(todayKey, -370)}T00:00:00.000Z`;

  const [connsRes, jobsRes, emailsRes, notesRes, projectEventsRes, resumesRes, factsRes] =
    await Promise.all([
      supabase
        .from('connections')
        .select('provider, account_label, encrypted_tokens, last_synced_at, status')
        .eq('user_id', userId)
        .eq('status', 'connected'),
      supabase
        .from('jobs')
        .select('applied_at, created_at, status')
        .eq('user_id', userId)
        .gte('created_at', cutoffIso),
      supabase
        .from('emails')
        .select('sent_at, created_at, status')
        .eq('user_id', userId)
        .gte('created_at', cutoffIso),
      supabase
        .from('notes')
        .select('created_at, source')
        .eq('user_id', userId)
        .gte('created_at', cutoffIso),
      supabase
        .from('project_events')
        .select('occurred_at, source')
        .eq('user_id', userId)
        .gte('occurred_at', cutoffIso),
      supabase
        .from('resume_versions')
        .select('created_at')
        .eq('user_id', userId)
        .gte('created_at', cutoffIso),
      supabase
        .from('facts')
        .select('source, updated_at, created_at')
        .eq('user_id', userId)
        .in('source', ['notion', 'figma', 'google_drive', 'kaggle', 'huggingface'])
        .gte('updated_at', cutoffIso),
    ]);

  // dayKey -> appId -> count
  const daySources = new Map<string, Map<string, number>>();
  const addHit = (dateKey: string, appId: string, count = 1) => {
    if (!dateKey || count <= 0 || dateKey > todayKey) return;
    let map = daySources.get(dateKey);
    if (!map) {
      map = new Map();
      daySources.set(dateKey, map);
    }
    map.set(appId, (map.get(appId) ?? 0) + count);
  };

  const conns = connsRes.data ?? [];
  for (const conn of conns) {
    const provider = conn.provider;
    const tokenObj = (conn.encrypted_tokens ?? {}) as {
      calendar?: Record<string, number>;
    };
    if (tokenObj.calendar && typeof tokenObj.calendar === 'object') {
      for (const [dKey, cnt] of Object.entries(tokenObj.calendar)) {
        addHit(dKey, provider, Number(cnt) || 0);
      }
    }
    if (conn.last_synced_at && !tokenObj.calendar) {
      addHit(toLocalDateKey(conn.last_synced_at), provider, 1);
    }
  }

  for (const j of jobsRes.data ?? []) {
    if (j.status === 'suggested') continue;
    addHit(toLocalDateKey(j.applied_at || j.created_at), 'wresume', 1);
  }
  for (const e of emailsRes.data ?? []) {
    const app = e.status === 'sent' ? 'gmail' : 'wresume';
    addHit(toLocalDateKey(e.sent_at || e.created_at), app, 1);
  }
  for (const n of notesRes.data ?? []) {
    addHit(toLocalDateKey(n.created_at), 'wresume', 1);
  }
  for (const pe of projectEventsRes.data ?? []) {
    const app = PROVIDER_LABELS[pe.source] ? pe.source : 'wresume';
    addHit(toLocalDateKey(pe.occurred_at), app, 1);
  }
  for (const rv of resumesRes.data ?? []) {
    addHit(toLocalDateKey(rv.created_at), 'wresume', 1);
  }
  for (const f of factsRes.data ?? []) {
    addHit(toLocalDateKey(f.updated_at || f.created_at), f.source, 1);
  }

  // Align grid to Monday..Sunday ending on the Sunday of Today's week
  const todayMonIdx = monBasedWeekday(todayKey);
  const weekEndKey = addDays(todayKey, 6 - todayMonIdx);
  const totalGridDays = 52 * 7;
  const startGridKey = addDays(weekEndKey, -(totalGridDays - 1));

  const allDays: ActivityDay[] = [];
  for (let i = 0; i < totalGridDays; i += 1) {
    const date = addDays(startGridKey, i);
    const isFuture = date > todayKey;
    const isToday = date === todayKey;
    const weekday = monBasedWeekday(date);
    const map = daySources.get(date);
    const sources: ActivitySourceCount[] = map
      ? Array.from(map.entries())
          .map(([id, count]) => ({
            id,
            name: PROVIDER_LABELS[id] ?? id,
            count,
          }))
          .sort((a, b) => b.count - a.count)
      : [];
    const totalCount = sources.reduce((sum, s) => sum + s.count, 0);
    const level: ActivityLevel = isFuture
      ? 'future'
      : computeActivityLevel(totalCount, sources.length);

    allDays.push({
      date,
      weekday,
      label: formatDayLabel(date),
      totalCount,
      level,
      isToday,
      isFuture,
      sources,
    });
  }

  // Compute streaks across non-future days up to today
  const pastAndToday = allDays.filter((d) => !d.isFuture);
  let bestStreak = 0;
  let run = 0;
  for (const d of pastAndToday) {
    if (d.totalCount > 0) {
      run += 1;
      if (run > bestStreak) bestStreak = run;
    } else {
      run = 0;
    }
  }

  let currentStreak = 0;
  for (let idx = pastAndToday.length - 1; idx >= 0; idx -= 1) {
    const d = pastAndToday[idx];
    if (d.totalCount > 0) {
      currentStreak += 1;
    } else if (d.isToday) {
      // Allow today at 0 to preserve yesterday's live streak until midnight
      continue;
    } else {
      break;
    }
  }

  const weeks52: ActivityDay[][] = [];
  for (let w = 0; w < 52; w += 1) {
    weeks52.push(allDays.slice(w * 7, w * 7 + 7));
  }
  const weeks8 = weeks52.slice(-8);

  const recent56Days = pastAndToday.slice(-56);
  const activeDays56 = recent56Days.filter((d) => d.totalCount > 0).length;
  const greenDays56 = recent56Days.filter((d) => d.level === 'green').length;
  const totalActions56 = recent56Days.reduce((s, d) => s + d.totalCount, 0);

  const thisWeek7 = pastAndToday
    .slice(-7)
    .reduce((sum, d) => sum + d.totalCount, 0);
  const prevWeek7 = pastAndToday
    .slice(-14, -7)
    .reduce((sum, d) => sum + d.totalCount, 0);
  const weeklyDeltaPct =
    prevWeek7 > 0
      ? Math.round(((thisWeek7 - prevWeek7) / prevWeek7) * 100)
      : thisWeek7 > 0
        ? 100
        : null;

  const appCounts56 = new Map<string, number>();
  for (const d of recent56Days) {
    for (const s of d.sources) {
      appCounts56.set(s.id, (appCounts56.get(s.id) ?? 0) + s.count);
    }
  }

  const seenAppIds = new Set<string>(['wresume']);
  const connectedApps: ConnectedAppSummary[] = [
    {
      id: 'wresume',
      name: 'WRESUME',
      accountLabel: 'Resumes, Jobs & Notes',
      lastSyncedAt: null,
      totalLast56Days: appCounts56.get('wresume') ?? 0,
    },
  ];

  for (const c of conns) {
    if (seenAppIds.has(c.provider)) continue;
    seenAppIds.add(c.provider);
    connectedApps.push({
      id: c.provider,
      name: PROVIDER_LABELS[c.provider] ?? c.provider,
      accountLabel: c.account_label || '',
      lastSyncedAt: c.last_synced_at ?? null,
      totalLast56Days: appCounts56.get(c.provider) ?? 0,
    });
  }

  return {
    todayDate: todayKey,
    currentStreak,
    bestStreak,
    activeDays56,
    greenDays56,
    totalActions56,
    weeklyDeltaPct,
    connectedApps,
    weeks8,
    weeks52,
  };
}
