import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { getCoverStyle } from '@/lib/resume/coverStyles';
import {
  DEFAULT_RESUME_STYLE,
  getResumeStyle,
} from '@/lib/resume/styles';
import type { VaultData } from '@/types/vault';

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN_X = 38;
const MARGIN_TOP = 38;
const MARGIN_BOTTOM = 36;
const CONTENT_WIDTH = A4_WIDTH - MARGIN_X * 2;

const INK = rgb(28 / 255, 28 / 255, 30 / 255);
const MUTED = rgb(95 / 255, 94 / 255, 90 / 255);

function hexToRgb(hex: string) {
  const m = hex.replace('#', '').match(/^([0-9a-f]{6})$/i);
  if (!m) return INK;
  const n = parseInt(m[1], 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

/**
 * Normalizes strings to WinAnsi-safe text so pdf-lib StandardFonts never throw.
 */
function toWinAnsi(input: string): string {
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u203A/g, '>')
    .replace(/\u25AA/g, '*')
    .replace(/\u2713/g, 'ok')
    .replace(/\u00b7/g, '|')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function wrapText(
  text: string,
  font: PDFFont,
  size: number,
  maxWidth: number,
): string[] {
  const clean = toWinAnsi(text);
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

async function resolveFonts(
  doc: PDFDocument,
  family: 'serif' | 'sans' | 'mono',
): Promise<{ regular: PDFFont; bold: PDFFont }> {
  if (family === 'sans') {
    return {
      regular: await doc.embedFont(StandardFonts.Helvetica),
      bold: await doc.embedFont(StandardFonts.HelveticaBold),
    };
  }
  if (family === 'mono') {
    return {
      regular: await doc.embedFont(StandardFonts.Courier),
      bold: await doc.embedFont(StandardFonts.CourierBold),
    };
  }
  return {
    regular: await doc.embedFont(StandardFonts.TimesRoman),
    bold: await doc.embedFont(StandardFonts.TimesRomanBold),
  };
}

/**
 * Generates an in-memory multi-page-aware A4 Resume PDF honoring any of the 50 preset styles.
 */
export async function generateA4ResumePdf(
  vault: VaultData,
  styleId: string = DEFAULT_RESUME_STYLE,
): Promise<Uint8Array> {
  const style = getResumeStyle(styleId);
  const doc = await PDFDocument.create();
  let page: PDFPage = doc.addPage([A4_WIDTH, A4_HEIGHT]);
  const { regular: fontRegular, bold: fontBold } = await resolveFonts(
    doc,
    style.fontFamily,
  );

  const accentColor = hexToRgb(style.accentHex);
  const ruleColor = hexToRgb(style.ruleHex);
  const isCompact = style.density === 'compact';
  const isAiry = style.density === 'airy';
  const baseSize = isCompact ? 9.1 : isAiry ? 9.9 : 9.5;
  const lineScale = isCompact ? 1.28 : isAiry ? 1.42 : 1.35;
  const itemGap = isCompact ? 2.2 : isAiry ? 4.5 : 3.2;

  let y = A4_HEIGHT - MARGIN_TOP;

  const ensureRoom = (needed: number) => {
    if (y - needed < MARGIN_BOTTOM) {
      page = doc.addPage([A4_WIDTH, A4_HEIGHT]);
      y = A4_HEIGHT - MARGIN_TOP;
    }
  };

  const drawWrapped = (
    text: string,
    opts: {
      font?: PDFFont;
      size?: number;
      color?: ReturnType<typeof rgb>;
      indent?: number;
      lineHeight?: number;
      align?: 'left' | 'center';
    } = {},
  ) => {
    const font = opts.font ?? fontRegular;
    const size = opts.size ?? baseSize;
    const color = opts.color ?? INK;
    const indent = opts.indent ?? 0;
    const lineHeight = opts.lineHeight ?? size * lineScale;
    const lines = wrapText(text, font, size, CONTENT_WIDTH - indent);
    for (const line of lines) {
      ensureRoom(lineHeight);
      const w = font.widthOfTextAtSize(line, size);
      const x =
        opts.align === 'center'
          ? Math.max(MARGIN_X, (A4_WIDTH - w) / 2)
          : MARGIN_X + indent;
      page.drawText(line, {
        x,
        y: y - size,
        size,
        font,
        color,
      });
      y -= lineHeight;
    }
  };

  const drawSectionHeader = (title: string) => {
    ensureRoom(24);
    y -= isCompact ? 5 : 7;
    const headingText = toWinAnsi(title.toUpperCase());
    if (style.sectionStyle === 'bar') {
      page.drawRectangle({
        x: MARGIN_X,
        y: y - 13,
        width: CONTENT_WIDTH,
        height: 14,
        color: rgb(247 / 255, 245 / 255, 240 / 255),
      });
      page.drawText(headingText, {
        x: MARGIN_X + 4,
        y: y - 10,
        size: 9.2,
        font: fontBold,
        color: accentColor,
      });
      y -= 16;
      return;
    }

    if (style.sectionStyle === 'left-accent') {
      page.drawLine({
        start: { x: MARGIN_X, y: y - 1 },
        end: { x: MARGIN_X, y: y - 11 },
        thickness: 2.2,
        color: accentColor,
      });
      page.drawText(headingText, {
        x: MARGIN_X + 6,
        y: y - 9.5,
        size: 9.5,
        font: fontBold,
        color: accentColor,
      });
      y -= 14;
      return;
    }

    page.drawText(headingText, {
      x: MARGIN_X,
      y: y - 9.5,
      size: 9.5,
      font: fontBold,
      color: accentColor,
    });
    y -= 12.5;
    if (style.sectionStyle === 'underline') {
      page.drawLine({
        start: { x: MARGIN_X, y },
        end: { x: A4_WIDTH - MARGIN_X, y },
        thickness: 0.75,
        color: ruleColor,
      });
    }
    y -= 5;
  };

  const { basics, education, experience, projects, skills, achievements } =
    vault;

  // Header
  const headerTopY = y;
  drawWrapped(basics.fullName.trim() || 'Candidate Resume', {
    font: fontBold,
    size: isCompact ? 17 : 19,
    color: INK,
    lineHeight: isCompact ? 21 : 23,
    align: style.headerAlign,
  });

  if (basics.headline.trim()) {
    drawWrapped(basics.headline, {
      font: fontRegular,
      size: 10.2,
      color: accentColor,
      lineHeight: 13.5,
      align: style.headerAlign,
    });
  }

  const contactParts = [
    basics.city.trim(),
    basics.email.trim(),
    basics.phone.trim(),
    ...basics.links
      .map((l) => (l.label && l.url ? `${l.label}: ${l.url}` : l.url || l.label))
      .filter(Boolean),
  ].filter(Boolean);

  if (contactParts.length > 0) {
    drawWrapped(contactParts.join('  |  '), {
      font: fontRegular,
      size: 8.6,
      color: MUTED,
      lineHeight: 11.8,
      align: style.headerAlign,
    });
  }

  if (style.headerBorder === 'left-bar') {
    page.drawLine({
      start: { x: MARGIN_X - 8, y: headerTopY },
      end: { x: MARGIN_X - 8, y: y + 2 },
      thickness: 2.5,
      color: accentColor,
    });
  } else if (style.headerBorder === 'bottom' || style.headerBorder === 'double') {
    y -= 2;
    page.drawLine({
      start: { x: MARGIN_X, y },
      end: { x: A4_WIDTH - MARGIN_X, y },
      thickness: style.headerBorder === 'double' ? 1.4 : 0.85,
      color: ruleColor,
    });
    if (style.headerBorder === 'double') {
      y -= 2.5;
      page.drawLine({
        start: { x: MARGIN_X, y },
        end: { x: A4_WIDTH - MARGIN_X, y },
        thickness: 0.5,
        color: ruleColor,
      });
    }
  }

  y -= 4;

  // Education
  if (education.length > 0) {
    drawSectionHeader('Education');
    for (const edu of education) {
      ensureRoom(22);
      const dates = [edu.startYear, edu.endYear].filter(Boolean).join(' - ');
      const header = dates ? `${edu.institution} (${dates})` : edu.institution;
      drawWrapped(header, { font: fontBold, size: baseSize + 0.3 });
      const line = [edu.degree, edu.field, edu.grade].filter(Boolean).join(' | ');
      if (line) drawWrapped(line, { size: baseSize - 0.1 });
      if (edu.notes) {
        drawWrapped(`Coursework: ${edu.notes}`, {
          size: baseSize - 0.5,
          color: MUTED,
        });
      }
      y -= itemGap;
    }
  }

  // Experience
  if (experience.length > 0) {
    drawSectionHeader('Experience');
    for (const exp of experience) {
      ensureRoom(22);
      const dates = [
        exp.startDate,
        exp.isCurrent ? 'Present' : exp.endDate,
      ]
        .filter(Boolean)
        .join(' - ');
      const titleLine = [
        [exp.role, exp.company].filter(Boolean).join(' - '),
        exp.location,
        dates,
      ]
        .filter(Boolean)
        .join(' | ');
      drawWrapped(titleLine, { font: fontBold, size: baseSize + 0.3 });
      for (const b of exp.bullets.filter(Boolean)) {
        drawWrapped(`${style.bulletChar} ${b}`, {
          size: baseSize - 0.2,
          indent: 8,
        });
      }
      y -= itemGap;
    }
  }

  // Projects
  if (projects.length > 0) {
    drawSectionHeader('Projects');
    for (const proj of projects) {
      ensureRoom(20);
      const header = [proj.title, proj.stack, proj.period, proj.link]
        .filter(Boolean)
        .join(' | ');
      drawWrapped(header, { font: fontBold, size: baseSize + 0.3 });
      for (const b of proj.bullets.filter(Boolean)) {
        drawWrapped(`${style.bulletChar} ${b}`, {
          size: baseSize - 0.2,
          indent: 8,
        });
      }
      y -= itemGap;
    }
  }

  // Skills
  if (skills.length > 0) {
    drawSectionHeader('Skills');
    for (const group of skills) {
      drawWrapped(`${group.category}: ${group.items.join(', ')}`, {
        size: baseSize - 0.1,
      });
    }
  }

  // Achievements
  if (achievements.length > 0) {
    drawSectionHeader('Achievements');
    for (const ach of achievements) {
      const meta = [ach.issuer, ach.date].filter(Boolean).join(', ');
      const text = `${style.bulletChar} ${ach.title}${meta ? ` (${meta})` : ''}${ach.description ? ` - ${ach.description}` : ''}`;
      drawWrapped(text, { size: baseSize - 0.2, indent: 6 });
    }
  }

  return doc.save();
}

/**
 * Generates an in-memory A4 Cover Letter PDF matching any of the 20 preset cover styles.
 */
export async function generateA4CoverLetterPdf(
  vault: VaultData,
  coverLetter: string,
  targetRole?: string,
  coverStyleId?: string,
): Promise<Uint8Array> {
  const style = getCoverStyle(coverStyleId);
  const doc = await PDFDocument.create();
  let page = doc.addPage([A4_WIDTH, A4_HEIGHT]);
  const { regular: fontRegular, bold: fontBold } = await resolveFonts(
    doc,
    style.fontFamily,
  );
  const accentColor = hexToRgb(style.accentHex);

  let y = A4_HEIGHT - MARGIN_TOP;
  const ensureRoom = (needed: number) => {
    if (y - needed < MARGIN_BOTTOM) {
      page = doc.addPage([A4_WIDTH, A4_HEIGHT]);
      y = A4_HEIGHT - MARGIN_TOP;
    }
  };

  const drawWrapped = (
    text: string,
    opts: {
      font?: PDFFont;
      size?: number;
      color?: ReturnType<typeof rgb>;
      lineHeight?: number;
      align?: 'left' | 'center';
    } = {},
  ) => {
    const font = opts.font ?? fontRegular;
    const size = opts.size ?? 10.5;
    const color = opts.color ?? INK;
    const lineHeight = opts.lineHeight ?? size * 1.48;
    for (const line of wrapText(text, font, size, CONTENT_WIDTH)) {
      ensureRoom(lineHeight);
      const w = font.widthOfTextAtSize(line, size);
      const x =
        opts.align === 'center'
          ? Math.max(MARGIN_X, (A4_WIDTH - w) / 2)
          : MARGIN_X;
      page.drawText(line, { x, y: y - size, size, font, color });
      y -= lineHeight;
    }
  };

  const fullName = vault.basics.fullName.trim() || 'Applicant';
  const contact = [vault.basics.city, vault.basics.email, vault.basics.phone]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' | ');

  const headerTopY = y;
  drawWrapped(fullName, {
    font: fontBold,
    size: 18,
    lineHeight: 22,
    align: style.align,
  });
  if (vault.basics.headline.trim()) {
    drawWrapped(vault.basics.headline.trim(), {
      size: 10.5,
      color: accentColor,
      lineHeight: 15,
      align: style.align,
    });
  }
  if (contact) {
    drawWrapped(contact, {
      size: 9.2,
      color: MUTED,
      lineHeight: 14,
      align: style.align,
    });
  }

  if (style.headerBorder === 'left-bar') {
    page.drawLine({
      start: { x: MARGIN_X - 8, y: headerTopY },
      end: { x: MARGIN_X - 8, y: y + 2 },
      thickness: 2.5,
      color: accentColor,
    });
  } else if (style.headerBorder !== 'none') {
    y -= 4;
    page.drawLine({
      start: { x: MARGIN_X, y },
      end: { x: A4_WIDTH - MARGIN_X, y },
      thickness: style.headerBorder === 'double' ? 1.4 : 0.9,
      color: accentColor,
    });
  }

  y -= 20;

  const todayStr = new Date().toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  drawWrapped(todayStr, { size: 10, color: MUTED, lineHeight: 16 });
  y -= 8;

  drawWrapped('Hello Hiring Team,', { font: fontBold, size: 10.5, lineHeight: 16 });
  y -= 6;

  const cleanedCover = coverLetter
    .replace(/^\s*(dear|hello|hi)\s+[^\n,]{1,40},?\s*\n+/i, '')
    .replace(/\n+\s*(regards|sincerely|best|warm regards),?[\s\S]*$/i, '')
    .trim();

  const rawText = cleanedCover
    ? cleanedCover
    : `I am writing to express my interest in ${targetRole || vault.basics.headline || 'the open role'}. Based on my experience and projects, I would be glad to talk about how I can help.`;

  const paragraphs = rawText
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  for (const para of paragraphs) {
    drawWrapped(para, { size: 10.5, lineHeight: 15.5 });
    y -= 8;
  }

  y -= 4;
  drawWrapped('Regards,', { size: 10.5, lineHeight: 15 });
  drawWrapped(fullName, { font: fontBold, size: 10.5, lineHeight: 15 });

  return doc.save();
}
