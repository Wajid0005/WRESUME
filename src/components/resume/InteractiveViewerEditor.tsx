'use client';

import { useState } from 'react';
import type { RewriteLens } from '@/lib/ai/humanVoice';
import { deduplicateVaultData } from '@/lib/jev/deduplicate';
import type { ProfileLink, VaultData } from '@/types/vault';
import type { EditableResumeTarget } from './ResumeSheet';

interface DetailDraft {
  // Header / Basics
  fullName: string;
  headline: string;
  city: string;
  email: string;
  phone: string;
  links: ProfileLink[];
  // Shared item fields
  title: string;
  subtitle: string;
  extra: string;
  gradeOrLink: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  bulletsText: string;
}

function readTargetFields(
  vault: VaultData,
  target: EditableResumeTarget,
): DetailDraft {
  const base: DetailDraft = {
    fullName: vault.basics.fullName,
    headline: vault.basics.headline,
    city: vault.basics.city,
    email: vault.basics.email,
    phone: vault.basics.phone,
    links: vault.basics.links.map((l) => ({ ...l })),
    title: '',
    subtitle: '',
    extra: '',
    gradeOrLink: '',
    startDate: '',
    endDate: '',
    isCurrent: false,
    bulletsText: '',
  };

  if (target.section === 'headline') {
    return base;
  }
  if (target.section === 'education') {
    const ed = vault.education[target.index];
    return {
      ...base,
      title: ed?.institution ?? '',
      subtitle: ed?.degree ?? '',
      extra: ed?.field ?? '',
      gradeOrLink: ed?.grade ?? '',
      startDate: ed?.startYear ?? '',
      endDate: ed?.endYear ?? '',
      bulletsText: ed?.notes ?? '',
    };
  }
  if (target.section === 'experience') {
    const exp = vault.experience[target.index];
    return {
      ...base,
      title: exp?.role ?? '',
      subtitle: exp?.company ?? '',
      extra: exp?.location ?? '',
      startDate: exp?.startDate ?? '',
      endDate: exp?.endDate ?? '',
      isCurrent: Boolean(exp?.isCurrent),
      bulletsText: (exp?.bullets ?? []).join('\n'),
    };
  }
  if (target.section === 'project') {
    const p = vault.projects[target.index];
    return {
      ...base,
      title: p?.title ?? '',
      subtitle: p?.stack ?? '',
      gradeOrLink: p?.link ?? '',
      startDate: p?.period ?? '',
      bulletsText: (p?.bullets ?? []).join('\n'),
    };
  }
  if (target.section === 'skills') {
    const s = vault.skills[target.index];
    return {
      ...base,
      title: s?.category ?? '',
      bulletsText: (s?.items ?? []).join(', '),
    };
  }
  const a = vault.achievements[target.index];
  return {
    ...base,
    title: a?.title ?? '',
    subtitle: a?.issuer ?? '',
    startDate: a?.date ?? '',
    bulletsText: a?.description ?? '',
  };
}

