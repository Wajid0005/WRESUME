'use client';

import { deduplicateVaultData } from '@/lib/jev/deduplicate';
import {
  DEFAULT_RESUME_STYLE,
  getResumeStyle,
  type ResumeStyleDefinition,
  type ResumeStyleId,
} from '@/lib/resume/styles';
import type { VaultData } from '@/types/vault';

export type EditableSectionKind =
  | 'headline'
  | 'education'
  | 'experience'
  | 'project'
  | 'skills'
  | 'achievement';

export interface EditableResumeTarget {
  key: string;
  section: EditableSectionKind;
  index: number;
  label: string;
}

const SLOP_BUZZWORD_RE =
  /\b(spearheaded|leveraged|synergized|orchestrated|passionate|results-driven|dynamic|fast-paced|delve)\b/i;

function getSectionHeadingStyle(style: ResumeStyleDefinition): {
  className: string;
  inlineStyle: React.CSSProperties;
} {
  const base =
    'text-[10.5px] print:text-[9.5pt] font-bold tracking-[0.09em] uppercase mb-2';

  if (style.sectionStyle === 'bar') {
    return {
      className: `${base} px-2 py-0.5 rounded-[3px]`,
      inlineStyle: {
        color: style.accentHex,
        backgroundColor: '#F7F5F0',
        borderBottom: `1px solid ${style.ruleHex}`,
      },
    };
  }
  if (style.sectionStyle === 'pill') {
    return {
      className: `${base} inline-block px-2.5 py-0.5 rounded-full`,
      inlineStyle: {
        color: '#FFFFFF',
        backgroundColor: style.accentHex,
      },
    };
  }
  if (style.sectionStyle === 'left-accent') {
    return {
      className: `${base} pl-2`,
      inlineStyle: {
        color: style.accentHex,
        borderLeft: `3px solid ${style.accentHex}`,
      },
    };
  }
  if (style.sectionStyle === 'caps-clean') {
    return {
      className: base,
      inlineStyle: {
        color: style.accentHex,
      },
    };
  }
  return {
    className: `${base} pb-0.5`,
    inlineStyle: {
      color: style.accentHex,
      borderBottom: `1px solid ${style.ruleHex}`,
    },
  };
}

function ResumeSectionTitle({
  title,
  styleDef,
}: {
  title: string;
  styleDef: ResumeStyleDefinition;
}) {
  const { className, inlineStyle } = getSectionHeadingStyle(styleDef);
  return (
    <h2 style={inlineStyle} className={className}>
      {title}
    </h2>
  );
}

/**
 * Parametric A4 paper resume supporting all 50 copyright-free styles, edit mode
 * red boundary, minute-detail editing, and ATS X-Ray red-flag highlights.
 */
