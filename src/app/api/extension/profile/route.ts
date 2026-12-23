import { NextResponse } from 'next/server';
import { getExtensionUser } from '@/lib/supabase/server';
import { readFacts } from '@/lib/ai/tools';
import { mapDatabaseToVault } from '@/lib/facts/mapper';
import type { VaultData } from '@/types/vault';

export async function GET(request: Request) {
  const auth = await getExtensionUser(request);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { supabase, user } = auth;
  const [{ profile, facts }, versionsRes] = await Promise.all([
    readFacts(supabase, user.id),
    supabase
      .from('resume_versions')
      .select('id, title, summary, status, content')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false })
      .limit(12),
  ]);

  const baseVault = mapDatabaseToVault(profile, facts);
  const nameParts = baseVault.basics.fullName.trim().split(/\s+/).filter(Boolean);
  const flatSkills = baseVault.skills.flatMap((g) => g.items);

  const rawVersions = versionsRes.data ?? [];
  const versions = rawVersions.map((v) => {
    const content = (v.content ?? {}) as { best?: boolean; kind?: string };
    return {
      id: v.id,
      title: v.title,
      status: v.status,
      best: Boolean(content.best),
      kind: content.kind ?? 'tailored',
    };
  });

  const bestRow =
    rawVersions.find((v) => (v.content as { best?: boolean } | null)?.best === true) ?? null;
  const lastUploadedRow =
    rawVersions.find((v) => (v.content as { kind?: string } | null)?.kind === 'uploaded') ?? null;

  const bestVault =
    ((bestRow?.content as { vault?: VaultData } | null)?.vault) ?? baseVault;
  const lastUploadedVault =
    ((lastUploadedRow?.content as { vault?: VaultData } | null)?.vault) ?? null;

  const latestEdu = baseVault.education[0] ?? null;
  const latestExp = baseVault.experience[0] ?? null;

  return NextResponse.json({
    authenticated: true,
    accessToken: auth.accessToken,
    factCount: facts.length,
    skills: flatSkills,
    bestVersionId: bestRow?.id ?? 'base',
    bestVersionTitle: bestRow ? bestRow.title : 'Best resume',
    bestResume: {
      versionId: bestRow?.id ?? 'base',
      title: 'Best resume',
      vault: bestVault,
    },
    lastUploaded: lastUploadedRow && lastUploadedVault
      ? {
          versionId: lastUploadedRow.id,
          title: 'Last uploaded',
          vault: lastUploadedVault,
        }
      : null,
    autofill: {
      fullName: baseVault.basics.fullName,
      firstName: nameParts[0] ?? '',
      lastName: nameParts.slice(1).join(' '),
      headline: baseVault.basics.headline,
      email: baseVault.basics.email || user.email || '',
      phone: baseVault.basics.phone,
      city: baseVault.basics.city,
      links: baseVault.basics.links,
      currentCompany: latestExp?.company ?? '',
      currentTitle: latestExp?.role || baseVault.basics.headline || '',
      school: latestEdu?.institution ?? '',
      degree: latestEdu?.degree ?? '',
      graduationYear: latestEdu?.endYear ?? '',
    },
    versions,
  });
}