function applyDetailEdit(
  vault: VaultData,
  target: EditableResumeTarget,
  d: DetailDraft,
): VaultData {
  const next: VaultData = JSON.parse(JSON.stringify(vault));
  const cleanBullets = d.bulletsText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (target.section === 'headline') {
    next.basics = {
      ...next.basics,
      fullName: d.fullName.trim(),
      headline: d.headline.trim(),
      city: d.city.trim(),
      email: d.email.trim(),
      phone: d.phone.trim(),
      links: d.links
        .map((l, idx) => ({
          id: l.id || `link-${idx}-${Date.now()}`,
          label: l.label.trim(),
          url: l.url.trim(),
        }))
        .filter((l) => l.label || l.url),
    };
    return next;
  }
  if (target.section === 'education' && next.education[target.index]) {
    next.education[target.index] = {
      ...next.education[target.index],
      institution: d.title.trim(),
      degree: d.subtitle.trim(),
      field: d.extra.trim(),
      grade: d.gradeOrLink.trim(),
      startYear: d.startDate.trim(),
      endYear: d.endDate.trim(),
      notes: d.bulletsText.trim(),
    };
    return next;
  }
  if (target.section === 'experience' && next.experience[target.index]) {
    next.experience[target.index] = {
      ...next.experience[target.index],
      role: d.title.trim(),
      company: d.subtitle.trim(),
      location: d.extra.trim(),
      startDate: d.startDate.trim(),
      endDate: d.isCurrent ? 'Present' : d.endDate.trim(),
      isCurrent: d.isCurrent,
      bullets: cleanBullets,
    };
    return next;
  }
  if (target.section === 'project' && next.projects[target.index]) {
    next.projects[target.index] = {
      ...next.projects[target.index],
      title: d.title.trim(),
      stack: d.subtitle.trim(),
      link: d.gradeOrLink.trim(),
      period: d.startDate.trim(),
      bullets: cleanBullets,
    };
    return next;
  }
  if (target.section === 'skills' && next.skills[target.index]) {
    next.skills[target.index] = {
      ...next.skills[target.index],
      category: d.title.trim(),
      items: d.bulletsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    };
    return next;
  }
  if (target.section === 'achievement' && next.achievements[target.index]) {
    next.achievements[target.index] = {
      ...next.achievements[target.index],
      title: d.title.trim(),
      issuer: d.subtitle.trim(),
      date: d.startDate.trim(),
      description: d.bulletsText.trim(),
    };
  }
  return next;
}

function moveOrDeleteItem(
  vault: VaultData,
  target: EditableResumeTarget,
  action: 'up' | 'down' | 'delete',
): VaultData {
  const next: VaultData = JSON.parse(JSON.stringify(vault));
  const listMap: Record<string, unknown[] | undefined> = {
    education: next.education,
    experience: next.experience,
    project: next.projects,
    skills: next.skills,
    achievement: next.achievements,
  };
  const arr = listMap[target.section];
  if (!arr || target.index < 0 || target.index >= arr.length) return next;

  if (action === 'delete') {
    arr.splice(target.index, 1);
    return next;
  }
  const swapIdx = action === 'up' ? target.index - 1 : target.index + 1;
  if (swapIdx >= 0 && swapIdx < arr.length) {
    const tmp = arr[target.index];
    arr[target.index] = arr[swapIdx];
    arr[swapIdx] = tmp;
  }
  return next;
}

/**
 * Full-detail inline editor inside the Full-Screen Viewer: supports editing
 * dates, phone, email, links, GPAs, moving items, human-voice AI rewrites, and saving to Master Info.
 */
