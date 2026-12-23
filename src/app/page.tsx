import { Suspense } from 'react';
import { connection } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import {
  mapDatabaseToVault,
  type FactRow,
  type ProfileRow,
} from '@/lib/facts/mapper';
import { VaultProvider } from '@/components/VaultProvider';
import HomeCockpitClient from '@/components/HomeCockpitClient';
import { LandingPage } from '@/components/landing/LandingPage';

async function RootEntryGate() {
  await connection();
  const auth = await getApiUser();

  if (!auth) {
    return <LandingPage isSignedIn={false} />;
  }

  const [profileRes, factsRes] = await Promise.all([
    auth.supabase
      .from('profiles')
      .select('*')
      .eq('user_id', auth.user.id)
      .maybeSingle<ProfileRow>(),
    auth.supabase
      .from('facts')
      .select('*')
      .eq('user_id', auth.user.id)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
  ]);

  const initialVault = mapDatabaseToVault(
    profileRes.data ?? null,
    (factsRes.data ?? []) as FactRow[],
  );

  return (
    <VaultProvider initialVault={initialVault}>
      <HomeCockpitClient />
    </VaultProvider>
  );
}

export default function RootPage() {
  return (
    <Suspense fallback={<LandingPage isSignedIn={false} />}>
      <RootEntryGate />
    </Suspense>
  );
}
