'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type {
  ActivityDay,
  ActivityLevel,
  UnifiedActivitySummary,
} from '@/lib/calendar/unifiedActivity';
import { computeActivityLevel } from '@/lib/calendar/unifiedActivity';

const LEVEL_STYLES: Record<ActivityLevel, string> = {
  blank: 'bg-[#EBE7DF] hover:brightness-95',
  red: 'bg-[#B7341F] hover:brightness-110',
  orange: 'bg-[#E07A16] hover:brightness-105',
  green: 'bg-[#3D6B45] hover:brightness-110',
  future: 'bg-transparent border border-dashed border-[#D8D4CA] pointer-events-none',
};

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function parseMonthShort(dateKey: string): string {
  const idx = Number(dateKey.slice(5, 7)) - 1;
  return MONTH_NAMES[idx] ?? '';
}

function parseDayOfMonth(dateKey: string): number {
  return Number(dateKey.slice(8, 10));
}

function getWeekColumnLabels(weeks: ActivityDay[][]) {
  let prevMonthKey = '';
  return weeks.map((col, idx) => {
    const firstOfMonth = col.find((d) => parseDayOfMonth(d.date) === 1);
    const anchor = firstOfMonth ?? col[0];
    const monthKey = anchor.date.slice(0, 7);
    const isNewMonth = idx === 0 || monthKey !== prevMonthKey;
    prevMonthKey = monthKey;
    return {
      monthLabel: isNewMonth ? parseMonthShort(anchor.date).toUpperCase() : '',
      shortDay: String(parseDayOfMonth(col[0].date)),
      isNewMonth,
    };
  });
}

function filterDayByApp(day: ActivityDay, appFilter: string): ActivityDay {
  if (appFilter === 'all' || day.isFuture) return day;
  const filteredSources = day.sources.filter((s) => s.id === appFilter);
  const totalCount = filteredSources.reduce((sum, s) => sum + s.count, 0);
  return {
    ...day,
    totalCount,
    sources: filteredSources,
    level: computeActivityLevel(totalCount, filteredSources.length),
  };
}

function getSelectedMetrics(weeks: ActivityDay[][], appFilter: string) {
  const flat = weeks
    .flat()
    .filter((d) => !d.isFuture)
    .map((d) => filterDayByApp(d, appFilter));

  let bestStreak = 0;
  let run = 0;
  let totalActions = 0;
  for (const d of flat) {
    totalActions += d.totalCount;
    if (d.totalCount > 0) {
      run += 1;
      if (run > bestStreak) bestStreak = run;
    } else {
      run = 0;
    }
  }

  let currentStreak = 0;
  for (let i = flat.length - 1; i >= 0; i -= 1) {
    const d = flat[i];
    if (d.totalCount > 0) {
      currentStreak += 1;
    } else if (d.isToday) {
      continue;
    } else {
      break;
    }
  }

  return { currentStreak, bestStreak, totalActions };
}

