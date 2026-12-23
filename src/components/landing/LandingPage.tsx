'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BrandMark } from '@/components/BrandMark';

interface LandingPageProps {
  isSignedIn?: boolean;
}

const ROLE_DEMOS = {
  data: {
    label: 'Data Analyst',
    title: 'Data Analyst',
    company: 'Analytics team · Full-time',
    score: 94,
    copy: 'Turn raw datasets into clear decisions using Python, SQL, analytical dashboards, and reproducible data pipelines.',
    strong: 'SQL · Python · Data Analysis',
    bring: 'Census Dashboard · Statistics · Projects',
    styleTag: "Jake's LaTeX · 1 page",
  },
  ai: {
    label: 'AI Product Engineer',
    title: 'AI Product Engineer',
    company: 'Applied AI team · Product',
    score: 89,
    copy: 'Ship LLM-powered workflows with Next.js, FastAPI, RAG grounding, and strict structured evaluation loops.',
    strong: 'Python · LangChain · FastAPI',
    bring: 'REENO Chatbot · JD Fit Scorer · APIs',
    styleTag: 'Editorial Serif · 1 page',
  },
  business: {
    label: 'Business Analyst',
    title: 'Business Analyst',
    company: 'Strategy & Ops · Hybrid',
    score: 91,
    copy: 'Bridge metrics, stakeholder goals, and product telemetry through clean experimentation and clear written briefs.',
    strong: 'SQL · Reporting · Communication',
    bring: 'Dashboards · Amazon Ops Award · Writing',
    styleTag: 'Classic ATS · 1 page',
  },
} as const;

type RoleKey = keyof typeof ROLE_DEMOS;

const TONE_DEMOS = {
  clear: {
    label: 'Clear & professional',
    thought: 'Mention my REENO evaluation loop & shipping live products end-to-end.',
    heading: 'A practical builder for your team.',
    p1: 'I am applying because building reliable software from messy inputs—whether a RAG evaluation loop for REENO Chatbot or a live census data dashboard—is where I do my best work.',
    p2: 'Rather than submitting generic claims, everything in my attached resume comes directly from shipped code and measured outcomes. I would welcome a quick conversation on how I can contribute right away.',
  },
  warm: {
    label: 'Warm & personal',
    thought: 'Highlight curiosity about edge-case AI debugging & user empathy.',
    heading: 'Excited to build useful tools together.',
    p1: 'What stands out about this role is the focus on taking AI ideas out of notebooks and making them dependable for real users every day.',
    p2: 'I enjoy digging into broken edge cases, writing clear systems that hold up under load, and shipping fast iterations alongside a caring engineering team.',
  },
  direct: {
    label: 'Concise & direct',
    thought: 'Keep it crisp—highlight FastAPI, Python, and verified production projects.',
    heading: 'Verified experience. Ready to ship.',
    p1: 'I build full-stack Python, FastAPI, and LLM applications and ship them live cleanly. My REENO Chatbot and JD Fit Scorer already run in production with zero-hallucination guardrails.',
    p2: 'I would value 15 minutes to walk through how that engineering rigor fits your current roadmap.',
  },
} as const;

type ToneKey = keyof typeof TONE_DEMOS;

const CONNECTORS = [
  { abbr: 'GH', name: 'GitHub', detail: 'Repos & commits', bg: '#F1EFE9', fg: '#1C1C1E' },
  { abbr: 'LK', name: 'LeetCode', detail: 'DSA streaks', bg: '#FBF2E4', fg: '#8A5A12' },
  { abbr: 'KG', name: 'Kaggle', detail: 'Notebooks', bg: '#EAF0F6', fg: '#264A73' },
  { abbr: 'HF', name: 'Hugging Face', detail: 'Models & Spaces', bg: '#FBF2E4', fg: '#8A5A12' },
  { abbr: 'G', name: 'Gmail', detail: '200d tracking', bg: '#F9ECEA', fg: '#B7341F' },
  { abbr: 'N', name: 'Notion', detail: 'Docs & notes', bg: '#F1EFE9', fg: '#1C1C1E' },
  { abbr: 'F', name: 'Figma', detail: 'Design systems', bg: '#EEF4EF', fg: '#3D6B45' },
  { abbr: 'GD', name: 'Google Drive', detail: 'Resume files', bg: '#EAF0F6', fg: '#264A73' },
  { abbr: 'GC', name: 'Calendar', detail: 'Interviews', bg: '#EEF4EF', fg: '#3D6B45' },
];

// Deterministic 8-week activity matrix matching UnifiedActivityCalendar.tsx palette
const HEATMAP_WEEKS: ('blank' | 'red' | 'orange' | 'green')[][] = [
  ['blank', 'orange', 'green', 'blank', 'green', 'red', 'blank'],
  ['green', 'blank', 'green', 'orange', 'green', 'blank', 'orange'],
  ['blank', 'red', 'green', 'green', 'blank', 'green', 'blank'],
  ['orange', 'green', 'green', 'green', 'orange', 'green', 'green'],
  ['blank', 'green', 'orange', 'green', 'green', 'blank', 'red'],
  ['green', 'green', 'blank', 'green', 'orange', 'green', 'green'],
  ['orange', 'blank', 'green', 'green', 'green', 'green', 'blank'],
  ['green', 'green', 'green', 'orange', 'green', 'green', 'green'],
];

const HEATMAP_BG: Record<'blank' | 'red' | 'orange' | 'green', string> = {
  blank: '#EBE7DF',
  red: '#B7341F',
  orange: '#E07A16',
  green: '#3D6B45',
};

const FAQ_ITEMS = [
  {
    q: 'Is WRESUME just another static resume builder?',
    a: 'No. Your career vault is a live workspace that syncs verified facts from GitHub, Gmail (200-day job tracking), LeetCode, Kaggle, Hugging Face, Notion, Figma, and Google Drive/Calendar—then powers tailored A4 resumes across 50 styles, guided cover letters, interactive portfolios, and our Chrome Extension.',
  },
  {
    q: 'Does AI invent fake skills or drop my real experience?',
    a: 'Never. Every tailored resume and cover letter is constrained strictly to your verified profile facts, flags missing JD skills transparently instead of fabricating them, and preserves your roles and projects automatically.',
  },
  {
    q: 'How does the Chrome Extension work without downloading PDFs everywhere?',
    a: 'When you click an upload field on a supported job portal, the extension fetches selectable PDF bytes generated in memory via pdf-lib and attaches your chosen version (Tailored, Best Resume, or Last Uploaded) straight into the form via DataTransfer—no local Downloads clutter.',
  },
  {
    q: 'What does it refuse to autofill on job applications?',
    a: 'Safe contact facts fill in green and open-ended AI question drafts fill in amber for review. Compliance & personal questions—gender, ethnicity, disability, salary/CTC, and visa/work authorization—are always skipped for you to answer directly.',
  },
  {
    q: 'Can I edit every detail manually after AI polishes my resume?',
    a: 'Yes. Tap any resume to open the full-page A4 sheet, toggle Edit mode (which highlights editable regions in a crimson border), and tweak headers, dates, grades, links, or trigger section-level AI rewrites on individual items.',
  },
];

