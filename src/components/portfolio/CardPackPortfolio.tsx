'use client';

import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import type { PortfolioDisplayConfig } from '@/components/portfolio/FlipBookPortfolio';
import type { VaultData } from '@/types/vault';

type PackStage = 'sealed' | 'tearing' | 'discarding' | 'revealed';

export interface PortfolioLiveStats {
  githubActions: number;
  leetcodeSolved: number;
}

interface CollectibleCard {
  id: string;
  number: string;
  category: string;
  accentHex: string;
  tintBg: string;
  badgeText: string;
  render: (goNext: () => void) => ReactNode;
}

function CardHeader({
  category,
  badge,
  accentHex,
}: {
  category: string;
  badge: string;
  accentHex: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#E4E0D7]">
      <div className="flex items-center gap-2 min-w-0">
        <span
          style={{ backgroundColor: accentHex }}
          className="w-6 h-6 rounded-[7px] text-[#F7F5F0] font-heading text-[12px] font-semibold flex items-center justify-center shrink-0"
        >
          W
        </span>
        <span className="text-[11px] font-bold uppercase tracking-[1.2px] text-[#1C1C1E] truncate">
          {category}
        </span>
      </div>
      <span className="rounded-full bg-[#F7F5F0] border border-[#E4E0D7] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#5F5E5A] shrink-0">
        {badge}
      </span>
    </div>
  );
}

