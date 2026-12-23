'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { VaultData } from '@/types/vault';

export interface PortfolioDisplayConfig {
  slug: string | null;
  is_public: boolean;
  intro: string;
  show_projects: boolean;
  show_experience: boolean;
  show_education: boolean;
  show_proof: boolean;
}

function SheetFace({
  pageNumber,
  sectionTag,
  side,
  flipped,
  onClick,
  children,
}: {
  pageNumber: string;
  sectionTag: string;
  side: 'front' | 'back';
  flipped: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  const shadingSrc =
    side === 'front'
      ? '/flipbook/front_page_edge_shading.webp'
      : '/flipbook/back_page_edge_shading.webp';
  const isInteractive = side === 'front' ? !flipped : flipped;

  return (
    <div
      role="button"
      tabIndex={isInteractive ? 0 : -1}
      aria-label={`${sectionTag} — ${side === 'front' ? 'next page' : 'previous page'}`}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      className={side === 'front' ? 'wfb-page-face-front' : 'wfb-page-face-back'}
      style={{
        backgroundColor: '#FFFFFF',
        cursor: 'pointer',
        pointerEvents: isInteractive ? 'auto' : 'none',
      }}
    >
      {/* Realistic spine & page-curl shading from creative_coding-flip_book */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={shadingSrc} alt="" aria-hidden="true" className="wfb-edge-shading" />

      <div className="relative z-10 flex h-full w-full flex-col px-5 py-4 text-[#1C1C1E]">
        <div className="flex items-center justify-between border-b border-[#E4E0D7] pb-2">
          <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[#5F5E5A]">
            {sectionTag}
          </span>
          <span className="font-mono text-[9px] text-[#5F5E5A]">{pageNumber}</span>
        </div>

        <div className="mt-3 flex-1 overflow-hidden">{children}</div>
      </div>
    </div>
  );
}

const CHAPTERS = [
  'Cover',
  '1 · Intro',
  '2 · Work & Edu',
  '3 · Projects',
  '4 · Skills',
  '5 · Notes',
  'Back',
] as const;

export function FlipBookPortfolio({
  vault,
  config,
  sourcesCount = 0,
}: {
  vault: VaultData;
  config: PortfolioDisplayConfig;
  sourcesCount?: number;
}) {
  // step 0: closed front cover
  // step 1: front cover flipped (shows Page 1 Front)
  // step 2: Page 1 flipped (shows Page 1 Back + Page 2 Front)
  // step 3: Page 2 flipped (shows Page 2 Back + Page 3 Front)
  // step 4: Page 3 flipped (shows Page 3 Back + Page 4 Front)
  // step 5: Page 4 flipped (shows Page 4 Back + Page 5 Front)
  // step 6: Page 5 flipped (shows Page 5 Back + inside Back Cover)
  const [step, setStep] = useState(0);
  const [darkStage, setDarkStage] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [bookScale, setBookScale] = useState(1);

  const totalSteps = 6;
  const basics = vault.basics;
  const fullName = basics?.fullName?.trim() || 'Your Name';
  const headline = basics?.headline?.trim() || 'Software & AI Portfolio';
  const location = basics?.city?.trim() || '';
  const summaryText =
    config.intro?.trim() ||
    'Background, shipped projects, and experience from your career profile.';

  const links = (basics?.links ?? []).filter((x) => Boolean(x?.url));

  const next = useCallback(() => setStep((s) => Math.min(totalSteps, s + 1)), []);
  const prev = useCallback(() => setStep((s) => Math.max(0, s - 1)), []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const w = el.clientWidth;
      // Full open spread is 596px wide (298 * 2); closed cover still reserves spread width cleanly
      const ratio = (w - 24) / 604;
      setBookScale(Math.min(1.12, Math.max(0.5, ratio)));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        next();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        prev();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev]);

  const featuredProjects = vault.projects.slice(0, 3);
  const extraProjects = vault.projects.slice(3, 6);
  const experiences = vault.experience.slice(0, 4);
  const educations = vault.education.slice(0, 4);
  const skills = vault.skills.flatMap((group) => group.items).slice(0, 18);
  const achievements = vault.achievements.slice(0, 5);
  const publicUrl = config.slug ? `/u/${config.slug}` : null;

  return (
    <div
      className={`relative rounded-[20px] border px-3 py-5 transition-colors duration-300 sm:px-6 sm:py-7 ${
        darkStage
          ? 'border-[#2C2C2E] bg-[#161618] text-[#F7F5F0]'
          : 'border-[#E4E0D7] bg-[#F7F5F0] text-[#1C1C1E]'
      }`}
    >
      {/* Top bar: Sun/Moon stage toggle matching reference screenshot */}
      <div className="mb-3 flex items-center justify-end px-1">
        <button
          type="button"
          onClick={() => setDarkStage((d) => !d)}
          aria-label={darkStage ? 'Switch to light desk' : 'Switch to dark desk'}
          title={darkStage ? 'Light desk' : 'Dark desk'}
          className={`flex h-9 w-9 items-center justify-center rounded-full border transition ${
            darkStage
              ? 'border-[#3A3A3C] bg-[#242426] text-[#F7F5F0] hover:bg-[#2E2E30]'
              : 'border-[#E4E0D7] bg-white text-[#1C1C1E] hover:bg-[#EFECE4]'
          }`}
        >
          {darkStage ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
            </svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
            </svg>
          )}
        </button>
      </div>

      {/* 3D Flip-Book Stage (faithful 298x420 outer cover, 288x400 pages, 144px open shift) */}
      <div
        ref={stageRef}
        className="flex w-full items-center justify-center overflow-hidden"
        style={{ height: `${Math.round(436 * bookScale)}px` }}
      >
        <div
          className="wfb-stage"
          style={{
            transform: `scale(${bookScale})`,
            transformOrigin: 'center center',
            transformStyle: 'preserve-3d',
            width: '298px',
            height: '420px',
          }}
        >
          <div className={`wfb-book ${step >= 1 ? 'is-open' : ''}`}>
            {/* FRONT HARDCOVER (rotates -180deg, z-index 99 -> 1 at 0.45s midpoint) */}
            <div
              className={`wfb-cover-front ${step >= 1 ? 'is-flipped' : ''}`}
              role="button"
              tabIndex={0}
              aria-label={step === 0 ? 'Open portfolio book' : 'Close portfolio book'}
              onClick={() => (step === 0 ? setStep(1) : setStep(0))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (step === 0) setStep(1);
                  else setStep(0);
                }
              }}
            >
              {/* Front of hardcover */}
              <div
                className="wfb-page-face-front flex flex-col justify-between p-6 text-[#F7F5F0]"
                style={{
                  backgroundColor: '#B7341F',
                  backgroundImage: "url('/flipbook/flip_book_edge_shading.webp')",
                  backgroundSize: 'cover',
                  borderRadius: '3px 6px 6px 3px',
                  pointerEvents: step >= 1 ? 'none' : 'auto',
                }}
              >
                <div className="flex items-center justify-between text-[9px] font-semibold uppercase tracking-[0.22em] text-[#F7F5F0]/80">
                  <span>Personal Folio</span>
                  <span>2026</span>
                </div>

                <div className="border-y border-[#F7F5F0]/30 py-5">
                  <p className="text-[9px] font-medium uppercase tracking-[0.24em] text-[#F7F5F0]/75">
                    Portfolio Edition
                  </p>
                  <h2
                    className="mt-2 text-[26px] font-semibold leading-[1.12] text-[#F7F5F0]"
                    style={{ fontFamily: 'var(--font-heading)' }}
                  >
                    {fullName}
                  </h2>
                  <p className="mt-2 text-[11px] leading-relaxed text-[#F7F5F0]/90">
                    {headline}
                  </p>
                  {location ? (
                    <p className="mt-1.5 text-[10px] text-[#F7F5F0]/75">{location}</p>
                  ) : null}
                </div>

                <div className="flex items-center justify-end text-[9px] uppercase tracking-[0.18em] text-[#F7F5F0]/75">
                  <span>10 Pages</span>
                </div>
              </div>

              {/* Inside of front hardcover (visible when open to left) */}
              <div
                className="wfb-page-face-back flex flex-col justify-between p-6 text-[#F7F5F0]"
                style={{
                  backgroundColor: '#9E2B19',
                  backgroundImage: "url('/flipbook/flip_book_edge_shading.webp')",
                  backgroundSize: 'cover',
                  borderRadius: '6px 3px 3px 6px',
                  pointerEvents: step >= 1 ? 'auto' : 'none',
                }}
              >
                <p className="text-[9px] font-semibold uppercase tracking-[0.2em] text-[#F7F5F0]/65">
                  WRESUME
                </p>
                <div className="border-l-2 border-[#F7F5F0]/35 pl-3">
                  <p
                    className="text-xs italic leading-relaxed text-[#F7F5F0]/85"
                    style={{ fontFamily: 'var(--font-heading)' }}
                  >
                    {fullName} — {headline}
                  </p>
                </div>
                <span className="h-3" />
              </div>
            </div>

            {/* PAGE 1: Front = About & Intro · Back = Direct Contact & Links */}
            <div className={`wfb-page wfb-p1 ${step >= 2 ? 'is-flipped' : ''}`}>
              <SheetFace
                pageNumber="01"
                sectionTag="Introduction"
                side="front"
                flipped={step >= 2}
                onClick={() => setStep(2)}
              >
                <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-[#B7341F]">
                  Profile Summary
                </p>
                <h3
                  className="mt-1 text-[17px] font-semibold leading-tight text-[#1C1C1E]"
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  {fullName}
                </h3>
                <p className="mt-0.5 text-[10.5px] font-medium text-[#5F5E5A]">{headline}</p>
                <p className="mt-3 text-[11px] leading-[1.58] text-[#1C1C1E]">{summaryText}</p>
                <div className="mt-4 grid grid-cols-2 gap-1.5">
                  <div className="rounded-lg border border-[#E4E0D7] bg-[#F7F5F0] px-2.5 py-2">
                    <p className="text-[8px] font-semibold uppercase tracking-wider text-[#5F5E5A]">
                      Experience
                    </p>
                    <p
                      className="text-base font-semibold text-[#1C1C1E]"
                      style={{ fontFamily: 'var(--font-heading)' }}
                    >
                      {vault.experience.length}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#E4E0D7] bg-[#F7F5F0] px-2.5 py-2">
                    <p className="text-[8px] font-semibold uppercase tracking-wider text-[#5F5E5A]">
                      Projects
                    </p>
                    <p
                      className="text-base font-semibold text-[#1C1C1E]"
                      style={{ fontFamily: 'var(--font-heading)' }}
                    >
                      {vault.projects.length}
                    </p>
                  </div>
                </div>
              </SheetFace>

              <SheetFace
                pageNumber="02"
                sectionTag="Contact & Links"
                side="back"
                flipped={step >= 2}
                onClick={() => setStep(1)}
              >
                <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-[#B7341F]">
                  Reach Out
                </p>
                <div className="mt-2.5 space-y-2">
                  {basics?.email ? (
                    <div className="rounded-lg border border-[#E4E0D7] bg-[#F7F5F0] px-2.5 py-1.5">
                      <p className="text-[8px] uppercase tracking-wider text-[#5F5E5A]">Email</p>
                      <p className="truncate text-[10.5px] font-medium text-[#1C1C1E]">
                        {basics.email}
                      </p>
                    </div>
                  ) : null}
                  {basics?.phone ? (
                    <div className="rounded-lg border border-[#E4E0D7] bg-[#F7F5F0] px-2.5 py-1.5">
                      <p className="text-[8px] uppercase tracking-wider text-[#5F5E5A]">Phone</p>
                      <p className="text-[10.5px] font-medium text-[#1C1C1E]">{basics.phone}</p>
                    </div>
                  ) : null}
                  {location ? (
                    <div className="rounded-lg border border-[#E4E0D7] bg-[#F7F5F0] px-2.5 py-1.5">
                      <p className="text-[8px] uppercase tracking-wider text-[#5F5E5A]">Location</p>
                      <p className="text-[10.5px] font-medium text-[#1C1C1E]">{location}</p>
                    </div>
                  ) : null}
                  {links.map((item) => (
                    <div
                      key={item.label}
                      className="rounded-lg border border-[#E4E0D7] bg-white px-2.5 py-1.5"
                    >
                      <p className="text-[8px] uppercase tracking-wider text-[#5F5E5A]">
                        {item.label}
                      </p>
                      <p className="truncate text-[10px] font-medium text-[#264A73]">{item.url}</p>
                    </div>
                  ))}
                  {!basics?.email && links.length === 0 ? (
                    <p className="text-[10.5px] text-[#5F5E5A]">
                      Add email or links in Personal info to display them here.
                    </p>
                  ) : null}
                </div>
              </SheetFace>
            </div>

            {/* PAGE 2: Front = Experience · Back = Education */}
            <div className={`wfb-page wfb-p2 ${step >= 3 ? 'is-flipped' : ''}`}>
              <SheetFace
                pageNumber="03"
                sectionTag="Experience"
                side="front"
                flipped={step >= 3}
                onClick={() => setStep(3)}
              >
                {!config.show_experience ? (
                  <p className="text-[10.5px] italic text-[#5F5E5A]">
                    Experience section is hidden in your public settings.
                  </p>
                ) : experiences.length === 0 ? (
                  <p className="text-[10.5px] text-[#5F5E5A]">
                    No experience entries yet in Personal info.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {experiences.map((exp) => (
                      <div key={exp.id} className="border-l-2 border-[#B7341F] pl-2.5">
                        <p className="text-[11px] font-semibold leading-tight text-[#1C1C1E]">
                          {exp.role}
                        </p>
                        <p className="text-[9.5px] text-[#5F5E5A]">
                          {exp.company}
                          {exp.startDate
                            ? ` · ${exp.startDate}${exp.isCurrent ? '–Present' : exp.endDate ? `–${exp.endDate}` : ''}`
                            : ''}
                        </p>
                        {exp.bullets?.[0] ? (
                          <p className="mt-0.5 line-clamp-2 text-[9.5px] leading-snug text-[#1C1C1E]/85">
                            {exp.bullets[0]}
                          </p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </SheetFace>

              <SheetFace
                pageNumber="04"
                sectionTag="Education"
                side="back"
                flipped={step >= 3}
                onClick={() => setStep(2)}
              >
                {!config.show_education ? (
                  <p className="text-[10.5px] italic text-[#5F5E5A]">
                    Education section is hidden in your public settings.
                  </p>
                ) : educations.length === 0 ? (
                  <p className="text-[10.5px] text-[#5F5E5A]">
                    No education entries yet in Personal info.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {educations.map((edu) => (
                      <div
                        key={edu.id}
                        className="rounded-lg border border-[#E4E0D7] bg-[#F7F5F0] p-2.5"
                      >
                        <p className="text-[11px] font-semibold leading-tight text-[#1C1C1E]">
                          {edu.institution}
                        </p>
                        <p className="mt-0.5 text-[10px] text-[#5F5E5A]">
                          {edu.degree}
                          {edu.field ? ` in ${edu.field}` : ''}
                        </p>
                        <div className="mt-1 flex items-center justify-between text-[9px] text-[#5F5E5A]">
                          <span>
                            {edu.startYear || ''}
                            {edu.endYear ? `–${edu.endYear}` : ''}
                          </span>
                          {edu.grade ? (
                            <span className="font-semibold text-[#3D6B45]">{edu.grade}</span>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </SheetFace>
            </div>

            {/* PAGE 3: Front = Featured Projects · Back = More Builds & Stack */}
            <div className={`wfb-page wfb-p3 ${step >= 4 ? 'is-flipped' : ''}`}>
              <SheetFace
                pageNumber="05"
                sectionTag="Featured Projects"
                side="front"
                flipped={step >= 4}
                onClick={() => setStep(4)}
              >
                {!config.show_projects ? (
                  <p className="text-[10.5px] italic text-[#5F5E5A]">
                    Projects section is hidden in your public settings.
                  </p>
                ) : featuredProjects.length === 0 ? (
                  <p className="text-[10.5px] text-[#5F5E5A]">
                    No projects yet in Personal info.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {featuredProjects.map((proj) => (
                      <div
                        key={proj.id}
                        className="rounded-lg border border-[#E4E0D7] bg-[#F7F5F0] px-2.5 py-2"
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <p className="text-[11px] font-semibold leading-tight text-[#1C1C1E]">
                            {proj.title}
                          </p>
                          {proj.link ? (
                            <span className="shrink-0 text-[8.5px] font-semibold text-[#264A73]">
                              Live
                            </span>
                          ) : null}
                        </div>
                        {proj.bullets?.[0] ? (
                          <p className="mt-0.5 line-clamp-2 text-[9.5px] leading-snug text-[#5F5E5A]">
                            {proj.bullets[0]}
                          </p>
                        ) : null}
                        {proj.stack ? (
                          <p className="mt-1 truncate text-[8.5px] font-medium text-[#B7341F]">
                            {proj.stack}
                          </p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </SheetFace>

              <SheetFace
                pageNumber="06"
                sectionTag="Additional Projects"
                side="back"
                flipped={step >= 4}
                onClick={() => setStep(3)}
              >
                {!config.show_projects ? (
                  <p className="text-[10.5px] italic text-[#5F5E5A]">
                    Projects section is hidden.
                  </p>
                ) : extraProjects.length > 0 ? (
                  <div className="space-y-2">
                    {extraProjects.map((proj) => (
                      <div
                        key={proj.id}
                        className="rounded-lg border border-[#E4E0D7] bg-white px-2.5 py-2"
                      >
                        <p className="text-[11px] font-semibold text-[#1C1C1E]">{proj.title}</p>
                        {proj.bullets?.[0] ? (
                          <p className="mt-0.5 line-clamp-2 text-[9.5px] text-[#5F5E5A]">
                            {proj.bullets[0]}
                          </p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-[#E4E0D7] bg-[#F7F5F0]/60 p-3">
                    <p className="text-[10.5px] font-medium text-[#1C1C1E]">
                      All {vault.projects.length} project(s) showcased.
                    </p>
                    <p className="mt-1 text-[9.5px] text-[#5F5E5A]">
                      Sync GitHub in Projects or add more builds in Personal info to expand this spread.
                    </p>
                  </div>
                )}
              </SheetFace>
            </div>

            {/* PAGE 4: Front = Skills · Back = Achievements */}
            <div className={`wfb-page wfb-p4 ${step >= 5 ? 'is-flipped' : ''}`}>
              <SheetFace
                pageNumber="07"
                sectionTag="Skills Matrix"
                side="front"
                flipped={step >= 5}
                onClick={() => setStep(5)}
              >
                {skills.length === 0 ? (
                  <p className="text-[10.5px] text-[#5F5E5A]">
                    No skills yet in Personal info.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {skills.map((skill, idx) => (
                      <span
                        key={`${skill}-${idx}`}
                        className="rounded-full border border-[#E4E0D7] bg-[#F7F5F0] px-2.5 py-1 text-[9.5px] font-medium text-[#1C1C1E]"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                )}
              </SheetFace>

              <SheetFace
                pageNumber="08"
                sectionTag="Achievements"
                side="back"
                flipped={step >= 5}
                onClick={() => setStep(4)}
              >
                {achievements.length === 0 ? (
                  <p className="text-[10.5px] text-[#5F5E5A]">
                    No achievements added yet in Personal info.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {achievements.map((ach) => (
                      <div key={ach.id} className="border-l-2 border-[#3D6B45] pl-2.5">
                        <p className="text-[10.5px] font-semibold leading-tight text-[#1C1C1E]">
                          {ach.title}
                        </p>
                        {ach.issuer || ach.date ? (
                          <p className="text-[9px] text-[#5F5E5A]">
                            {[ach.issuer, ach.date].filter(Boolean).join(' · ')}
                          </p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </SheetFace>
            </div>

            {/* PAGE 5: Front = Snapshot · Back = Colophon & Public Link */}
            <div className={`wfb-page wfb-p5 ${step >= 6 ? 'is-flipped' : ''}`}>
              <SheetFace
                pageNumber="09"
                sectionTag="Portfolio Snapshot"
                side="front"
                flipped={step >= 6}
                onClick={() => setStep(6)}
              >
                {!config.show_proof ? (
                  <p className="text-[10.5px] italic text-[#5F5E5A]">
                    Snapshot card is hidden in your public settings.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    <div className="rounded-xl border border-[#E4E0D7] bg-[#F7F5F0] p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#1C1C1E]">
                        Profile Overview
                      </p>
                      <p className="mt-1 text-[10.5px] leading-relaxed text-[#5F5E5A]">
                        {sourcesCount > 0
                          ? `Built from ${sourcesCount} connected account(s) and your Personal info entries.`
                          : 'Built directly from your Personal info entries.'}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-lg border border-[#E4E0D7] bg-white p-2.5">
                        <p className="text-[8.5px] uppercase tracking-wider text-[#5F5E5A]">Skills</p>
                        <p className="text-base font-semibold text-[#1C1C1E]" style={{ fontFamily: 'var(--font-heading)' }}>
                          {skills.length}
                        </p>
                      </div>
                      <div className="rounded-lg border border-[#E4E0D7] bg-white p-2.5">
                        <p className="text-[8.5px] uppercase tracking-wider text-[#5F5E5A]">Achievements</p>
                        <p className="text-base font-semibold text-[#1C1C1E]" style={{ fontFamily: 'var(--font-heading)' }}>
                          {achievements.length}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </SheetFace>

              <SheetFace
                pageNumber="10"
                sectionTag="Colophon"
                side="back"
                flipped={step >= 6}
                onClick={() => setStep(5)}
              >
                <div className="flex h-full flex-col justify-between">
                  <div>
                    <p
                      className="text-lg font-semibold text-[#1C1C1E]"
                      style={{ fontFamily: 'var(--font-heading)' }}
                    >
                      Thank you for reading.
                    </p>
                    <p className="mt-2 text-[10.5px] leading-relaxed text-[#5F5E5A]">
                      {fullName} · {headline}
                    </p>
                  </div>

                  <div className="rounded-lg border border-[#E4E0D7] bg-[#F7F5F0] p-2.5">
                    <p className="text-[8.5px] font-semibold uppercase tracking-wider text-[#5F5E5A]">
                      Share URL
                    </p>
                    <p className="mt-0.5 truncate text-[10px] font-medium text-[#264A73]">
                      {publicUrl || 'Save a custom slug to share'}
                    </p>
                  </div>
                </div>
              </SheetFace>
            </div>

            {/* BACK HARDCOVER (crimson outer frame behind pages) */}
            <div
              className="wfb-cover-back flex flex-col items-center justify-between p-6 text-[#F7F5F0]"
              aria-hidden="true"
            >
              <div className="h-3 w-full" />
              <div className="text-center opacity-80">
                <p
                  className="text-xs font-semibold uppercase tracking-[0.26em]"
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  WRESUME
                </p>
                <p className="mt-1 text-[9px] tracking-[0.18em] text-[#F7F5F0]/75">
                  FINIS
                </p>
              </div>
              <p className="text-[9px] text-[#F7F5F0]/70">{fullName}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Chapter navigation dots (no Prev/Next buttons) */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
        {CHAPTERS.map((label, idx) => (
          <button
            key={label}
            type="button"
            onClick={() => setStep(idx)}
            className={`min-h-[32px] rounded-full px-2.5 text-[11px] font-medium transition ${
              step === idx
                ? 'bg-[#B7341F] text-white'
                : darkStage
                  ? 'border border-[#3A3A3C] bg-[#242426] text-[#CFCBC2] hover:bg-[#2F2F32]'
                  : 'border border-[#E4E0D7] bg-white text-[#5F5E5A] hover:bg-[#EFECE4]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
