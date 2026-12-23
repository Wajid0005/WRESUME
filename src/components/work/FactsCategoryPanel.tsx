'use client';

import { useMemo, useState, type FormEvent } from 'react';
import type { FactRow, FactType } from '@/lib/facts/mapper';
import {
  EMPLOYMENT_TYPE_LABELS,
  getRoleEmploymentType,
  type RoleEmploymentType,
} from '@/lib/work/classifyFacts';

export type WorkFactCategory = 'roles' | 'events' | 'credentials';
type RoleFilter = 'all' | RoleEmploymentType;

interface CategoryConfig {
  factType: FactType;
  heading: string;
  emptyText: string;
  addLabel: string;
  titlePlaceholder: string;
  orgPlaceholder: string;
  subtitlePlaceholder: string;
  datePlaceholder: string;
  highlightsPlaceholder: string;
}

const CONFIG: Record<WorkFactCategory, CategoryConfig> = {
  roles: {
    factType: 'experience',
    heading: 'Job Experience',
    emptyText:
      'No work roles in this category yet. Add full-time, part-time, or freelance work.',
    addLabel: '+ Add role',
    titlePlaceholder: 'Role title (e.g. LLM Trainer / Support Associate)',
    orgPlaceholder: 'Company or organization (e.g. Turing)',
    subtitlePlaceholder: 'Location or team (e.g. Remote · AI Evaluation)',
    datePlaceholder: 'Start year/date (e.g. Jan 2026)',
    highlightsPlaceholder: 'Key impact bullets (one per line)',
  },
  events: {
    factType: 'achievement',
    heading: 'Hackathons, Competitions & Non-IT Participation',
    emptyText:
      'No events logged yet. Add hackathons, fests, competitions, volunteering, or club leadership.',
    addLabel: '+ Log hackathon / event',
    titlePlaceholder: 'Event name (e.g. Smart India Hackathon / E-Cell Summit)',
    orgPlaceholder: 'Organizer or institution (e.g. IIT Guwahati)',
    subtitlePlaceholder:
      'Role & outcome (e.g. Finalist · Team Lead · Tech / Non-IT)',
    datePlaceholder: 'Month / Year (e.g. Oct 2026)',
    highlightsPlaceholder: 'What you built, led, or achieved (one per line)',
  },
  credentials: {
    factType: 'achievement',
    heading: 'Awards, Certifications & Publications',
    emptyText:
      'No credentials added yet. Add awards, certifications, scholarships, or publications.',
    addLabel: '+ Add award / cert',
    titlePlaceholder:
      'Credential or award (e.g. Best Performer Award / AWS Solutions Architect)',
    orgPlaceholder: 'Issuer (e.g. Amazon / Coursera / IITG)',
    subtitlePlaceholder: 'Description or credential ID',
    datePlaceholder: 'Date or Year (e.g. 2026)',
    highlightsPlaceholder: 'Notes or verification link notes (one per line)',
  },
};

const ROLE_SUBTABS: { key: RoleFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'full_time', label: 'Full-time' },
  { key: 'part_time', label: 'Part-time' },
  { key: 'freelance', label: 'Freelance' },
];

const SEAL_ANIMATION_CSS = `
@keyframes wresume-seal-rotate { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
@keyframes wresume-seal-glint { 0%, 100% { opacity: 0.35; transform: scale(0.95); } 50% { opacity: 0.9; transform: scale(1.06); } }
`;

function CredentialLiveArtifact({ verified }: { verified: boolean }) {
  const accent = verified ? '#3D6B45' : '#B7341F';
  return (
    <svg
      viewBox="0 0 72 72"
      className="w-[54px] h-[54px] sm:w-[64px] sm:h-[64px] shrink-0"
      aria-hidden="true"
    >
      <g transform="translate(36 33)">
        <g
          style={{
            transformOrigin: '0px 0px',
            animation: 'wresume-seal-rotate 18s linear infinite',
          }}
        >
          <polygon
            points="0,-24 5,-18 13,-21 15,-13 23,-13 21,-5 26,1 20,7 22,15 14,17 12,24 4,21 -3,25 -9,19 -17,22 -18,14 -25,12 -22,4 -26,-3 -19,-8 -21,-16 -13,-17 -10,-24 -3,-20"
            fill={accent}
            fillOpacity="0.1"
            stroke={accent}
            strokeOpacity="0.48"
            strokeWidth="1.2"
          />
        </g>
        <path
          d="M-8 14 L-12 31 L-4 26 L0 31 L4 26 L12 31 L8 14"
          fill="#B7341F"
          fillOpacity="0.16"
          stroke="#B7341F"
          strokeOpacity="0.55"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <circle cx="0" cy="0" r="14" fill="#F7F5F0" stroke={accent} strokeWidth="1.6" />
        <path
          d="M-5 0.5 L-1.5 4 L6 -4"
          fill="none"
          stroke={accent}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            transformOrigin: '0px 0px',
            animation: 'wresume-seal-glint 2.8s ease-in-out infinite',
          }}
        />
      </g>
    </svg>
  );
}

