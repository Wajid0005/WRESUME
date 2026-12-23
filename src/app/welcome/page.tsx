import { Suspense } from 'react';
import { connection } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import { LandingPage } from '@/components/landing/LandingPage';

async function WelcomeGate() {
  await connection();
  const auth = await getApiUser();
  return <LandingPage isSignedIn={Boolean(auth)} />;
}

export default function WelcomePage() {
  return (
    <Suspense fallback={<LandingPage isSignedIn={false} />}>
      <WelcomeGate />
    </Suspense>
  );
}