export function CardPackPortfolio({
  vault,
  config,
  sourcesCount = 0,
  liveStats,
}: {
  vault: VaultData;
  config: PortfolioDisplayConfig;
  sourcesCount?: number;
  liveStats?: PortfolioLiveStats;
}) {
  const [stage, setStage] = useState<PackStage>('sealed');
  const [tearProgress, setTearProgress] = useState(0);
  const [activeCardIdx, setActiveCardIdx] = useState(0);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50 });
  const [dragDx, setDragDx] = useState(0);
  const [isDraggingCard, setIsDraggingCard] = useState(false);

  const tearTrackRef = useRef<HTMLDivElement>(null);
  const isTearingPointer = useRef(false);
  const cardDragStartX = useRef(0);

  const flatSkills = useMemo(
    () => vault.skills.flatMap((g) => g.items),
    [vault.skills],
  );
  const displayName = vault.basics.fullName.trim() || 'Wajid Iqbal';
  const initial = displayName.charAt(0).toUpperCase() || 'W';
  const avatarUrl = vault.basics.avatarUrl?.trim() || '';

  const triggerOpenPack = useCallback(() => {
    if (stage !== 'sealed') return;
    setTearProgress(100);
    setStage('tearing');
    setTimeout(() => setStage('discarding'), 680);
    setTimeout(() => {
      setStage('revealed');
      setActiveCardIdx(0);
    }, 1360);
  }, [stage]);

  const replayPack = useCallback(() => {
    setTearProgress(0);
    setActiveCardIdx(0);
    setDragDx(0);
    setStage('sealed');
  }, []);

  const handleTearPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (stage !== 'sealed') return;
    isTearingPointer.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleTearPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isTearingPointer.current || stage !== 'sealed') return;
    const rect = tearTrackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = Math.max(
      0,
      Math.min(100, ((e.clientX - rect.left) / rect.width) * 100),
    );
    setTearProgress(pct);
    if (pct >= 72) {
      isTearingPointer.current = false;
      triggerOpenPack();
    }
  };

  const handleTearPointerUp = () => {
    if (!isTearingPointer.current) return;
    isTearingPointer.current = false;
    if (tearProgress < 72) {
      setTearProgress(0);
    }
  };

  const handleCardSurfaceMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = ((e.clientX - rect.left) / rect.width) * 100;
    const yPct = ((e.clientY - rect.top) / rect.height) * 100;
    const ry = ((xPct - 50) / 50) * 7;
    const rx = ((50 - yPct) / 50) * 7;
    setTilt({ rx, ry, gx: xPct, gy: yPct });
  };

  // Build ordered collectible deck from real verified Vault data
  const cards = useMemo<CollectibleCard[]>(() => {
    const deck: CollectibleCard[] = [];
    const primaryStatCommits =
      liveStats && liveStats.githubActions > 0
        ? { val: String(liveStats.githubActions), lbl: 'GitHub yr' }
        : vault.experience.length > 0
          ? { val: String(vault.experience.length), lbl: 'Roles' }
          : { val: String(sourcesCount), lbl: 'Apps' };

    const thirdStat =
      liveStats && liveStats.leetcodeSolved > 0
        ? { val: String(liveStats.leetcodeSolved), lbl: 'Problems' }
        : vault.education[0]?.grade
          ? { val: vault.education[0].grade, lbl: 'Grade' }
          : { val: String(flatSkills.length), lbl: 'Skills' };

    // #001 Hero Identity Card (matches reference #001 cleanly in WRESUME washi paper)
    deck.push({
      id: 'hero-profile',
      number: '#001',
      category: 'WRESUME',
      accentHex: '#B7341F',
      tintBg: '#FFFFFF',
      badgeText: 'Portfolio Card',
      render: (goNext) => (
        <div className="flex flex-col justify-between h-full gap-3">
          <div className="flex flex-col gap-3">
            <CardHeader
              category="WRESUME"
              badge="#001 · Verified"
              accentHex="#B7341F"
            />

            {/* Minimal Editorial Hero Banner + Avatar */}
            <div className="rounded-[18px] bg-[#F7F5F0] border border-[#E4E0D7] p-4 flex items-center gap-3.5 relative overflow-hidden">
              <div
                aria-hidden="true"
                className="absolute right-0 top-0 bottom-0 w-24 opacity-25 pointer-events-none"
                style={{
                  backgroundImage:
                    'radial-gradient(circle at 80% 35%, #B7341F 0%, transparent 65%)',
                }}
              />
              <div className="w-[62px] h-[62px] rounded-[16px] bg-[#B7341F] text-[#F7F5F0] font-heading text-[26px] font-semibold flex items-center justify-center shrink-0 overflow-hidden border-2 border-[#FFFFFF] shadow-sm">
                {avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={avatarUrl}
                    alt={displayName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  initial
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h3 className="font-heading text-[21px] font-semibold text-[#1C1C1E] leading-tight truncate">
                    {displayName}
                  </h3>
                  <span
                    title="Verified Facts"
                    className="w-4 h-4 rounded-full bg-[#3D6B45] text-[#FFFFFF] text-[10px] font-bold flex items-center justify-center shrink-0"
                  >
                    ✓
                  </span>
                </div>
                <p className="text-[12.5px] font-medium text-[#B7341F] truncate mt-0.5">
                  {vault.basics.headline || 'Career Portfolio'}
                </p>
                {vault.basics.city ? (
                  <p className="text-[11.5px] text-[#5F5E5A] truncate">
                    {vault.basics.city}
                  </p>
                ) : null}
              </div>
            </div>

            {config.intro ? (
              <p className="text-[13px] italic leading-relaxed text-[#1C1C1E]/85 line-clamp-3 px-0.5">
                &ldquo;{config.intro}&rdquo;
              </p>
            ) : null}

            {/* 3 Verified Stat Boxes */}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-[12px] bg-[#F7F5F0] border border-[#E4E0D7] py-2.5 px-2 text-center">
                <div className="font-heading text-[18px] font-semibold text-[#1C1C1E] leading-none">
                  {vault.projects.length}
                </div>
                <div className="text-[10.5px] text-[#5F5E5A] mt-1">Projects</div>
              </div>
              <div className="rounded-[12px] bg-[#F7F5F0] border border-[#E4E0D7] py-2.5 px-2 text-center">
                <div className="font-heading text-[18px] font-semibold text-[#1C1C1E] leading-none">
                  {primaryStatCommits.val}
                </div>
                <div className="text-[10.5px] text-[#5F5E5A] mt-1">
                  {primaryStatCommits.lbl}
                </div>
              </div>
              <div className="rounded-[12px] bg-[#F7F5F0] border border-[#E4E0D7] py-2.5 px-2 text-center">
                <div className="font-heading text-[16px] font-semibold text-[#1C1C1E] leading-none truncate">
                  {thirdStat.val}
                </div>
                <div className="text-[10.5px] text-[#5F5E5A] mt-1">
                  {thirdStat.lbl}
                </div>
              </div>
            </div>

            {flatSkills.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {flatSkills.slice(0, 4).map((s) => (
                  <span
                    key={s}
                    className="rounded-full bg-[#F7F5F0] border border-[#E4E0D7] px-2.5 py-0.5 text-[11px] font-medium text-[#1C1C1E]"
                  >
                    {s}
                  </span>
                ))}
                {flatSkills.length > 4 ? (
                  <span className="rounded-full bg-[#E9E6DE] px-2.5 py-0.5 text-[11px] font-semibold text-[#5F5E5A]">
                    +{flatSkills.length - 4}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>

          <button
            type="button"
            onClick={goNext}
            className="min-h-[42px] w-full rounded-[12px] bg-[#1C1C1E] text-[#F7F5F0] text-[13px] font-semibold hover:bg-[#B7341F] transition-colors cursor-pointer"
          >
            Explore Cards →
          </button>
        </div>
      ),
    });

    // Projects Foil Cards (Dark macOS-style minimal showcase window inspired by Image 3)
    if (config.show_projects) {
      vault.projects.slice(0, 4).forEach((proj, idx) => {
        const num = String(deck.length + 1).padStart(3, '0');
        const tags = proj.stack
          .split(/[,·|]/)
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 4);
        deck.push({
          id: `proj-${proj.id || idx}`,
          number: `#${num}`,
          category: 'Projects',
          accentHex: '#1C1C1E',
          tintBg: '#F6F9F6',
          badgeText: `${vault.projects.length} Projects`,
          render: (goNext) => (
            <div className="flex flex-col justify-between h-full gap-3">
              <div className="flex flex-col gap-3">
                <CardHeader
                  category="Projects"
                  badge={`#${num} · Build`}
                  accentHex="#1C1C1E"
                />

                {/* Minimal Dark App Showcase Window (no anime backdrop) */}
                <div className="rounded-[16px] bg-[#1C1C1E] text-[#F7F5F0] p-4 flex flex-col gap-3 border border-[#323236]">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#B7341F]" />
                      <span className="w-2.5 h-2.5 rounded-full bg-[#E07A16]" />
                      <span className="w-2.5 h-2.5 rounded-full bg-[#3D6B45]" />
                    </div>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#CFCBC2]">
                      {proj.period || 'Featured'}
                    </span>
                  </div>
                  <div className="font-heading text-[20px] font-semibold leading-tight text-[#FFFFFF]">
                    {proj.title}
                  </div>
                </div>

                {proj.bullets.length > 0 ? (
                  <p className="text-[13px] leading-relaxed text-[#1C1C1E]/85 line-clamp-4">
                    {proj.bullets.join(' ')}
                  </p>
                ) : null}

                {tags.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {tags.map((t) => (
                      <span
                        key={t}
                        className="rounded-full bg-[#F7F5F0] border border-[#E4E0D7] px-2.5 py-0.5 text-[11px] font-medium text-[#1C1C1E]"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="flex gap-2">
                {proj.link ? (
                  <a
                    href={proj.link}
                    target="_blank"
                    rel="noreferrer"
                    className="flex-1 min-h-[42px] rounded-[12px] border border-[#1C1C1E] text-[#1C1C1E] text-[13px] font-semibold flex items-center justify-center hover:bg-[#1C1C1E] hover:text-[#F7F5F0] transition-colors"
                  >
                    View Project ↗
                  </a>
                ) : null}
                <button
                  type="button"
                  onClick={goNext}
                  className="flex-1 min-h-[42px] rounded-[12px] bg-[#1C1C1E] text-[#F7F5F0] text-[13px] font-semibold hover:bg-[#B7341F] transition-colors cursor-pointer"
                >
                  Next Card →
                </button>
              </div>
            </div>
          ),
        });
      });
    }

    // Experience Card (Moss Green Accent)
    if (config.show_experience && vault.experience.length > 0) {
      const num = String(deck.length + 1).padStart(3, '0');
      deck.push({
        id: 'experience-card',
        number: `#${num}`,
        category: 'Experience',
        accentHex: '#3D6B45',
        tintBg: '#F4F8F4',
        badgeText: `${vault.experience.length} Roles`,
        render: (goNext) => (
          <div className="flex flex-col justify-between h-full gap-3">
            <div className="flex flex-col gap-3">
              <CardHeader
                category="Work & Roles"
                badge={`#${num} · Track`}
                accentHex="#3D6B45"
              />
              <div className="flex flex-col gap-2.5">
                {vault.experience.slice(0, 3).map((exp) => (
                  <div
                    key={exp.id}
                    className="rounded-[14px] bg-[#F7F5F0] border border-[#E4E0D7] p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-heading text-[16px] font-semibold text-[#1C1C1E] leading-tight">
                        {exp.role}
                      </span>
                      <span className="text-[11px] font-semibold text-[#3D6B45] shrink-0">
                        {exp.isCurrent
                          ? 'Present'
                          : exp.endDate || exp.startDate}
                      </span>
                    </div>
                    <div className="text-[12px] font-medium text-[#5F5E5A] mt-0.5">
                      {[exp.company, exp.location].filter(Boolean).join(' · ')}
                    </div>
                    {exp.bullets[0] ? (
                      <p className="text-[12px] text-[#1C1C1E]/85 mt-1 line-clamp-2">
                        {exp.bullets[0]}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={goNext}
              className="min-h-[42px] w-full rounded-[12px] bg-[#3D6B45] text-[#F7F5F0] text-[13px] font-semibold hover:brightness-95 transition-all cursor-pointer"
            >
              Next Card →
            </button>
          </div>
        ),
      });
    }

    // Education & Skills Card (Cobalt Slate Accent)
    if (
      (config.show_education && vault.education.length > 0) ||
      vault.skills.length > 0
    ) {
      const num = String(deck.length + 1).padStart(3, '0');
      deck.push({
        id: 'edu-skills-card',
        number: `#${num}`,
        category: 'Education & Skills',
        accentHex: '#264A73',
        tintBg: '#F4F7FB',
        badgeText: 'Verified Base',
        render: (goNext) => (
          <div className="flex flex-col justify-between h-full gap-3">
            <div className="flex flex-col gap-3">
              <CardHeader
                category="Education & Stack"
                badge={`#${num} · Foundation`}
                accentHex="#264A73"
              />
              {config.show_education &&
                vault.education.slice(0, 2).map((ed) => (
                  <div
                    key={ed.id}
                    className="rounded-[14px] bg-[#F7F5F0] border border-[#E4E0D7] p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-heading text-[16px] font-semibold text-[#1C1C1E]">
                        {ed.institution}
                      </span>
                      {ed.grade ? (
                        <span className="text-[11px] font-bold text-[#264A73] shrink-0">
                          {ed.grade}
                        </span>
                      ) : null}
                    </div>
                    <div className="text-[12px] text-[#5F5E5A] mt-0.5">
                      {ed.degree}
                      {ed.field ? ` in ${ed.field}` : ''}
                    </div>
                  </div>
                ))}

              {vault.skills.slice(0, 3).map((grp) => (
                <div key={grp.id} className="flex flex-col gap-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#5F5E5A]">
                    {grp.category}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {grp.items.slice(0, 6).map((item) => (
                      <span
                        key={item}
                        className="rounded-full bg-[#F7F5F0] border border-[#E4E0D7] px-2.5 py-0.5 text-[11px] text-[#1C1C1E]"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={goNext}
              className="min-h-[42px] w-full rounded-[12px] bg-[#264A73] text-[#F7F5F0] text-[13px] font-semibold hover:brightness-95 transition-all cursor-pointer"
            >
              Next Card →
            </button>
          </div>
        ),
      });
    }

    // Awards, Events & Proof Foil Card (Amber Gold Accent)
    if (
      (config.show_proof && vault.achievements.length > 0) ||
      vault.basics.links.length > 0
    ) {
      const num = String(deck.length + 1).padStart(3, '0');
      deck.push({
        id: 'proof-links-card',
        number: `#${num}`,
        category: 'Awards & Links',
        accentHex: '#8A5A12',
        tintBg: '#FBF8F2',
        badgeText: 'Rare · Proof',
        render: (goNext) => (
          <div className="flex flex-col justify-between h-full gap-3">
            <div className="flex flex-col gap-2.5">
              <CardHeader
                category="Awards & Proof"
                badge={`#${num} · Rare`}
                accentHex="#8A5A12"
              />
              {config.show_proof &&
                vault.achievements.slice(0, 3).map((ach) => (
                  <div
                    key={ach.id}
                    className="rounded-[12px] bg-[#F7F5F0] border border-[#E4E0D7] px-3 py-2"
                  >
                    <div className="font-semibold text-[13px] text-[#1C1C1E]">
                      {ach.title}
                    </div>
                    <div className="text-[11.5px] text-[#5F5E5A]">
                      {[ach.issuer, ach.date].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                ))}

              {vault.basics.links.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {vault.basics.links.slice(0, 4).map((lk) => (
                    <a
                      key={lk.id}
                      href={lk.url}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-full bg-[#FFFFFF] border border-[#E4E0D7] px-3 py-1 text-[11.5px] font-semibold text-[#B7341F] hover:border-[#B7341F]"
                    >
                      {lk.label || 'Link'} ↗
                    </a>
                  ))}
                </div>
              ) : null}
            </div>

            <button
              type="button"
              onClick={goNext}
              className="min-h-[42px] w-full rounded-[12px] bg-[#1C1C1E] text-[#F7F5F0] text-[13px] font-semibold hover:bg-[#B7341F] transition-colors cursor-pointer"
            >
              Back to #001 ↺
            </button>
          </div>
        ),
      });
    }

    return deck;
  }, [vault, config, sourcesCount, liveStats, flatSkills, displayName, avatarUrl, initial]);

  const safeIdx = cards.length > 0 ? activeCardIdx % cards.length : 0;
  const goNextCard = useCallback(() => {
    if (cards.length <= 1) return;
    setActiveCardIdx((i) => (i + 1) % cards.length);
  }, [cards.length]);
  const goPrevCard = useCallback(() => {
    if (cards.length <= 1) return;
    setActiveCardIdx((i) => (i - 1 + cards.length) % cards.length);
  }, [cards.length]);

  const handleCardPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    setIsDraggingCard(true);
    cardDragStartX.current = e.clientX;
    setDragDx(0);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCardPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    handleCardSurfaceMove(e);
    if (!isDraggingCard) return;
    setDragDx(e.clientX - cardDragStartX.current);
  };

  const handleCardPointerUp = () => {
    if (!isDraggingCard) return;
    const delta = dragDx;
    setIsDraggingCard(false);
    setDragDx(0);
    if (delta < -65) goNextCard();
    else if (delta > 65) goPrevCard();
  };

  const isPackVisible = stage !== 'revealed';

  return (
    <div className="flex flex-col items-center gap-5 py-2 select-none">
      {/* Top control bar */}
      <div className="w-full max-w-[440px] flex items-center justify-between text-[12px] text-[#5F5E5A]">
        <span>
          {stage === 'sealed'
            ? 'Swipe top seam or tap Open Pack'
            : stage === 'revealed'
              ? `Card ${safeIdx + 1} of ${cards.length} · Drag or tap edge cards`
              : 'Unwrapping portfolio deck...'}
        </span>
        <div className="flex items-center gap-2">
          {isPackVisible ? (
            <button
              type="button"
              onClick={() => setStage('revealed')}
              className="font-semibold text-[#B7341F] hover:underline cursor-pointer"
            >
              Skip →
            </button>
          ) : (
            <button
              type="button"
              onClick={replayPack}
              className="rounded-full bg-[#FFFFFF] border border-[#E4E0D7] px-3 py-1 font-semibold text-[#1C1C1E] hover:border-[#B7341F] hover:text-[#B7341F] transition-colors cursor-pointer"
            >
              Replay pack ↻
            </button>
          )}
        </div>
      </div>

      {/* Main Stage Container */}
      <div
        className="relative w-full max-w-[420px] min-h-[510px] flex items-center justify-center"
        style={{ perspective: '1200px' }}
      >
        {/* REVEALED / EMERGING FAN DECK */}
        <div
          className={`relative w-[326px] sm:w-[346px] h-[468px] ${
            stage === 'tearing' || stage === 'discarding'
              ? 'pack-deck-rise-anim'
              : ''
          }`}
        >
          {cards.map((c, idx) => {
            const offset =
              (idx - safeIdx + cards.length) % cards.length;
            const isFront = offset === 0;
            const isVisibleInFan =
              stage === 'revealed'
                ? offset <= 3
                : offset === 0;

            if (!isVisibleInFan) return null;

            const fanTransforms: Record<number, string> = {
              0: isDraggingCard
                ? `translate3d(${dragDx}px, 0, 0) rotate(${dragDx * 0.04}deg)`
                : `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translate3d(0, 0, 0) scale(1)`,
              1: 'translate3d(26px, 6px, -20px) scale(0.95) rotate(3.5deg)',
              2: 'translate3d(48px, 12px, -40px) scale(0.90) rotate(7deg)',
              3: 'translate3d(68px, 18px, -60px) scale(0.85) rotate(10deg)',
            };

            return (
              <div
                key={c.id}
                role={isFront ? 'region' : 'button'}
                aria-label={isFront ? `${c.category} card` : `Inspect ${c.category} card`}
                onClick={!isFront && stage === 'revealed' ? () => setActiveCardIdx(idx) : undefined}
                onPointerDown={isFront && stage === 'revealed' ? handleCardPointerDown : undefined}
                onPointerMove={isFront && stage === 'revealed' ? handleCardPointerMove : undefined}
                onPointerUp={isFront && stage === 'revealed' ? handleCardPointerUp : undefined}
                onPointerLeave={() => isFront && setTilt({ rx: 0, ry: 0, gx: 50, gy: 50 })}
                style={{
                  zIndex: 40 - offset * 8,
                  transform: fanTransforms[offset],
                  backgroundColor: isFront ? '#FFFFFF' : c.tintBg,
                  transition: isDraggingCard
                    ? 'none'
                    : 'transform 0.48s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.35s ease',
                }}
                className={`absolute inset-0 rounded-[24px] border-2 ${
                  isFront
                    ? 'border-[#E4E0D7] shadow-[0_22px_50px_rgba(28,28,30,0.18)] cursor-grab'
                    : 'border-[#E4E0D7] shadow-[0_12px_28px_rgba(28,28,30,0.10)] cursor-pointer opacity-95'
                } p-4 sm:p-5 overflow-hidden`}
              >
                {/* Subtle Washi Holographic Paper Glare */}
                {isFront && stage === 'revealed' ? (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-[22px] opacity-35 mix-blend-multiply"
                    style={{
                      background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(183, 52, 31, 0.14), rgba(247, 245, 240, 0) 60%)`,
                    }}
                  />
                ) : null}

                {isFront ? (
                  <div className="relative z-10 h-full">{c.render(goNextCard)}</div>
                ) : (
                  <div className="flex flex-col items-end p-1">
                    <span
                      style={{ backgroundColor: c.accentHex }}
                      className="w-7 h-7 rounded-[8px] text-[#F7F5F0] font-heading text-[12px] font-semibold flex items-center justify-center"
                    >
                      {c.number.slice(-2)}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* TRANSLUCENT FROSTED JAPANESE PLASTIC WRAPPER OVERLAY (Sealed -> Tearing -> Crumble Toss) */}
        {isPackVisible ? (
          <div
            onPointerMove={
              stage === 'sealed' ? handleCardSurfaceMove : undefined
            }
            onPointerLeave={() => setTilt({ rx: 0, ry: 0, gx: 50, gy: 50 })}
            style={
              stage === 'sealed'
                ? {
                    transform: `rotateX(${tilt.rx * 0.8}deg) rotateY(${tilt.ry * 0.8}deg)`,
                  }
                : undefined
            }
            className={`absolute inset-0 flex items-center justify-center z-50 transition-transform duration-200 ${
              stage === 'discarding' ? 'pack-crumble-toss-anim pointer-events-none' : ''
            }`}
          >
            <div className="relative w-[348px] sm:w-[368px] h-[518px] flex flex-col">
              {/* Top Tearable Heat-Crimped Foil Header */}
              <div
                className={`relative h-[68px] rounded-t-[10px] border border-b-0 border-[#D8D4CA]/90 overflow-hidden flex flex-col justify-between px-4 py-2 backdrop-blur-[3px] ${
                  stage === 'tearing' || stage === 'discarding'
                    ? 'pack-tear-strip-anim'
                    : ''
                }`}
                style={{
                  background:
                    'linear-gradient(135deg, rgba(255,255,255,0.88) 0%, rgba(247,245,240,0.72) 50%, rgba(228,224,215,0.82) 100%)',
                  clipPath:
                    'polygon(0% 18%, 3% 0%, 6% 18%, 9% 0%, 12% 18%, 15% 0%, 18% 18%, 21% 0%, 24% 18%, 27% 0%, 30% 18%, 33% 0%, 36% 18%, 39% 0%, 42% 18%, 45% 0%, 48% 18%, 51% 0%, 54% 18%, 57% 0%, 60% 18%, 63% 0%, 66% 18%, 69% 0%, 72% 18%, 75% 0%, 78% 18%, 81% 0%, 84% 18%, 87% 0%, 90% 18%, 93% 0%, 96% 18%, 100% 0%, 100% 100%, 0% 100%)',
                }}
              >
                <div className="pt-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-[6px] bg-[#B7341F] text-[#F7F5F0] font-heading text-[11px] font-bold flex items-center justify-center">
                      W
                    </span>
                    <span className="font-heading text-[14px] font-semibold tracking-[2px] text-[#1C1C1E]">
                      WRESUME
                    </span>
                  </div>
                  <span className="text-[10px] leading-tight text-[#5F5E5A] text-right font-medium">
                    Verified Portfolio
                    <br />
                    In One Pack
                  </span>
                </div>

                {/* Interactive Swipe-to-Tear Track */}
                <div
                  ref={tearTrackRef}
                  onPointerDown={handleTearPointerDown}
                  onPointerMove={handleTearPointerMove}
                  onPointerUp={handleTearPointerUp}
                  className="relative h-[18px] flex items-center cursor-ew-resize"
                >
                  <div className="w-full border-t-2 border-dashed border-[#B7341F]/65" />
                  <div
                    style={{ width: `${tearProgress}%` }}
                    className="absolute left-0 top-1/2 -translate-y-1/2 h-[2px] bg-[#B7341F]"
                  />
                  <span className="absolute right-0 text-[9.5px] font-bold uppercase tracking-wider text-[#B7341F] bg-[#FFFFFF]/80 px-1.5 rounded">
                    ✂ Slide to tear
                  </span>
                </div>
              </div>

              {/* Translucent Frosted Plastic Window Showing #001 Card Inside */}
              <div
                onClick={triggerOpenPack}
                className="relative flex-1 border-x border-[#FFFFFF]/85 cursor-pointer overflow-hidden"
                style={{
                  background:
                    'linear-gradient(125deg, rgba(255,255,255,0.48) 0%, rgba(255,255,255,0.12) 38%, rgba(255,255,255,0.34) 55%, rgba(247,245,240,0.22) 100%)',
                  boxShadow:
                    'inset 8px 0 18px rgba(255,255,255,0.55), inset -8px 0 18px rgba(28,28,30,0.06), 0 24px 48px rgba(28,28,30,0.16)',
                }}
              >
                {/* Diagonal Plastic Crinkle Glare Streak */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-12 opacity-60"
                  style={{
                    background:
                      'linear-gradient(118deg, transparent 28%, rgba(255,255,255,0.65) 42%, transparent 48%, rgba(255,255,255,0.35) 65%, transparent 72%)',
                  }}
                />
                {stage === 'sealed' ? (
                  <div className="absolute inset-x-0 bottom-5 flex justify-center">
                    <span className="rounded-full bg-[#1C1C1E]/90 text-[#F7F5F0] px-5 py-2 text-[12.5px] font-semibold shadow-lg backdrop-blur-sm hover:bg-[#B7341F] transition-colors">
                      Tap or slide top seam to open pack
                    </span>
                  </div>
                ) : null}
              </div>

              {/* Bottom Crimped Plastic Edge */}
              <div
                className="h-[46px] rounded-b-[10px] border border-t-0 border-[#D8D4CA]/90 px-4 pb-2.5 flex items-center justify-between backdrop-blur-[3px]"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(247,245,240,0.74) 0%, rgba(228,224,215,0.88) 100%)',
                  clipPath:
                    'polygon(0% 0%, 100% 0%, 100% 82%, 97% 100%, 94% 82%, 91% 100%, 88% 82%, 85% 100%, 82% 82%, 79% 100%, 76% 82%, 73% 100%, 70% 82%, 67% 100%, 64% 82%, 61% 100%, 58% 82%, 55% 100%, 52% 82%, 49% 100%, 46% 82%, 43% 100%, 40% 82%, 37% 100%, 34% 82%, 31% 100%, 28% 82%, 25% 100%, 22% 82%, 19% 100%, 16% 82%, 13% 100%, 10% 82%, 7% 100%, 4% 82%, 0% 100%)',
                }}
              >
                <span className="font-heading text-[11px] font-semibold tracking-[1.5px] text-[#1C1C1E]">
                  WRESUME
                </span>
                <span className="text-[10px] tracking-[1.4px] font-semibold text-[#5F5E5A]">
                  COLLECT · BUILD · GROW
                </span>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* Bottom Deck Navigation Dots / Quick Pills */}
      {stage === 'revealed' && cards.length > 1 ? (
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={goPrevCard}
            aria-label="Previous card"
            className="w-[36px] h-[36px] rounded-full bg-[#FFFFFF] border border-[#E4E0D7] text-[#1C1C1E] font-semibold flex items-center justify-center hover:border-[#1C1C1E] cursor-pointer"
          >
            ‹
          </button>
          {cards.map((c, idx) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setActiveCardIdx(idx)}
              className={`min-h-[34px] px-3 rounded-full text-[11.5px] font-semibold transition-colors cursor-pointer ${
                idx === safeIdx
                  ? 'bg-[#1C1C1E] text-[#F7F5F0]'
                  : 'bg-[#FFFFFF] border border-[#E4E0D7] text-[#5F5E5A] hover:text-[#1C1C1E]'
              }`}
            >
              {c.number} {c.category}
            </button>
          ))}
          <button
            type="button"
            onClick={goNextCard}
            aria-label="Next card"
            className="w-[36px] h-[36px] rounded-full bg-[#1C1C1E] text-[#F7F5F0] font-semibold flex items-center justify-center hover:bg-[#B7341F] cursor-pointer"
          >
            ›
          </button>
        </div>
      ) : null}
    </div>
  );
}
