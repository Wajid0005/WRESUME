import { deduplicateVaultData } from '@/lib/jev/deduplicate';
import { getCoverStyle } from '@/lib/resume/coverStyles';
import {
  DEFAULT_RESUME_STYLE,
  getResumeStyle,
  type ResumeStyleId,
} from '@/lib/resume/styles';
import type { VaultData } from '@/types/vault';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildDocCss(
  styleId: ResumeStyleId,
  docType: 'resume' | 'letter',
  coverStyleId?: string,
): string {
  const cfg = getResumeStyle(styleId);
  const cCfg = getCoverStyle(coverStyleId);
  const family = docType === 'letter' ? cCfg.fontFamily : cfg.fontFamily;
  const accent = docType === 'letter' ? cCfg.accentHex : cfg.accentHex;
  const font =
    family === 'serif'
      ? 'Georgia, "Times New Roman", serif'
      : family === 'mono'
        ? 'Consolas, "Courier New", monospace'
        : '-apple-system, BlinkMacSystemFont, "Segoe UI", Calibri, sans-serif';
  const compact = cfg.density === 'compact';
  return `
body { font-family: ${font}; color: #1C1C1E; font-size: ${compact ? '9.8pt' : '10.5pt'}; line-height: ${compact ? '1.34' : '1.46'}; margin: ${compact ? '20px' : '28px'}; }
h1 { font-size: ${compact ? '18pt' : '20pt'}; margin: 0 0 2px; text-align: ${docType === 'letter' ? cCfg.align : cfg.headerAlign}; }
.role { font-size: 11pt; color: ${accent}; margin: 0 0 4px; font-weight: 600; text-align: ${docType === 'letter' ? cCfg.align : cfg.headerAlign}; }
.contact { font-size: 9.5pt; color: #5F5E5A; margin: 0 0 10px; text-align: ${docType === 'letter' ? cCfg.align : cfg.headerAlign}; }
.rule { border-top: 1.5px solid ${accent}; margin: 10px 0 12px; }
h2 { font-size: 9.5pt; letter-spacing: 1.2px; text-transform: uppercase; color: ${accent}; border-bottom: 1px solid ${accent}; padding-bottom: 2px; margin: ${compact ? '10px 0 5px' : '14px 0 6px'}; }
.item { margin-bottom: ${compact ? '5px' : '7px'}; }
.title { font-weight: 700; }
.meta { font-size: 9.5pt; color: #5F5E5A; }
ul { margin: 3px 0 0 18px; padding: 0; }
li { margin-bottom: 2px; }
p { margin: 0 0 10px; }
`;
}

export function buildWordDocumentHtml(
  vault: VaultData,
  docType: 'resume' | 'letter',
  coverLetter = '',
  styleId: ResumeStyleId = DEFAULT_RESUME_STYLE,
  coverStyleId?: string,
): string {
  const { basics, education, experience, projects, skills, achievements } =
    deduplicateVaultData(vault);

  const contact = [
    basics.city.trim(),
    basics.email.trim(),
    basics.phone.trim(),
    ...basics.links
      .map((l) => (l.label && l.url ? `${l.label}: ${l.url}` : l.url || l.label))
      .filter(Boolean),
  ].filter(Boolean);

  let bodyHtml = `
    <h1>${escapeHtml(basics.fullName.trim() || 'Your Name')}</h1>
    ${basics.headline.trim() ? `<div class="role">${escapeHtml(basics.headline.trim())}</div>` : ''}
    ${contact.length > 0 ? `<div class="contact">${escapeHtml(contact.join(' · '))}</div>` : ''}
    <div class="rule"></div>
  `;

  if (docType === 'letter') {
    const today = new Date().toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const paras = coverLetter
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);

    bodyHtml += `<p>${escapeHtml(today)}</p><p>Hello Hiring Team,</p>`;
    for (const p of paras) {
      bodyHtml += `<p>${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`;
    }
    bodyHtml += `<p>Regards,<br/><strong>${escapeHtml(basics.fullName.trim() || 'Applicant')}</strong></p>`;
  } else {
    if (education.length > 0) {
      bodyHtml += `<h2>Education</h2>`;
      for (const edu of education) {
        const dates = [edu.startYear, edu.endYear].filter(Boolean).join(' – ');
        const line = [edu.degree, edu.field, edu.grade].filter(Boolean).join(' · ');
        bodyHtml += `<div class="item"><div class="title">${escapeHtml(edu.institution)} ${dates ? `<span class="meta">(${escapeHtml(dates)})</span>` : ''}</div>${line ? `<div>${escapeHtml(line)}</div>` : ''}${edu.notes ? `<div class="meta">Coursework: ${escapeHtml(edu.notes)}</div>` : ''}</div>`;
      }
    }

    if (experience.length > 0) {
      bodyHtml += `<h2>Experience</h2>`;
      for (const exp of experience) {
        const dates = [exp.startDate, exp.isCurrent ? 'Present' : exp.endDate]
          .filter(Boolean)
          .join(' – ');
        const heading = [exp.role, exp.company].filter(Boolean).join(' — ');
        bodyHtml += `<div class="item"><div class="title">${escapeHtml(heading)} ${dates ? `<span class="meta">(${escapeHtml(dates)})</span>` : ''}</div>`;
        if (exp.bullets.length > 0) {
          bodyHtml += `<ul>${exp.bullets.filter(Boolean).map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`;
        }
        bodyHtml += `</div>`;
      }
    }

    if (projects.length > 0) {
      bodyHtml += `<h2>Projects</h2>`;
      for (const proj of projects) {
        bodyHtml += `<div class="item"><div class="title">${escapeHtml(proj.title)}${proj.stack ? ` — <span class="meta">${escapeHtml(proj.stack)}</span>` : ''}</div>`;
        if (proj.bullets.length > 0) {
          bodyHtml += `<ul>${proj.bullets.filter(Boolean).map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`;
        }
        bodyHtml += `</div>`;
      }
    }

    if (skills.length > 0) {
      bodyHtml += `<h2>Skills</h2>`;
      for (const sk of skills) {
        bodyHtml += `<div class="item"><strong>${escapeHtml(sk.category)}:</strong> ${escapeHtml(sk.items.join(', '))}</div>`;
      }
    }

    if (achievements.length > 0) {
      bodyHtml += `<h2>Achievements</h2><ul>`;
      for (const ach of achievements) {
        const line = [ach.title, ach.issuer, ach.date].filter(Boolean).join(' · ');
        bodyHtml += `<li>${escapeHtml(line)}${ach.description ? ` — ${escapeHtml(ach.description)}` : ''}</li>`;
      }
      bodyHtml += `</ul>`;
    }
  }

  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>Resume</title><style>${buildDocCss(styleId, docType, coverStyleId)}</style></head><body>${bodyHtml}</body></html>`;
}

export function downloadWordFile(
  filenameBase: string,
  vault: VaultData,
  docType: 'resume' | 'letter',
  coverLetter = '',
  styleId: ResumeStyleId = DEFAULT_RESUME_STYLE,
  coverStyleId?: string,
) {
  const html = buildWordDocumentHtml(
    vault,
    docType,
    coverLetter,
    styleId,
    coverStyleId,
  );
  const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenameBase.replace(/[^a-zA-Z0-9_-]+/g, '-')}.doc`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