export function FactsCategoryPanel({
  mode,
  facts,
  onChanged,
}: {
  mode: WorkFactCategory;
  facts: FactRow[];
  onChanged: () => Promise<void>;
}) {
  const cfg = CONFIG[mode];
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [newRoleType, setNewRoleType] = useState<RoleEmploymentType>('full_time');
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [organization, setOrganization] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isCurrent, setIsCurrent] = useState(false);
  const [domainTag, setDomainTag] = useState<'IT / Tech' | 'Non-IT / Community'>('IT / Tech');
  const [proofLink, setProofLink] = useState('');
  const [bulletsText, setBulletsText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const roleCounts = useMemo(() => {
    if (mode !== 'roles') {
      return { all: 0, full_time: 0, part_time: 0, freelance: 0 };
    }
    const counts = {
      all: facts.length,
      full_time: 0,
      part_time: 0,
      freelance: 0,
    };
    for (const f of facts) {
      counts[getRoleEmploymentType(f)] += 1;
    }
    return counts;
  }, [facts, mode]);

  const visibleFacts = useMemo(() => {
    if (mode !== 'roles' || roleFilter === 'all') return facts;
    return facts.filter((f) => getRoleEmploymentType(f) === roleFilter);
  }, [facts, mode, roleFilter]);

  const handleOpenAdd = () => {
    if (!showAdd && mode === 'roles' && roleFilter !== 'all') {
      setNewRoleType(roleFilter);
    }
    setShowAdd((v) => !v);
  };

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    setError(null);

    const bullets = bulletsText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const metadata: Record<string, string> = {
      includeInResume: 'true',
    };
    if (mode === 'roles') {
      metadata.employmentType = newRoleType;
    } else if (mode === 'events') {
      metadata.workCategory = 'event';
      metadata.domain = domainTag;
    } else if (mode === 'credentials') {
      metadata.workCategory = 'credential';
    }
    if (proofLink.trim()) {
      metadata.link = proofLink.trim();
    }

    try {
      const res = await fetch('/api/facts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fact_type: cfg.factType,
          title: title.trim(),
          organization: organization.trim(),
          subtitle: mode === 'roles' ? '' : subtitle.trim(),
          location: mode === 'roles' ? subtitle.trim() : '',
          start_date: startDate.trim(),
          end_date: isCurrent ? 'Present' : endDate.trim(),
          is_current: isCurrent,
          bullets,
          metadata,
          verified: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not save entry');

      setTitle('');
      setOrganization('');
      setSubtitle('');
      setStartDate('');
      setEndDate('');
      setIsCurrent(false);
      setProofLink('');
      setBulletsText('');
      setShowAdd(false);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleInclude = async (fact: FactRow) => {
    setBusyId(fact.id);
    try {
      const nextInclude =
        fact.metadata?.includeInResume === 'false' ? 'true' : 'false';
      await fetch(`/api/facts/${fact.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          metadata: { ...(fact.metadata ?? {}), includeInResume: nextInclude },
        }),
      });
      await onChanged();
    } finally {
      setBusyId(null);
    }
  };

  const handleChangeEmploymentType = async (
    fact: FactRow,
    employmentType: RoleEmploymentType,
  ) => {
    if (getRoleEmploymentType(fact) === employmentType) return;
    setBusyId(fact.id);
    try {
      await fetch(`/api/facts/${fact.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          metadata: { ...(fact.metadata ?? {}), employmentType },
        }),
      });
      await onChanged();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await fetch(`/api/facts/${id}`, { method: 'DELETE' });
      await onChanged();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {mode === 'credentials' ? <style>{SEAL_ANIMATION_CSS}</style> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-heading text-[22px] font-semibold text-[#1C1C1E]">
          {cfg.heading}
        </h2>
        <button
          type="button"
          onClick={handleOpenAdd}
          className="min-h-[42px] px-4 rounded-full bg-[#1C1C1E] text-[#F7F5F0] text-[13px] font-semibold cursor-pointer hover:bg-[#323236] transition-colors"
        >
          {showAdd ? 'Cancel' : cfg.addLabel}
        </button>
      </div>

      {/* Roles Sub-page Selector: Full-time / Part-time / Freelance */}
      {mode === 'roles' ? (
        <div
          role="tablist"
          aria-label="Role type filter"
          className="flex flex-wrap items-center gap-2"
        >
          {ROLE_SUBTABS.map((sub) => {
            const active = roleFilter === sub.key;
            const cnt = roleCounts[sub.key];
            return (
              <button
                key={sub.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setRoleFilter(sub.key)}
                className={`min-h-[38px] px-3.5 rounded-full text-[13px] font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-[#B7341F] text-[#F7F5F0] border-[#B7341F]'
                    : 'bg-[#FFFFFF] text-[#1C1C1E] border-[#E4E0D7] hover:border-[#1C1C1E]'
                }`}
              >
                <span>{sub.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[11px] ${
                    active
                      ? 'bg-[#FFFFFF]/20 text-[#F7F5F0]'
                      : 'bg-[#F7F5F0] text-[#5F5E5A]'
                  }`}
                >
                  {cnt}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      {showAdd ? (
        <form
          onSubmit={handleAdd}
          className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7] p-5 flex flex-col gap-3"
        >
          {mode === 'roles' ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[12px] font-medium text-[#5F5E5A]">
                Role type:
              </span>
              {(['full_time', 'part_time', 'freelance'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setNewRoleType(t)}
                  className={`min-h-[34px] px-3 rounded-full text-[12px] font-semibold cursor-pointer border ${
                    newRoleType === t
                      ? 'bg-[#B7341F] text-[#F7F5F0] border-[#B7341F]'
                      : 'bg-[#F7F5F0] text-[#1C1C1E] border-[#E4E0D7]'
                  }`}
                >
                  {EMPLOYMENT_TYPE_LABELS[t]}
                </button>
              ))}
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={cfg.titlePlaceholder}
              required
              className="h-[44px] rounded-[12px] border border-[#D8D4CA] px-3.5 text-[14px]"
            />
            <input
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              placeholder={cfg.orgPlaceholder}
              className="h-[44px] rounded-[12px] border border-[#D8D4CA] px-3.5 text-[14px]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder={cfg.subtitlePlaceholder}
              className="h-[44px] rounded-[12px] border border-[#D8D4CA] px-3.5 text-[14px]"
            />
            <div className="flex items-center gap-2">
              <input
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                placeholder={cfg.datePlaceholder}
                className="flex-1 h-[44px] rounded-[12px] border border-[#D8D4CA] px-3.5 text-[14px]"
              />
              {mode === 'roles' ? (
                <input
                  value={isCurrent ? 'Present' : endDate}
                  disabled={isCurrent}
                  onChange={(e) => setEndDate(e.target.value)}
                  placeholder="End date"
                  className="flex-1 h-[44px] rounded-[12px] border border-[#D8D4CA] px-3.5 text-[14px] disabled:bg-[#F7F5F0]"
                />
              ) : null}
            </div>
          </div>

          {mode === 'roles' ? (
            <label className="inline-flex items-center gap-2 text-[13px] text-[#1C1C1E] cursor-pointer">
              <input
                type="checkbox"
                checked={isCurrent}
                onChange={(e) => setIsCurrent(e.target.checked)}
                className="w-4 h-4 accent-[#1C1C1E]"
              />
              Currently working here
            </label>
          ) : null}

          {mode === 'events' ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[12px] text-[#5F5E5A]">Track:</span>
              {(['IT / Tech', 'Non-IT / Community'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setDomainTag(opt)}
                  className={`min-h-[34px] px-3 rounded-full text-[12px] font-semibold cursor-pointer ${
                    domainTag === opt
                      ? 'bg-[#B7341F] text-[#F7F5F0]'
                      : 'bg-[#F7F5F0] border border-[#E4E0D7] text-[#1C1C1E]'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          ) : null}

          {mode !== 'roles' ? (
            <input
              value={proofLink}
              onChange={(e) => setProofLink(e.target.value)}
              placeholder="Certificate / event / proof URL (optional)"
              className="h-[44px] rounded-[12px] border border-[#D8D4CA] px-3.5 text-[14px]"
            />
          ) : null}

          <textarea
            value={bulletsText}
            onChange={(e) => setBulletsText(e.target.value)}
            rows={3}
            placeholder={cfg.highlightsPlaceholder}
            className="rounded-[12px] border border-[#D8D4CA] p-3.5 text-[14px] resize-y"
          />

          {error ? (
            <p className="text-[13px] text-[#B7341F]">{error}</p>
          ) : null}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] px-5 rounded-[12px] bg-[#1C1C1E] text-[#F7F5F0] text-[14px] font-semibold cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save entry'}
            </button>
          </div>
        </form>
      ) : null}

      {visibleFacts.length === 0 ? (
        <div className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7]/80 p-6 text-[14px] text-[#5F5E5A]">
          {cfg.emptyText}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {visibleFacts.map((fact) => {
            const included = fact.metadata?.includeInResume !== 'false';
            const linkUrl = fact.metadata?.link;
            const roleType =
              mode === 'roles' ? getRoleEmploymentType(fact) : null;
            const dateStr = [
              fact.start_date,
              fact.is_current ? 'Present' : fact.end_date,
            ]
              .filter(Boolean)
              .join(' – ');

            return (
              <article
                key={fact.id}
                className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7]/80 p-5 flex flex-col gap-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-heading text-[20px] font-semibold text-[#1C1C1E]">
                          {fact.title}
                        </h3>
                        {roleType ? (
                          <span className="rounded-full bg-[#264A73]/10 text-[#264A73] px-2.5 py-0.5 text-[11px] font-semibold">
                            {EMPLOYMENT_TYPE_LABELS[roleType]}
                          </span>
                        ) : null}
                        {fact.metadata?.domain ? (
                          <span className="rounded-full bg-[#B7341F]/10 text-[#B7341F] px-2.5 py-0.5 text-[11px] font-semibold">
                            {fact.metadata.domain}
                          </span>
                        ) : null}
                        <span className="rounded-full bg-[#F7F5F0] border border-[#E4E0D7] px-2.5 py-0.5 text-[11px] text-[#5F5E5A]">
                          {fact.source}
                        </span>
                      </div>
                      <p className="text-[13px] text-[#5F5E5A] mt-0.5">
                        {[fact.organization, fact.location || fact.subtitle, dateStr]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    {mode === 'credentials' ? (
                      <CredentialLiveArtifact verified={included} />
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {mode === 'roles' ? (
                      <select
                        aria-label={`Change employment type for ${fact.title}`}
                        disabled={busyId === fact.id}
                        value={roleType ?? 'full_time'}
                        onChange={(e) =>
                          void handleChangeEmploymentType(
                            fact,
                            e.target.value as RoleEmploymentType,
                          )
                        }
                        className="min-h-[34px] rounded-full border border-[#E4E0D7] bg-[#F7F5F0] px-2.5 text-[12px] font-medium text-[#1C1C1E] cursor-pointer"
                      >
                        <option value="full_time">Full-time</option>
                        <option value="part_time">Part-time</option>
                        <option value="freelance">Freelance</option>
                      </select>
                    ) : null}
                    <button
                      type="button"
                      disabled={busyId === fact.id}
                      onClick={() => void handleToggleInclude(fact)}
                      className={`min-h-[34px] px-3 rounded-full text-[12px] font-semibold border transition-colors cursor-pointer ${
                        included
                          ? 'bg-[#3D6B45]/12 text-[#3D6B45] border-[#3D6B45]/25'
                          : 'bg-[#F7F5F0] text-[#5F5E5A] border-[#D8D4CA]'
                      }`}
                    >
                      {included ? 'In Resume ✓' : 'Hidden'}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === fact.id}
                      onClick={() => void handleDelete(fact.id)}
                      className="min-h-[34px] px-3 rounded-full text-[12px] font-medium text-[#5F5E5A] border border-[#E4E0D7] hover:text-[#B7341F] hover:border-[#B7341F]/40 transition-colors cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </div>

                {Array.isArray(fact.bullets) && fact.bullets.length > 0 ? (
                  <ul className="list-disc pl-5 text-[14px] text-[#1C1C1E]/90 space-y-1">
                    {fact.bullets.map((b, idx) => (
                      <li key={idx}>{b}</li>
                    ))}
                  </ul>
                ) : null}

                {linkUrl ? (
                  <div>
                    <a
                      href={linkUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#B7341F] hover:underline"
                    >
                      Open proof / link ↗
                    </a>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