export function ResumeSheet({
  vault,
  embedded = false,
  styleId = DEFAULT_RESUME_STYLE,
  selectedItemKey = null,
  editMode = false,
  atsXray = false,
  onSelectItem,
}: {
  vault: VaultData;
  embedded?: boolean;
  styleId?: ResumeStyleId;
  selectedItemKey?: string | null;
  editMode?: boolean;
  atsXray?: boolean;
  onSelectItem?: (target: EditableResumeTarget) => void;
}) {
  const cleanVault = deduplicateVaultData(vault);
  const { basics, education, experience, projects, skills, achievements } =
    cleanVault;
  const styleDef = getResumeStyle(styleId);

  const fontCls =
    styleDef.fontFamily === 'serif'
      ? 'font-serif'
      : styleDef.fontFamily === 'mono'
        ? 'font-mono'
        : 'font-sans';

  const densityCls =
    styleDef.density === 'compact'
      ? 'text-[11.8px] print:text-[9.2pt] leading-[1.35] print:leading-[1.28] gap-2.5 print:gap-2'
      : styleDef.density === 'airy'
        ? 'text-[12.8px] print:text-[10pt] leading-[1.54] print:leading-[1.44] gap-4 print:gap-3'
        : 'text-[12.3px] print:text-[9.6pt] leading-[1.44] print:leading-[1.36] gap-3 print:gap-2.5';

  const hasBodySections =
    education.length > 0 ||
    experience.length > 0 ||
    projects.length > 0 ||
    skills.length > 0 ||
    achievements.length > 0;

  const contactParts = [
    basics.city.trim(),
    basics.email.trim(),
    basics.phone.trim(),
    ...basics.links
      .map((link) => {
        const url = link.url.trim();
        const label = link.label.trim();
        if (label && url) return `${label}: ${url}`;
        return url || label;
      })
      .filter(Boolean),
  ].filter(Boolean);

  const interactiveClass = (key: string) => {
    if (!onSelectItem) return '';
    if (key === selectedItemKey) {
      return 'cursor-pointer rounded-[4px] bg-[#B7341F]/[0.08] ring-2 ring-[#B7341F] px-1.5 -mx-1.5 py-0.5 transition-all';
    }
    return editMode
      ? 'cursor-pointer rounded-[4px] border border-dashed border-[#B7341F]/35 hover:border-[#B7341F] hover:bg-[#B7341F]/[0.04] px-1.5 -mx-1.5 py-0.5 transition-all'
      : 'cursor-pointer rounded-[4px] hover:bg-[#1C1C1E]/[0.04] hover:ring-1 hover:ring-[#1C1C1E]/25 px-1.5 -mx-1.5 py-0.5 transition-all';
  };

  const xrayBulletClass = (text: string) => {
    if (!atsXray) return '';
    if (SLOP_BUZZWORD_RE.test(text)) {
      return 'bg-[#B7341F]/12 text-[#B7341F] px-1 rounded';
    }
    if (text.trim().length < 28) {
      return 'bg-[#8A5A12]/12 text-[#8A5A12] px-1 rounded';
    }
    return '';
  };

  const headerBorderStyle: React.CSSProperties =
    styleDef.headerBorder === 'left-bar'
      ? { borderLeft: `4px solid ${styleDef.accentHex}`, paddingLeft: '12px' }
      : styleDef.headerBorder === 'double'
        ? { borderBottom: `3px double ${styleDef.ruleHex}`, paddingBottom: '10px' }
        : styleDef.headerBorder === 'bottom'
          ? { borderBottom: `1.5px solid ${styleDef.ruleHex}`, paddingBottom: '10px' }
          : { paddingBottom: '4px' };

  const educationBlock = education.length > 0 && (
    <section>
      <ResumeSectionTitle title="Education" styleDef={styleDef} />
      <div className="flex flex-col gap-2 print:gap-1.5">
        {education.map((edu, idx) => (
          <div
            key={edu.id}
            onClick={
              onSelectItem
                ? () =>
                    onSelectItem({
                      key: `education:${idx}`,
                      section: 'education',
                      index: idx,
                      label: edu.institution || 'Education',
                    })
                : undefined
            }
            className={interactiveClass(`education:${idx}`)}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="font-semibold text-[#1C1C1E]">
                {edu.institution}
              </span>
              {edu.startYear || edu.endYear ? (
                <span className="text-[11px] print:text-[9pt] text-[#5F5E5A]">
                  {[edu.startYear, edu.endYear].filter(Boolean).join(' – ')}
                </span>
              ) : null}
            </div>
            <div className="text-[#1C1C1E]">
              {[edu.degree, edu.field, edu.grade].filter(Boolean).join(' · ')}
            </div>
            {edu.notes ? (
              <p className="text-[#5F5E5A] text-[11px] print:text-[9pt] mt-0.5">
                Coursework: {edu.notes}
              </p>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );

  const experienceBlock = experience.length > 0 && (
    <section>
      <ResumeSectionTitle title="Experience" styleDef={styleDef} />
      <div className="flex flex-col gap-2.5 print:gap-2">
        {experience.map((exp, idx) => (
          <div
            key={exp.id}
            onClick={
              onSelectItem
                ? () =>
                    onSelectItem({
                      key: `experience:${idx}`,
                      section: 'experience',
                      index: idx,
                      label: exp.role || exp.company || 'Experience',
                    })
                : undefined
            }
            className={interactiveClass(`experience:${idx}`)}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="font-semibold text-[#1C1C1E]">
                {[exp.role, exp.company].filter(Boolean).join(' — ')}
                {exp.location ? (
                  <span className="font-normal text-[#5F5E5A]">
                    {` (${exp.location})`}
                  </span>
                ) : null}
              </span>
              {exp.startDate || exp.endDate || exp.isCurrent ? (
                <span className="text-[11px] print:text-[9pt] text-[#5F5E5A]">
                  {[exp.startDate, exp.isCurrent ? 'Present' : exp.endDate]
                    .filter(Boolean)
                    .join(' – ')}
                </span>
              ) : null}
            </div>
            {exp.bullets.length > 0 ? (
              <ul className="mt-1 space-y-0.5">
                {exp.bullets.map((bullet, bIdx) => (
                  <li
                    key={bIdx}
                    className={`flex gap-1.5 items-start ${xrayBulletClass(bullet)}`}
                  >
                    <span aria-hidden="true" className="select-none shrink-0">
                      {styleDef.bulletChar}
                    </span>
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );

  const projectsBlock = projects.length > 0 && (
    <section>
      <ResumeSectionTitle title="Projects" styleDef={styleDef} />
      <div className="flex flex-col gap-2.5 print:gap-2">
        {projects.map((proj, idx) => (
          <div
            key={proj.id}
            onClick={
              onSelectItem
                ? () =>
                    onSelectItem({
                      key: `project:${idx}`,
                      section: 'project',
                      index: idx,
                      label: proj.title || 'Project',
                    })
                : undefined
            }
            className={interactiveClass(`project:${idx}`)}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="font-semibold text-[#1C1C1E]">
                {proj.title}
                {proj.stack ? (
                  <span className="font-normal text-[#5F5E5A]">
                    {` | ${proj.stack}`}
                  </span>
                ) : null}
              </span>
              {proj.period || proj.link ? (
                <span className="text-[11px] print:text-[9pt] text-[#5F5E5A]">
                  {[proj.link, proj.period].filter(Boolean).join(' · ')}
                </span>
              ) : null}
            </div>
            {proj.bullets.length > 0 ? (
              <ul className="mt-1 space-y-0.5">
                {proj.bullets.map((bullet, bIdx) => (
                  <li
                    key={bIdx}
                    className={`flex gap-1.5 items-start ${xrayBulletClass(bullet)}`}
                  >
                    <span aria-hidden="true" className="select-none shrink-0">
                      {styleDef.bulletChar}
                    </span>
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );

  const skillsBlock = skills.length > 0 && (
    <section>
      <ResumeSectionTitle title="Skills" styleDef={styleDef} />
      <div className="flex flex-col gap-1 print:gap-0.5">
        {skills.map((group, idx) => (
          <div
            key={group.id}
            onClick={
              onSelectItem
                ? () =>
                    onSelectItem({
                      key: `skills:${idx}`,
                      section: 'skills',
                      index: idx,
                      label: group.category || 'Skills',
                    })
                : undefined
            }
            className={interactiveClass(`skills:${idx}`)}
          >
            <span className="font-semibold">{group.category}: </span>
            <span>{group.items.join(', ')}</span>
          </div>
        ))}
      </div>
    </section>
  );

  const achievementsBlock = achievements.length > 0 && (
    <section>
      <ResumeSectionTitle title="Achievements" styleDef={styleDef} />
      <ul className="space-y-0.5">
        {achievements.map((ach, idx) => (
          <li
            key={ach.id}
            onClick={
              onSelectItem
                ? () =>
                    onSelectItem({
                      key: `achievement:${idx}`,
                      section: 'achievement',
                      index: idx,
                      label: ach.title || 'Achievement',
                    })
                : undefined
            }
            className={`flex gap-1.5 items-start ${interactiveClass(`achievement:${idx}`)}`}
          >
            <span aria-hidden="true" className="select-none shrink-0">
              {styleDef.bulletChar}
            </span>
            <span>
              <span className="font-semibold">{ach.title}</span>
              {ach.issuer || ach.date ? (
                <span className="text-[#5F5E5A]">
                  {` (${[ach.issuer, ach.date].filter(Boolean).join(', ')})`}
                </span>
              ) : null}
              {ach.description ? ` — ${ach.description}` : ''}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <article
      aria-label="A4 Resume Preview"
      className={`${
        embedded
          ? 'print-sheet mx-auto w-full min-h-[842px] bg-[#FFFFFF] text-[#1C1C1E] px-8 py-8 print:p-0'
          : 'print-sheet mx-auto w-full max-w-[794px] bg-[#FFFFFF] text-[#1C1C1E] rounded-[6px] shadow-[0_8px_24px_rgba(28,28,30,0.08)] border border-[#E4E0D7]/60 px-6 py-7 sm:px-10 sm:py-9 print:p-0'
      } ${fontCls} ${densityCls} ${
        editMode ? 'border-2 border-[#B7341F] ring-4 ring-[#B7341F]/15' : ''
      }`}
    >
      {/* Header (Name, Headline, Contacts, Links) */}
      <header
        onClick={
          onSelectItem
            ? () =>
                onSelectItem({
                  key: 'headline:0',
                  section: 'headline',
                  index: 0,
                  label: 'Header & Contacts',
                })
            : undefined
        }
        style={headerBorderStyle}
        className={`mb-4 print:mb-3 ${
          styleDef.headerAlign === 'center' ? 'text-center' : 'text-left'
        } ${interactiveClass('headline:0')}`}
      >
        <h1 className="text-[24px] print:text-[18pt] font-bold tracking-[-0.01em] text-[#1C1C1E] leading-tight">
          {basics.fullName.trim() || 'Your Name'}
        </h1>
        {basics.headline.trim() ? (
          <p
            style={{ color: styleDef.accentHex }}
            className="text-[13px] print:text-[10pt] font-medium mt-0.5"
          >
            {basics.headline}
          </p>
        ) : onSelectItem ? (
          <p className="text-[11px] italic text-[#8C8B86] mt-0.5">
            Tap header to add headline, phone, city & links
          </p>
        ) : null}
        {contactParts.length > 0 ? (
          <p className="text-[11px] print:text-[8.8pt] text-[#5F5E5A] mt-1 break-words">
            {contactParts.join('  ·  ')}
          </p>
        ) : null}
      </header>

      {!hasBodySections ? (
        <div className="mt-4 rounded-[8px] border border-dashed border-[#D8D4CA] bg-[#F7F5F0]/50 p-5 text-[12px] text-[#5F5E5A] leading-relaxed">
          Only your header/contact info is saved right now. Upload your resume PDF below (or tap Pencil Edit to add entries).
        </div>
      ) : styleDef.layout === 'sidebar-left' ? (
        <div className="grid grid-cols-1 sm:grid-cols-[0.36fr_0.64fr] gap-5 print:grid-cols-[0.36fr_0.64fr]">
          <div className={`flex flex-col ${densityCls} pr-2 border-r border-[#E4E0D7]/70`}>
            {educationBlock}
            {skillsBlock}
            {achievementsBlock}
          </div>
          <div className={`flex flex-col ${densityCls}`}>
            {experienceBlock}
            {projectsBlock}
          </div>
        </div>
      ) : (
        <div className={`flex flex-col ${densityCls}`}>
          {educationBlock}
          {experienceBlock}
          {projectsBlock}
          {skillsBlock}
          {achievementsBlock}
        </div>
      )}
    </article>
  );
}
