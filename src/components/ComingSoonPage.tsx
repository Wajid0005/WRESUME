import Link from 'next/link';
import { AppShell } from '@/components/AppShell';

interface ComingSoonPageProps {
  title: string;
  subtitle: string;
  description: string;
}

export function ComingSoonPage({
  title,
  subtitle,
  description,
}: ComingSoonPageProps) {
  return (
    <AppShell>
      <div className="flex flex-col gap-6">
        <header>
          <h1 className="font-heading text-[32px] md:text-[40px] font-semibold leading-tight text-[#1C1C1E]">
            {title}
          </h1>
          <p className="text-[15px] text-[#5F5E5A] mt-1">{subtitle}</p>
        </header>

        <section className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7]/80 p-8 sm:p-10 flex flex-col items-start gap-5 max-w-[600px]">
          <span className="inline-flex items-center gap-2 rounded-full bg-[#F7F5F0] border border-[#E4E0D7] px-3.5 py-1.5 text-[12px] font-semibold text-[#5F5E5A] uppercase tracking-[0.06em]">
            <span
              aria-hidden="true"
              className="w-2 h-2 rounded-full bg-[#B7341F]"
            />
            Coming soon
          </span>

          <p className="text-[16px] leading-relaxed text-[#1C1C1E]">
            {description}
          </p>

          <div className="flex flex-wrap gap-3 pt-1">
            <Link
              href="/vault"
              className="min-h-[48px] px-5 rounded-[14px] bg-[#1C1C1E] text-[#F7F5F0] text-[14px] font-semibold inline-flex items-center justify-center hover:bg-[#1C1C1E]/90 transition-colors"
            >
              Go to Vault
            </Link>
            <Link
              href="/resume"
              className="min-h-[48px] px-5 rounded-[14px] border border-[#D8D4CA] text-[#1C1C1E] text-[14px] font-semibold inline-flex items-center justify-center hover:border-[#1C1C1E] transition-colors"
            >
              View Resume
            </Link>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
