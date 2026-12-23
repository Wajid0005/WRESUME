import { NextResponse } from 'next/server';
import { getExtensionUser } from '@/lib/supabase/server';
import { runFitAgent, runTailorAgent } from '@/lib/ai/agents';
import { readFacts } from '@/lib/ai/tools';
import { mapDatabaseToVault } from '@/lib/facts/mapper';
import type { VaultData } from '@/types/vault';

function summarizeVaultBrief(label: string, vault: VaultData | null | undefined): string {
  if (!vault) return '';
  const projs = vault.projects
    .slice(0, 5)
    .map((p) => `${p.title} (${p.stack}): ${p.bullets.slice(0, 2).join(' ')}`)
    .join(' | ');
  const exps = vault.experience
    .slice(0, 4)
    .map((e) => `${e.role} @ ${e.company}: ${e.bullets.slice(0, 2).join(' ')}`)
    .join(' | ');
  const skills = vault.skills
    .map((s) => `${s.category}: ${s.items.join(', ')}`)
    .join('; ');
  return `[${label}] Headline: ${vault.basics.headline}; Exp: ${exps}; Projects: ${projs}; Skills: ${skills}`;
}

export async function POST(request: Request) {
  const auth = await getExtensionUser(request);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await request.json()) as {
    title?: string;
    company?: string;
    url?: string;
    signature?: string;
    description?: string;
  };

  const description = body.description?.trim() ?? '';
  if (description.length < 30) {
    return NextResponse.json(
      { error: 'Not enough readable job description on this page.' },
      { status: 400 },
    );
  }

  const { supabase, user } = auth;
  const canonicalUrl = (body.url ?? '').split('#')[0].trim();
  const jobSignature = body.signature?.trim() || '';

  try {
    const [{ data: existingVersions }, { profile, facts }] = await Promise.all([
      supabase
        .from('resume_versions')
        .select('id, title, summary, content')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false })
        .limit(15),
      readFacts(supabase, user.id),
    ]);

    const baseVault = mapDatabaseToVault(profile, facts);
    const bestRow = (existingVersions ?? []).find(
      (v) => (v.content as { best?: boolean } | null)?.best === true,
    );
    const lastUploadedRow = (existingVersions ?? []).find(
      (v) => (v.content as { kind?: string } | null)?.kind === 'uploaded',
    );

    const bestVault =
      ((bestRow?.content as { vault?: VaultData } | null)?.vault) ?? baseVault;
    const lastUploadedVault =
      ((lastUploadedRow?.content as { vault?: VaultData } | null)?.vault) ?? null;

    const bestSummary = {
      versionId: bestRow?.id ?? 'base',
      title: 'Best resume',
      vault: bestVault,
    };
    const lastUploadedSummary =
      lastUploadedRow && lastUploadedVault
        ? {
            versionId: lastUploadedRow.id,
            title: 'Last uploaded',
            vault: lastUploadedVault,
          }
        : null;

    if (jobSignature || canonicalUrl) {
      const cached = (existingVersions ?? []).find((v) => {
        const c = (v.content ?? {}) as { jobSignature?: string; sourceUrl?: string };
        if (jobSignature) {
          return c.jobSignature === jobSignature;
        }
        return c.sourceUrl === canonicalUrl && !c.jobSignature;
      });
      if (cached) {
        const c = (cached.content ?? {}) as {
          vault?: VaultData;
          coverLetter?: string;
          whatChanged?: string;
          leftOut?: string[];
        };
        return NextResponse.json({
          cached: true,
          versionId: cached.id,
          title: cached.title,
          whatChanged: c.whatChanged || cached.summary || 'Super tailored from Best + Last uploaded + JD.',
          leftOut: Array.isArray(c.leftOut) ? c.leftOut : [],
          tailoredVault: c.vault ?? bestVault,
          coverLetter: c.coverLetter ?? '',
          bestVersionId: bestSummary.versionId,
          bestVersionTitle: bestSummary.title,
          bestResume: bestSummary,
          lastUploaded: lastUploadedSummary,
        });
      }
    }

    const jobText = `${body.title ? `Role: ${body.title}\n` : ''}${body.company ? `Company: ${body.company}\n` : ''}${description}`;
    const combinedContext = [
      summarizeVaultBrief('Best Resume', bestVault),
      summarizeVaultBrief('Last Uploaded', lastUploadedVault),
    ]
      .filter(Boolean)
      .join('\n');

    const [tailorRes, fitRes] = await Promise.all([
      runTailorAgent(supabase, user.id, {
        jobText,
        uploadedVaultContext: combinedContext,
      }),
      runFitAgent(supabase, user.id, { jobText }).catch(() => null),
    ]);

    const leftOut = fitRes?.gaps ?? [];
    const whatChanged =
      tailorRes.version.summary ||
      `Super-tailored from Best + Last uploaded for ${body.title || 'this role'}.`;

    const existingContent = (tailorRes.version.content ?? {}) as {
      vault?: VaultData;
      coverLetter?: string;
      [key: string]: unknown;
    };

    await supabase
      .from('resume_versions')
      .update({
        content: {
          ...existingContent,
          sourceUrl: canonicalUrl,
          jobSignature: jobSignature || canonicalUrl,
          whatChanged,
          leftOut,
        },
      })
      .eq('id', tailorRes.version.id)
      .eq('user_id', user.id);

    return NextResponse.json({
      cached: false,
      versionId: tailorRes.version.id,
      title: tailorRes.version.title,
      whatChanged,
      leftOut,
      tailoredVault: existingContent.vault ?? bestVault,
      coverLetter: existingContent.coverLetter ?? '',
      bestVersionId: bestSummary.versionId,
      bestVersionTitle: bestSummary.title,
      bestResume: bestSummary,
      lastUploaded: lastUploadedSummary,
      providerUsed: tailorRes.providerUsed,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to tailor resume.' },
      { status: 400 },
    );
  }
}
