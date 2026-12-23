import { NextResponse } from 'next/server';
import { getExtensionUser } from '@/lib/supabase/server';
import { readFacts } from '@/lib/ai/tools';
import { mapDatabaseToVault } from '@/lib/facts/mapper';
import {
  generateA4CoverLetterPdf,
  generateA4ResumePdf,
} from '@/lib/resume/generatePdf';
import type { VaultData } from '@/types/vault';

export async function GET(request: Request) {
  const auth = await getExtensionUser(request);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const versionId = searchParams.get('versionId');
  const docType = searchParams.get('doc') === 'letter' ? 'letter' : 'resume';
  const requestedStyle = searchParams.get('style') ?? undefined;
  const requestedCoverStyle = searchParams.get('coverStyle') ?? undefined;
  const { supabase, user } = auth;

  const [{ profile, facts }, versionsRes] = await Promise.all([
    readFacts(supabase, user.id),
    supabase
      .from('resume_versions')
      .select('id, title, summary, content')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false }),
  ]);

  const baseVault = mapDatabaseToVault(profile, facts);
  const versions = versionsRes.data ?? [];

  let chosenVault = baseVault;
  let versionLabel = 'Resume';
  let coverLetterText = '';
  let storedStyle = requestedStyle;
  let storedCoverStyle = requestedCoverStyle;

  if (versionId && versionId !== 'base') {
    const match = versions.find((v) => v.id === versionId);
    const vContent = (match?.content ?? {}) as {
      vault?: VaultData;
      coverLetter?: string;
      styleId?: string;
      coverStyleId?: string;
    };
    if (match && vContent.vault) {
      chosenVault = vContent.vault;
      versionLabel = match.title;
      coverLetterText = vContent.coverLetter ?? '';
      storedStyle = storedStyle || vContent.styleId;
      storedCoverStyle = storedCoverStyle || vContent.coverStyleId;
    }
  } else if (!versionId) {
    const best = versions.find(
      (v) => ((v.content ?? {}) as { best?: boolean }).best === true,
    );
    const bestContent = (best?.content ?? {}) as {
      vault?: VaultData;
      coverLetter?: string;
      styleId?: string;
      coverStyleId?: string;
    };
    if (best && bestContent.vault) {
      chosenVault = bestContent.vault;
      versionLabel = best.title;
      coverLetterText = bestContent.coverLetter ?? '';
      storedStyle = storedStyle || bestContent.styleId;
      storedCoverStyle = storedCoverStyle || bestContent.coverStyleId;
    }
  }

  const pdfBytes =
    docType === 'letter'
      ? await generateA4CoverLetterPdf(
          chosenVault,
          coverLetterText,
          versionLabel,
          storedCoverStyle,
        )
      : await generateA4ResumePdf(chosenVault, storedStyle);
  const baseName = (chosenVault.basics.fullName || 'WRESUME').replace(
    /[^a-zA-Z0-9]+/g,
    '-',
  );
  const safeName =
    docType === 'letter'
      ? `${baseName}-Cover-Letter.pdf`
      : `${baseName}-${versionLabel.replace(/[^a-zA-Z0-9]+/g, '-')}.pdf`;

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${safeName}"`,
      'X-Resume-Filename': safeName,
      'Cache-Control': 'no-store',
    },
  });
}
