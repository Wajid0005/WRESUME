'use client';

import { useEffect, useState } from 'react';
import { AppShell, WBadge } from '@/components/AppShell';
import {
  CardPackPortfolio,
  type PortfolioLiveStats,
} from '@/components/portfolio/CardPackPortfolio';
import {
  FlipBookPortfolio,
  type PortfolioDisplayConfig,
} from '@/components/portfolio/FlipBookPortfolio';
import {
  DEFAULT_PORTFOLIO_THEME,
  isValidPortfolioTheme,
  PORTFOLIO_THEME_STORAGE_KEY,
  PORTFOLIO_THEMES,
  type PortfolioThemeId,
} from '@/lib/portfolio/themes';
import { EMPTY_VAULT, type VaultData } from '@/types/vault';

export default function PortfolioPage() {
  const [config, setConfig] = useState<PortfolioDisplayConfig | null>(null);
  const [vault, setVault] = useState<VaultData>(EMPTY_VAULT);
  const [sourcesCount, setSourcesCount] = useState(0);
  const [liveStats, setLiveStats] = useState<PortfolioLiveStats>({
    githubActions: 0,
    leetcodeSolved: 0,
  });
  const [activeTheme, setActiveTheme] = useState<PortfolioThemeId>(
    DEFAULT_PORTFOLIO_THEME,
  );
  const [introDraft, setIntroDraft] = useState('');
  const [slugDraft, setSlugDraft] = useState('');
  const [isSavingIntro, setIsSavingIntro] = useState(false);
  const [isGeneratingIntro, setIsGeneratingIntro] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/portfolio')
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? 'Failed to load portfolio');
        return json as {
          portfolio: PortfolioDisplayConfig;
          vault: VaultData;
          sourcesCount?: number;
          liveStats?: PortfolioLiveStats;
        };
      })
      .then((json) => {
        if (active) {
          const savedTheme =
            typeof window !== 'undefined'
              ? window.localStorage.getItem(PORTFOLIO_THEME_STORAGE_KEY)
              : null;
          if (isValidPortfolioTheme(savedTheme)) {
            setActiveTheme(savedTheme);
          }
          setConfig(json.portfolio);
          setVault(json.vault);
          setSourcesCount(json.sourcesCount ?? 0);
          if (json.liveStats) setLiveStats(json.liveStats);
          setIntroDraft(json.portfolio?.intro ?? '');
          setSlugDraft(json.portfolio?.slug ?? '');
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Failed to load portfolio.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const updateConfig = async (patch: Partial<PortfolioDisplayConfig>) => {
    if (!config) return;
    const next = { ...config, ...patch };
    setConfig(next);
    const res = await fetch('/api/portfolio', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
    if (res.ok) {
      setNotice('Portfolio settings saved.');
    }
  };

  const handleSaveText = async () => {
    setIsSavingIntro(true);
    setNotice(null);
    try {
      await updateConfig({
        intro: introDraft.trim(),
        slug: slugDraft.trim() || null,
      });
    } finally {
      setIsSavingIntro(false);
    }
  };

  const handleGenerateIntro = async () => {
    setIsGeneratingIntro(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/portfolio/intro', { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'AI intro failed.');
      setIntroDraft(json.intro);
      setConfig((prev) => (prev ? { ...prev, intro: json.intro } : prev));
      setNotice(`Generated bio using ${json.providerUsed} from verified facts.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to generate AI intro.',
      );
    } finally {
      setIsGeneratingIntro(false);
    }
  };

  return (
    <AppShell>
      <div className="flex flex-col gap-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-heading text-[34px] md:text-[42px] font-semibold leading-tight text-[#1C1C1E]">
              Portfolio
            </h1>
            <p className="text-[14px] text-[#5F5E5A] mt-0.5">
              Interactive 3D flip-book built live from your verified facts.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {config ? (
              <button
                type="button"
                onClick={() => setFullscreen(true)}
                className="min-h-[44px] px-4 rounded-[14px] bg-[#1C1C1E] text-[#F7F5F0] text-[13px] font-semibold hover:bg-[#1C1C1E]/90 cursor-pointer"
              >
                Fullscreen Folio
              </button>
            ) : null}
            <WBadge />
          </div>
        </header>

        {error ? (
          <div className="rounded-[20px] bg-[#FFFFFF] border border-[#B7341F]/30 p-4 text-[14px] text-[#B7341F]">
            {error}
          </div>
        ) : null}

        {notice ? (
          <div className="rounded-[16px] bg-[#FFFFFF] border border-[#3D6B45]/35 px-4 py-2.5 text-[13px] text-[#3D6B45]">
            {notice}
          </div>
        ) : null}

        {/* Portfolio Style Chooser (Notebook Book vs Booster Pack + Future Designs) */}
        <section
          aria-label="Choose portfolio design"
          className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7]/80 p-3 flex flex-col gap-2"
        >
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#5F5E5A]">
              Portfolio Presentation Style
            </span>
            <span className="text-[11.5px] font-semibold text-[#3D6B45]">
              Active: {PORTFOLIO_THEMES.find((t) => t.id === activeTheme)?.name}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {PORTFOLIO_THEMES.map((theme) => {
              const selected = theme.id === activeTheme;
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => {
                    setActiveTheme(theme.id);
                    if (typeof window !== 'undefined') {
                      window.localStorage.setItem(
                        PORTFOLIO_THEME_STORAGE_KEY,
                        theme.id,
                      );
                    }
                    setNotice(`Switched portfolio design to "${theme.name}".`);
                  }}
                  className={`rounded-[14px] px-4 py-3 text-left border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                    selected
                      ? 'bg-[#1C1C1E] text-[#F7F5F0] border-[#1C1C1E]'
                      : 'bg-[#F7F5F0] text-[#1C1C1E] border-[#E4E0D7] hover:border-[#1C1C1E]/40'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-heading text-[16px] font-semibold leading-tight">
                      {theme.name}
                    </div>
                    <div
                      className={`text-[12px] mt-0.5 truncate ${
                        selected ? 'text-[#CFCBC2]' : 'text-[#5F5E5A]'
                      }`}
                    >
                      {theme.tagline}
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold shrink-0 ${
                      selected
                        ? 'bg-[#B7341F] text-[#F7F5F0]'
                        : 'bg-[#FFFFFF] border border-[#E4E0D7] text-[#5F5E5A]'
                    }`}
                  >
                    {selected ? 'Active ✓' : theme.badge}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Interactive Showcase Preview */}
        {config ? (
          <section className="rounded-[24px] bg-[#EFECE3]/60 border border-[#E4E0D7] p-4 sm:p-6">
            {activeTheme === 'card-pack' ? (
              <CardPackPortfolio
                vault={vault}
                config={{
                  ...config,
                  intro: introDraft,
                }}
                sourcesCount={sourcesCount}
                liveStats={liveStats}
              />
            ) : (
              <FlipBookPortfolio
                vault={vault}
                config={{
                  ...config,
                  intro: introDraft,
                }}
                sourcesCount={sourcesCount}
              />
            )}
          </section>
        ) : (
          <div className="rounded-[20px] bg-[#FFFFFF] p-8 text-[14px] text-[#5F5E5A]">
            Preparing your portfolio showcase...
          </div>
        )}

        {/* Controls: Intro, Section Filters & Visibility */}
        {config ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['show_projects', 'Projects'],
                  ['show_experience', 'Experience'],
                  ['show_education', 'Education'],
                  ['show_proof', 'Proof'],
                ] as const
              ).map(([field, label]) => {
                const enabled = config[field];
                return (
                  <button
                    key={field}
                    type="button"
                    onClick={() => updateConfig({ [field]: !enabled })}
                    className={`min-h-[42px] px-4 rounded-full text-[13px] font-semibold cursor-pointer border transition-colors ${
                      enabled
                        ? 'bg-[#1C1C1E] text-[#F7F5F0] border-[#1C1C1E]'
                        : 'bg-[#FFFFFF] text-[#5F5E5A] border-[#E4E0D7]'
                    }`}
                  >
                    {label} {enabled ? '✓' : 'off'}
                  </button>
                );
              })}
            </div>

            <section className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7]/80 p-5 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-[15px]">
                    Book Opening Bio (Page 01)
                  </div>
                  <div className="text-[12.5px] text-[#5F5E5A]">
                    Edit your intro or let AI write one strictly from your verified profile.
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isGeneratingIntro}
                  onClick={handleGenerateIntro}
                  className="min-h-[38px] px-3.5 rounded-[12px] bg-[#B7341F] text-[#F7F5F0] text-[12.5px] font-semibold hover:bg-[#B7341F]/90 disabled:opacity-50 cursor-pointer"
                >
                  {isGeneratingIntro ? 'Writing...' : 'Write intro with AI'}
                </button>
              </div>
              <textarea
                rows={3}
                value={introDraft}
                onChange={(e) => setIntroDraft(e.target.value)}
                placeholder="Short 2-sentence bio shown on Page 01 of your Flip Book..."
                className="w-full rounded-[12px] border border-[#D8D4CA] px-3.5 py-2.5 text-[14px] text-[#1C1C1E] focus:outline-none focus:border-[#1C1C1E]"
              />
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <input
                  type="text"
                  value={slugDraft}
                  onChange={(e) => setSlugDraft(e.target.value)}
                  placeholder="Custom handle / slug (e.g. wajid-iqbal)"
                  className="flex-1 h-[42px] rounded-[12px] border border-[#D8D4CA] px-3 text-[13px] text-[#1C1C1E] focus:outline-none focus:border-[#1C1C1E]"
                />
                <button
                  type="button"
                  disabled={isSavingIntro}
                  onClick={handleSaveText}
                  className="h-[42px] px-5 rounded-[12px] bg-[#1C1C1E] text-[#F7F5F0] text-[13px] font-semibold hover:bg-[#1C1C1E]/90 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {isSavingIntro ? 'Saving...' : 'Save portfolio'}
                </button>
              </div>
            </section>

            <section className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7]/80 p-5 flex items-center justify-between gap-4">
              <div>
                <div className="font-semibold text-[15px]">
                  Public visibility
                </div>
                <div className="text-[13px] text-[#5F5E5A]">
                  {config.is_public
                    ? 'Marked ready for public /u/ link hosting'
                    : 'Private — only you can view this flip-book right now'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={config.is_public}
                onClick={() => updateConfig({ is_public: !config.is_public })}
                className={`w-[54px] h-[32px] rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
                  config.is_public ? 'bg-[#3D6B45]' : 'bg-[#D8D4CA]'
                }`}
              >
                <span
                  className={`block w-6 h-6 rounded-full bg-[#FFFFFF] transition-transform ${
                    config.is_public ? 'translate-x-[22px]' : 'translate-x-0'
                  }`}
                />
              </button>
            </section>
          </div>
        ) : null}
      </div>

      {/* Fullscreen Showcase Modal */}
      {fullscreen && config ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Fullscreen Flip Book Showcase"
          className="fixed inset-0 z-50 bg-[#F7F5F0] flex flex-col justify-between p-4 sm:p-6 overflow-y-auto"
        >
          <div className="flex items-center justify-between gap-3 max-w-[900px] w-full mx-auto">
            <div className="font-heading text-[20px] font-semibold text-[#1C1C1E]">
              {vault.basics.fullName || 'Portfolio Folio'}
            </div>
            <button
              type="button"
              onClick={() => setFullscreen(false)}
              className="min-h-[44px] px-4 rounded-[12px] bg-[#1C1C1E] text-[#F7F5F0] text-[13px] font-semibold cursor-pointer"
            >
              Exit Fullscreen
            </button>
          </div>

          <div className="my-auto py-4">
            {activeTheme === 'card-pack' ? (
              <CardPackPortfolio
                vault={vault}
                config={{
                  ...config,
                  intro: introDraft,
                }}
                sourcesCount={sourcesCount}
                liveStats={liveStats}
              />
            ) : (
              <FlipBookPortfolio
                vault={vault}
                config={{
                  ...config,
                  intro: introDraft,
                }}
                sourcesCount={sourcesCount}
              />
            )}
          </div>

          <div className="text-center text-[12px] text-[#5F5E5A]">
            {activeTheme === 'card-pack'
              ? 'Swipe top seam to unwrap, then drag or tap cards to reveal'
              : 'Use ← / → arrow keys or tap any page edge to flip'}
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
