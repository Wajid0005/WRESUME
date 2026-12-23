'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell, WBadge } from '@/components/AppShell';
import { useVault } from '@/components/VaultProvider';
import { FactsCategoryPanel } from '@/components/work/FactsCategoryPanel';
import { isEventFact } from '@/lib/work/classifyFacts';
import { ProjectsTrackerPanel } from '@/components/work/ProjectsTrackerPanel';
import type { FactRow } from '@/lib/facts/mapper';

type WorkTabKey = 'roles' | 'projects' | 'events' | 'credentials';

function normalizeTab(raw: string | null): WorkTabKey {
  if (raw === 'roles' || raw === 'projects' || raw === 'events' || raw === 'credentials') {
    return raw;
  }
  return 'roles';
}

function WorkHubContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refresh } = useVault();
  const activeTab = normalizeTab(searchParams.get('tab'));

  const [facts, setFacts] = useState<FactRow[]>([]);
  const [loaded, setLoaded] = useState(false);

  const fetchFactsList = useCallback(async () => {
    const res = await fetch('/api/facts', { cache: 'no-store' });
    if (!res.ok) return null;
    const json = (await res.json()) as { facts?: FactRow[] };
    return json.facts ?? [];
  }, []);

  useEffect(() => {
    let active = true;
    fetchFactsList()
      .then((rows) => {
        if (!active || !rows) return;
        setFacts(rows);
        setLoaded(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [fetchFactsList]);

  const handleChanged = useCallback(async () => {
    const [rows] = await Promise.all([fetchFactsList(), refresh()]);
    if (rows) {
      setFacts(rows);
      setLoaded(true);
    }
  }, [fetchFactsList, refresh]);

  const grouped = useMemo(() => {
    const roles = facts.filter((f) => f.fact_type === 'experience');
    const projectFacts = facts.filter((f) => f.fact_type === 'project');
    const events = facts.filter((f) => isEventFact(f));
    const credentials = facts.filter(
      (f) => f.fact_type === 'achievement' && !isEventFact(f),
    );
    return { roles, projectFacts, events, credentials };
  }, [facts]);

  const tabs: { key: WorkTabKey; label: string; count: number }[] = [
    { key: 'roles', label: 'Roles', count: grouped.roles.length },
    { key: 'projects', label: 'Projects', count: grouped.projectFacts.length },
    { key: 'events', label: 'Events', count: grouped.events.length },
    { key: 'credentials', label: 'Awards & Certs', count: grouped.credentials.length },
  ];

  const switchTab = (next: WorkTabKey) => {
    router.replace(`/work?tab=${next}`, { scroll: false });
  };

  return (
    <AppShell>
      <div className="flex flex-col gap-5">
        <header className="flex items-end justify-between gap-4">
          <div>
            <h1 className="font-heading text-[34px] md:text-[42px] font-semibold leading-tight text-[#1C1C1E]">
              Work &amp; Experience
            </h1>
            <p className="text-[14px] text-[#5F5E5A] mt-0.5">
              Roles, projects, hackathons &amp; credentials — toggle what enters your Best Resume and Portfolio.
            </p>
          </div>
          <WBadge />
        </header>

        {/* 4-subpage segmented pill bar */}
        <nav
          aria-label="Work sub-pages"
          className="grid grid-cols-2 sm:grid-cols-4 rounded-[16px] bg-[#E9E6DE] p-1.5 gap-1.5"
        >
          {tabs.map((t) => {
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => switchTab(t.key)}
                aria-current={active ? 'page' : undefined}
                className={`min-h-[44px] px-3 rounded-[12px] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  active
                    ? 'bg-[#FFFFFF] text-[#1C1C1E] shadow-sm'
                    : 'text-[#5F5E5A] hover:text-[#1C1C1E]'
                }`}
              >
                <span>{t.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[11px] ${
                    active
                      ? 'bg-[#1C1C1E] text-[#F7F5F0]'
                      : 'bg-[#FFFFFF]/70 text-[#5F5E5A]'
                  }`}
                >
                  {t.count}
                </span>
              </button>
            );
          })}
        </nav>

        {!loaded && activeTab !== 'projects' ? (
          <div className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7]/80 p-8 text-[14px] text-[#5F5E5A]">
            Loading your Work &amp; Experience...
          </div>
        ) : activeTab === 'roles' ? (
          <FactsCategoryPanel
            mode="roles"
            facts={grouped.roles}
            onChanged={handleChanged}
          />
        ) : activeTab === 'projects' ? (
          <ProjectsTrackerPanel
            projectFacts={grouped.projectFacts}
            onFactsChanged={handleChanged}
          />
        ) : activeTab === 'events' ? (
          <FactsCategoryPanel
            mode="events"
            facts={grouped.events}
            onChanged={handleChanged}
          />
        ) : (
          <FactsCategoryPanel
            mode="credentials"
            facts={grouped.credentials}
            onChanged={handleChanged}
          />
        )}
      </div>
    </AppShell>
  );
}

export default function WorkPage() {
  return (
    <Suspense
      fallback={
        <AppShell>
          <div className="rounded-[20px] bg-[#FFFFFF] p-8 text-[14px] text-[#5F5E5A]">
            Loading Work &amp; Experience...
          </div>
        </AppShell>
      }
    >
      <WorkHubContent />
    </Suspense>
  );
}
