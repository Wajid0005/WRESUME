'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { FactRow } from '@/lib/facts/mapper';
import type { GitHubWriteStatus } from '@/lib/github/repoTokens';
import type { JevRepoAuditResult } from '@/lib/jev/repoAudit';
import { GitHubReadmeAuditPanel } from './GitHubReadmeAuditPanel';

interface ProjectRow {
  id: string;
  name: string;
  repo_url: string;
  status: string;
  next_milestone: string;
  progress: number;
  readme_draft: string;
}

interface ProjectEventRow {
  id: string;
  project_id: string;
  source: string;
  title: string;
  detail: unknown;
  occurred_at: string;
}

interface NoteRow {
  id: string;
  project_id: string | null;
  body: string;
  source: string;
  created_at: string;
}

type CategoryKey = 'all' | 'ai' | 'fullstack' | 'data';

interface UnifiedDeckCard {
  key: string;
  projectRowId: string | null;
  fact: FactRow | null;
  title: string;
  subtitle: string;
  stack: string;
  repoUrl: string;
  sourceLabel: string;
  category: Exclude<CategoryKey, 'all'>;
  categoryLabel: string;
  progress: number;
  readmeDraft: string;
  audit: JevRepoAuditResult | null;
  inResume: boolean;
  themeIdx: number;
}

const CARD_CSS_ANIMATIONS = `
@keyframes wresume-orbit { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
@keyframes wresume-pulse-ring { 0%, 100% { transform: scale(0.92); opacity: 0.45; } 50% { transform: scale(1.08); opacity: 0.9; } }
@keyframes wresume-eq-bar { 0%, 100% { transform: scaleY(0.45); } 50% { transform: scaleY(1); } }
@keyframes wresume-float-node { 0%, 100% { transform: translateY(0px); } 50% { transform: translateY(-4px); } }
`;

function summarizeProjectOneLine(
  title: string,
  stack: string,
  raw: string,
): string {
  const cleaned = raw
    .replace(/Tap Open Build Journal to log milestones & updates\.?/gi, '')
    .replace(/Imported from your resume or connected apps\.?/gi, '')
    .replace(/Synced from github\.com\/\S+/gi, '')
    .replace(/Missing README\s*[—-]\s*run JEV Audit to draft & push/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length >= 12) {
    const firstSentence = cleaned.split(/(?<=[.!?])\s+/)[0] || cleaned;
    return firstSentence.length > 96
      ? `${firstSentence.slice(0, 93).trim()}...`
      : firstSentence;
  }
  const cleanStack =
    stack && !/active project|project/i.test(stack.trim())
      ? stack
      : 'modular app workflow';
  return `${title}: Built with ${cleanStack}.`;
}