export function InteractiveViewerEditor({
  rawVault,
  target,
  onSaveVault,
  onClose,
}: {
  rawVault: VaultData;
  target: EditableResumeTarget;
  onSaveVault: (
    nextVault: VaultData,
    notice: string,
    syncToMaster?: boolean,
  ) => Promise<void>;
  onClose: () => void;
}) {
  const cleanVault = deduplicateVaultData(rawVault);
  const [draft, setDraft] = useState<DetailDraft>(() =>
    readTargetFields(cleanVault, target),
  );
  const [syncToMaster, setSyncToMaster] = useState(false);
  const [busyAi, setBusyAi] = useState<RewriteLens | null>(null);
  const [busySave, setBusySave] = useState(false);
  const [aiRationale, setAiRationale] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleAi = async (mode: RewriteLens) => {
    setBusyAi(mode);
    setErrorMsg(null);
    setAiRationale(null);
    try {
      const res = await fetch('/api/resumes/item-rewrite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          section: target.section,
          mode,
          item: {
            ...(target.section === 'headline'
              ? { headline: draft.headline }
              : { title: draft.title }),
            subtitle: draft.subtitle,
            extra: draft.extra,
            startDate: draft.startDate,
            endDate: draft.endDate,
            ...(target.section === 'skills'
              ? {
                  skillsItems: draft.bulletsText
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                }
              : {
                  bullets: draft.bulletsText
                    .split('\n')
                    .map((s) => s.trim())
                    .filter(Boolean),
                }),
          },
        }),
      });
      const json = (await res.json()) as {
        updated?: {
          headline?: string;
          title?: string;
          subtitle?: string;
          bullets?: string[];
          skillsItems?: string[];
          rationale?: string;
        };
        error?: string;
      };
      if (!res.ok || !json.updated) {
        throw new Error(json.error ?? 'AI rewrite failed.');
      }

      setDraft((prev) => {
        if (target.section === 'headline') {
          return {
            ...prev,
            headline: json.updated?.headline || prev.headline,
          };
        }
        return {
          ...prev,
          title: json.updated?.title || prev.title,
          subtitle:
            json.updated?.subtitle !== undefined
              ? json.updated.subtitle
              : prev.subtitle,
          bulletsText:
            target.section === 'skills' &&
            Array.isArray(json.updated?.skillsItems)
              ? json.updated.skillsItems.join(', ')
              : Array.isArray(json.updated?.bullets)
                ? json.updated.bullets.join('\n')
                : prev.bulletsText,
        };
      });
      if (json.updated.rationale) setAiRationale(json.updated.rationale);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI edit failed.');
    } finally {
      setBusyAi(null);
    }
  };

  const handleSave = async () => {
    setBusySave(true);
    setErrorMsg(null);
    try {
      const nextVault = applyDetailEdit(cleanVault, target, draft);
      await onSaveVault(
        nextVault,
        `Updated ${target.label}${syncToMaster ? ' (+ Master Info)' : ''}`,
        syncToMaster,
      );
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save edit.');
    } finally {
      setBusySave(false);
    }
  };

  const handleMoveOrDelete = async (action: 'up' | 'down' | 'delete') => {
    setBusySave(true);
    setErrorMsg(null);
    try {
      const nextVault = moveOrDeleteItem(cleanVault, target, action);
      await onSaveVault(
        nextVault,
        action === 'delete'
          ? `Removed ${target.label}`
          : `Reordered ${target.label}`,
      );
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusySave(false);
    }
  };

  return (
    <div className="mx-3 mb-2 rounded-[16px] bg-[#2C2C2E] border-2 border-[#B7341F]/80 p-3.5 text-[#F7F5F0] flex flex-col gap-2.5 shadow-2xl max-h-[48vh] overflow-y-auto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[#F08A78] truncate">
          ✎ Editing · {target.label}
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { mode: 'enhance', label: '✦ Sharpen' },
              { mode: 'depth', label: '⚡ Tech depth' },
              { mode: 'concise', label: '✂ Shorter' },
              { mode: 'replace', label: '↻ Replace' },
            ] as const
          ).map((btn) => (
            <button
              key={btn.mode}
              type="button"
              disabled={busyAi !== null || busySave}
              onClick={() => void handleAi(btn.mode)}
              className={`min-h-[28px] px-2.5 rounded-full text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${
                btn.mode === 'enhance'
                  ? 'bg-[#B7341F] text-[#F7F5F0]'
                  : 'border border-[#636366] text-[#F7F5F0] hover:border-[#F7F5F0]'
              }`}
            >
              {busyAi === btn.mode ? 'Working...' : btn.label}
            </button>
          ))}
          {target.section !== 'headline' ? (
            <>
              <button
                type="button"
                disabled={busySave || target.index === 0}
                onClick={() => void handleMoveOrDelete('up')}
                title="Move up"
                className="w-7 h-7 rounded-full border border-[#636366] text-[12px] cursor-pointer disabled:opacity-30"
              >
                ↑
              </button>
              <button
                type="button"
                disabled={busySave}
                onClick={() => void handleMoveOrDelete('down')}
                title="Move down"
                className="w-7 h-7 rounded-full border border-[#636366] text-[12px] cursor-pointer disabled:opacity-30"
              >
                ↓
              </button>
              <button
                type="button"
                disabled={busySave || busyAi !== null}
                onClick={() => void handleMoveOrDelete('delete')}
                className="min-h-[28px] px-2.5 rounded-full text-[#F08A78] hover:bg-[#B7341F]/25 text-[11px] font-semibold cursor-pointer"
              >
                Delete
              </button>
            </>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close section editor"
            className="w-7 h-7 rounded-full text-[#CFCBC2] hover:text-[#FFFFFF] text-[16px] cursor-pointer"
          >
            ×
          </button>
        </div>
      </div>

      {target.section === 'headline' ? (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              value={draft.fullName}
              onChange={(e) => setDraft({ ...draft, fullName: e.target.value })}
              placeholder="Full Name"
              className="h-[34px] rounded-[8px] bg-[#1C1C1E] border border-[#48484A] px-2.5 text-[12.5px] text-[#F7F5F0]"
            />
            <input
              value={draft.headline}
              onChange={(e) => setDraft({ ...draft, headline: e.target.value })}
              placeholder="Headline / Target Role"
              className="h-[34px] rounded-[8px] bg-[#1C1C1E] border border-[#48484A] px-2.5 text-[12.5px] text-[#F7F5F0]"
            />
            <input
              value={draft.city}
              onChange={(e) => setDraft({ ...draft, city: e.target.value })}
              placeholder="City / Country"
              className="h-[34px] rounded-[8px] bg-[#1C1C1E] border border-[#48484A] px-2.5 text-[12.5px] text-[#F7F5F0]"
            />
            <input
              value={draft.email}
              onChange={(e) => setDraft({ ...draft, email: e.target.value })}
              placeholder="Email"
              className="h-[34px] rounded-[8px] bg-[#1C1C1E] border border-[#48484A] px-2.5 text-[12.5px] text-[#F7F5F0]"
            />
            <input
              value={draft.phone}
              onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
              placeholder="Phone number"
              className="h-[34px] rounded-[8px] bg-[#1C1C1E] border border-[#48484A] px-2.5 text-[12.5px] text-[#F7F5F0]"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[11px] text-[#CFCBC2]">
              <span>Links (GitHub, LinkedIn, Portfolio)</span>
              <button
                type="button"
                onClick={() =>
                  setDraft({
                    ...draft,
                    links: [
                      ...draft.links,
                      { id: `link-${Date.now()}`, label: '', url: '' },
                    ],
                  })
                }
                className="text-[#F08A78] font-semibold cursor-pointer"
              >
                + Add link
              </button>
            </div>
            {draft.links.map((lk, idx) => (
              <div key={idx} className="flex gap-1.5">
                <input
                  value={lk.label}
                  onChange={(e) => {
                    const copy = [...draft.links];
                    copy[idx] = { ...copy[idx], label: e.target.value };
                    setDraft({ ...draft, links: copy });
                  }}
                  placeholder="Label (e.g. GitHub)"
                  className="w-28 h-[32px] rounded-[8px] bg-[#1C1C1E] border border-[#48484A] px-2 text-[12px]"
                />
                <input
                  value={lk.url}
                  onChange={(e) => {
                    const copy = [...draft.links];
                    copy[idx] = { ...copy[idx], url: e.target.value };
                    setDraft({ ...draft, links: copy });
                  }}
                  placeholder="URL"
                  className="flex-1 h-[32px] rounded-[8px] bg-[#1C1C1E] border border-[#48484A] px-2 text-[12px]"
                />
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      links: draft.links.filter((_, j) => j !== idx),
                    })
                  }
                  className="px-2 text-[#CFCBC2] hover:text-[#F08A78] cursor-pointer"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              placeholder={
                target.section === 'education'
                  ? 'Institution'
                  : target.section === 'skills'
                    ? 'Skill Category'
                    : 'Title / Role'
              }
              className="h-[34px] rounded-[8px] bg-[#1C1C1E] border border-[#48484A] px-2.5 text-[12.5px]"
            />
            {target.section !== 'skills' ? (
              <input
                value={draft.subtitle}
                onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })}
                placeholder={
                  target.section === 'experience'
                    ? 'Company'
                    : target.section === 'project'
                      ? 'Stack / Tools'
                      : target.section === 'education'
                        ? 'Degree'
                        : 'Issuer'
                }
                className="h-[34px] rounded-[8px] bg-[#1C1C1E] border border-[#48484A] px-2.5 text-[12.5px]"
              />
            ) : null}
          </div>

          {target.section === 'education' ||
          target.section === 'experience' ||
          target.section === 'project' ||
          target.section === 'achievement' ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {target.section === 'education' || target.section === 'experience' ? (
                <input
                  value={draft.extra}
                  onChange={(e) => setDraft({ ...draft, extra: e.target.value })}
                  placeholder={
                    target.section === 'education' ? 'Field of study' : 'Location'
                  }
                  className="h-[32px] rounded-[8px] bg-[#1C1C1E] border border-[#48484A] px-2 text-[12px]"
                />
              ) : null}
              {target.section === 'education' || target.section === 'project' ? (
                <input
                  value={draft.gradeOrLink}
                  onChange={(e) =>
                    setDraft({ ...draft, gradeOrLink: e.target.value })
                  }
                  placeholder={
                    target.section === 'education' ? 'CGPA / Grade' : 'Repo / Live URL'
                  }
                  className="h-[32px] rounded-[8px] bg-[#1C1C1E] border border-[#48484A] px-2 text-[12px]"
                />
              ) : null}
              <input
                value={draft.startDate}
                onChange={(e) => setDraft({ ...draft, startDate: e.target.value })}
                placeholder={
                  target.section === 'project' || target.section === 'achievement'
                    ? 'Date / Period'
                    : 'Start date'
                }
                className="h-[32px] rounded-[8px] bg-[#1C1C1E] border border-[#48484A] px-2 text-[12px]"
              />
              {target.section === 'education' || target.section === 'experience' ? (
                <input
                  value={draft.isCurrent ? 'Present' : draft.endDate}
                  disabled={draft.isCurrent}
                  onChange={(e) => setDraft({ ...draft, endDate: e.target.value })}
                  placeholder="End date"
                  className="h-[32px] rounded-[8px] bg-[#1C1C1E] border border-[#48484A] px-2 text-[12px] disabled:opacity-50"
                />
              ) : null}
            </div>
          ) : null}

          {target.section === 'experience' ? (
            <label className="inline-flex items-center gap-2 text-[11.5px] text-[#CFCBC2] cursor-pointer">
              <input
                type="checkbox"
                checked={draft.isCurrent}
                onChange={(e) =>
                  setDraft({ ...draft, isCurrent: e.target.checked })
                }
                className="accent-[#B7341F]"
              />
              Currently working here
            </label>
          ) : null}

          <textarea
            value={draft.bulletsText}
            onChange={(e) => setDraft({ ...draft, bulletsText: e.target.value })}
            rows={target.section === 'skills' ? 2 : 3}
            placeholder={
              target.section === 'skills'
                ? 'Comma-separated skills'
                : target.section === 'education'
                  ? 'Coursework / highlights'
                  : 'One bullet per line'
            }
            className="w-full rounded-[8px] bg-[#1C1C1E] border border-[#48484A] p-2.5 text-[12.5px] leading-snug text-[#F7F5F0] resize-y"
          />
        </div>
      )}

      {aiRationale ? (
        <p className="text-[11.5px] text-[#7DB387]">AI note: {aiRationale}</p>
      ) : null}
      {errorMsg ? <p className="text-[11.5px] text-[#F08A78]">{errorMsg}</p> : null}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#48484A]">
        {target.section === 'headline' ? (
          <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[#CFCBC2] cursor-pointer">
            <input
              type="checkbox"
              checked={syncToMaster}
              onChange={(e) => setSyncToMaster(e.target.checked)}
              className="accent-[#B7341F]"
            />
            Also update Master Personal Info across devices
          </label>
        ) : (
          <span className="text-[11px] text-[#A9A8A3]">
            Saves directly to this version
          </span>
        )}
        <div className="flex items-center gap-2 ml-auto">
          <button
            type="button"
            onClick={onClose}
            className="h-[32px] px-3 rounded-[8px] text-[12px] text-[#CFCBC2] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busySave || busyAi !== null}
            onClick={() => void handleSave()}
            className="h-[32px] px-4 rounded-[8px] bg-[#F7F5F0] text-[#1C1C1E] text-[12px] font-bold cursor-pointer disabled:opacity-50"
          >
            {busySave ? 'Saving...' : 'Apply edit'}
          </button>
        </div>
      </div>
    </div>
  );
}
