import { Suspense } from 'react';
import { connection } from 'next/server';
import { requireServerUser } from '@/lib/supabase/server';
import {
  mapDatabaseToVault,
  type FactRow,
  type ProfileRow,
} from '@/lib/facts/mapper';
import { VaultProvider } from '@/components/VaultProvider';

async function AuthenticatedGate({
  children,
}: {
  children: React.ReactNode;
}) {
  await connection();
  const { supabase, user } = await requireServerUser();

  const [profileRes, factsRes] = await Promise.all([
    supabase
      .from('profiles')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle<ProfileRow>(),
    supabase
      .from('facts')
      .select('*')
      .eq('user_id', user.id)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
  ]);

  const initialVault = mapDatabaseToVault(
    profileRes.data ?? null,
    (factsRes.data ?? []) as FactRow[],
  );

  return <VaultProvider initialVault={initialVault}>{children}</VaultProvider>;
}

export default function ProtectedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#F7F5F0] flex items-center justify-center text-[14px] text-[#5F5E5A]">
          Loading WRESUME...
        </div>
      }
    >
      <AuthenticatedGate>{children}</AuthenticatedGate>
    </Suspense>
  );
}
