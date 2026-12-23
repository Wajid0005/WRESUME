'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useVault } from '@/components/VaultProvider';

type NavKey = 'home' | 'resume' | 'jobs' | 'work' | 'portfolio';

const NAV_ITEMS: { key: NavKey; href: string; label: string }[] = [
  { key: 'home', href: '/', label: 'Home' },
  { key: 'resume', href: '/resume', label: 'Resume' },
  { key: 'jobs', href: '/jobs', label: 'Jobs' },
  { key: 'work', href: '/work', label: 'Work' },
  { key: 'portfolio', href: '/portfolio', label: 'Portfolio' },
];

function TabIcon({ name, active }: { name: NavKey; active: boolean }) {
  const stroke = active ? '#B7341F' : '#5F5E5A';
  const common = {
    width: 20,
    height: 20,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke,
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };

  switch (name) {
    case 'home':
      return (
        <svg {...common}>
          <path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5z" />
        </svg>
      );
    case 'resume':
      return (
        <svg {...common}>
          <path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" />
          <path d="M14 3v5h5" />
          <path d="M9 13h6M9 17h4" />
        </svg>
      );
    case 'jobs':
      return (
        <svg {...common}>
          <rect x="3" y="7" width="18" height="13" rx="2" />
          <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
          <path d="M3 12h18" />
        </svg>
      );
    case 'work':
      return (
        <svg {...common}>
          <circle cx="6" cy="6" r="2.5" />
          <circle cx="6" cy="18" r="2.5" />
          <circle cx="18" cy="9" r="2.5" />
          <path d="M6 8.5v7M6 12h8a4 4 0 0 0 4-4V11.5" />
        </svg>
      );
    case 'portfolio':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
        </svg>
      );
  }
}

/**
 * Top-right profile badge on every page: always navigates to Personal info
 * and shows the uploaded profile photo once set.
 */
export function WBadge({ initial }: { initial?: string }) {
  const { vault } = useVault();
  const avatarUrl = vault.basics.avatarUrl?.trim();
  const resolvedInitial =
    initial ||
    vault.basics.fullName.trim().charAt(0).toUpperCase() ||
    'W';

  return (
    <Link
      href="/personal-info"
      aria-label="Open Personal info"
      className="no-print w-[44px] h-[44px] rounded-[12px] bg-[#B7341F] border-2 border-[#B7341F] text-[#F7F5F0] font-heading text-[20px] font-semibold flex items-center justify-center shrink-0 overflow-hidden hover:border-[#1C1C1E] transition-colors"
    >
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={avatarUrl}
          alt="Profile picture"
          className="w-full h-full object-cover"
        />
      ) : (
        resolvedInitial
      )}
    </Link>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    if (href === '/work') {
      return pathname.startsWith('/work') || pathname.startsWith('/projects');
    }
    return pathname.startsWith(href);
  };

  return (
    <div className="min-h-dvh bg-[#F7F5F0] text-[#1C1C1E] flex flex-col md:flex-row">
      {/* Desktop left sidebar */}
      <aside
        aria-label="Primary"
        className="no-print hidden md:flex md:w-[228px] md:shrink-0 md:flex-col md:justify-between md:border-r md:border-[#E4E0D7] md:px-5 md:py-8 md:sticky md:top-0 md:h-dvh"
      >
        <div className="flex flex-col gap-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 min-h-[44px] px-2"
          >
            <span className="w-8 h-8 rounded-[9px] bg-[#B7341F] text-[#F7F5F0] font-heading text-[16px] font-semibold flex items-center justify-center shrink-0">
              W
            </span>
            <span className="font-heading text-[18px] font-semibold tracking-[2.5px] text-[#1C1C1E]">
              WRESUME
            </span>
          </Link>

          <nav aria-label="Main navigation" className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={`min-h-[44px] px-3.5 rounded-[14px] flex items-center text-[15px] transition-colors ${
                    active
                      ? 'bg-[#FFFFFF] text-[#B7341F] font-semibold border border-[#E4E0D7]/60'
                      : 'text-[#1C1C1E] font-medium hover:text-[#B7341F]'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 border-t border-[#E4E0D7] flex flex-col gap-1">
          <Link
            href="/personal-info"
            aria-current={
              pathname.startsWith('/personal-info') ? 'page' : undefined
            }
            className={`min-h-[44px] px-3.5 rounded-[14px] flex items-center text-[14px] transition-colors ${
              pathname.startsWith('/personal-info')
                ? 'bg-[#FFFFFF] text-[#B7341F] font-semibold border border-[#E4E0D7]/60'
                : 'text-[#5F5E5A] hover:text-[#1C1C1E]'
            }`}
          >
            Personal info
          </Link>
          <Link
            href="/settings"
            aria-current={pathname.startsWith('/settings') ? 'page' : undefined}
            className={`min-h-[44px] px-3.5 rounded-[14px] flex items-center text-[14px] transition-colors ${
              pathname.startsWith('/settings')
                ? 'bg-[#FFFFFF] text-[#B7341F] font-semibold border border-[#E4E0D7]/60'
                : 'text-[#5F5E5A] hover:text-[#1C1C1E]'
            }`}
          >
            Settings
          </Link>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 min-w-0 pb-[96px] md:pb-12">
        <div className="mx-auto w-full max-w-[1040px] px-5 pt-7 sm:px-8 md:px-10 md:pt-10">
          {children}
        </div>
      </main>

      {/* Phone bottom tab bar */}
      <nav
        aria-label="Mobile navigation"
        className="no-print md:hidden fixed bottom-0 inset-x-0 z-30 h-[76px] bg-[#FBFAF7] border-t border-[#E4E0D7] flex items-stretch px-1 pb-[env(safe-area-inset-bottom)]"
      >
        {NAV_ITEMS.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-1 text-[11px] transition-colors ${
                active
                  ? 'text-[#B7341F] font-semibold'
                  : 'text-[#5F5E5A] font-medium hover:text-[#1C1C1E]'
              }`}
            >
              <TabIcon name={item.key} active={active} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