export function UnifiedActivityCalendar({
  refreshSignal = 0,
}: {
  refreshSignal?: number;
}) {
  const [summary, setSummary] = useState<UnifiedActivitySummary | null>(null);
  const [appFilter, setAppFilter] = useState<string>('all');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [yearOpen, setYearOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchActivity = useCallback(async (refresh = false) => {
    const res = await fetch(`/api/activity${refresh ? '?refresh=1' : ''}`, {
      cache: 'no-store',
    });
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json.error ?? 'Failed to load activity calendar');
    }
    return json as UnifiedActivitySummary;
  }, []);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const typed = await fetchActivity(true);
      setSummary(typed);
      setSelectedDate((prev) => prev ?? typed.todayDate);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load activity calendar.',
      );
    } finally {
      setIsRefreshing(false);
    }
  }, [fetchActivity]);

  useEffect(() => {
    let active = true;
    fetchActivity(false)
      .then((typed) => {
        if (!active) return;
        setSummary(typed);
        setSelectedDate((prev) => prev ?? typed.todayDate);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load activity calendar.',
        );
      });
    return () => {
      active = false;
    };
  }, [fetchActivity, refreshSignal]);

  const filteredWeeks8 = useMemo(() => {
    if (!summary) return [];
    return summary.weeks8.map((col) =>
      col.map((d) => filterDayByApp(d, appFilter)),
    );
  }, [summary, appFilter]);

  const filteredWeeks52 = useMemo(() => {
    if (!summary) return [];
    return summary.weeks52.map((col) =>
      col.map((d) => filterDayByApp(d, appFilter)),
    );
  }, [summary, appFilter]);

  const monthHeaders8 = useMemo(
    () => getWeekColumnLabels(filteredWeeks8),
    [filteredWeeks8],
  );

  const monthHeaders52 = useMemo(
    () => getWeekColumnLabels(filteredWeeks52),
    [filteredWeeks52],
  );

  const streakStats = useMemo(() => {
    if (!summary) {
      return { currentStreak: 0, bestStreak: 0, totalActions: 0 };
    }
    return getSelectedMetrics(summary.weeks52, appFilter);
  }, [summary, appFilter]);

  const todayDay = useMemo(() => {
    if (!summary) return null;
    for (const col of filteredWeeks8) {
      for (const d of col) {
        if (d.isToday) return d;
      }
    }
    return null;
  }, [summary, filteredWeeks8]);

  const selectedDay = useMemo(() => {
    if (!summary || !selectedDate) return todayDay;
    for (const col of filteredWeeks52) {
      for (const d of col) {
        if (d.date === selectedDate) return d;
      }
    }
    return todayDay;
  }, [summary, selectedDate, filteredWeeks52, todayDay]);

  const todayTotal = todayDay?.totalCount ?? 0;
  const todayProgressPct = Math.min(100, Math.round((todayTotal / 5) * 100));
  const todayBarColor =
    todayDay?.level === 'green'
      ? '#3D6B45'
      : todayTotal >= 2
        ? '#E07A16'
        : '#B7341F';

  const weeklyDelta = summary?.weeklyDeltaPct ?? null;
  const deltaText =
    weeklyDelta === null
      ? 'Start your week'
      : `${weeklyDelta >= 0 ? '+' : ''}${weeklyDelta}% vs last week`;

  const receiptDay = selectedDay ?? todayDay;
  const receiptSummary = receiptDay
    ? receiptDay.sources.length > 0
      ? `${receiptDay.sources.map((s) => `${s.name} ${s.count}`).join(' · ')} (${receiptDay.isToday ? 'today' : receiptDay.label})`
      : `No activity logged on ${receiptDay.isToday ? 'today' : receiptDay.label}`
    : '';

  return (
    <>
      <section
        aria-label="Your streak"
        className="rounded-[24px] lg:rounded-[28px] bg-[#FFFFFF] border border-[#E4E0D7]/60 p-5 lg:px-7 lg:py-6 flex flex-col gap-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-heading text-[18px] lg:text-[20px] font-semibold text-[#1C1C1E]">
            Your streak
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isRefreshing}
              onClick={() => void handleRefresh()}
              aria-label="Refresh connected app streaks"
              title="Refresh connected app streaks"
              className="w-[28px] h-[28px] rounded-[8px] border border-[#E4E0D7] bg-[#F7F5F0] text-[12px] text-[#5F5E5A] hover:text-[#1C1C1E] flex items-center justify-center cursor-pointer disabled:opacity-50"
            >
              {isRefreshing ? '…' : '↻'}
            </button>
            <span className="rounded-[10px] bg-[#DCEBDD] text-[#24492B] px-2.5 py-1 text-[12px] font-bold">
              {streakStats.currentStreak} day streak
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-[13px]">
          <span className="text-[#5F5E5A]">
            {todayTotal >= 5
              ? `Today: ${todayTotal} actions · Green!`
              : `Today: ${todayTotal} of 5 to turn green`}
          </span>
          <span
            className={`font-bold ${
              weeklyDelta !== null && weeklyDelta < 0
                ? 'text-[#8A5A12]'
                : 'text-[#3D6B45]'
            }`}
          >
            {deltaText}
          </span>
        </div>

        {/* Daily Green Progress Bar */}
        <div
          aria-hidden="true"
          className="h-[6px] rounded-full bg-[#EBE7DF] overflow-hidden"
        >
          <div
            style={{
              width: `${todayProgressPct}%`,
              backgroundColor: todayBarColor,
            }}
            className="h-full rounded-full transition-all duration-300"
          />
        </div>

        {error ? (
          <p className="text-[13px] text-[#B7341F]">{error}</p>
        ) : !summary ? (
          <div className="h-[150px] rounded-[12px] bg-[#F7F5F0] animate-pulse" />
        ) : (
          <>
            {/* Clear Month & Week Start Headers */}
            <div className="grid grid-cols-8 gap-1.5 text-[10px] font-bold leading-tight select-none pt-1">
              {monthHeaders8.map((hdr, idx) => (
                <div key={idx} className="truncate">
                  {hdr.monthLabel ? (
                    <span className="text-[#B7341F]">
                      {hdr.monthLabel} {hdr.shortDay}
                    </span>
                  ) : (
                    <span className="text-[#5F5E5A]">{hdr.shortDay}</span>
                  )}
                </div>
              ))}
            </div>

            {/* 8-Week Color Mosaic */}
            <div
              role="img"
              aria-label="Activity for the last eight weeks"
              className="grid grid-cols-8 gap-1.5"
            >
              {filteredWeeks8.map((weekCol, wIdx) => (
                <div key={wIdx} className="grid grid-rows-7 gap-1.5">
                  {weekCol.map((day) => {
                    const isSelected = selectedDate === day.date;
                    return (
                      <button
                        key={day.date}
                        type="button"
                        disabled={day.isFuture}
                        aria-label={`${day.label}: ${day.totalCount} action(s)`}
                        title={`${day.label}: ${day.totalCount} action(s)`}
                        onClick={() => setSelectedDate(day.date)}
                        className={`h-[15px] lg:h-[18px] w-full rounded-[4px] transition-transform active:scale-95 cursor-pointer ${
                          LEVEL_STYLES[day.level]
                        } ${
                          day.isToday
                            ? 'ring-2 ring-[#1C1C1E] ring-offset-0'
                            : isSelected
                              ? 'ring-2 ring-[#B7341F] ring-offset-1'
                              : ''
                        }`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>

            {/* Bottom Summary + Full Year Trigger */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-[12px] text-[#5F5E5A] truncate">
                {receiptSummary}
              </span>
              <button
                type="button"
                onClick={() => setYearOpen(true)}
                className="min-h-[36px] shrink-0 text-[13px] font-bold text-[#B7341F] hover:underline cursor-pointer"
              >
                Full year ›
              </button>
            </div>
          </>
        )}
      </section>

      {/* Redesign v3 "Your year" 52-Week Modal */}
      {yearOpen && summary ? (
        <div
          className="fixed inset-0 z-50 bg-[#1C1C1E]/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setYearOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Your year activity calendar"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[780px] rounded-t-[24px] sm:rounded-[28px] bg-[#F7F5F0] border border-[#E4E0D7] p-5 sm:p-6 shadow-2xl flex flex-col gap-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setYearOpen(false)}
                  aria-label="Close year view"
                  className="w-[36px] h-[36px] flex items-center justify-center text-[24px] text-[#B7341F] cursor-pointer"
                >
                  ‹
                </button>
                <h3 className="font-heading text-[28px] font-semibold text-[#1C1C1E]">
                  Your year
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setYearOpen(false)}
                className="min-h-[40px] px-4 rounded-[12px] bg-[#1C1C1E] text-[#F7F5F0] text-[13px] font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-[20px] bg-[#FFFFFF] p-3.5">
                <div className="font-heading text-[24px] font-semibold leading-none text-[#1C1C1E]">
                  {streakStats.totalActions}
                </div>
                <div className="text-[12px] text-[#5F5E5A] mt-1">Actions</div>
              </div>
              <div className="rounded-[20px] bg-[#FFFFFF] p-3.5">
                <div className="font-heading text-[24px] font-semibold leading-none text-[#1C1C1E]">
                  {streakStats.currentStreak}d
                </div>
                <div className="text-[12px] text-[#5F5E5A] mt-1">Streak now</div>
              </div>
              <div className="rounded-[20px] bg-[#FFFFFF] p-3.5">
                <div className="font-heading text-[24px] font-semibold leading-none text-[#1C1C1E]">
                  {streakStats.bestStreak}d
                </div>
                <div className="text-[12px] text-[#5F5E5A] mt-1">Best streak</div>
              </div>
            </div>

            {/* App filter pills inside Year view */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setAppFilter('all')}
                className={`min-h-[38px] px-4 rounded-full text-[13px] font-semibold border cursor-pointer transition-colors ${
                  appFilter === 'all'
                    ? 'bg-[#1C1C1E] text-[#F7F5F0] border-[#1C1C1E]'
                    : 'bg-[#FFFFFF] text-[#1C1C1E] border-[#E4E0D7]'
                }`}
              >
                All apps
              </button>
              {summary.connectedApps.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => setAppFilter(app.id)}
                  className={`min-h-[38px] px-4 rounded-full text-[13px] font-semibold border cursor-pointer transition-colors ${
                    appFilter === app.id
                      ? 'bg-[#1C1C1E] text-[#F7F5F0] border-[#1C1C1E]'
                      : 'bg-[#FFFFFF] text-[#1C1C1E] border-[#E4E0D7]'
                  }`}
                >
                  {app.name}
                </button>
              ))}
              {summary.connectedApps.length <= 1 ? (
                <Link
                  href="/settings"
                  className="min-h-[38px] px-4 rounded-full border border-dashed border-[#D8D4CA] text-[13px] font-medium text-[#B7341F] inline-flex items-center hover:underline"
                >
                  + Connect apps
                </Link>
              ) : null}
            </div>

            {/* 52-week full year grid */}
            <div className="rounded-[24px] bg-[#FFFFFF] border border-[#E4E0D7]/60 p-4 overflow-x-auto">
              <div className="inline-flex flex-col gap-1.5 min-w-max">
                <div className="inline-flex gap-2">
                  <div className="w-[24px] pr-1 shrink-0" aria-hidden="true" />
                  <div className="flex gap-1 text-[10px] font-bold text-[#5F5E5A] select-none">
                    {monthHeaders52.map((hdr, wIdx) => {
                      const hideFirstIfCrowded =
                        wIdx === 0 &&
                        (monthHeaders52[1]?.isNewMonth ||
                          monthHeaders52[2]?.isNewMonth);
                      return (
                        <span
                          key={wIdx}
                          className="w-[11px] overflow-visible whitespace-nowrap"
                        >
                          {!hideFirstIfCrowded ? hdr.monthLabel : ''}
                        </span>
                      );
                    })}
                  </div>
                </div>
                <div className="inline-flex gap-2">
                  <div className="w-[24px] grid grid-rows-7 gap-1 text-[10px] text-[#5F5E5A] pr-1 shrink-0">
                    {WEEKDAY_LABELS.map((w, idx) => (
                      <span key={w} className="h-[11px] flex items-center">
                        {idx % 2 === 0 ? w : ''}
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-1">
                    {filteredWeeks52.map((col, wIdx) => (
                      <div key={wIdx} className="grid grid-rows-7 gap-1">
                        {col.map((day) => (
                          <button
                            key={day.date}
                            type="button"
                            disabled={day.isFuture}
                            title={`${day.label}: ${day.totalCount} action(s)`}
                            onClick={() => setSelectedDate(day.date)}
                            className={`w-[11px] h-[11px] rounded-[2.5px] cursor-pointer ${
                              LEVEL_STYLES[day.level]
                            } ${
                              selectedDate === day.date
                                ? 'ring-1 ring-[#1C1C1E] ring-offset-1'
                                : ''
                            }`}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-1.5 text-[11px] text-[#5F5E5A] mt-3">
                <span>Less</span>
                <span className="w-3 h-3 rounded-[3px] bg-[#EBE7DF]" />
                <span className="w-3 h-3 rounded-[3px] bg-[#B7341F]" />
                <span className="w-3 h-3 rounded-[3px] bg-[#E07A16]" />
                <span className="w-3 h-3 rounded-[3px] bg-[#3D6B45]" />
                <span>More</span>
              </div>
            </div>

            {selectedDay ? (
              <div className="rounded-[20px] bg-[#FFFFFF] px-5 py-4 flex flex-col gap-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#5F5E5A]">
                  {selectedDay.isToday ? 'TODAY, ' : ''}
                  {selectedDay.label}
                </div>
                <div className="text-[15px] text-[#1C1C1E]">
                  {selectedDay.sources.length === 0
                    ? 'No activity logged yet.'
                    : selectedDay.sources
                        .map((s) => `${s.name} ${s.count}`)
                        .join(' · ')}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
