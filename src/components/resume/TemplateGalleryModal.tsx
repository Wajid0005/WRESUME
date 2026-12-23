'use client';

import { useMemo, useState } from 'react';
import {
  COVER_LETTER_STYLES,
  type CoverStyleDefinition,
} from '@/lib/resume/coverStyles';
import {
  RESUME_STYLES,
  type ResumeStyleCategory,
  type ResumeStyleDefinition,
} from '@/lib/resume/styles';

const RESUME_CATS: ('All' | ResumeStyleCategory)[] = [
  'All',
  'LaTeX & ATS',
  'Minimal Modern',
  'Editorial Serif',
  'Two-Column',
  'Tech & Compact',
];

/**
 * Searchable, categorized gallery of all 50 copyright-free Resume styles
 * and 20 copyright-free Cover Letter styles.
 */
export function TemplateGalleryModal({
  open,
  activeResumeStyle,
  activeCoverStyle,
  favResumeStyle,
  favCoverStyle,
  onSelectResumeStyle,
  onSelectCoverStyle,
  onSetFavResumeStyle,
  onSetFavCoverStyle,
  onClose,
}: {
  open: boolean;
  activeResumeStyle: string;
  activeCoverStyle: string;
  favResumeStyle: string;
  favCoverStyle: string;
  onSelectResumeStyle: (id: string) => void;
  onSelectCoverStyle: (id: string) => void;
  onSetFavResumeStyle: (id: string) => void;
  onSetFavCoverStyle: (id: string) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'resume' | 'cover'>('resume');
  const [category, setCategory] = useState<'All' | ResumeStyleCategory>('All');
  const [query, setQuery] = useState('');

  const filteredResumeStyles = useMemo<ResumeStyleDefinition[]>(() => {
    const q = query.trim().toLowerCase();
    return RESUME_STYLES.filter((s) => {
      if (category !== 'All' && s.category !== category) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.tagline.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
      );
    });
  }, [category, query]);

  const filteredCoverStyles = useMemo<CoverStyleDefinition[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COVER_LETTER_STYLES;
    return COVER_LETTER_STYLES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.tagline.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q),
    );
  }, [query]);

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      className="no-print fixed inset-0 z-50 bg-[#1C1C1E]/55 flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Template Gallery"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[680px] max-h-[88vh] rounded-t-[26px] sm:rounded-[26px] bg-[#F7F5F0] text-[#1C1C1E] flex flex-col overflow-hidden shadow-2xl border border-[#E4E0D7]"
      >
        <div className="p-5 pb-3 border-b border-[#E4E0D7] bg-[#FFFFFF] flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-heading text-[22px] font-semibold">
                Format Gallery · 50 Resume + 20 Cover
              </h2>
              <p className="text-[12px] text-[#5F5E5A]">
                100% open &amp; copyright-free · Syncs identically to PDF, Word &amp; Extension
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full border border-[#E4E0D7] text-[18px] cursor-pointer"
            >
              ×
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-[12px] bg-[#E9E6DE] p-1 gap-1">
              <button
                type="button"
                onClick={() => setTab('resume')}
                className={`px-3.5 py-1.5 rounded-[9px] text-[12.5px] font-semibold cursor-pointer ${
                  tab === 'resume'
                    ? 'bg-[#FFFFFF] text-[#1C1C1E]'
                    : 'text-[#5F5E5A]'
                }`}
              >
                50 Resume Formats
              </button>
              <button
                type="button"
                onClick={() => setTab('cover')}
                className={`px-3.5 py-1.5 rounded-[9px] text-[12.5px] font-semibold cursor-pointer ${
                  tab === 'cover'
                    ? 'bg-[#FFFFFF] text-[#1C1C1E]'
                    : 'text-[#5F5E5A]'
                }`}
              >
                20 Cover Letters
              </button>
            </div>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search LaTeX, Two-Column, Minimal..."
              className="flex-1 min-w-[180px] h-[36px] rounded-[10px] border border-[#D8D4CA] bg-[#F7F5F0]/70 px-3 text-[12.5px]"
            />
          </div>

          {tab === 'resume' ? (
            <div className="noscroll flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {RESUME_CATS.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-1 rounded-full text-[11.5px] font-semibold whitespace-nowrap cursor-pointer ${
                    category === cat
                      ? 'bg-[#1C1C1E] text-[#F7F5F0]'
                      : 'bg-[#F7F5F0] border border-[#E4E0D7] text-[#5F5E5A]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {tab === 'resume'
            ? filteredResumeStyles.map((st) => {
                const selected = st.id === activeResumeStyle;
                const isFav = st.id === favResumeStyle;
                return (
                  <div
                    key={st.id}
                    className={`rounded-[16px] bg-[#FFFFFF] p-3.5 border transition-all flex flex-col justify-between gap-2 ${
                      selected
                        ? 'border-[#B7341F] ring-2 ring-[#B7341F]/20'
                        : 'border-[#E4E0D7] hover:border-[#1C1C1E]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectResumeStyle(st.id)}
                      className="text-left cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[14px] text-[#1C1C1E] truncate">
                          {st.name}
                        </span>
                        <span
                          style={{ backgroundColor: st.accentHex }}
                          className="w-4 h-4 rounded-full shrink-0 border border-[#E4E0D7]"
                        />
                      </div>
                      <p className="text-[12px] text-[#5F5E5A] mt-0.5 line-clamp-2">
                        {st.tagline}
                      </p>
                      <div className="flex flex-wrap gap-1.5 mt-2 text-[10.5px] text-[#5F5E5A]">
                        <span className="px-2 py-0.5 rounded-full bg-[#F7F5F0] border border-[#E4E0D7]">
                          {st.fontFamily.toUpperCase()}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-[#F7F5F0] border border-[#E4E0D7]">
                          {st.layout === 'sidebar-left' ? '2-Col' : '1-Col'}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-[#F7F5F0] border border-[#E4E0D7]">
                          {st.density}
                        </span>
                      </div>
                    </button>
                    <div className="flex items-center justify-between pt-1.5 border-t border-[#E4E0D7]/60 text-[11.5px]">
                      <span className="text-[#5F5E5A]">
                        {selected ? 'Active preview ✓' : st.category}
                      </span>
                      <button
                        type="button"
                        onClick={() => onSetFavResumeStyle(st.id)}
                        className={`font-semibold cursor-pointer ${
                          isFav ? 'text-[#B7341F]' : 'text-[#5F5E5A] hover:text-[#1C1C1E]'
                        }`}
                      >
                        {isFav ? '★ Default FAV' : '☆ Set FAV'}
                      </button>
                    </div>
                  </div>
                );
              })
            : filteredCoverStyles.map((cs) => {
                const selected = cs.id === activeCoverStyle;
                const isFav = cs.id === favCoverStyle;
                return (
                  <div
                    key={cs.id}
                    className={`rounded-[16px] bg-[#FFFFFF] p-3.5 border transition-all flex flex-col justify-between gap-2 ${
                      selected
                        ? 'border-[#B7341F] ring-2 ring-[#B7341F]/20'
                        : 'border-[#E4E0D7] hover:border-[#1C1C1E]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectCoverStyle(cs.id)}
                      className="text-left cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[14px] text-[#1C1C1E] truncate">
                          {cs.name}
                        </span>
                        <span
                          style={{ backgroundColor: cs.accentHex }}
                          className="w-4 h-4 rounded-full shrink-0 border border-[#E4E0D7]"
                        />
                      </div>
                      <p className="text-[12px] text-[#5F5E5A] mt-0.5 line-clamp-2">
                        {cs.tagline}
                      </p>
                      <div className="flex flex-wrap gap-1.5 mt-2 text-[10.5px] text-[#5F5E5A]">
                        <span className="px-2 py-0.5 rounded-full bg-[#F7F5F0] border border-[#E4E0D7]">
                          {cs.fontFamily.toUpperCase()}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-[#F7F5F0] border border-[#E4E0D7]">
                          {cs.recommendedTone}
                        </span>
                      </div>
                    </button>
                    <div className="flex items-center justify-between pt-1.5 border-t border-[#E4E0D7]/60 text-[11.5px]">
                      <span className="text-[#5F5E5A]">
                        {selected ? 'Active cover ✓' : cs.category}
                      </span>
                      <button
                        type="button"
                        onClick={() => onSetFavCoverStyle(cs.id)}
                        className={`font-semibold cursor-pointer ${
                          isFav ? 'text-[#B7341F]' : 'text-[#5F5E5A] hover:text-[#1C1C1E]'
                        }`}
                      >
                        {isFav ? '★ Default FAV' : '☆ Set FAV'}
                      </button>
                    </div>
                  </div>
                );
              })}
        </div>
      </div>
    </div>
  );
}
