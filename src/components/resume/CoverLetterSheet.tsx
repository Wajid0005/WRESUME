'use client';

import {
  DEFAULT_COVER_STYLE,
  getCoverStyle,
} from '@/lib/resume/coverStyles';
import type { VaultData } from '@/types/vault';

export function CoverLetterSheet({
  vault,
  coverLetter,
  styleId = DEFAULT_COVER_STYLE,
}: {
  vault: VaultData;
  coverLetter: string;
  styleId?: string;
}) {
  const { basics } = vault;
  const style = getCoverStyle(styleId);
  const contactParts = [
    basics.city.trim(),
    basics.email.trim(),
    basics.phone.trim(),
  ].filter(Boolean);

  const normalizedBody = coverLetter
    .replace(/^\s*(dear|hello|hi)\s+[^\n,]{1,40},?\s*\n+/i, '')
    .replace(/\n+\s*(regards|sincerely|best|warm regards),?[\s\S]*$/i, '')
    .trim();

  const paragraphs = normalizedBody
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const today = new Date().toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const fontCls =
    style.fontFamily === 'serif'
      ? 'font-serif'
      : style.fontFamily === 'mono'
        ? 'font-mono text-[12px]'
        : 'font-sans';

  const headerBorderStyle =
    style.headerBorder === 'left-bar'
      ? { borderLeft: `4px solid ${style.accentHex}`, paddingLeft: '14px' }
      : style.headerBorder === 'double'
        ? { borderBottom: `3px double ${style.accentHex}`, paddingBottom: '12px' }
        : style.headerBorder === 'bottom'
          ? { borderBottom: `1.5px solid ${style.accentHex}`, paddingBottom: '12px' }
          : { paddingBottom: '6px' };

  return (
    <article
      aria-label="A4 Cover Letter Preview"
      className={`print-sheet mx-auto w-full max-w-[794px] bg-[#FFFFFF] text-[#1C1C1E] rounded-[6px] shadow-[0_8px_24px_rgba(28,28,30,0.08)] border border-[#E4E0D7]/60 px-6 py-7 sm:px-10 sm:py-9 print:p-0 text-[13px] print:text-[10.5pt] leading-[1.62] print:leading-[1.55] ${fontCls}`}
    >
      <header
        style={headerBorderStyle}
        className={`mb-5 ${style.align === 'center' ? 'text-center' : 'text-left'}`}
      >
        <h1 className="text-[24px] print:text-[18pt] font-bold tracking-[-0.01em] text-[#1C1C1E] leading-tight">
          {basics.fullName.trim() || 'Your Name'}
        </h1>
        {basics.headline.trim() ? (
          <p
            style={{ color: style.accentHex }}
            className="text-[13px] print:text-[10.2pt] font-medium mt-0.5"
          >
            {basics.headline}
          </p>
        ) : null}
        {contactParts.length > 0 ? (
          <p className="text-[11.5px] print:text-[9pt] text-[#5F5E5A] mt-1">
            {contactParts.join('  ·  ')}
          </p>
        ) : null}
      </header>

      <div className="flex flex-col gap-4 text-[#1C1C1E]">
        <p className="text-[#5F5E5A]">{today}</p>
        <p>Hello Hiring Team,</p>
        {paragraphs.map((para, idx) => (
          <p key={idx} className="whitespace-pre-line">
            {para}
          </p>
        ))}
        <p className="pt-2">
          Regards,
          <br />
          <span className="font-semibold">
            {basics.fullName.trim() || 'Applicant'}
          </span>
        </p>
      </div>
    </article>
  );
}