export function LandingPage({ isSignedIn = false }: LandingPageProps) {
  const entryHref = isSignedIn ? '/' : '/login';
  const entryLabel = isSignedIn ? 'Open Cockpit' : 'Open WRESUME';
  const buildLabel = isSignedIn ? 'Go to Dashboard' : 'Build your profile';

  const [menuOpen, setMenuOpen] = useState(false);
  const [scrollPct, setScrollPct] = useState(0);
  const [activeNav, setActiveNav] = useState<string>('');

  // Interactive JEV Diff toggle in Section 01
  const [syncApplied, setSyncApplied] = useState(false);
  const [syncScanning, setSyncScanning] = useState(false);

  // Interactive Role Switcher in Section 02
  const [roleKey, setRoleKey] = useState<RoleKey>('data');
  const activeRole = ROLE_DEMOS[roleKey];

  // Interactive Extension Demo in Section 03 (1s spinner -> score + RAM PDF + Green/Amber prefill)
  const [extScanning, setExtScanning] = useState(false);
  const [extRoleIdx, setExtRoleIdx] = useState<0 | 1>(0);
  const [extPrefilled, setExtPrefilled] = useState(false);
  const [extAttachedCard, setExtAttachedCard] = useState<string | null>(null);
  const [extStatus, setExtStatus] = useState('Pinned corner scanner ready.');
  const extTimerRef = useRef<number | null>(null);

  // Interactive Guided Cover Letter in Section 04
  const [toneKey, setToneKey] = useState<ToneKey>('clear');
  const [includeThought, setIncludeThought] = useState(true);
  const activeTone = TONE_DEMOS[toneKey];

  // Interactive Portfolio Showcase in Section 05
  const [portfolioTheme, setPortfolioTheme] = useState<'booster' | 'notebook'>('booster');
  const [packState, setPackState] = useState<'sealed' | 'tearing' | 'opened'>('sealed');
  const [bookOpen, setBookOpen] = useState(false);

  // Subtle Hero 3D tilt
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => {
      const h = document.documentElement;
      const total = Math.max(1, h.scrollHeight - window.innerHeight);
      setScrollPct(Math.min(100, Math.max(0, (window.scrollY / total) * 100)));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const reveals = root.querySelectorAll('.wrl-reveal');
    const sections = root.querySelectorAll('section[data-nav-id]');

    if (!('IntersectionObserver' in window)) {
      reveals.forEach((el) => el.classList.add('is-visible'));
      return;
    }

    const revealObs = new IntersectionObserver(
      (entries, obs) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            obs.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.1, rootMargin: '0px 0px -30px 0px' },
    );
    reveals.forEach((el) => revealObs.observe(el));

    const navObs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const id = entry.target.getAttribute('data-nav-id') || '';
            setActiveNav(id);
          }
        }
      },
      { rootMargin: '-38% 0px -52% 0px' },
    );
    sections.forEach((sec) => navObs.observe(sec));

    return () => {
      revealObs.disconnect();
      navObs.disconnect();
      if (extTimerRef.current) window.clearTimeout(extTimerRef.current);
    };
  }, []);

  const handleJevSyncDemo = () => {
    if (syncScanning) return;
    setSyncScanning(true);
    window.setTimeout(() => {
      setSyncScanning(false);
      setSyncApplied((prev) => !prev);
    }, 650);
  };

  const handleExtSwitchRole = () => {
    if (extScanning) return;
    setExtScanning(true);
    setExtStatus('1s watcher detected new JD — reading...');
    if (extTimerRef.current) window.clearTimeout(extTimerRef.current);
    extTimerRef.current = window.setTimeout(() => {
      setExtScanning(false);
      setExtRoleIdx((prev) => (prev === 0 ? 1 : 0));
      setExtPrefilled(false);
      setExtAttachedCard(null);
      setExtStatus('Match updated from verified facts.');
    }, 750);
  };

  const handleExtPrefill = () => {
    setExtPrefilled(true);
    setExtStatus('Prefilled: 2 facts (green) · 1 AI draft (amber) · Sensitive fields skipped');
  };

  const handleExtAttach = (label: string) => {
    setExtAttachedCard(label);
    setExtStatus(`Attached "${label}.pdf" straight from RAM — zero download.`);
  };

  const handleRipPack = () => {
    if (packState === 'tearing') return;
    if (packState === 'opened') {
      setPackState('sealed');
      return;
    }
    setPackState('tearing');
    window.setTimeout(() => setPackState('opened'), 680);
  };

  const extScore = extRoleIdx === 0 ? 94 : 86;
  const extTitle = extRoleIdx === 0 ? 'AI Systems Engineer' : 'Data Science Intern';

  return (
    <div ref={rootRef} className="wrl-root min-h-dvh">
      <div className="wrl-scroll-bar" style={{ width: `${scrollPct}%` }} aria-hidden="true" />

      {/* Header */}
      <header className="sticky top-0 z-50 h-[76px] flex items-center bg-[#F7F5F0]/88 backdrop-blur-md border-b border-[#E4E0D7]">
        <div className="w-full max-w-[1160px] mx-auto px-5 sm:px-6 flex items-center justify-between gap-4">
          <Link href="#top" className="inline-flex items-center gap-2.5 group">
            <BrandMark size={30} className="transition-transform duration-300 group-hover:rotate-12" />
            <span className="font-heading text-[18px] font-semibold tracking-[0.12em] text-[#1C1C1E]">
              WRESUME
            </span>
          </Link>

          <nav
            aria-label="Main navigation"
            className={`${
              menuOpen
                ? 'flex flex-col absolute top-[75px] left-0 right-0 bg-[#F7F5F0]/98 border-b border-[#E4E0D7] px-6 py-5 gap-4'
                : 'hidden'
            } md:flex md:static md:flex-row md:items-center md:gap-7 md:bg-transparent md:border-0 md:p-0 md:ml-auto md:mr-3`}
          >
            {[
              ['why', 'Why WRESUME'],
              ['vault', 'Career vault'],
              ['tailor', 'For every job'],
              ['extension', 'Extension'],
              ['portfolio', 'Portfolio'],
              ['faq', 'FAQ'],
            ].map(([id, label]) => (
              <a
                key={id}
                href={`#${id}`}
                onClick={() => setMenuOpen(false)}
                className={`text-[13px] transition-colors ${
                  activeNav === id
                    ? 'text-[#B7341F] font-semibold'
                    : 'text-[#5F5E5A] hover:text-[#1C1C1E]'
                }`}
              >
                {label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href={entryHref}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-full bg-[#1C1C1E] text-[#F7F5F0] text-[13px] font-semibold hover:bg-[#B7341F] transition-colors shadow-sm"
            >
              <span>{entryLabel}</span>
              <span aria-hidden="true">→</span>
            </Link>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
              aria-expanded={menuOpen}
              className="md:hidden p-2 rounded-lg border border-[#E4E0D7] bg-white text-[#1C1C1E] cursor-pointer"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero */}
        <section className="relative overflow-hidden py-14 sm:py-20">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-40 -right-32 w-[560px] h-[560px] rounded-full opacity-60"
            style={{
              background:
                'radial-gradient(circle, rgba(183,52,31,0.10), rgba(247,245,240,0) 68%)',
            }}
          />

          <div className="max-w-[1160px] mx-auto px-5 sm:px-6 grid lg:grid-cols-[0.94fr_1.06fr] gap-10 lg:gap-12 items-center">
            <div className="relative z-10">
              <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full border border-[#E4E0D7] bg-white/85 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5F5E5A]">
                <span className="w-2 h-2 rounded-full bg-[#3D6B45] wrl-pulse-dot" />
                Career Vault · Extension v1.2.9 · 50 A4 Formats
              </div>

              <h1 className="font-heading text-[44px] sm:text-[62px] lg:text-[72px] leading-[1.01] tracking-[-0.03em] font-semibold text-[#1C1C1E] mt-6 mb-5">
                One career profile.{' '}
                <span className="block italic font-normal text-[#B7341F]">
                  Always up to date.
                </span>
              </h1>

              <p className="text-[16px] sm:text-[17px] leading-[1.7] text-[#5F5E5A] max-w-[490px]">
                Never hunt between your laptop and phone for the right resume again. WRESUME syncs
                your real work across 9 platforms, crafts role-sharp A4 resumes, and attaches them
                straight from memory onto any job portal.
              </p>

              <div className="flex flex-wrap items-center gap-3 mt-7">
                <Link
                  href={entryHref}
                  className="inline-flex items-center gap-2.5 min-h-[50px] px-6 rounded-full bg-[#1C1C1E] text-[#F7F5F0] text-[14px] font-semibold hover:bg-[#B7341F] transition-all hover:-translate-y-0.5 shadow-[0_10px_24px_rgba(28,28,30,0.16)]"
                >
                  <span>{buildLabel}</span>
                  <span aria-hidden="true">→</span>
                </Link>
                <a
                  href="#tailor"
                  className="inline-flex items-center gap-2 min-h-[50px] px-5 rounded-full border border-[#D8D4CA] bg-white/75 text-[#1C1C1E] text-[14px] font-semibold hover:bg-white hover:border-[#1C1C1E] transition-all"
                >
                  <span>Try live demos</span>
                  <span aria-hidden="true">↓</span>
                </a>
              </div>

              <div className="flex items-center gap-3 mt-7 text-[12px] text-[#5F5E5A]">
                <div className="flex -space-x-1.5">
                  <span className="w-7 h-7 rounded-full border-2 border-[#F7F5F0] bg-[#1C1C1E] text-[#F7F5F0] text-[9px] font-bold grid place-items-center">
                    GH
                  </span>
                  <span className="w-7 h-7 rounded-full border-2 border-[#F7F5F0] bg-[#B7341F] text-[#F7F5F0] text-[9px] font-bold grid place-items-center">
                    GM
                  </span>
                  <span className="w-7 h-7 rounded-full border-2 border-[#F7F5F0] bg-[#3D6B45] text-[#F7F5F0] text-[9px] font-bold grid place-items-center">
                    AI
                  </span>
                </div>
                <span>Built on verified facts · Zero hallucinations · Ready in seconds.</span>
              </div>
            </div>

            {/* Interactive 3D Hero Stage */}
            <div
              className="relative min-h-[450px] sm:min-h-[520px] grid place-items-center"
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const dx = ((e.clientX - rect.left) / rect.width - 0.5) * 10;
                const dy = ((e.clientY - rect.top) / rect.height - 0.5) * -10;
                setTilt({ x: dx, y: dy });
              }}
              onMouseLeave={() => setTilt({ x: 0, y: 0 })}
            >
              <div
                aria-hidden="true"
                className="wrl-orbit-ring absolute w-[360px] sm:w-[460px] h-[360px] sm:h-[460px] rounded-full border border-dashed border-[#D8D4CA]"
              />
              <div
                aria-hidden="true"
                className="absolute w-[280px] sm:w-[350px] h-[280px] sm:h-[350px] rounded-full border border-[#E4E0D7]"
              />

              <span className="absolute top-3 left-4 sm:left-10 font-serif italic text-[14px] text-[#B7341F] -rotate-6">
                Everything verified. Ready anywhere.
              </span>

              {/* Vault Card */}
              <div
                className="wrl-float-card relative sm:absolute sm:right-6 sm:top-10 w-[290px] sm:w-[335px] rounded-[24px] border border-[#E4E0D7] bg-white/95 backdrop-blur-md p-5 shadow-[0_24px_64px_rgba(28,28,30,0.12)] z-10 transition-transform duration-200"
                style={{
                  transform: `perspective(900px) rotateX(${tilt.y}deg) rotateY(${tilt.x}deg) rotate(3deg)`,
                }}
              >
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5F5E5A]">
                  <span>Career Vault / 001</span>
                  <span className="inline-flex items-center gap-1.5 text-[#3D6B45]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#3D6B45]" />
                    Synced
                  </span>
                </div>

                <div className="flex items-center gap-3 my-4">
                  <div className="w-11 h-11 rounded-[14px] border-2 border-[#B7341F] bg-[#1C1C1E] text-[#F7F5F0] font-heading text-[20px] font-semibold grid place-items-center">
                    W
                  </div>
                  <div>
                    <strong className="block text-[14px] text-[#1C1C1E]">Your Career Profile</strong>
                    <small className="block text-[11px] text-[#5F5E5A]">
                      Single source of truth · 1-hr JEV sync
                    </small>
                  </div>
                </div>

                <div className="flex justify-between text-[11px] font-semibold text-[#5F5E5A]">
                  <span>Profile completeness</span>
                  <span className="text-[#1C1C1E]">92%</span>
                </div>
                <div className="h-1.5 rounded-full bg-[#EFECE4] overflow-hidden mt-1.5">
                  <div className="h-full w-[92%] rounded-full bg-gradient-to-r from-[#B7341F] to-[#1C1C1E]" />
                </div>

                <div className="h-px bg-[#E4E0D7] my-4" />

                <div className="flex flex-wrap gap-1.5">
                  {['Python', 'SQL', 'FastAPI', 'LangChain', 'RAG', 'Next.js'].map((sk) => (
                    <span
                      key={sk}
                      className="text-[10px] font-medium px-2 py-1 rounded-[7px] bg-[#FBFAF7] border border-[#E4E0D7] text-[#1C1C1E]"
                    >
                      {sk}
                    </span>
                  ))}
                </div>

                <div className="flex items-center justify-between mt-4 pt-3 border-t border-[#EFECE4] text-[10px] text-[#5F5E5A]">
                  <span>9 live sources connected</span>
                  <span className="font-semibold text-[#B7341F]">JEV Active</span>
                </div>
              </div>

              {/* Floating A4 Resume Card */}
              <div className="wrl-float-paper hidden sm:block absolute left-2 bottom-7 w-[224px] rounded-[8px] border border-[#E4E0D7] bg-white p-5 shadow-[0_20px_50px_rgba(28,28,30,0.16)] z-20">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[13px] font-bold tracking-tight text-[#1C1C1E]">WAJID IQBAL</span>
                  <span className="text-[8px] font-semibold px-1.5 py-0.5 rounded bg-[#B7341F]/10 text-[#B7341F]">
                    JAKE LATEX
                  </span>
                </div>
                <p className="text-[8px] text-[#5F5E5A] m-0">AI ENGINEER · VERIFIED VAULT</p>
                <div className="h-[1.5px] bg-[#1C1C1E] my-2.5" />
                <p className="text-[7px] font-bold tracking-[0.14em] text-[#B7341F] mb-1">EXPERIENCE</p>
                <div className="h-1.5 w-[92%] rounded bg-[#EFECE4] mb-1" />
                <div className="h-1.5 w-[78%] rounded bg-[#EFECE4] mb-2.5" />
                <p className="text-[7px] font-bold tracking-[0.14em] text-[#B7341F] mb-1">PROJECTS</p>
                <div className="h-1.5 w-[95%] rounded bg-[#EFECE4] mb-1" />
                <div className="h-1.5 w-[68%] rounded bg-[#EFECE4] mb-2.5" />
                <p className="text-[7px] font-bold tracking-[0.14em] text-[#B7341F] mb-1">EDUCATION & SKILLS</p>
                <div className="h-1.5 w-[86%] rounded bg-[#EFECE4] mb-1" />
                <div className="h-1.5 w-[62%] rounded bg-[#EFECE4]" />
              </div>

              {/* Pinned Match Pill */}
              <div className="relative sm:absolute sm:right-0 sm:bottom-8 z-30 mt-4 sm:mt-0 inline-flex items-center gap-3 px-4 py-3 rounded-[16px] border border-[#E4E0D7] bg-white shadow-[0_14px_34px_rgba(28,28,30,0.12)] rotate-2">
                <div className="w-10 h-10 rounded-full border-[3px] border-[#3D6B45] text-[#3D6B45] text-[11px] font-bold grid place-items-center">
                  94%
                </div>
                <div>
                  <strong className="block text-[12px] text-[#1C1C1E]">Strong Match</strong>
                  <small className="block text-[10px] text-[#5F5E5A]">RAM-ready PDF attached</small>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Connector Strip */}
        <div className="border-y border-[#E4E0D7] bg-[#FBFAF7] py-5">
          <div className="max-w-[1160px] mx-auto px-5 sm:px-6 flex flex-col md:flex-row md:items-center gap-4 md:gap-8">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5F5E5A] shrink-0 md:max-w-[140px]">
              9 Free Sources Synced Hourly
            </p>
            <div className="flex flex-wrap items-center gap-3 sm:gap-5 flex-1">
              {CONNECTORS.map((c) => (
                <span
                  key={c.name}
                  className="inline-flex items-center gap-2 text-[12px] font-medium text-[#1C1C1E]"
                >
                  <i
                    className="w-6 h-6 rounded-[7px] not-italic text-[9px] font-bold grid place-items-center border border-[#E4E0D7]"
                    style={{ background: c.bg, color: c.fg }}
                  >
                    {c.abbr}
                  </i>
                  {c.name}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Problem Section */}
        <section id="why" data-nav-id="why" className="py-20 sm:py-24">
          <div className="max-w-[1160px] mx-auto px-5 sm:px-6">
            <div className="max-w-[680px] mb-12 wrl-reveal">
              <div className="inline-flex items-center gap-2.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[#B7341F]">
                <span className="w-6 h-px bg-[#B7341F]" />
                The Problem
              </div>
              <h2 className="font-heading text-[36px] sm:text-[52px] leading-[1.05] tracking-[-0.02em] font-semibold mt-4 mb-3">
                Your career is growing.{' '}
                <span className="italic font-normal text-[#5F5E5A]">Your files are multiplying.</span>
              </h2>
              <p className="text-[16px] text-[#5F5E5A] leading-[1.7]">
                One resume stuck in laptop Downloads. Another outdated copy in email sent items. New
                projects on GitHub nobody sees. WRESUME fixes that loop permanently.
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-4">
              {[
                {
                  num: '01',
                  title: 'Wrong file on the wrong device',
                  body: 'Stop digging through laptop folders, WhatsApp self-chats, and Google Drive when an opportunity opens while you are on your phone.',
                },
                {
                  num: '02',
                  title: 'Every job asks for a different story',
                  body: 'A static one-size PDF buries the exact projects and skills a hiring manager scans for in the first six seconds.',
                },
                {
                  num: '03',
                  title: 'Generic AI drafts hurt credibility',
                  body: 'Untamed LLMs drop your real roles or wrap sci-fi clichés into robotic cover letters. You keep verified control.',
                },
              ].map((card, i) => (
                <article
                  key={card.num}
                  className={`wrl-reveal wrl-delay-${i + 1} rounded-[22px] border border-[#E4E0D7] bg-white p-7 transition-all hover:-translate-y-1 hover:shadow-[0_14px_34px_rgba(28,28,30,0.08)]`}
                >
                  <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-[8px] bg-[#F7F5F0] border border-[#E4E0D7] text-[11px] font-bold text-[#B7341F]">
                    {card.num}
                  </span>
                  <h3 className="font-heading text-[22px] font-semibold mt-5 mb-2.5 text-[#1C1C1E]">
                    {card.title}
                  </h3>
                  <p className="text-[14px] leading-[1.68] text-[#5F5E5A] m-0">{card.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Section 01: Unified Career Vault + Activity Heatmap */}
        <section id="vault" data-nav-id="vault" className="py-20 sm:py-24 bg-[#EFECE4] border-y border-[#E4E0D7]">
          <div className="max-w-[1160px] mx-auto px-5 sm:px-6 grid lg:grid-cols-[0.86fr_1.14fr] gap-12 items-center">
            <div className="wrl-reveal">
              <div className="inline-flex items-center gap-2.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[#B7341F]">
                <span className="w-6 h-px bg-[#B7341F]" />
                01 / One Source of Truth
              </div>
              <h2 className="font-heading text-[36px] sm:text-[52px] leading-[1.04] tracking-[-0.02em] font-semibold mt-4 mb-4">
                Your career,{' '}
                <span className="italic font-normal text-[#B7341F]">finally in sync.</span>
              </h2>
              <p className="text-[15px] leading-[1.75] text-[#5F5E5A]">
                Connect your tools once. JEV audits new commits, 200 days of Gmail application
                threads, solved DSA problems, and shipped projects—showing you the exact diff before
                updating your Best Resume.
              </p>

              <div className="grid gap-3 mt-6 text-[13px] text-[#1C1C1E]">
                {[
                  '200-day multi-Gmail scan separating Suggested (80%+ fit) from Waiting threads with day counters.',
                  'Zero-duplicate JEV guard across roles, projects, education, and resume cards.',
                  '8-week Unified Activity Calendar combining coding, job hunting, and profile edits.',
                ].map((line) => (
                  <div key={line} className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-[#3D6B45]/15 text-[#3D6B45] text-[11px] font-bold grid place-items-center shrink-0 mt-0.5">
                      ✓
                    </span>
                    <span className="text-[#5F5E5A]">{line}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="wrl-reveal wrl-delay-1 relative">
              <div className="rounded-[24px] border border-[#E4E0D7] bg-white p-6 shadow-[0_24px_60px_rgba(28,28,30,0.09)]">
                <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#EFECE4]">
                  <div>
                    <strong className="block text-[14px] text-[#1C1C1E]">JEV Hourly Unified Sync</strong>
                    <small className="block text-[11px] text-[#5F5E5A]">
                      Interactive preview · Review diff before applying
                    </small>
                  </div>
                  <button
                    type="button"
                    onClick={handleJevSyncDemo}
                    className="min-h-[34px] px-3.5 rounded-full border border-[#E4E0D7] bg-[#FBFAF7] text-[11px] font-semibold text-[#1C1C1E] hover:border-[#B7341F] cursor-pointer transition-colors"
                  >
                    {syncScanning ? 'Scanning…' : syncApplied ? 'Applied ✓ (Undo)' : 'Simulate Sync ↻'}
                  </button>
                </div>

                <div className="divide-y divide-[#F1EFE9]">
                  {[
                    ['GH', 'GitHub', 'README audit & shipped commit history', '#F1EFE9', '#1C1C1E'],
                    ['G', 'Gmail (200d)', 'Strict Waiting vs. Suggested (80%+) tracking', '#F9ECEA', '#B7341F'],
                    ['LK', 'LeetCode & Kaggle', 'DSA streak & public notebook signals', '#FBF2E4', '#8A5A12'],
                    ['N', 'Notion & Figma', 'Notes, specs & design portfolio links', '#EEF4EF', '#3D6B45'],
                  ].map(([abbr, title, sub, bg, fg]) => (
                    <div key={title} className="grid grid-cols-[34px_1fr_auto] gap-3 items-center py-3">
                      <div
                        className="w-8 h-8 rounded-[10px] grid place-items-center text-[10px] font-bold border border-[#E4E0D7]"
                        style={{ background: bg, color: fg }}
                      >
                        {abbr}
                      </div>
                      <div>
                        <b className="block text-[12px] text-[#1C1C1E]">{title}</b>
                        <small className="block text-[11px] text-[#5F5E5A]">{sub}</small>
                      </div>
                      <span className="text-[12px] font-bold text-[#3D6B45]">✓</span>
                    </div>
                  ))}
                </div>

                {/* Authentic 8-week Unified Activity Calendar Snippet */}
                <div className="mt-4 pt-4 border-t border-[#EFECE4] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#5F5E5A]">
                      Unified Activity Calendar · 8 Weeks
                    </span>
                    <div className="flex gap-1.5 mt-2">
                      {HEATMAP_WEEKS.map((col, wIdx) => (
                        <div key={wIdx} className="flex flex-col gap-1">
                          {col.map((lvl, dIdx) => (
                            <span
                              key={dIdx}
                              className="w-2.5 h-2.5 rounded-[3px] transition-transform hover:scale-125"
                              style={{ background: HEATMAP_BG[lvl] }}
                            />
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Diff Card */}
                  <div
                    className={`rounded-[16px] border p-3.5 transition-all duration-300 max-w-[230px] ${
                      syncApplied
                        ? 'border-[#3D6B45] bg-[#3D6B45]/8'
                        : 'border-[#B7341F]/35 bg-[#FBFAF7]'
                    }`}
                  >
                    <small className="block text-[9px] font-bold uppercase tracking-[0.12em] text-[#B7341F]">
                      {syncApplied ? 'Best Resume Updated' : 'JEV Diff Ready'}
                    </small>
                    <strong className="block text-[12px] text-[#1C1C1E] mt-1">
                      +1 Project, +2 Verified Skills
                    </strong>
                    <p className="text-[11px] text-[#5F5E5A] mt-0.5 m-0">
                      {syncApplied
                        ? 'Added cleanly with zero duplicates.'
                        : 'Tap Simulate Sync above to preview approval.'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 02: Interactive Role-Match + 50 Styles Studio */}
        <section id="tailor" data-nav-id="tailor" className="py-20 sm:py-24">
          <div className="max-w-[1160px] mx-auto px-5 sm:px-6 grid lg:grid-cols-[0.86fr_1.14fr] gap-12 items-center">
            <div className="wrl-reveal">
              <div className="inline-flex items-center gap-2.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[#B7341F]">
                <span className="w-6 h-px bg-[#B7341F]" />
                02 / Resume Studio
              </div>
              <h2 className="font-heading text-[36px] sm:text-[52px] leading-[1.04] tracking-[-0.02em] font-semibold mt-4 mb-4">
                One profile.{' '}
                <span className="italic font-normal text-[#B7341F]">A sharper story</span> for every
                role.
              </h2>
              <p className="text-[15px] leading-[1.75] text-[#5F5E5A]">
                Paste any job post or pick from 50 copyright-free A4 formats (default Jake&apos;s
                LaTeX). WRESUME keeps your genuine work intact, highlights what fits best, and lets
                you edit every line inline with crimson `✎ Edit` controls.
              </p>
              <div className="grid gap-3 mt-6 text-[13px] text-[#5F5E5A]">
                <div>✓ Single Best Resume + dedicated Last Uploaded slot (zero clutter).</div>
                <div>✓ 50 Resume Styles + 20 Cover Letter Styles synced across devices.</div>
                <div>✓ Multi-page selectable PDF (`pdf-lib`) & editable Word `.doc` export.</div>
              </div>
            </div>

            <div className="wrl-reveal wrl-delay-1 rounded-[24px] border border-[#E4E0D7] bg-white p-6 shadow-[0_18px_46px_rgba(28,28,30,0.08)]">
              <div className="flex items-center justify-between mb-4">
                <strong className="text-[14px] text-[#1C1C1E]">Live Role-Match & Format Demo</strong>
                <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-[#F7F5F0] border border-[#E4E0D7] text-[#B7341F]">
                  {activeRole.styleTag}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5 p-1.5 rounded-[14px] bg-[#F7F5F0] border border-[#E4E0D7]">
                {(Object.keys(ROLE_DEMOS) as RoleKey[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setRoleKey(key)}
                    aria-pressed={roleKey === key}
                    className={`flex-1 min-w-[110px] py-2 px-3 rounded-[10px] text-[12px] cursor-pointer transition-all ${
                      roleKey === key
                        ? 'bg-white text-[#1C1C1E] font-semibold shadow-sm'
                        : 'text-[#5F5E5A] hover:text-[#1C1C1E]'
                    }`}
                  >
                    {ROLE_DEMOS[key].label}
                  </button>
                ))}
              </div>

              <div className="py-4 border-b border-[#EFECE4]">
                <span className="inline-block text-[10px] font-medium px-2 py-0.5 rounded bg-[#FBFAF7] border border-[#E4E0D7] text-[#5F5E5A]">
                  {activeRole.company}
                </span>
                <h3 className="font-heading text-[22px] font-semibold mt-2 mb-1 text-[#1C1C1E]">
                  {activeRole.title}
                </h3>
                <p className="text-[13px] leading-[1.6] text-[#5F5E5A] m-0">{activeRole.copy}</p>
              </div>

              <div className="flex items-center justify-between mt-4 mb-2">
                <span className="text-[12px] font-semibold text-[#1C1C1E]">Verified Profile Match</span>
                <strong className="font-heading text-[24px] font-semibold text-[#3D6B45]">
                  {activeRole.score}%
                </strong>
              </div>
              <div className="h-2 rounded-full bg-[#EFECE4] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#B7341F] to-[#3D6B45] transition-all duration-500"
                  style={{ width: `${activeRole.score}%` }}
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-3 my-4">
                <div className="rounded-[12px] bg-[#FBFAF7] border border-[#E4E0D7] p-3">
                  <small className="block text-[10px] font-bold uppercase tracking-[0.1em] text-[#3D6B45]">
                    Strong alignment
                  </small>
                  <b className="block text-[12px] text-[#1C1C1E] mt-1">{activeRole.strong}</b>
                </div>
                <div className="rounded-[12px] bg-[#FBFAF7] border border-[#E4E0D7] p-3">
                  <small className="block text-[10px] font-bold uppercase tracking-[0.1em] text-[#B7341F]">
                    Bring forward
                  </small>
                  <b className="block text-[12px] text-[#1C1C1E] mt-1">{activeRole.bring}</b>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-[11px] font-medium text-[#3D6B45]">
                  ✓ All experience & projects stay preserved
                </span>
                <Link
                  href={entryHref}
                  className="min-h-[38px] px-4 rounded-full bg-[#1C1C1E] text-[#F7F5F0] text-[12px] font-semibold inline-flex items-center hover:bg-[#B7341F] transition-colors"
                >
                  Open Resume Studio →
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Section 03: Chrome Extension v1.2.9 Live Demo */}
        <section
          id="extension"
          data-nav-id="extension"
          className="py-20 sm:py-24 bg-[#EFECE4] border-y border-[#E4E0D7]"
        >
          <div className="max-w-[1160px] mx-auto px-5 sm:px-6 grid lg:grid-cols-2 gap-12 items-center">
            <div className="wrl-reveal rounded-[24px] border border-[#E4E0D7] bg-[#FBFAF7] p-4 shadow-[0_20px_50px_rgba(28,28,30,0.09)]">
              <div className="flex items-center justify-between gap-2 pb-3 mb-4 border-b border-[#E4E0D7]">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#B7341F]/65" />
                  <span className="w-2.5 h-2.5 rounded-full bg-[#8A5A12]/55" />
                  <span className="w-2.5 h-2.5 rounded-full bg-[#3D6B45]/65" />
                  <span className="ml-2 px-3 py-1 rounded-md bg-white border border-[#E4E0D7] text-[10px] text-[#5F5E5A]">
                    my.greenhouse.io/jobs/{extRoleIdx === 0 ? 'ai-systems' : 'data-intern'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleExtSwitchRole}
                  className="text-[10px] font-semibold px-2.5 py-1 rounded-full bg-white border border-[#E4E0D7] text-[#1C1C1E] hover:border-[#B7341F] cursor-pointer"
                >
                  Switch role ↻
                </button>
              </div>

              <div className="grid sm:grid-cols-[1fr_176px] gap-3 items-start">
                {/* Mock Greenhouse Form */}
                <div className="rounded-[14px] border border-[#E4E0D7] bg-white p-4 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <strong className="text-[13px] text-[#1C1C1E]">{extTitle}</strong>
                    <span className="text-[9px] px-2 py-0.5 rounded bg-[#F7F5F0] text-[#5F5E5A]">
                      Portal detected
                    </span>
                  </div>

                  {/* Green Prefill Fields */}
                  <div
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] border transition-all ${
                      extPrefilled
                        ? 'border-[#3D6B45]/35 border-l-4 border-l-[#3D6B45] bg-[#3D6B45]/6 text-[#1C1C1E]'
                        : 'border-[#E4E0D7] text-[#5F5E5A]'
                    }`}
                  >
                    <span className="block text-[9px] opacity-70">Full Name</span>
                    {extPrefilled ? 'Wajid Iqbal' : 'Waiting for facts…'}
                  </div>

                  {/* Amber AI Draft Field */}
                  <div
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] border transition-all ${
                      extPrefilled
                        ? 'border-[#8A5A12]/35 border-l-4 border-l-[#8A5A12] bg-[#8A5A12]/8 text-[#1C1C1E]'
                        : 'border-[#E4E0D7] text-[#5F5E5A]'
                    }`}
                  >
                    <span className="block text-[9px] opacity-70">
                      Why this team? {extPrefilled ? '· AI draft — review first' : ''}
                    </span>
                    {extPrefilled
                      ? 'Built REENO Chatbot & fast LLM pipelines you can inspect live.'
                      : 'Open-ended question…'}
                  </div>

                  {/* Sensitive Guarded Fields */}
                  <div className="rounded-lg px-2.5 py-1.5 text-[10px] border border-dashed border-[#D8D4CA] bg-[#FBFAF7] text-[#5F5E5A]">
                    Gender / Expected CTC / Work Visa · <b>Untouched (You decide)</b>
                  </div>

                  {/* 3-Card In-Memory Resume Upload Strip */}
                  <div className="pt-1">
                    <span className="block text-[9px] font-bold uppercase tracking-[0.1em] text-[#5F5E5A] mb-1.5">
                      In-Memory Attach (Zero Downloads):
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {['Tailored', 'Best Resume', 'Last Uploaded'].map((card) => (
                        <button
                          key={card}
                          type="button"
                          onClick={() => handleExtAttach(card)}
                          className={`py-1.5 px-1 rounded-lg border text-[10px] font-semibold cursor-pointer transition-all ${
                            extAttachedCard === card
                              ? 'bg-[#3D6B45] text-white border-[#3D6B45]'
                              : 'bg-[#FBFAF7] text-[#1C1C1E] border-[#E4E0D7] hover:border-[#B7341F]'
                          }`}
                        >
                          {extAttachedCard === card ? `✓ ${card}` : card}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Pinned WRESUME Extension Widget */}
                <div className="rounded-[14px] border border-[#E4E0D7] bg-white p-3.5 shadow-sm">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.08em] text-[#1C1C1E]">
                    <BrandMark size={16} />
                    <span>WRESUME</span>
                  </div>

                  <div className="flex items-center justify-between py-3 border-b border-[#EFECE4]">
                    <div>
                      <small className="block text-[9px] text-[#5F5E5A]">
                        {extScanning ? 'READING JD' : 'ROLE MATCH'}
                      </small>
                      <small className="block text-[10px] font-semibold text-[#3D6B45]">
                        {extScanning ? 'JEV analyzing…' : 'Worth applying'}
                      </small>
                    </div>
                    {extScanning ? (
                      <span className="w-6 h-6 rounded-full border-2 border-[#E4E0D7] border-t-[#B7341F] wrl-spin" />
                    ) : (
                      <strong className="font-heading text-[22px] font-semibold text-[#B7341F]">
                        {extScore}%
                      </strong>
                    )}
                  </div>

                  <div className="text-[10px] text-[#5F5E5A] space-y-1.5 py-2.5">
                    <div>
                      <span className="text-[#3D6B45] font-bold">✓</span> HTML-aware portal check
                    </div>
                    <div>
                      <span className="text-[#3D6B45] font-bold">✓</span> 1s SPA role watcher
                    </div>
                    <div>
                      <span className="text-[#3D6B45] font-bold">✓</span> `?doc=letter` isolated
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleExtPrefill}
                    className="w-full py-2 rounded-lg bg-[#1C1C1E] text-[#F7F5F0] text-[10px] font-bold tracking-[0.06em] hover:bg-[#B7341F] transition-colors cursor-pointer"
                  >
                    PREFILL EMPTY FIELDS
                  </button>
                  <p className="text-[9px] text-center text-[#5F5E5A] mt-2 mb-0 min-h-[24px]">
                    {extStatus}
                  </p>
                </div>
              </div>
            </div>

            <div className="wrl-reveal wrl-delay-1">
              <div className="inline-flex items-center gap-2.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[#B7341F]">
                <span className="w-6 h-px bg-[#B7341F]" />
                03 / Right Where You Apply
              </div>
              <h2 className="font-heading text-[36px] sm:text-[52px] leading-[1.04] tracking-[-0.02em] font-semibold mt-4 mb-4">
                Less tab-hopping.{' '}
                <span className="italic font-normal text-[#B7341F]">More moving forward.</span>
              </h2>
              <p className="text-[15px] leading-[1.75] text-[#5F5E5A]">
                Our Chrome Extension stays quiet on YouTube or general browsing via JEV HTML page
                classification, wakes up on job portals with an active JD-reading spinner, pre-cooks
                your 3 resume cards, and fills safe facts in Green and AI drafts in Amber.
              </p>
              <div className="grid gap-2.5 mt-6 text-[13px] text-[#5F5E5A]">
                <div>✓ Click &ldquo;Switch role&rdquo; or &ldquo;Prefill empty fields&rdquo; on the left to test the real flow.</div>
                <div>✓ Attaches selectable PDF bytes straight from RAM—zero desktop clutter.</div>
                <div>✓ You review and hit Submit. WRESUME never submits forms for you.</div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 04: Guided Human Cover Letter */}
        <section className="py-20 sm:py-24">
          <div className="max-w-[1160px] mx-auto px-5 sm:px-6 grid lg:grid-cols-[0.92fr_1.08fr] gap-12 items-center">
            <div className="wrl-reveal">
              <div className="inline-flex items-center gap-2.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[#B7341F]">
                <span className="w-6 h-px bg-[#B7341F]" />
                04 / Your Voice Matters
              </div>
              <h2 className="font-heading text-[36px] sm:text-[52px] leading-[1.04] tracking-[-0.02em] font-semibold mt-4 mb-4">
                AI can help write.{' '}
                <span className="italic font-normal text-[#B7341F]">You bring the human.</span>
              </h2>
              <p className="text-[15px] leading-[1.75] text-[#5F5E5A]">
                WRESUME explains what a job post actually needs in 2–4 crisp bullets first, asks what
                is on your mind for the role, and shapes a clean single-greeting cover letter around
                your genuine perspective.
              </p>

              <div className="mt-5 flex flex-wrap gap-2">
                {(Object.keys(TONE_DEMOS) as ToneKey[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setToneKey(key)}
                    aria-pressed={toneKey === key}
                    className={`px-3.5 py-2 rounded-full border text-[12px] cursor-pointer transition-all ${
                      toneKey === key
                        ? 'border-[#B7341F] bg-[#B7341F]/10 text-[#B7341F] font-semibold'
                        : 'border-[#E4E0D7] bg-white text-[#5F5E5A] hover:border-[#1C1C1E]'
                    }`}
                  >
                    {TONE_DEMOS[key].label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setIncludeThought((v) => !v)}
                className="mt-4 inline-flex items-center gap-2 text-[12px] font-semibold text-[#1C1C1E] px-3.5 py-2 rounded-[12px] bg-[#FBFAF7] border border-[#E4E0D7] hover:border-[#8A5A12] cursor-pointer"
              >
                <span className="text-[#8A5A12]">✎ Your mindset prompt:</span>
                <span className="font-normal text-[#5F5E5A]">
                  {includeThought ? activeTone.thought : 'Click to weave your note back in'}
                </span>
              </button>
            </div>

            <div className="wrl-reveal wrl-delay-1">
              <div className="rounded-[8px] border border-[#E4E0D7] bg-white p-7 sm:p-9 shadow-[0_24px_64px_rgba(28,28,30,0.11)] rotate-1">
                <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.12em] text-[#5F5E5A] pb-3 border-b border-[#EFECE4]">
                  <span>Guided Cover Letter · {activeTone.label}</span>
                  <span className="text-[#3D6B45] font-semibold">Single greeting ✓</span>
                </div>
                <h3 className="font-serif text-[25px] text-[#1C1C1E] font-normal mt-6 mb-4">
                  {activeTone.heading}
                </h3>
                <p className="font-serif text-[13px] leading-[1.85] text-[#5F5E5A] mb-3">
                  Hello Hiring Team,
                </p>
                <p className="font-serif text-[13px] leading-[1.85] text-[#1C1C1E] mb-3">
                  {activeTone.p1}
                </p>
                {includeThought && (
                  <p className="font-serif text-[13px] leading-[1.85] text-[#8A5A12] bg-[#8A5A12]/8 border-l-2 border-[#8A5A12] pl-3 py-1 mb-3">
                    [From your note] {activeTone.thought}
                  </p>
                )}
                <p className="font-serif text-[13px] leading-[1.85] text-[#5F5E5A] mb-5">
                  {activeTone.p2}
                </p>
                <div className="font-serif italic text-[17px] text-[#1C1C1E]">
                  Regards, Wajid Iqbal
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 05: Interactive Portfolio (Real Rip-Open Booster Pack + 3D Vermilion Book) */}
        <section
          id="portfolio"
          data-nav-id="portfolio"
          className="py-20 sm:py-24 bg-[#EFECE4] border-y border-[#E4E0D7]"
        >
          <div className="max-w-[1160px] mx-auto px-5 sm:px-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10 wrl-reveal">
              <div className="max-w-[620px]">
                <div className="inline-flex items-center gap-2.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[#B7341F]">
                  <span className="w-6 h-px bg-[#B7341F]" />
                  05 / More Than a PDF
                </div>
                <h2 className="font-heading text-[36px] sm:text-[52px] leading-[1.04] tracking-[-0.02em] font-semibold mt-4 mb-3">
                  Your work deserves{' '}
                  <span className="italic font-normal text-[#B7341F]">a better reveal.</span>
                </h2>
                <p className="text-[15px] text-[#5F5E5A] m-0">
                  Switch live between our collectible tear-open Booster Pack and 3D Vermilion
                  Hardcover Flip-Book—both powered directly by your verified career vault.
                </p>
              </div>

              <div className="inline-flex gap-1.5 p-1.5 rounded-full bg-[#E4E0D7] self-start">
                {[
                  ['booster', 'Booster Pack'],
                  ['notebook', '3D Flip-Book'],
                ].map(([theme, label]) => (
                  <button
                    key={theme}
                    type="button"
                    onClick={() => {
                      setPortfolioTheme(theme as 'booster' | 'notebook');
                    }}
                    aria-pressed={portfolioTheme === theme}
                    className={`px-4 py-2 rounded-full text-[12px] cursor-pointer transition-all ${
                      portfolioTheme === theme
                        ? 'bg-white text-[#1C1C1E] font-semibold shadow-sm'
                        : 'text-[#5F5E5A] hover:text-[#1C1C1E]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="wrl-reveal relative min-h-[420px] rounded-[26px] border border-[#D8D4CA] bg-[#F7F5F0] overflow-hidden grid place-items-center p-6 sm:p-10">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute w-[430px] h-[430px] rounded-full border border-[#E4E0D7]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute w-[300px] h-[300px] rounded-full border border-dashed border-[#D8D4CA]"
              />

              {portfolioTheme === 'booster' ? (
                <div className="relative z-10 flex flex-col items-center gap-6 w-full max-w-[760px]">
                  {packState !== 'opened' ? (
                    <div
                      onClick={handleRipPack}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') handleRipPack();
                      }}
                      className={`wrl-pack-foil relative w-[245px] h-[315px] rounded-[18px] p-4 border border-white/90 bg-gradient-to-br from-white/90 via-[#FBFAF7]/80 to-[#EFECE4]/85 shadow-[0_24px_60px_rgba(28,28,30,0.16)] cursor-pointer transition-transform duration-300 hover:scale-[1.03] -rotate-3 ${
                        packState === 'tearing' ? 'pack-crumble-toss-anim' : ''
                      }`}
                    >
                      {/* Tear Strip Seal */}
                      <div
                        className={`absolute -top-3 left-1/2 -translate-x-1/2 px-4 py-1 rounded-md bg-[#1C1C1E] text-[#F7F5F0] text-[9px] font-bold tracking-[0.18em] shadow-md ${
                          packState === 'tearing' ? 'pack-tear-strip-anim' : ''
                        }`}
                      >
                        WRESUME · TEAR
                      </div>
                      <div className="h-full rounded-[12px] border border-[#E4E0D7] bg-white/60 p-4 flex flex-col justify-between">
                        <div className="flex items-center justify-between text-[9px] font-bold uppercase tracking-[0.14em] text-[#B7341F]">
                          <span>Edition 001</span>
                          <span>Tap to rip</span>
                        </div>
                        <div className="text-center my-auto">
                          <BrandMark size={52} className="mx-auto mb-3" />
                          <strong className="font-heading block text-[26px] leading-tight text-[#1C1C1E]">
                            Career Pack
                          </strong>
                          <span className="text-[12px] text-[#5F5E5A]">Verified Projects & Proof</span>
                        </div>
                        <div className="text-[9px] text-center uppercase tracking-[0.15em] text-[#5F5E5A]">
                          Collect · Build · Grow
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="pack-deck-rise-anim grid sm:grid-cols-3 gap-4 w-full">
                      {[
                        {
                          tag: '01 / PROJECT CARD',
                          title: 'REENO Chatbot',
                          body: 'Persona chatbot on LangChain + Groq deployed live with stateful memory.',
                          accent: '#B7341F',
                        },
                        {
                          tag: '02 / EXPERIENCE',
                          title: 'LLM Trainer · Turing',
                          body: 'Evaluated & refined structured AI coding outputs with reproducible rubrics.',
                          accent: '#3D6B45',
                        },
                        {
                          tag: '03 / CREDENTIALS',
                          title: 'IIT Guwahati',
                          body: 'B.Sc. (Hons.) Data Science & AI · Python, SQL, FastAPI, Next.js.',
                          accent: '#264A73',
                        },
                      ].map((card) => (
                        <div
                          key={card.title}
                          className="rounded-[18px] border border-[#E4E0D7] bg-white p-5 shadow-[0_14px_34px_rgba(28,28,30,0.09)] flex flex-col justify-between min-h-[210px] hover:-translate-y-1 transition-transform"
                        >
                          <small
                            className="text-[9px] font-bold uppercase tracking-[0.14em]"
                            style={{ color: card.accent }}
                          >
                            {card.tag}
                          </small>
                          <div>
                            <h4 className="font-heading text-[20px] font-semibold text-[#1C1C1E] my-2">
                              {card.title}
                            </h4>
                            <p className="text-[12px] leading-[1.6] text-[#5F5E5A] m-0">{card.body}</p>
                          </div>
                          <span className="text-[10px] font-semibold text-[#3D6B45] mt-3">
                            ✓ Synced from Vault
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleRipPack}
                    className="min-h-[40px] px-5 rounded-full bg-[#1C1C1E] text-[#F7F5F0] text-[12px] font-semibold hover:bg-[#B7341F] transition-colors cursor-pointer"
                  >
                    {packState === 'opened' ? 'Seal pack again ↻' : 'Rip open Booster Pack ✦'}
                  </button>
                </div>
              ) : (
                <div className="relative z-10 flex flex-col items-center gap-6">
                  <div className="wrl-mini-book-wrap py-2">
                    <div
                      onClick={() => setBookOpen((b) => !b)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') setBookOpen((b) => !b);
                      }}
                      className={`wrl-mini-book cursor-pointer ${bookOpen ? 'is-open' : ''}`}
                    >
                      {/* Hardcover Front (Vermilion) */}
                      <div className="wrl-mini-cover">
                        <div className="wrl-mini-face bg-[#B7341F] text-[#F7F5F0] p-6 flex flex-col justify-between shadow-[0_18px_40px_rgba(28,28,30,0.22)] border-l-4 border-[#8A2212]">
                          <span className="text-[9px] font-bold uppercase tracking-[0.16em] opacity-80">
                            HARDCOVER PORTFOLIO
                          </span>
                          <div>
                            <strong className="font-heading block text-[28px] leading-tight">
                              Wajid Iqbal
                            </strong>
                            <span className="text-[12px] opacity-85">
                              Data Science &amp; AI Builder
                            </span>
                          </div>
                          <span className="text-[10px] font-semibold tracking-[0.08em]">
                            {bookOpen ? 'Close cover' : 'Tap cover to turn page →'}
                          </span>
                        </div>

                        {/* Inner Left Spread */}
                        <div className="wrl-mini-face wrl-mini-face-back bg-[#FBFAF7] border border-[#E4E0D7] p-5 flex flex-col justify-between shadow-inner">
                          <div>
                            <small className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#B7341F]">
                              01 / EDUCATION
                            </small>
                            <h4 className="font-heading text-[17px] font-semibold text-[#1C1C1E] mt-2 mb-1">
                              IIT Guwahati
                            </h4>
                            <p className="text-[11px] text-[#5F5E5A] m-0">
                              B.Sc. (Hons.) Data Science &amp; AI · Verified Vault Record
                            </p>
                          </div>
                          <div className="space-y-1.5">
                            <div className="h-1.5 rounded bg-[#E4E0D7] w-full" />
                            <div className="h-1.5 rounded bg-[#E4E0D7] w-4/5" />
                            <div className="h-1.5 rounded bg-[#E4E0D7] w-3/5" />
                          </div>
                          <span className="text-[9px] text-[#5F5E5A]">← Tap left page to close</span>
                        </div>
                      </div>

                      {/* Inner Right Spread */}
                      <div className="w-full h-full rounded-[6px_14px_14px_6px] bg-white border border-[#E4E0D7] p-5 flex flex-col justify-between shadow-[0_18px_45px_rgba(28,28,30,0.14)]">
                        <div>
                          <small className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#3D6B45]">
                            02 / FEATURED PROJECTS
                          </small>
                          <h4 className="font-heading text-[17px] font-semibold text-[#1C1C1E] mt-2 mb-1">
                            REENO Chatbot
                          </h4>
                          <p className="text-[11px] text-[#5F5E5A] leading-[1.55] m-0">
                            Persona chatbot on LangChain + Groq deployed live alongside JD Fit
                            Scorer &amp; Census Dashboard.
                          </p>
                        </div>
                        <span className="text-[10px] font-semibold text-[#B7341F]">
                          WRESUME Living Portfolio
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setBookOpen((b) => !b)}
                    className="min-h-[40px] px-5 rounded-full bg-[#1C1C1E] text-[#F7F5F0] text-[12px] font-semibold hover:bg-[#B7341F] transition-colors cursor-pointer"
                  >
                    {bookOpen ? 'Close 3D Notebook ←' : 'Open 3D Flip-Book →'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Audiences */}
        <section className="py-20 sm:py-24">
          <div className="max-w-[1160px] mx-auto px-5 sm:px-6">
            <div className="max-w-[650px] mb-12 wrl-reveal">
              <div className="inline-flex items-center gap-2.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[#B7341F]">
                <span className="w-6 h-px bg-[#B7341F]" />
                Built to Scale With You
              </div>
              <h2 className="font-heading text-[36px] sm:text-[52px] leading-[1.04] tracking-[-0.02em] font-semibold mt-4 mb-3">
                Wherever you are{' '}
                <span className="italic font-normal text-[#5F5E5A]">in your career.</span>
              </h2>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <article className="wrl-reveal rounded-[24px] border border-[#E4E0D7] bg-white p-8 relative overflow-hidden">
                <span className="text-[10px] font-bold tracking-[0.16em] text-[#B7341F]">
                  01 / STUDENTS &amp; BUILDERS
                </span>
                <h3 className="font-heading text-[26px] font-semibold mt-6 mb-2 text-[#1C1C1E]">
                  Turn scattered coursework &amp; repos into proof.
                </h3>
                <p className="text-[14px] leading-[1.7] text-[#5F5E5A] m-0 max-w-[400px]">
                  Pull GitHub READMEs, Kaggle notebooks, hackathons, and internships into one living
                  profile before placement season hits.
                </p>
              </article>

              <article className="wrl-reveal wrl-delay-1 rounded-[24px] border border-[#E4E0D7] bg-[#FBFAF7] p-8 relative overflow-hidden">
                <span className="text-[10px] font-bold tracking-[0.16em] text-[#3D6B45]">
                  02 / WORKING PROFESSIONALS
                </span>
                <h3 className="font-heading text-[26px] font-semibold mt-6 mb-2 text-[#1C1C1E]">
                  Switch roles without rebuilding from zero.
                </h3>
                <p className="text-[14px] leading-[1.7] text-[#5F5E5A] m-0 max-w-[400px]">
                  Track waiting replies across Gmail accounts, tailor metrics per role in seconds,
                  and share a clean portfolio link anywhere.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="relative overflow-hidden py-24 bg-[#1C1C1E] text-[#F7F5F0] text-center">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 -top-72 -translate-x-1/2 w-[540px] h-[540px] rounded-full border border-[#B7341F]/30"
            style={{
              boxShadow:
                '0 0 0 60px rgba(183,52,31,0.06), 0 0 0 120px rgba(183,52,31,0.03)',
            }}
          />
          <div className="relative max-w-[740px] mx-auto px-5">
            <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#E4573D]">
              Your Career, Connected
            </span>
            <h2 className="font-heading text-[40px] sm:text-[62px] leading-[1.03] font-semibold mt-4 mb-4">
              Keep your story moving forward.
            </h2>
            <p className="text-[15px] sm:text-[16px] text-[#CFCBC2] max-w-[480px] mx-auto mb-8 leading-[1.7]">
              One trusted vault on web, mobile, and Chrome for every role you apply to next.
            </p>
            <Link
              href={entryHref}
              className="inline-flex items-center gap-2.5 min-h-[52px] px-7 rounded-full bg-[#B7341F] text-[#F7F5F0] text-[15px] font-semibold hover:bg-[#F7F5F0] hover:text-[#1C1C1E] transition-all shadow-lg"
            >
              <span>{isSignedIn ? 'Return to Cockpit' : 'Get started with WRESUME'}</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" data-nav-id="faq" className="py-20 sm:py-24">
          <div className="max-w-[1160px] mx-auto px-5 sm:px-6 grid lg:grid-cols-[0.75fr_1.25fr] gap-12">
            <div className="wrl-reveal">
              <div className="inline-flex items-center gap-2.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[#B7341F]">
                <span className="w-6 h-px bg-[#B7341F]" />
                Clear Answers
              </div>
              <h2 className="font-heading text-[36px] sm:text-[46px] leading-[1.06] font-semibold mt-4 mb-3">
                Good questions.{' '}
                <span className="italic font-normal text-[#5F5E5A]">Honest design.</span>
              </h2>
              <p className="text-[14px] text-[#5F5E5A]">
                How WRESUME stays fast, accurate, and grounded in your real work.
              </p>
            </div>

            <div className="border-t border-[#E4E0D7] wrl-reveal wrl-delay-1">
              {FAQ_ITEMS.map((item) => (
                <details key={item.q} className="group border-b border-[#E4E0D7]">
                  <summary className="list-none cursor-pointer py-5 flex items-center justify-between gap-4 text-[15px] font-semibold text-[#1C1C1E]">
                    <span>{item.q}</span>
                    <span className="text-[20px] font-light text-[#B7341F] transition-transform duration-200 group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className="text-[14px] leading-[1.7] text-[#5F5E5A] pb-5 pr-6 m-0">
                    {item.a}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-[#EFECE4] border-t border-[#E4E0D7] py-8">
        <div className="max-w-[1160px] mx-auto px-5 sm:px-6 flex flex-wrap items-center justify-between gap-4">
          <Link href="#top" className="inline-flex items-center gap-2">
            <BrandMark size={22} />
            <span className="font-heading text-[14px] font-semibold tracking-[0.1em] text-[#1C1C1E]">
              WRESUME
            </span>
          </Link>
          <span className="text-[12px] text-[#5F5E5A]">One career profile. Always up to date.</span>
          <div className="flex items-center gap-5 text-[12px] font-medium text-[#5F5E5A]">
            <a href="#why" className="hover:text-[#1C1C1E]">
              Why WRESUME
            </a>
            <a href="#portfolio" className="hover:text-[#1C1C1E]">
              Portfolio
            </a>
            <Link href={entryHref} className="text-[#B7341F] font-semibold hover:underline">
              {entryLabel} →
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