function ProjectLiveArtifact({
  category,
}: {
  category: Exclude<CategoryKey, 'all'>;
}) {
  if (category === 'ai') {
    return (
      <svg
        viewBox="0 0 96 76"
        className="w-[82px] h-[64px] sm:w-[96px] sm:h-[76px] shrink-0 text-[#F7F5F0]"
        aria-hidden="true"
      >
        <g transform="translate(48 38)">
          <circle
            r="28"
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.16"
            strokeWidth="1.2"
            strokeDasharray="4 4"
          />
          <circle
            r="19"
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.4"
            strokeWidth="1.5"
            style={{
              transformOrigin: '0px 0px',
              animation: 'wresume-pulse-ring 3s ease-in-out infinite',
            }}
          />
          <g
            style={{
              transformOrigin: '0px 0px',
              animation: 'wresume-orbit 9s linear infinite',
            }}
          >
            <circle cx="28" cy="0" r="3.2" fill="#7DB387" />
            <circle cx="-19" cy="0" r="2.2" fill="#F7F5F0" opacity="0.85" />
          </g>
          <path
            d="M0 -9 L2.4 -2.4 L9 0 L2.4 2.4 L0 9 L-2.4 2.4 L-9 0 L-2.4 -2.4 Z"
            fill="currentColor"
            opacity="0.92"
          />
        </g>
      </svg>
    );
  }

  if (category === 'data') {
    return (
      <svg
        viewBox="0 0 96 76"
        className="w-[82px] h-[64px] sm:w-[96px] sm:h-[76px] shrink-0 text-[#F7F5F0]"
        aria-hidden="true"
      >
        <line
          x1="10"
          y1="62"
          x2="86"
          y2="62"
          stroke="currentColor"
          strokeOpacity="0.22"
          strokeWidth="1.2"
        />
        {[
          { x: 16, h: 26, delay: '0s', op: 0.5 },
          { x: 29, h: 40, delay: '0.25s', op: 0.72 },
          { x: 42, h: 32, delay: '0.5s', op: 0.6 },
          { x: 55, h: 48, delay: '0.15s', op: 0.92 },
          { x: 68, h: 36, delay: '0.4s', op: 0.78 },
        ].map((b, idx) => (
          <rect
            key={idx}
            x={b.x}
            y={60 - b.h}
            width="8"
            height={b.h}
            rx="4"
            fill={idx === 3 ? '#7DB387' : 'currentColor'}
            opacity={b.op}
            style={{
              transformOrigin: `${b.x + 4}px 60px`,
              animation: `wresume-eq-bar 2.1s ease-in-out ${b.delay} infinite`,
            }}
          />
        ))}
        <path
          d="M14 42 Q32 22 48 30 T82 14"
          fill="none"
          stroke="#7DB387"
          strokeWidth="2"
          strokeLinecap="round"
          opacity="0.88"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 96 76"
      className="w-[82px] h-[64px] sm:w-[96px] sm:h-[76px] shrink-0 text-[#F7F5F0]"
      aria-hidden="true"
    >
      <g
        style={{
          animation: 'wresume-float-node 3.4s ease-in-out infinite',
        }}
      >
        <polygon
          points="48,12 78,24 48,36 18,24"
          fill="currentColor"
          fillOpacity="0.16"
          stroke="currentColor"
          strokeOpacity="0.7"
          strokeWidth="1.4"
        />
        <polygon
          points="48,27 78,39 48,51 18,39"
          fill="#7DB387"
          fillOpacity="0.22"
          stroke="#7DB387"
          strokeOpacity="0.85"
          strokeWidth="1.4"
        />
        <polygon
          points="48,42 78,54 48,66 18,54"
          fill="currentColor"
          fillOpacity="0.08"
          stroke="currentColor"
          strokeOpacity="0.4"
          strokeWidth="1.2"
        />
      </g>
    </svg>
  );
}

const CARD_THEMES = [
  {
    card: 'bg-[#1C1C1E] text-[#F7F5F0]',
    pill: 'bg-[#FFFFFF]/12 text-[#E4E0D7]',
    bar: '#7DB387',
    spark: '0,28 24,22 48,25 72,15 96,17 120,8 144,11 168,4',
  },
  {
    card: 'bg-[#B7341F] text-[#F7F5F0]',
    pill: 'bg-[#FFFFFF]/18 text-[#F7F5F0]',
    bar: '#F7F5F0',
    spark: '0,30 24,26 48,18 72,20 96,12 120,10 144,6 168,3',
  },
  {
    card: 'bg-[#264A73] text-[#F7F5F0]',
    pill: 'bg-[#FFFFFF]/16 text-[#E4E0D7]',
    bar: '#7DB387',
    spark: '0,24 24,26 48,20 72,16 96,18 120,12 144,14 168,7',
  },
  {
    card: 'bg-[#3D6B45] text-[#F7F5F0]',
    pill: 'bg-[#FFFFFF]/16 text-[#F7F5F0]',
    bar: '#F7F5F0',
    spark: '0,32 24,24 48,22 72,14 96,15 120,9 144,7 168,2',
  },
];

const CATEGORIES: { key: CategoryKey; label: string }[] = [
  { key: 'all', label: 'All Builds' },
  { key: 'ai', label: 'AI & LLMs' },
  { key: 'fullstack', label: 'Full-Stack' },
  { key: 'data', label: 'Data & Tools' },
];

function classifyProjectCategory(haystack: string): {
  category: Exclude<CategoryKey, 'all'>;
  label: string;
} {
  const low = haystack.toLowerCase();
  if (
    /\b(ai|llm|rag|langchain|groq|gemini|gpt|agent|ml|chatbot|nlp|hugging)\b/.test(
      low,
    )
  ) {
    return { category: 'ai', label: 'AI & LLMs' };
  }
  if (
    /\b(data|pandas|sql|plotly|dashboard|analytics|statistics|census|kaggle)\b/.test(
      low,
    )
  ) {
    return { category: 'data', label: 'Data & Tools' };
  }
  return { category: 'fullstack', label: 'Full-Stack' };
}

export function ProjectsTrackerPanel({
  projectFacts,
  onFactsChanged,
}: {
  projectFacts: FactRow[];
  onFactsChanged: () => Promise<void>;
}) {
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [notes, setNotes] = useState<NoteRow[]>([]);
  const [events, setEvents] = useState<ProjectEventRow[]>([]);
  const [writeStatus, setWriteStatus] = useState<GitHubWriteStatus | null>(null);
  const [orderKeys, setOrderKeys] = useState<string[]>([]);
  const [activeCat, setActiveCat] = useState<CategoryKey>('all');
  const [detailTab, setDetailTab] = useState<'journal' | 'readme'>('journal');
  const [noteInput, setNoteInput] = useState('');
  const [newProjectName, setNewProjectName] = useState('');
  const [newRepoUrl, setNewRepoUrl] = useState('');
  const [showNewProject, setShowNewProject] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [busyBookmark, setBusyBookmark] = useState(false);
  const [dragDx, setDragDx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [flyDir, setFlyDir] = useState<'left' | 'right' | null>(null);

  const dragStartX = useRef(0);
  const journalRef = useRef<HTMLDivElement>(null);
  const noteInputRef = useRef<HTMLInputElement>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 2400);
  }, []);

  const fetchProjectsData = useCallback(async () => {
    const res = await fetch('/api/projects');
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? 'Failed to load projects');
    return {
      projects: (json.projects ?? []) as ProjectRow[],
      notes: (json.notes ?? []) as NoteRow[],
      events: (json.events ?? []) as ProjectEventRow[],
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetchProjectsData()
      .then((payload) => {
        if (!active) return;
        setProjects(payload.projects);
        setNotes(payload.notes);
        setEvents(payload.events);
        setError(null);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Unable to load projects.',
          );
        }
      })
      .finally(() => {
        if (active) setIsLoaded(true);
      });
    fetch('/api/projects/github-readme')
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { writeStatus?: GitHubWriteStatus } | null) => {
        if (active && json?.writeStatus) {
          setWriteStatus(json.writeStatus);
        }
      })
      .catch(() => {
        // Ignore initial write-status failure
      });
    return () => {
      active = false;
    };
  }, [fetchProjectsData]);

  // Map latest JEV repo audit per project_id
  const latestAuditByProjectId = useMemo(() => {
    const map = new Map<string, JevRepoAuditResult>();
    for (const ev of events) {
      if (ev.source !== 'jev_repo_audit' || map.has(ev.project_id)) continue;
      if (ev.detail && typeof ev.detail === 'object') {
        const d = ev.detail as JevRepoAuditResult;
        if (typeof d.readmeStatus === 'string') {
          map.set(ev.project_id, d);
        }
      }
    }
    return map;
  }, [events]);

  // Merge tracker rows + synced project facts cleanly into one deduplicated deck
  const unifiedCards = useMemo<UnifiedDeckCard[]>(() => {
    const factByName = new Map<string, FactRow>();
    for (const f of projectFacts) {
      factByName.set(f.title.trim().toLowerCase(), f);
    }

    const usedFactIds = new Set<string>();
    const list: UnifiedDeckCard[] = [];

    projects.forEach((proj, idx) => {
      const matchedFact =
        factByName.get(proj.name.trim().toLowerCase()) ?? null;
      if (matchedFact) usedFactIds.add(matchedFact.id);

      const stack = matchedFact?.subtitle || proj.status || 'Active project';
      const subtitle = summarizeProjectOneLine(
        proj.name,
        stack,
        matchedFact?.bullets?.[0] || proj.next_milestone || '',
      );
      const { category, label } = classifyProjectCategory(
        `${proj.name} ${stack} ${subtitle}`,
      );

      list.push({
        key: `proj:${proj.id}`,
        projectRowId: proj.id,
        fact: matchedFact,
        title: proj.name,
        subtitle,
        stack,
        repoUrl: proj.repo_url || matchedFact?.metadata?.link || '',
        sourceLabel: matchedFact?.source
          ? `Synced · ${matchedFact.source}`
          : 'Tracked build',
        category,
        categoryLabel: label,
        progress: Math.max(10, Math.min(100, proj.progress || 50)),
        readmeDraft: proj.readme_draft || '',
        audit: latestAuditByProjectId.get(proj.id) ?? null,
        inResume: matchedFact
          ? matchedFact.metadata?.includeInResume !== 'false'
          : false,
        themeIdx: idx % CARD_THEMES.length,
      });
    });

    projectFacts.forEach((fact) => {
      if (usedFactIds.has(fact.id)) return;
      const idx = list.length;
      const subtitle = summarizeProjectOneLine(
        fact.title,
        fact.subtitle || 'Project',
        fact.bullets?.[0] || '',
      );
      const { category, label } = classifyProjectCategory(
        `${fact.title} ${fact.subtitle} ${subtitle}`,
      );

      list.push({
        key: `fact:${fact.id}`,
        projectRowId: null,
        fact,
        title: fact.title,
        subtitle,
        stack: fact.subtitle || 'Project',
        repoUrl: fact.metadata?.link || '',
        sourceLabel: fact.source ? `Synced · ${fact.source}` : 'Verified',
        category,
        categoryLabel: label,
        progress: 75,
        readmeDraft: '',
        audit: null,
        inResume: fact.metadata?.includeInResume !== 'false',
        themeIdx: idx % CARD_THEMES.length,
      });
    });

    return list;
  }, [projects, projectFacts, latestAuditByProjectId]);

  // Keep user's swipe ordering intact as data updates
  const orderedKeys = useMemo(() => {
    const valid = new Set(unifiedCards.map((c) => c.key));
    const kept = orderKeys.filter((k) => valid.has(k));
    const keptSet = new Set(kept);
    const added = unifiedCards
      .map((c) => c.key)
      .filter((k) => !keptSet.has(k));
    return [...kept, ...added];
  }, [unifiedCards, orderKeys]);

  const cardByKey = useMemo(() => {
    const map = new Map<string, UnifiedDeckCard>();
    for (const c of unifiedCards) map.set(c.key, c);
    return map;
  }, [unifiedCards]);

  const filteredCards = useMemo(() => {
    const allOrdered = orderedKeys
      .map((k) => cardByKey.get(k))
      .filter((c): c is UnifiedDeckCard => Boolean(c));
    if (activeCat === 'all') return allOrdered;
    return allOrdered.filter((c) => c.category === activeCat);
  }, [orderedKeys, cardByKey, activeCat]);

  const frontCard = filteredCards[0] ?? null;

  const bringToFront = useCallback(
    (key: string) => {
      setOrderKeys([key, ...orderedKeys.filter((k) => k !== key)]);
    },
    [orderedKeys],
  );

  const cycleNext = useCallback(
    (direction: 'left' | 'right' = 'left') => {
      if (filteredCards.length <= 1 || flyDir) return;
      const firstKey = filteredCards[0].key;
      setFlyDir(direction);
      setTimeout(() => {
        setOrderKeys((prev) => {
          const base = prev.length ? prev : orderedKeys;
          return [...base.filter((k) => k !== firstKey), firstKey];
        });
        setFlyDir(null);
      }, 240);
    },
    [filteredCards, flyDir, orderedKeys],
  );

  const cyclePrev = useCallback(() => {
    if (filteredCards.length <= 1 || flyDir) return;
    const lastKey = filteredCards[filteredCards.length - 1].key;
    setOrderKeys([lastKey, ...orderedKeys.filter((k) => k !== lastKey)]);
  }, [filteredCards, flyDir, orderedKeys]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    setIsDragging(true);
    dragStartX.current = e.clientX;
    setDragDx(0);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    if (!isDragging) return;
    setDragDx(e.clientX - dragStartX.current);
  };

  const handlePointerEnd = () => {
    if (!isDragging) return;
    const finalDx = dragDx;
    setIsDragging(false);
    setDragDx(0);
    if (Math.abs(finalDx) > 78) {
      cycleNext(finalDx > 0 ? 'right' : 'left');
    }
  };

  const handleToggleBookmark = async (card: UnifiedDeckCard) => {
    if (busyBookmark) return;
    setBusyBookmark(true);
    try {
      if (card.fact) {
        const nextInclude =
          card.fact.metadata?.includeInResume === 'false' ? 'true' : 'false';
        await fetch(`/api/facts/${card.fact.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            metadata: {
              ...(card.fact.metadata ?? {}),
              includeInResume: nextInclude,
            },
          }),
        });
        showToast(
          nextInclude === 'true'
            ? `"${card.title}" included in Best Resume`
            : `"${card.title}" hidden from Resume`,
        );
      } else {
        await fetch('/api/facts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fact_type: 'project',
            title: card.title,
            subtitle: card.stack,
            bullets: card.subtitle ? [card.subtitle] : [],
            metadata: {
              includeInResume: 'true',
              ...(card.repoUrl ? { link: card.repoUrl } : {}),
            },
            verified: true,
          }),
        });
        showToast(`"${card.title}" added to Best Resume`);
      }
      await onFactsChanged();
    } finally {
      setBusyBookmark(false);
    }
  };

  const handleAddProject = async (e: FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: newProjectName.trim(),
        repo_url: newRepoUrl.trim(),
      }),
    });
    if (res.ok) {
      const json = (await res.json()) as { project?: ProjectRow };
      setNewProjectName('');
      setNewRepoUrl('');
      setShowNewProject(false);
      const payload = await fetchProjectsData();
      setProjects(payload.projects);
      setNotes(payload.notes);
      setEvents(payload.events);
      if (json.project?.id) {
        const newKey = `proj:${json.project.id}`;
        setOrderKeys([newKey, ...orderedKeys]);
        setActiveCat('all');
        showToast(`Added "${json.project.name}" flashcard`);
      }
    }
  };

  const handleAddNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim() || !frontCard) return;

    let targetProjectId = frontCard.projectRowId;
    if (!targetProjectId) {
      const createdRes = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: frontCard.title,
          repo_url: frontCard.repoUrl,
        }),
      });
      if (createdRes.ok) {
        const createdJson = (await createdRes.json()) as { project?: ProjectRow };
        targetProjectId = createdJson.project?.id ?? null;
      }
    }

    const res = await fetch('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        project_id: targetProjectId,
        body: noteInput.trim(),
      }),
    });
    if (res.ok) {
      setNoteInput('');
      const payload = await fetchProjectsData();
      setProjects(payload.projects);
      setNotes(payload.notes);
      setEvents(payload.events);
      showToast('Added milestone note');
    }
  };

  const visibleNotes = frontCard?.projectRowId
    ? notes.filter((n) => n.project_id === frontCard.projectRowId)
    : notes.filter((n) => !n.project_id);

  return (
    <div className="flex flex-col gap-5">
      <style>{CARD_CSS_ANIMATIONS}</style>
      {/* Category Underline Tabs matching Flashcard Reference UI */}
      <div
        role="tablist"
        aria-label="Project categories"
        className="noscroll flex items-center gap-5 overflow-x-auto border-b border-[#E4E0D7] px-1"
      >
        {CATEGORIES.map((cat) => {
          const active = activeCat === cat.key;
          return (
            <button
              key={cat.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveCat(cat.key)}
              className={`pb-2.5 text-[14px] whitespace-nowrap transition-colors border-b-2 cursor-pointer ${
                active
                  ? 'border-[#1C1C1E] text-[#1C1C1E] font-bold'
                  : 'border-transparent text-[#5F5E5A] font-medium hover:text-[#1C1C1E]'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {error ? (
        <div className="rounded-[20px] bg-[#FFFFFF] border border-[#B7341F]/30 p-5 text-[14px] text-[#B7341F]">
          {error}
        </div>
      ) : null}

      {/* Stacked Flashcard Deck */}
      {!isLoaded && unifiedCards.length === 0 ? (
        <div className="h-[312px] rounded-[28px] bg-[#FFFFFF] border border-[#E4E0D7] animate-pulse" />
      ) : filteredCards.length === 0 ? (
        <div className="rounded-[24px] bg-[#FFFFFF] border border-[#E4E0D7] p-6 text-[14px] text-[#5F5E5A] flex items-center justify-between gap-3">
          <span>No projects in this category yet.</span>
          <button
            type="button"
            onClick={() => setShowNewProject(true)}
            className="min-h-[40px] px-4 rounded-full bg-[#1C1C1E] text-[#F7F5F0] text-[13px] font-semibold cursor-pointer"
          >
            + New project
          </button>
        </div>
      ) : (
        <section aria-label="Project Flashcards" className="pt-2 flex flex-col gap-3">
          <div className="wresume-deck-stage">
            {filteredCards.map((card, idx) => {
              const posAttr = idx < 3 ? String(idx) : 'hidden';
              const theme = CARD_THEMES[card.themeIdx];
              const isFront = idx === 0;
              const inlineStyle =
                isFront && isDragging
                  ? {
                      transform: `translate3d(${dragDx}px, ${Math.abs(dragDx) * 0.04}px, 0) rotate(${dragDx * 0.05}deg)`,
                    }
                  : undefined;

              return (
                <article
                  key={card.key}
                  data-pos={posAttr}
                  style={inlineStyle}
                  onPointerDown={isFront ? handlePointerDown : undefined}
                  onPointerMove={isFront ? handlePointerMove : undefined}
                  onPointerUp={isFront ? handlePointerEnd : undefined}
                  onPointerCancel={isFront ? handlePointerEnd : undefined}
                  className={`wresume-flash-card ${theme.card} ${
                    isFront && isDragging ? 'is-dragging' : ''
                  } ${
                    isFront && flyDir === 'left'
                      ? 'fly-left'
                      : isFront && flyDir === 'right'
                        ? 'fly-right'
                        : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${theme.pill}`}
                        >
                          {card.categoryLabel}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium ${theme.pill}`}
                        >
                          {card.sourceLabel}
                        </span>
                        {card.audit ? (
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${theme.pill}`}
                          >
                            {card.audit.readmeStatus === 'strong'
                              ? 'README ✓'
                              : card.audit.readmeStatus === 'missing'
                                ? 'Needs README'
                                : `README ${card.audit.readmeScore}%`}
                          </span>
                        ) : !card.readmeDraft &&
                          /github\.com/i.test(card.repoUrl) ? (
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${theme.pill}`}
                          >
                            Needs README
                          </span>
                        ) : null}
                      </div>
                      <h2 className="font-heading text-[24px] sm:text-[28px] leading-[1.12] font-semibold truncate">
                        {card.title}
                      </h2>
                      <p className="text-[13px] leading-snug opacity-90 line-clamp-1 max-w-[380px]">
                        {card.subtitle}
                      </p>
                    </div>

                    <ProjectLiveArtifact category={card.category} />
                  </div>

                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between text-[11.5px] opacity-85">
                      <span className="truncate">{card.stack}</span>
                      <span className="font-semibold shrink-0 ml-2">
                        {card.progress}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#FFFFFF]/20 overflow-hidden">
                      <div
                        style={{
                          width: `${card.progress}%`,
                          backgroundColor: theme.bar,
                        }}
                        className="h-full rounded-full transition-all duration-500"
                      />
                    </div>

                    <div className="flex items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setDetailTab('journal');
                          journalRef.current?.scrollIntoView({
                            behavior: 'smooth',
                            block: 'center',
                          });
                          setTimeout(() => noteInputRef.current?.focus(), 250);
                        }}
                        className="flex-1 min-h-[46px] rounded-full bg-[#FFFFFF] text-[#1C1C1E] text-[14px] font-bold shadow-sm hover:brightness-95 transition-all cursor-pointer"
                      >
                        Open Build Journal
                      </button>
                      <button
                        type="button"
                        disabled={busyBookmark}
                        onClick={() => void handleToggleBookmark(card)}
                        aria-label={
                          card.inResume
                            ? `Included in Best Resume: ${card.title}`
                            : `Add ${card.title} to Best Resume`
                        }
                        title={
                          card.inResume
                            ? 'In Best Resume ✓ (tap to hide)'
                            : 'Hidden (tap to include in Resume)'
                        }
                        className="w-[46px] h-[46px] rounded-full bg-[#FFFFFF] text-[#1C1C1E] flex items-center justify-center shadow-sm hover:scale-105 transition-transform cursor-pointer shrink-0 disabled:opacity-60"
                      >
                        <svg
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                          fill={card.inResume ? '#B7341F' : 'none'}
                          stroke={card.inResume ? '#B7341F' : '#1C1C1E'}
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="flex items-center justify-between px-1">
            <span className="text-[12px] font-medium text-[#5F5E5A]">
              Card 1 of {filteredCards.length} · Swipe left/right
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={cyclePrev}
                disabled={filteredCards.length <= 1}
                aria-label="Previous project card"
                className="w-[38px] h-[38px] rounded-full bg-[#FFFFFF] border border-[#E4E0D7] text-[#1C1C1E] font-semibold flex items-center justify-center hover:border-[#1C1C1E] transition-colors cursor-pointer disabled:opacity-40"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={() => cycleNext('left')}
                disabled={filteredCards.length <= 1}
                aria-label="Next project card"
                className="w-[38px] h-[38px] rounded-full bg-[#1C1C1E] text-[#F7F5F0] font-semibold flex items-center justify-center hover:bg-[#B7341F] transition-colors cursor-pointer disabled:opacity-40"
              >
                ›
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Active Builds Quick-Switcher Row */}
      <section aria-label="Active builds" className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h3 className="font-heading text-[20px] font-semibold text-[#1C1C1E]">
            Active builds
          </h3>
          <button
            type="button"
            onClick={() => setShowNewProject((v) => !v)}
            className="text-[13px] font-semibold text-[#B7341F] hover:underline cursor-pointer"
          >
            {showNewProject ? 'Cancel' : '+ New project'}
          </button>
        </div>

        {showNewProject ? (
          <form
            onSubmit={handleAddProject}
            className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7] p-4 flex flex-col sm:flex-row gap-2.5"
          >
            <input
              value={newProjectName}
              onChange={(e) => setNewProjectName(e.target.value)}
              placeholder="Project name (e.g. REENO v2)"
              required
              className="flex-1 h-[44px] rounded-[12px] border border-[#D8D4CA] px-3.5 text-[14px]"
            />
            <input
              value={newRepoUrl}
              onChange={(e) => setNewRepoUrl(e.target.value)}
              placeholder="GitHub / Live URL (optional)"
              className="flex-1 h-[44px] rounded-[12px] border border-[#D8D4CA] px-3.5 text-[14px]"
            />
            <button
              type="submit"
              className="h-[44px] px-5 rounded-[12px] bg-[#1C1C1E] text-[#F7F5F0] text-[14px] font-semibold cursor-pointer shrink-0"
            >
              Create
            </button>
          </form>
        ) : null}

        <div className="noscroll flex gap-3 overflow-x-auto pb-1">
          {filteredCards.map((card, idx) => {
            const theme = CARD_THEMES[card.themeIdx];
            const isFront = idx === 0;
            return (
              <button
                key={card.key}
                type="button"
                onClick={() => bringToFront(card.key)}
                className={`min-w-[174px] max-w-[190px] rounded-[20px] p-4 text-left flex flex-col justify-between gap-3 shrink-0 transition-all cursor-pointer ${
                  theme.card
                } ${
                  isFront
                    ? 'ring-2 ring-[#1C1C1E] ring-offset-2 ring-offset-[#F7F5F0]'
                    : 'opacity-85 hover:opacity-100'
                }`}
              >
                <div>
                  <span
                    className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${theme.pill}`}
                  >
                    {card.categoryLabel}
                  </span>
                  <div className="font-heading text-[16px] font-semibold leading-tight mt-2 truncate">
                    {card.title}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] opacity-85 mb-1">
                    {card.inResume ? 'In Resume ✓' : 'Hidden'} · {card.progress}%
                  </div>
                  <div className="h-1 w-full rounded-full bg-[#FFFFFF]/25 overflow-hidden">
                    <div
                      style={{ width: `${card.progress}%`, backgroundColor: theme.bar }}
                      className="h-full rounded-full"
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Selected Project Detail: Build Journal & README */}
      {frontCard ? (
        <section
          ref={journalRef}
          className="rounded-[24px] bg-[#FFFFFF] border border-[#E4E0D7]/80 p-5 flex flex-col gap-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#5F5E5A]">
                Selected Project · {frontCard.inResume ? 'In Resume ✓' : 'Hidden'}
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h3 className="font-heading text-[22px] font-semibold text-[#1C1C1E]">
                  {frontCard.title}
                </h3>
                {frontCard.repoUrl ? (
                  <a
                    href={frontCard.repoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[12px] font-semibold text-[#B7341F] hover:underline"
                  >
                    Open repo ↗
                  </a>
                ) : null}
              </div>
            </div>

            <div className="inline-flex rounded-[12px] bg-[#E9E6DE] p-1 gap-1">
              <button
                type="button"
                onClick={() => setDetailTab('journal')}
                className={`min-h-[36px] px-3.5 rounded-[9px] text-[13px] font-semibold cursor-pointer ${
                  detailTab === 'journal'
                    ? 'bg-[#FFFFFF] text-[#1C1C1E]'
                    : 'text-[#5F5E5A]'
                }`}
              >
                Journal
              </button>
              <button
                type="button"
                onClick={() => setDetailTab('readme')}
                className={`min-h-[36px] px-3.5 rounded-[9px] text-[13px] font-semibold cursor-pointer ${
                  detailTab === 'readme'
                    ? 'bg-[#FFFFFF] text-[#1C1C1E]'
                    : 'text-[#5F5E5A]'
                }`}
              >
                README
              </button>
            </div>
          </div>

          {detailTab === 'readme' ? (
            <GitHubReadmeAuditPanel
              key={frontCard.key}
              card={frontCard}
              writeStatus={writeStatus}
              onWriteStatusChanged={setWriteStatus}
              onDataChanged={async () => {
                const payload = await fetchProjectsData();
                setProjects(payload.projects);
                setNotes(payload.notes);
                setEvents(payload.events);
              }}
              onToast={showToast}
            />
          ) : (
            <div className="flex flex-col gap-3">
              <div className="divide-y divide-[#E4E0D7]">
                {visibleNotes.length === 0 ? (
                  <p className="py-4 text-[13.5px] text-[#5F5E5A]">
                    No journal notes yet for this project. Log a milestone below.
                  </p>
                ) : (
                  visibleNotes.map((note) => (
                    <div key={note.id} className="py-3">
                      <div className="text-[11.5px] text-[#5F5E5A]">
                        {new Date(note.created_at).toLocaleDateString('en-GB', {
                          day: 'numeric',
                          month: 'short',
                        })}{' '}
                        · {note.source}
                      </div>
                      <p className="text-[14px] text-[#1C1C1E] mt-0.5">
                        {note.body}
                      </p>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleAddNote} className="flex gap-2">
                <input
                  ref={noteInputRef}
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder={`Note a milestone for ${frontCard.title}...`}
                  className="flex-1 h-[46px] rounded-[14px] border border-[#D8D4CA] bg-[#F7F5F0]/60 px-4 text-[14px]"
                />
                <button
                  type="submit"
                  className="h-[46px] px-5 rounded-[14px] bg-[#1C1C1E] text-[#F7F5F0] text-[14px] font-semibold hover:bg-[#B7341F] transition-colors cursor-pointer shrink-0"
                >
                  Add
                </button>
              </form>
            </div>
          )}
        </section>
      ) : null}

      {toastMsg ? (
        <div
          role="status"
          className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-[14px] bg-[#1C1C1E] text-[#F7F5F0] px-4 py-2.5 text-[13px] font-medium shadow-xl"
        >
          {toastMsg}
        </div>
      ) : null}
    </div>
  );
}
