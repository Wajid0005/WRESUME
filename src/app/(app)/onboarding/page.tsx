'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { BrandMark } from '@/components/BrandMark';
import { ResumePdfImporter } from '@/components/ResumePdfImporter';
import { SmartConnectorsPanel } from '@/components/SmartConnectorsPanel';

interface GmailConn {
  id: string;
  account_label: string;
}

function OnboardingFlow() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialStep = searchParams.get('step') === '2' ? 2 : 1;

  const [step, setStep] = useState<1 | 2>(initialStep);
  const [gmails, setGmails] = useState<GmailConn[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isFinishing, setIsFinishing] = useState(false);

  useEffect(() => {
    fetch('/api/settings')
      .then((r) => r.json())
      .then((json) => {
        const list = (json.connections ?? []).filter(
          (c: { provider: string }) => c.provider === 'gmail',
        );
        setGmails(list);
      })
      .catch(() => {});
  }, []);

  const markCompletedAndExit = async (dest = '/') => {
    setIsFinishing(true);
    try {
      await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ onboarding_completed: true }),
      });
    } finally {
      router.push(dest);
      router.refresh();
    }
  };

  const handleConnectGmail = async () => {
    setError(null);
    try {
      const res = await fetch('/api/connections/gmail/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ returnTo: '/onboarding?step=2' }),
      });
      const json = await res.json();
      if (!res.ok || !json.url) {
        throw new Error(json.error ?? 'Unable to connect Gmail.');
      }
      window.location.assign(json.url);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to connect Gmail.',
      );
    }
  };

  return (
    <div className="min-h-dvh bg-[#F7F5F0] text-[#1C1C1E] flex flex-col justify-center px-5 py-10">
      <div className="mx-auto w-full max-w-[540px] flex flex-col gap-6">
        <div className="flex flex-col items-center text-center gap-3">
          <BrandMark size={72} />
          <div className="text-[12px] font-semibold uppercase tracking-[0.1em] text-[#5F5E5A]">
            Step {step} of 2
          </div>
          <h1 className="font-heading text-[30px] sm:text-[34px] font-semibold text-[#1C1C1E]">
            {step === 1
              ? 'Start with your resume'
              : 'Connect your career apps'}
          </h1>
          <p className="text-[15px] text-[#5F5E5A] max-w-[440px]">
            {step === 1
              ? 'Upload your existing resume PDF and AI will fill your Personal info and detect your career track—or skip if you do not have one yet.'
              : 'Tick all free apps you use (IT or Non-IT) and connect them in minimal clicks.'}
          </p>
        </div>

        {error ? (
          <div className="rounded-[16px] bg-[#FFFFFF] border border-[#B7341F]/40 px-4 py-3 text-[13px] text-[#B7341F]">
            {error}
          </div>
        ) : null}

        {step === 1 ? (
          <div className="flex flex-col gap-4">
            <ResumePdfImporter onSuccess={() => setStep(2)} />
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="min-h-[44px] px-4 text-[14px] font-medium text-[#5F5E5A] hover:text-[#1C1C1E] cursor-pointer"
              >
                Skip for now →
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="min-h-[48px] px-6 rounded-[14px] border border-[#1C1C1E] text-[14px] font-semibold text-[#1C1C1E] cursor-pointer"
              >
                Continue
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <SmartConnectorsPanel returnTo="/onboarding?step=2" />

            <section className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7]/80 p-5 flex flex-col gap-3">
              <div className="text-[13px] font-semibold text-[#5F5E5A]">
                Additional Gmail inboxes ({gmails.length})
              </div>
              {gmails.length > 0 ? (
                <div className="divide-y divide-[#E4E0D7]">
                  {gmails.map((g) => (
                    <div
                      key={g.id}
                      className="py-2 flex items-center justify-between text-[14px]"
                    >
                      <span className="font-medium text-[#1C1C1E]">
                        {g.account_label}
                      </span>
                      <span className="text-[#3D6B45] font-medium">
                        Connected
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}

              <button
                type="button"
                onClick={handleConnectGmail}
                className="min-h-[44px] w-full rounded-[14px] border border-[#1C1C1E] text-[#1C1C1E] text-[14px] font-semibold hover:bg-[#1C1C1E] hover:text-[#F7F5F0] transition-colors cursor-pointer"
              >
                + Add another Gmail inbox
              </button>
            </section>

            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="min-h-[44px] px-4 text-[14px] font-medium text-[#5F5E5A] hover:text-[#1C1C1E] cursor-pointer"
              >
                ← Back
              </button>
              <button
                type="button"
                disabled={isFinishing}
                onClick={() => markCompletedAndExit('/')}
                className="min-h-[48px] px-6 rounded-[14px] bg-[#B7341F] text-[#F7F5F0] text-[15px] font-semibold hover:bg-[#B7341F]/90 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {isFinishing ? 'Opening...' : 'Finish & open WRESUME'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={null}>
      <OnboardingFlow />
    </Suspense>
  );
}
