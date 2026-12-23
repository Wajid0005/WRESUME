'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
} from 'react';
import Link from 'next/link';
import { AppShell, WBadge } from '@/components/AppShell';
import {
  ResumeSheet,
  type EditableResumeTarget,
} from '@/components/resume/ResumeSheet';
import { InteractiveViewerEditor } from '@/components/resume/InteractiveViewerEditor';
import { TemplateGalleryModal } from '@/components/resume/TemplateGalleryModal';
import { GuidedCoverLetterModal } from '@/components/resume/GuidedCoverLetterModal';
import { CoverLetterSheet } from '@/components/resume/CoverLetterSheet';
import {
  computeBestVersionDiff,
  mergeLiveSyncIntoBestVault,
} from '@/lib/jev/resumeDiff';
import { downloadWordFile } from '@/lib/resume/exportDoc';
import {
  DEFAULT_COVER_STYLE,
  FAVORITE_COVER_STYLE_KEY,
  getCoverStyle,
} from '@/lib/resume/coverStyles';
import {
  DEFAULT_RESUME_STYLE,
  FAVORITE_STYLE_KEY,
  getResumeStyle,
  isValidResumeStyle,
  RESUME_STYLES,
  type ResumeStyleId,
} from '@/lib/resume/styles';
import type { CompletenessSummary } from '@/lib/vault/completeness';
import { EMPTY_VAULT, type VaultData } from '@/types/vault';

interface ResumeItem {
  id: string;
  title: string;
  target_role: string;
  is_primary: boolean;
  status: string;
  updated_at: string;
}

interface ResumeVersionItem {
  id: string;
  title: string;
  summary: string;
  fact_ids: string[];
  status: 'draft' | 'approved';
  content: {
    vault?: VaultData;
    kind?: 'uploaded' | 'enhanced' | 'tailored';
    best?: boolean;
    coverLetter?: string;
    styleId?: string;
    coverStyleId?: string;
    projectedScore?: number;
    redFlagsFixed?: string[];
    sampleDiffs?: { title: string; before: string; after: string }[];
    firstImpression?: {
      score?: number;
      verdict?: string;
      strengths?: string[];
      improvements?: string[];
    };
    providerUsed?: string;
    modelUsed?: string;
  };
  updated_at: string;
}

interface ResumesResponse {
  resumes: ResumeItem[];
  versions: ResumeVersionItem[];
  vault: VaultData;
  completeness: CompletenessSummary;
}

interface CarouselCard {
  id: string;
  versionId: string | null;
  title: string;
  subtitle: string;
  badge: string;
  isBest: boolean;
  status: 'ready' | 'draft' | 'approved';
  kind: 'base' | 'uploaded' | 'enhanced' | 'tailored';
  vault: VaultData;
  coverLetter: string;
  scanScore?: number;
  factCount: number;
}

interface FirstImpressionReview {
  score: number;
  verdict: string;
  strengths: string[];
  improvements: string[];
}

const UPLOAD_STEPS = [
  'Uploading resume PDF...',
  'Extracting verified career facts with AI...',
  'Scoring recruiter 10-second first impression...',
];

const ENHANCE_FORGE_STEPS = [
  '1/4 Auditing weak verbs & ATS red flags...',
  '2/4 Ranking projects & work experience for recruiter clarity...',
  '3/4 Rewriting bullets into natural, direct human English...',
  '4/4 Checking every metric against your verified Personal Info...',
];

function subscribeFavStyle(cb: () => void) {
  if (typeof window === 'undefined') return () => {};
  const handler = () => cb();
  window.addEventListener('storage', handler);
  window.addEventListener('wresume-fav-style', handler);
  return () => {
    window.removeEventListener('storage', handler);
    window.removeEventListener('wresume-fav-style', handler);
  };
}

function getFavStyleSnapshot(): ResumeStyleId {
  if (typeof window === 'undefined') return DEFAULT_RESUME_STYLE;
  const saved = window.localStorage.getItem(FAVORITE_STYLE_KEY);
  return isValidResumeStyle(saved) ? saved : DEFAULT_RESUME_STYLE;
}

const getFavStyleServerSnapshot = (): ResumeStyleId => DEFAULT_RESUME_STYLE;

function getFavCoverStyleSnapshot(): string {
  if (typeof window === 'undefined') return DEFAULT_COVER_STYLE;
  return (
    window.localStorage.getItem(FAVORITE_COVER_STYLE_KEY) || DEFAULT_COVER_STYLE
  );
}

const getFavCoverServerSnapshot = (): string => DEFAULT_COVER_STYLE;

function hasVaultContent(vault: VaultData): boolean {
  return (
    vault.basics.fullName.trim().length > 0 ||
    vault.education.length > 0 ||
    vault.experience.length > 0 ||
    vault.projects.length > 0 ||
    vault.skills.length > 0 ||
    vault.achievements.length > 0
  );
}

export default function ResumePage() {
  const [data, setData] = useState<ResumesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  // Tailor box state (collapsible compact card)
  const [tailorOpen, setTailorOpen] = useState(false);
  const [jobPost, setJobPost] = useState('');
  const [isTailoring, setIsTailoring] = useState(false);
  const [jobNote, setJobNote] = useState(
    'Makes a tailored 1-page resume and cover letter from your verified facts.',
  );

  // Resume Style & Cover Letter Style / Gallery state
  const favoriteStyle = useSyncExternalStore(
    subscribeFavStyle,
    getFavStyleSnapshot,
    getFavStyleServerSnapshot,
  );
  const favoriteCoverStyle = useSyncExternalStore(
    subscribeFavStyle,
    getFavCoverStyleSnapshot,
    getFavCoverServerSnapshot,
  );
  const [selectedStyle, setSelectedStyle] = useState<ResumeStyleId | null>(null);
  const [selectedCoverStyle, setSelectedCoverStyle] = useState<string | null>(
    null,
  );
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [coverModalOpen, setCoverModalOpen] = useState(false);

  // Best Version JEV Sync Diff state
  const [diffExpanded, setDiffExpanded] = useState(false);
  const [diffDismissed, setDiffDismissed] = useState(false);
  const [isApplyingDiff, setIsApplyingDiff] = useState(false);

  // Enhance & Upload state
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [enhanceStage, setEnhanceStage] = useState(0);
  const [enhanceReveal, setEnhanceReveal] = useState<{
    projectedScore?: number;
    redFlagsFixed: string[];
    sampleDiffs: { title: string; before: string; after: string }[];
  } | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState(0);
  const [firstImpression, setFirstImpression] =
    useState<FirstImpressionReview | null>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  // Viewer Modal state
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [viewerDoc, setViewerDoc] = useState<'resume' | 'letter'>('resume');
  const [viewerZoom, setViewerZoom] = useState(false);
  const [viewerEditMode, setViewerEditMode] = useState(false);
  const [viewerXray, setViewerXray] = useState(false);
  const [selectedTarget, setSelectedTarget] =
    useState<EditableResumeTarget | null>(null);

  // Download Bottom Sheet state
  const [sheetState, setSheetState] = useState<{
    open: boolean;
    index: number;
    doc: 'resume' | 'letter';
  }>({ open: false, index: 0, doc: 'resume' });

  // Toast feedback
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Carousel DOM refs
  const trackRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const scrollRafRef = useRef<number>(0);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 2600);
  }, []);

  const loadResumes = useCallback(async () => {
    const res = await fetch('/api/resumes');
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? 'Failed to load resumes');
    return json as ResumesResponse;
  }, []);

  useEffect(() => {
    let active = true;
    loadResumes()
      .then((json) => {
        if (active) setData(json);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Failed to load resumes.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [loadResumes]);

  useEffect(() => {
    if (!isUploading) return;
    const timer = setInterval(() => {
      setUploadStage((prev) =>
        prev < UPLOAD_STEPS.length - 1 ? prev + 1 : prev,
      );
    }, 1800);
    return () => clearInterval(timer);
  }, [isUploading]);

  useEffect(() => {
    if (!isEnhancing) return;
    const timer = setInterval(() => {
      setEnhanceStage((s) => Math.min(ENHANCE_FORGE_STEPS.length - 1, s + 1));
    }, 1500);
    return () => clearInterval(timer);
  }, [isEnhancing]);

  const baseVault = data?.vault ?? EMPTY_VAULT;
  const primaryResume = data?.resumes[0] ?? null;

  const pinnedBestVersion = useMemo(
    () => (data?.versions ?? []).find((v) => Boolean(v.content?.best)) ?? null,
    [data?.versions],
  );

  // Cross-device universal style sync: prefer server Best version style if present, else localStorage FAV
  const activeStyle =
    selectedStyle ??
    (isValidResumeStyle(pinnedBestVersion?.content?.styleId)
      ? pinnedBestVersion!.content!.styleId!
      : null) ??
    favoriteStyle;

  const activeCoverStyle =
    selectedCoverStyle ??
    pinnedBestVersion?.content?.coverStyleId ??
    favoriteCoverStyle;

  const bestDiff = useMemo(
    () => computeBestVersionDiff(pinnedBestVersion?.content?.vault, baseVault),
    [pinnedBestVersion, baseVault],
  );

  const cards = useMemo<CarouselCard[]>(() => {
    const versions = data?.versions ?? [];

    // Pick at most ONE "Last uploaded" slot (the newest uploaded PDF version)
    const latestUploaded = versions.find(
      (v) => v.content?.kind === 'uploaded',
    ) ?? null;

    const toCard = (v: ResumeVersionItem, overrideTitle?: string): CarouselCard => {
      const kind = v.content?.kind ?? 'tailored';
      const isBest = Boolean(v.content?.best);
      const scanScore =
        kind === 'enhanced'
          ? v.content?.projectedScore
          : v.content?.firstImpression?.score;

      const badge = isBest
        ? 'Best · Auto-sync'
        : kind === 'uploaded'
          ? 'Last uploaded'
          : kind === 'enhanced'
            ? 'Enhanced AI'
            : 'Made for this job';

      return {
        id: v.id,
        versionId: v.id,
        title: overrideTitle ?? v.title,
        subtitle:
          v.summary || `${v.fact_ids.length} verified facts included`,
        badge,
        isBest,
        status: v.status,
        kind,
        vault: v.content?.vault ?? baseVault,
        coverLetter: v.content?.coverLetter ?? '',
        scanScore: typeof scanScore === 'number' ? scanScore : undefined,
        factCount: v.fact_ids.length,
      };
    };

    const bestCard: CarouselCard = pinnedBestVersion
      ? toCard(pinnedBestVersion, 'Best version')
      : {
          id: 'base-resume',
          versionId: null,
          title: 'Best version',
          subtitle: `Auto-updates with hourly sync · ${data ? `${data.completeness.percentage}% profile filled` : 'Loading...'}`,
          badge: 'Best · Live sync',
          isBest: true,
          status: 'ready',
          kind: 'base',
          vault: baseVault,
          coverLetter: '',
          factCount:
            baseVault.education.length +
            baseVault.experience.length +
            baseVault.projects.length +
            baseVault.skills.length +
            baseVault.achievements.length,
        };

    const uploadedCard =
      latestUploaded && latestUploaded.id !== pinnedBestVersion?.id
        ? toCard(latestUploaded, 'Last uploaded')
        : null;

    const otherCards = versions
      .filter(
        (v) =>
          v.id !== pinnedBestVersion?.id &&
          v.content?.kind !== 'uploaded',
      )
      .map((v) => toCard(v));

    return [bestCard, ...(uploadedCard ? [uploadedCard] : []), ...otherCards];
  }, [baseVault, data, pinnedBestVersion]);

  const safeActiveIndex = Math.min(activeIndex, Math.max(0, cards.length - 1));
  const activeCard = cards[safeActiveIndex] ?? null;
  const canExport = hasVaultContent(activeCard?.vault ?? baseVault);

  const goToCard = useCallback((idx: number, smooth = true) => {
    setActiveIndex(idx);
    const el = cardRefs.current[idx];
    const track = trackRef.current;
    if (el && track) {
      const targetLeft =
        el.offsetLeft - (track.clientWidth - el.offsetWidth) / 2;
      track.scrollTo({
        left: targetLeft,
        behavior: smooth ? 'smooth' : 'auto',
      });
    }
  }, []);

  const handleTrackScroll = () => {
    if (scrollRafRef.current) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = 0;
      const track = trackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      const mid = rect.left + rect.width / 2;
      let bestIdx = 0;
      let bestDist = Infinity;
      cardRefs.current.forEach((node, idx) => {
        if (!node) return;
        const box = node.getBoundingClientRect();
        const dist = Math.abs(box.left + box.width / 2 - mid);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = idx;
        }
      });
      setActiveIndex(bestIdx);
    });
  };

  // Keyboard shortcuts for viewer and sheet
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (sheetState.open) {
        if (e.key === 'Escape') {
          setSheetState((s) => ({ ...s, open: false }));
        }
        return;
      }
      if (viewerOpen) {
        if (e.key === 'Escape') {
          setViewerOpen(false);
          return;
        }
        if (e.key === 'ArrowLeft') {
          setViewerIndex((i) => (i - 1 + cards.length) % cards.length);
          setViewerDoc('resume');
        }
        if (e.key === 'ArrowRight') {
          setViewerIndex((i) => (i + 1) % cards.length);
          setViewerDoc('resume');
        }
        return;
      }
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT') return;
      if (e.key === 'ArrowLeft' && safeActiveIndex > 0) {
        goToCard(safeActiveIndex - 1, true);
      } else if (e.key === 'ArrowRight' && safeActiveIndex < cards.length - 1) {
        goToCard(safeActiveIndex + 1, true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cards.length, goToCard, safeActiveIndex, sheetState.open, viewerOpen]);

  const openViewer = (idx: number) => {
    setViewerIndex(idx);
    setViewerDoc('resume');
    setViewerZoom(false);
    setViewerEditMode(false);
    setViewerXray(false);
    setSelectedTarget(null);
    setViewerOpen(true);
  };

  const handleShare = async (idx: number) => {
    const card = cards[idx];
    if (!card) return;
    const shareText = `${card.vault.basics.fullName || 'Resume'} — ${card.title}`;
    const shareUrl = window.location.href;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: shareText,
          text: card.subtitle,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Resume link copied');
      return;
    }
    showToast('Use Download → PDF or Word to share');
  };

  const handleSetBest = async (versionId: string | null) => {
    if (!versionId) {
      showToast('Live Base Resume is already active');
      return;
    }
    const res = await fetch(
      `/api/resumes/versions/${encodeURIComponent(versionId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isBest: true, status: 'approved' }),
      },
    );
    if (!res.ok) {
      showToast('Could not mark as best resume');
      return;
    }
    const fresh = await loadResumes();
    setData(fresh);
    setViewerIndex(0);
    goToCard(0, false);
    showToast('Set as your best resume');
  };

  const handleToggleApprove = async (
    versionId: string,
    currentStatus: 'draft' | 'approved',
  ) => {
    const nextStatus = currentStatus === 'approved' ? 'draft' : 'approved';
    const res = await fetch(
      `/api/resumes/versions/${encodeURIComponent(versionId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      },
    );
    if (res.ok) {
      const fresh = await loadResumes();
      setData(fresh);
      showToast(
        nextStatus === 'approved' ? 'Version approved' : 'Moved back to draft',
      );
    }
  };

  const handleDeleteVersion = async (versionId: string) => {
    const res = await fetch(
      `/api/resumes/versions/${encodeURIComponent(versionId)}`,
      { method: 'DELETE' },
    );
    if (res.ok) {
      const fresh = await loadResumes();
      setData(fresh);
      setViewerOpen(false);
      setActiveIndex(0);
      showToast('Resume version deleted');
    }
  };

  const handleEnhance = async () => {
    setEnhanceStage(0);
    setEnhanceReveal(null);
    setIsEnhancing(true);
    try {
      const res = await fetch('/api/resumes/enhance', { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Failed to enhance resume.');

      const fresh = await loadResumes();
      setData(fresh);
      setEnhanceReveal({
        projectedScore: json.projectedScore,
        redFlagsFixed: Array.isArray(json.redFlagsFixed)
          ? json.redFlagsFixed
          : [],
        sampleDiffs: Array.isArray(json.sampleDiffs) ? json.sampleDiffs : [],
      });
      if (json.version?.id) {
        const newIdx = fresh.versions.findIndex(
          (v) => v.id === json.version.id,
        );
        const offset = fresh.versions.some((v) => v.content?.best) ? 0 : 1;
        if (newIdx >= 0) {
          requestAnimationFrame(() => goToCard(newIdx + offset, true));
        }
      }
      showToast(
        `AI Polished ready (${json.projectedScore ?? ''}% recruiter scan)`,
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Enhance failed.');
    } finally {
      setIsEnhancing(false);
    }
  };

  const handleTailor = async () => {
    if (jobPost.trim().length < 20) return;
    setIsTailoring(true);
    setJobNote(
      'Reading the job post, picking verified facts, and writing a cover letter...',
    );
    try {
      const res = await fetch('/api/resumes/tailor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobText: jobPost.trim(),
          resumeId: primaryResume?.id,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Failed to tailor resume.');

      const fresh = await loadResumes();
      setData(fresh);
      setJobPost('');
      setJobNote(
        `Resume and cover letter ready (${json.providerUsed}). Tap the new card to inspect both.`,
      );
      if (json.version?.id) {
        requestAnimationFrame(() => goToCard(1, true));
      }
    } catch (err) {
      setJobNote(
        err instanceof Error ? err.message : 'Unable to tailor resume.',
      );
    } finally {
      setIsTailoring(false);
    }
  };

  const handleUploadPdf = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadStage(0);
    setActionError(null);
    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/onboarding/parse-resume', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Failed to parse resume PDF.');

      if (json.firstImpression) {
        setFirstImpression(json.firstImpression as FirstImpressionReview);
      }

      const fresh = await loadResumes();
      setData(fresh);
      if (json.uploadedVersionId) {
        const offset = fresh.versions.some((v) => v.content?.best) ? 0 : 1;
        const foundIdx = fresh.versions.findIndex(
          (v) => v.id === json.uploadedVersionId,
        );
        if (foundIdx >= 0) {
          requestAnimationFrame(() => goToCard(foundIdx + offset, true));
        }
      }
      showToast(
        `Imported ${json.importedCount} career facts from "${file.name}"`,
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to read resume PDF.';
      setActionError(msg);
      showToast(msg);
    } finally {
      setIsUploading(false);
      if (uploadInputRef.current) uploadInputRef.current.value = '';
    }
  };

  const handleDownloadPdf = (idx: number, doc: 'resume' | 'letter') => {
    setSheetState((s) => ({ ...s, open: false }));
    const card = cards[idx];
    if (card) {
      const params = new URLSearchParams({
        versionId: card.versionId ?? 'base',
        doc,
        style: activeStyle,
        coverStyle: activeCoverStyle,
      });
      const a = document.createElement('a');
      a.href = `/api/resumes/pdf?${params.toString()}`;
      a.download = `${(card.vault.basics.fullName || 'Resume').replace(/\s+/g, '-')}-${doc}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast(`Downloading ${getResumeStyle(activeStyle).name} PDF`);
      return;
    }
    window.print();
  };

  const handleApplyBestSyncUpdates = async () => {
    if (!pinnedBestVersion || !pinnedBestVersion.content?.vault) return;
    setIsApplyingDiff(true);
    try {
      const mergedVault = mergeLiveSyncIntoBestVault(
        pinnedBestVersion.content.vault,
        baseVault,
      );
      const res = await fetch(
        `/api/resumes/versions/${encodeURIComponent(pinnedBestVersion.id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            vault: mergedVault,
            isBest: true,
            status: 'approved',
          }),
        },
      );
      if (!res.ok) throw new Error('Could not apply sync updates.');
      const fresh = await loadResumes();
      setData(fresh);
      setDiffExpanded(false);
      showToast('Best version updated with synced items');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setIsApplyingDiff(false);
    }
  };

  const handleToggleFavoriteStyle = async (styleId: ResumeStyleId) => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(FAVORITE_STYLE_KEY, styleId);
      window.dispatchEvent(new Event('wresume-fav-style'));
    }
    setSelectedStyle(styleId);
    if (pinnedBestVersion?.id) {
      await fetch(
        `/api/resumes/versions/${encodeURIComponent(pinnedBestVersion.id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ styleId }),
        },
      ).catch(() => {});
    }
    const label = getResumeStyle(styleId).name;
    showToast(`Saved "${label}" as default across devices`);
  };

  const handleToggleFavoriteCoverStyle = async (coverStyleId: string) => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(FAVORITE_COVER_STYLE_KEY, coverStyleId);
      window.dispatchEvent(new Event('wresume-fav-style'));
    }
    setSelectedCoverStyle(coverStyleId);
    if (pinnedBestVersion?.id) {
      await fetch(
        `/api/resumes/versions/${encodeURIComponent(pinnedBestVersion.id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ coverStyleId }),
        },
      ).catch(() => {});
    }
    showToast(`Saved "${getCoverStyle(coverStyleId).name}" cover format`);
  };

  const handleDownloadWord = (idx: number, doc: 'resume' | 'letter') => {
    const card = cards[idx];
    if (!card) return;
    const base = `${card.vault.basics.fullName || 'Resume'}-${card.title}${doc === 'letter' ? '-cover-letter' : ''}`;
    downloadWordFile(
      base,
      card.vault,
      doc,
      card.coverLetter,
      activeStyle,
      activeCoverStyle,
    );
    setSheetState((s) => ({ ...s, open: false }));
    showToast('Word file downloaded');
  };

  const printCard = cards[viewerOpen ? viewerIndex : safeActiveIndex] ?? activeCard;
  const printDoc = viewerOpen ? viewerDoc : sheetState.doc;

  const initial =
    baseVault.basics.fullName.trim().charAt(0).toUpperCase() || 'W';

  const viewerCard = cards[viewerIndex] ?? activeCard;
  const sheetCard = cards[sheetState.index] ?? activeCard;

  return (
    <AppShell>
      {/* Print-only single A4 sheet */}
      <div className="hidden print:block">
        {printCard ? (
          printDoc === 'letter' && printCard.coverLetter ? (
            <CoverLetterSheet
              vault={printCard.vault}
              coverLetter={printCard.coverLetter}
              styleId={activeCoverStyle}
            />
          ) : (
            <ResumeSheet vault={printCard.vault} styleId={activeStyle} />
          )
        ) : null}
      </div>

      {/* Interactive App Stage */}
      <div className="no-print mx-auto w-full max-w-[540px] flex flex-col gap-5 pb-4">
        {/* Dynamic Header */}
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-heading text-[32px] sm:text-[36px] font-semibold leading-[1.15] text-[#1C1C1E] truncate">
              {activeCard?.title ?? 'Resume'}
            </h1>
            <p className="text-[13px] text-[#5F5E5A] mt-1 line-clamp-1">
              {activeCard?.subtitle ??
                'Built directly from your verified facts.'}
            </p>
          </div>
          <WBadge initial={initial} />
        </header>

        {error || actionError ? (
          <div
            role="alert"
            className="rounded-[16px] bg-[#FFFFFF] border border-[#B7341F]/40 p-4 text-[13px] text-[#B7341F] flex items-start justify-between gap-3"
          >
            <span>{actionError ?? error}</span>
            {actionError ? (
              <button
                type="button"
                onClick={() => setActionError(null)}
                className="text-[12px] font-semibold underline shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            ) : null}
          </div>
        ) : null}

        {/* Upload progress animation + First-Impression Meter */}
        {/* Psychology-driven Resume Forge Animation & Live Before/After Reveal */}
        {isEnhancing ? (
          <div className="rounded-[20px] bg-[#1C1C1E] text-[#F7F5F0] p-4 flex flex-col gap-3 border border-[#B7341F]/40">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-bold uppercase tracking-wider text-[#F08A78]">
                ✦ WRESUME AI Forge Active
              </span>
              <span className="text-[11px] text-[#CFCBC2]">
                Human voice · Grounded
              </span>
            </div>
            <p className="text-[14px] font-medium text-[#F7F5F0]">
              {ENHANCE_FORGE_STEPS[enhanceStage]}
            </p>
            <div className="h-1.5 w-full rounded-full bg-[#3A3A3C] overflow-hidden">
              <div
                className="h-full bg-[#B7341F] transition-all duration-700"
                style={{
                  width: `${((enhanceStage + 1) / ENHANCE_FORGE_STEPS.length) * 100}%`,
                }}
              />
            </div>
          </div>
        ) : null}

        {enhanceReveal && (enhanceReveal.sampleDiffs.length > 0 || enhanceReveal.redFlagsFixed.length > 0) ? (
          <section className="rounded-[20px] bg-[#FFFFFF] border border-[#3D6B45]/40 p-4 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-[#3D6B45]/12 text-[#3D6B45] text-[11px] font-bold">
                  AI Upgrade Applied{enhanceReveal.projectedScore ? ` · ${enhanceReveal.projectedScore}%` : ''}
                </span>
                <span className="text-[12.5px] font-semibold text-[#1C1C1E]">
                  Before → After Proof
                </span>
              </div>
              <button
                type="button"
                onClick={() => setEnhanceReveal(null)}
                className="text-[16px] text-[#5F5E5A] hover:text-[#1C1C1E] cursor-pointer"
              >
                ×
              </button>
            </div>
            {enhanceReveal.redFlagsFixed.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {enhanceReveal.redFlagsFixed.map((rf, i) => (
                  <span
                    key={i}
                    className="text-[11px] px-2 py-0.5 rounded-full bg-[#F7F5F0] border border-[#E4E0D7] text-[#5F5E5A]"
                  >
                    ✓ {rf}
                  </span>
                ))}
              </div>
            ) : null}
            {enhanceReveal.sampleDiffs.slice(0, 2).map((d, idx) => (
              <div
                key={idx}
                className="rounded-[12px] bg-[#F7F5F0] border border-[#E4E0D7] p-2.5 text-[12px] flex flex-col gap-1"
              >
                <div className="font-bold text-[#1C1C1E]">{d.title}</div>
                <div className="text-[#8A5A12] line-through opacity-80">
                  {d.before}
                </div>
                <div className="text-[#3D6B45] font-medium">→ {d.after}</div>
              </div>
            ))}
          </section>
        ) : null}

        {isUploading ? (
          <div className="rounded-[16px] bg-[#FFFFFF] border border-[#E4E0D7] p-4 flex flex-col gap-2.5">
            <div className="flex items-center justify-between text-[13px] font-medium text-[#1C1C1E]">
              <span className="flex items-center gap-2">
                <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#B7341F] animate-ping" />
                {UPLOAD_STEPS[uploadStage]}
              </span>
              <span className="text-[12px] text-[#5F5E5A]">
                {uploadStage + 1} / {UPLOAD_STEPS.length}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#E4E0D7] overflow-hidden">
              <div
                className="h-full bg-[#B7341F] transition-all duration-700"
                style={{
                  width: `${((uploadStage + 1) / UPLOAD_STEPS.length) * 100}%`,
                }}
              />
            </div>
          </div>
        ) : null}

        {firstImpression ? (
          <section className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7] p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span
                  className={`w-12 h-12 rounded-full border-2 flex items-center justify-center font-heading text-[16px] font-semibold ${
                    firstImpression.score >= 75
                      ? 'border-[#3D6B45] text-[#3D6B45]'
                      : firstImpression.score >= 50
                        ? 'border-[#8A5A12] text-[#8A5A12]'
                        : 'border-[#B7341F] text-[#B7341F]'
                  }`}
                >
                  {firstImpression.score}%
                </span>
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[#5F5E5A]">
                    First-impression score
                  </div>
                  <div className="font-semibold text-[14px] text-[#1C1C1E]">
                    {firstImpression.verdict}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={isEnhancing}
                onClick={handleEnhance}
                className="min-h-[40px] px-4 rounded-[12px] bg-[#B7341F] text-[#F7F5F0] text-[13px] font-semibold hover:bg-[#B7341F]/90 disabled:opacity-50 cursor-pointer"
              >
                {isEnhancing ? 'Enhancing...' : 'Enhance resume'}
              </button>
            </div>
            {firstImpression.improvements.length > 0 ? (
              <p className="text-[12px] text-[#5F5E5A]">
                Tip: {firstImpression.improvements[0]}
              </p>
            ) : null}
          </section>
        ) : null}

        {/* Empty profile prompt if zero facts exist yet */}
        {data && !hasVaultContent(baseVault) && cards.length <= 1 ? (
          <div className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7] p-6 text-center flex flex-col items-center gap-3">
            <div className="font-heading text-[21px] font-semibold text-[#1C1C1E]">
              Your resume starts here
            </div>
            <p className="text-[14px] text-[#5F5E5A] max-w-[380px]">
              Tap <strong>UPLOAD</strong> below to import your existing resume PDF, or fill your Personal info manually.
            </p>
            <Link
              href="/personal-info"
              className="min-h-[44px] px-5 rounded-[14px] bg-[#1C1C1E] text-[#F7F5F0] text-[14px] font-semibold inline-flex items-center justify-center"
            >
              Open Personal info →
            </Link>
          </div>
        ) : null}

        {/* Inline expandable JEV Sync Diff Pill for Best Version */}
        {bestDiff.hasUpdates && !diffDismissed ? (
          <section
            aria-label="Resume sync updates available"
            className="rounded-[18px] bg-[#FFFFFF] border border-[#E4E0D7] px-4 py-3 flex flex-col gap-2.5"
          >
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-block w-2 h-2 rounded-full bg-[#B7341F] shrink-0" />
                <p className="text-[13px] font-medium text-[#1C1C1E] truncate">
                  <b>+{bestDiff.totalChanges} synced updates</b> ready for your Best version
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setDiffExpanded((e) => !e)}
                  className="min-h-[36px] px-3 rounded-[10px] bg-[#1C1C1E] text-[#F7F5F0] text-[12px] font-semibold cursor-pointer"
                >
                  {diffExpanded ? 'Hide diff' : 'Preview & Apply'}
                </button>
                <button
                  type="button"
                  aria-label="Dismiss update pill"
                  onClick={() => setDiffDismissed(true)}
                  className="w-8 h-9 text-[18px] text-[#5F5E5A] hover:text-[#1C1C1E] cursor-pointer"
                >
                  ×
                </button>
              </div>
            </div>

            {diffExpanded ? (
              <div className="border-t border-[#E4E0D7] pt-2.5 flex flex-col gap-2">
                <ul className="space-y-1">
                  {bestDiff.items.map((item) => (
                    <li
                      key={item.id}
                      className="text-[12.5px] text-[#3D6B45] bg-[#3D6B45]/8 rounded-[8px] px-2.5 py-1.5 font-medium"
                    >
                      {item.label}
                    </li>
                  ))}
                </ul>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setDiffExpanded(false)}
                    className="min-h-[36px] px-3 text-[12px] text-[#5F5E5A] cursor-pointer"
                  >
                    Later
                  </button>
                  <button
                    type="button"
                    disabled={isApplyingDiff}
                    onClick={handleApplyBestSyncUpdates}
                    className="min-h-[36px] px-4 rounded-[10px] bg-[#B7341F] text-[#F7F5F0] text-[12px] font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {isApplyingDiff ? 'Applying...' : 'Approve & Update Best'}
                  </button>
                </div>
              </div>
            ) : null}
          </section>
        ) : null}

        {/* Center-Snap Paper Carousel */}
        <section aria-label="Your resume versions" className="-mx-4 sm:mx-0">
          <div
            ref={trackRef}
            onScroll={handleTrackScroll}
            role="group"
            aria-roledescription="carousel"
            aria-label="Resume versions"
            className="flex gap-3.5 overflow-x-auto snap-x snap-mandatory py-2 px-[calc(50%-129px)] sm:px-[calc(50%-136px)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {cards.map((card, idx) => {
              const isActive = idx === safeActiveIndex;
              return (
                <div
                  key={card.id}
                  ref={(el) => {
                    cardRefs.current[idx] = el;
                  }}
                  role="group"
                  aria-roledescription="slide"
                  aria-label={`${idx + 1} of ${cards.length}: ${card.title}`}
                  className={`relative shrink-0 w-[258px] h-[365px] sm:w-[272px] sm:h-[385px] snap-center transition-all duration-200 ${
                    isActive
                      ? 'scale-100 opacity-100'
                      : 'scale-[0.88] opacity-50'
                  }`}
                >
                  <button
                    type="button"
                    aria-label={`Preview ${card.title}`}
                    onClick={() =>
                      isActive ? openViewer(idx) : goToCard(idx, true)
                    }
                    className="absolute inset-0 w-full h-full rounded-[8px] bg-[#FFFFFF] shadow-[0_12px_30px_rgba(28,28,30,0.16)] border border-[#E4E0D7] overflow-hidden text-left cursor-pointer"
                  >
                    <div className="absolute inset-0 overflow-hidden pointer-events-none">
                      <div className="w-[595px] min-h-[842px] origin-top-left scale-[0.434] sm:scale-[0.457] bg-[#FFFFFF]">
                        <ResumeSheet vault={card.vault} embedded styleId={activeStyle} />
                      </div>
                    </div>
                  </button>

                  {/* Top-right badge */}
                  <span className="pointer-events-none absolute top-2.5 right-2.5 inline-flex items-center gap-1 h-[24px] px-2.5 rounded-full bg-[#FFFFFF]/95 border border-[#E4E0D7] text-[11px] font-semibold text-[#1C1C1E]">
                    <svg
                      width="11"
                      height="11"
                      viewBox="0 0 24 24"
                      fill="#B7341F"
                      aria-hidden="true"
                    >
                      <path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z" />
                    </svg>
                    {card.badge}
                  </span>

                  {/* Bottom action pills on active card */}
                  <div
                    className={`absolute left-2.5 right-2.5 bottom-2.5 flex gap-2 transition-opacity duration-200 ${
                      isActive
                        ? 'opacity-100'
                        : 'opacity-0 pointer-events-none'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={!hasVaultContent(card.vault)}
                      onClick={() =>
                        setSheetState({ open: true, index: idx, doc: 'resume' })
                      }
                      className="flex-1 min-h-[44px] rounded-[12px] bg-[#1C1C1E] text-[#F7F5F0] border-[1.5px] border-[#1C1C1E] text-[14px] font-semibold flex items-center justify-center gap-1.5 disabled:opacity-45 cursor-pointer"
                    >
                      Download
                    </button>
                    <button
                      type="button"
                      disabled={!hasVaultContent(card.vault)}
                      onClick={() => handleShare(idx)}
                      className="flex-1 min-h-[44px] rounded-[12px] bg-[#FFFFFF]/96 text-[#1C1C1E] border-[1.5px] border-[#1C1C1E] text-[14px] font-semibold flex items-center justify-center gap-1.5 disabled:opacity-45 cursor-pointer"
                    >
                      Share
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Dots */}
          <div className="flex justify-center items-center gap-1 mt-1">
            {cards.map((c, idx) => {
              const on = idx === safeActiveIndex;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-label={`Show ${c.title}`}
                  aria-current={on ? 'true' : undefined}
                  onClick={() => goToCard(idx, true)}
                  className="w-7 h-7 flex items-center justify-center cursor-pointer"
                >
                  <span
                    className={`block h-2 rounded-full transition-all duration-200 ${
                      on ? 'w-[22px] bg-[#1C1C1E]' : 'w-2 bg-[#C9C5BB]'
                    }`}
                  />
                </button>
              );
            })}
          </div>

          {/* Verified chips */}
          <div className="flex flex-wrap justify-center gap-x-3.5 gap-y-1 px-4 mt-1">
            <span className="inline-flex items-center gap-1.5 text-[12px] text-[#5F5E5A]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#3D6B45]" />1 page
            </span>
            <span className="inline-flex items-center gap-1.5 text-[12px] text-[#5F5E5A]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#3D6B45]" />
              ATS-safe format
            </span>
            <span className="inline-flex items-center gap-1.5 text-[12px] text-[#5F5E5A]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#3D6B45]" />
              Every line verified
            </span>
            {activeCard?.coverLetter ? (
              <span className="inline-flex items-center gap-1.5 text-[12px] text-[#5F5E5A]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#3D6B45]" />
                Cover letter included
              </span>
            ) : null}
            {typeof activeCard?.scanScore === 'number' ? (
              <span className="inline-flex items-center gap-1.5 text-[12px] text-[#5F5E5A]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#B7341F]" />
                {activeCard.scanScore}% scan
              </span>
            ) : null}
          </div>

          {/* Style / Format Switcher + 50 Resume · 20 Cover Gallery Trigger */}
          <div className="mt-3 rounded-[16px] bg-[#FFFFFF] border border-[#E4E0D7] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5F5E5A] mr-1">
                Format
              </span>
              {RESUME_STYLES.slice(0, 4).map((st) => {
                const selected = activeStyle === st.id;
                const isFav = favoriteStyle === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    title={st.tagline}
                    onClick={() => setSelectedStyle(st.id)}
                    className={`min-h-[32px] px-2.5 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#1C1C1E] text-[#F7F5F0]'
                        : 'bg-[#F7F5F0] text-[#5F5E5A] hover:text-[#1C1C1E]'
                    }`}
                  >
                    {isFav ? '★ ' : ''}
                    {st.name}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setGalleryOpen(true)}
                className="min-h-[32px] px-3 rounded-full bg-[#B7341F]/10 border border-[#B7341F]/30 text-[#B7341F] text-[11.5px] font-bold hover:bg-[#B7341F] hover:text-[#FFFFFF] transition-colors cursor-pointer"
              >
                All 50 Resume · 20 Cover ↗
              </button>
            </div>
            <button
              type="button"
              onClick={() => void handleToggleFavoriteStyle(activeStyle)}
              disabled={favoriteStyle === activeStyle}
              className="min-h-[32px] px-3 rounded-full border border-[#E4E0D7] text-[11.5px] font-semibold text-[#1C1C1E] disabled:text-[#3D6B45] disabled:border-[#3D6B45]/40 cursor-pointer"
            >
              {favoriteStyle === activeStyle ? '★ FAV active' : '☆ Set as FAV'}
            </button>
          </div>
        </section>

        {/* Compact Expandable Job Tailor + Cover Letter Card */}
        <section
          aria-labelledby="tailor-heading"
          className="rounded-[22px] bg-[#1C1C1E] text-[#F7F5F0] p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              aria-expanded={tailorOpen}
              onClick={() => setTailorOpen((o) => !o)}
              className="flex items-center gap-2 text-left cursor-pointer min-w-0"
            >
              <h2
                id="tailor-heading"
                className="font-heading text-[17px] sm:text-[18px] font-semibold leading-snug"
              >
                Tailor for a job &amp; Cover letter
              </h2>
              <span className="text-[13px] text-[#CFCBC2]">
                {tailorOpen ? '▲' : '▼'}
              </span>
            </button>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setCoverModalOpen(true)}
                className="min-h-[34px] px-3 rounded-full border border-[#B7341F]/60 text-[12px] font-semibold text-[#F08A78] hover:bg-[#B7341F] hover:text-[#F7F5F0] cursor-pointer"
              >
                Guided Cover Letter
              </button>
              <button
                type="button"
                disabled={!canExport || isEnhancing}
                onClick={handleEnhance}
                className="min-h-[34px] px-3 rounded-full border border-[#5F5E5A] text-[12px] font-medium text-[#F7F5F0] hover:border-[#F7F5F0] disabled:opacity-45 cursor-pointer"
              >
                {isEnhancing ? 'Forging AI...' : 'Enhance AI'}
              </button>
            </div>
          </div>

          {!tailorOpen ? (
            <p className="mt-1.5 text-[12.5px] text-[#CFCBC2]">
              Tap above to paste a job post — generates a tailored 1-page resume and matching cover letter.
            </p>
          ) : (
            <div className="mt-3">
              <div className="flex gap-2.5 items-stretch">
                <label htmlFor="tailor-jd" className="sr-only">
                  Job description
                </label>
                <textarea
                  id="tailor-jd"
                  value={jobPost}
                  onChange={(e) => setJobPost(e.target.value)}
                  placeholder="Paste the job description"
                  className="flex-1 min-w-0 h-[76px] rounded-[12px] bg-[#FFFFFF] px-3.5 py-2.5 text-[15px] text-[#1C1C1E] placeholder:text-[#8C8B86] resize-none focus:outline-none"
                />
                <button
                  type="button"
                  disabled={isTailoring || jobPost.trim().length < 20}
                  onClick={handleTailor}
                  className="w-[96px] rounded-[12px] bg-[#B7341F] text-[#F7F5F0] text-[15px] font-semibold hover:bg-[#B7341F]/90 disabled:bg-[#4A4A4D] disabled:text-[#A9A8A3] disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
                >
                  {isTailoring ? 'Writing...' : 'Generate'}
                </button>
              </div>

              <p className="mt-2.5 text-[12.5px] leading-[1.45] text-[#CFCBC2]">
                {jobNote}
              </p>
              {isTailoring ? (
                <span className="block h-1 rounded-full bg-[#3A3A3C] overflow-hidden mt-2">
                  <span className="block h-full w-3/4 bg-[#B7341F] animate-pulse" />
                </span>
              ) : null}
            </div>
          )}
        </section>

        {/* Upload PDF Bar (clean non-overlapping card below Tailor box) */}
        <footer className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7] p-4 flex items-center justify-between gap-3">
          <p className="text-[12.5px] text-[#5F5E5A] leading-[1.4]">
            Have another resume?
            <br />
            Upload your PDF and WRESUME will extract all sections, score, and polish it.
          </p>
          <input
            ref={uploadInputRef}
            type="file"
            accept="application/pdf,.pdf"
            onChange={handleUploadPdf}
            className="sr-only"
            id="resume-carousel-upload"
          />
          <button
            type="button"
            disabled={isUploading}
            onClick={() => uploadInputRef.current?.click()}
            className="shrink-0 min-h-[48px] px-5 rounded-full border-2 border-[#1C1C1E] bg-[#FFFFFF] text-[#1C1C1E] text-[14px] font-bold tracking-wide inline-flex items-center gap-2 hover:bg-[#1C1C1E] hover:text-[#F7F5F0] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 16V4M7 9l5-5 5 5M5 20h14" />
            </svg>
            {isUploading ? 'READING...' : 'UPLOAD'}
          </button>
        </footer>
      </div>

      {/* Full-Screen Dark Resume Viewer Modal */}
      {viewerOpen && viewerCard ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Resume viewer"
          className="no-print fixed inset-0 z-50 bg-[#1C1C1E] text-[#F7F5F0] flex flex-col"
        >
          <div className="w-full max-w-[560px] mx-auto h-full flex flex-col">
            <div className="flex items-center justify-between px-3 pt-4 pb-2">
              <button
                type="button"
                onClick={() => {
                  setViewerOpen(false);
                  setViewerEditMode(false);
                  setSelectedTarget(null);
                  goToCard(viewerIndex, false);
                }}
                className="min-w-[60px] min-h-[40px] text-[15px] font-semibold text-left px-2 cursor-pointer"
              >
                Done
              </button>
              <div className="text-center min-w-0 px-2">
                <div className="font-heading text-[16px] font-semibold truncate">
                  {viewerCard.title}
                </div>
                <div className="text-[11.5px] text-[#CFCBC2]">
                  {viewerIndex + 1} of {cards.length}
                  {viewerCard.coverLetter && viewerDoc === 'letter'
                    ? ' · cover letter'
                    : ''}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {viewerDoc === 'resume' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setViewerXray((x) => !x)}
                      title="ATS X-Ray highlights buzzwords and thin bullets"
                      className={`min-h-[34px] px-2.5 rounded-full text-[11.5px] font-semibold cursor-pointer ${
                        viewerXray
                          ? 'bg-[#3D6B45] text-[#F7F5F0]'
                          : 'border border-[#5F5E5A] text-[#CFCBC2]'
                      }`}
                    >
                      X-Ray
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setViewerEditMode((m) => !m);
                        if (viewerEditMode) setSelectedTarget(null);
                      }}
                      title="Toggle Pencil Edit Mode with red editing boundary"
                      className={`min-h-[34px] px-3 rounded-full text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                        viewerEditMode
                          ? 'bg-[#B7341F] text-[#F7F5F0]'
                          : 'bg-[#2C2C2E] border border-[#5F5E5A] text-[#F7F5F0] hover:border-[#B7341F]'
                      }`}
                    >
                      ✎ {viewerEditMode ? 'Editing' : 'Edit'}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setCoverModalOpen(true)}
                    className="min-h-[34px] px-3 rounded-full bg-[#B7341F] text-[#F7F5F0] text-[12px] font-semibold cursor-pointer"
                  >
                    ✦ Guided Edit
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewerZoom((z) => !z)}
                  className="min-w-[44px] min-h-[36px] text-[13px] text-right px-1.5 cursor-pointer"
                >
                  {viewerZoom ? 'Fit' : 'Zoom'}
                </button>
              </div>
            </div>

            {viewerCard.coverLetter ? (
              <div
                role="tablist"
                className="flex gap-1 mx-4 mt-1 p-1 rounded-[12px] bg-[#2C2C2E]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewerDoc === 'resume'}
                  onClick={() => setViewerDoc('resume')}
                  className={`flex-1 min-h-[40px] rounded-[9px] text-[14px] font-semibold cursor-pointer ${
                    viewerDoc === 'resume'
                      ? 'bg-[#F7F5F0] text-[#1C1C1E]'
                      : 'text-[#CFCBC2]'
                  }`}
                >
                  Resume
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewerDoc === 'letter'}
                  onClick={() => setViewerDoc('letter')}
                  className={`flex-1 min-h-[40px] rounded-[9px] text-[14px] font-semibold cursor-pointer ${
                    viewerDoc === 'letter'
                      ? 'bg-[#F7F5F0] text-[#1C1C1E]'
                      : 'text-[#CFCBC2]'
                  }`}
                >
                  Cover letter
                </button>
              </div>
            ) : null}

            {viewerDoc === 'resume' ? (
              <div className="mx-4 mt-1 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#CFCBC2]">
                <span>
                  {viewerEditMode
                    ? 'Red edit frame active — tap any name, date, phone, link, role, or bullet to edit'
                    : 'Tap ✎ Edit for red edit frame, or tap any line directly'}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  {viewerEditMode ? (
                    <button
                      type="button"
                      onClick={() => setGalleryOpen(true)}
                      className="text-[#F7F5F0] underline font-semibold cursor-pointer"
                    >
                      Styles ({getResumeStyle(activeStyle).name})
                    </button>
                  ) : null}
                  {selectedTarget ? (
                    <button
                      type="button"
                      onClick={() => setSelectedTarget(null)}
                      className="text-[#F08A78] font-semibold cursor-pointer"
                    >
                      Clear selection
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className="flex-1 min-h-0 overflow-auto p-3">
              <div
                className={`mx-auto bg-[#FFFFFF] rounded-[4px] transition-all ${
                  viewerZoom ? 'w-[794px]' : 'w-full max-w-[540px]'
                }`}
              >
                {viewerDoc === 'letter' && viewerCard.coverLetter ? (
                  <CoverLetterSheet
                    vault={viewerCard.vault}
                    coverLetter={viewerCard.coverLetter}
                    styleId={activeCoverStyle}
                  />
                ) : (
                  <ResumeSheet
                    vault={viewerCard.vault}
                    embedded
                    styleId={activeStyle}
                    editMode={viewerEditMode}
                    atsXray={viewerXray}
                    selectedItemKey={selectedTarget?.key ?? null}
                    onSelectItem={(t) => {
                      setViewerEditMode(true);
                      setSelectedTarget(t);
                    }}
                  />
                )}
              </div>
            </div>

            {viewerDoc === 'resume' && selectedTarget ? (
              <InteractiveViewerEditor
                key={`${viewerCard.id}:${selectedTarget.key}`}
                rawVault={viewerCard.vault}
                target={selectedTarget}
                onClose={() => setSelectedTarget(null)}
                onSaveVault={async (nextVault, notice, syncToMaster) => {
                  const targetId = viewerCard.versionId ?? 'base-resume';
                  const res = await fetch(
                    `/api/resumes/versions/${encodeURIComponent(targetId)}`,
                    {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        vault: nextVault,
                        ...(syncToMaster ? { syncToMaster: true } : {}),
                      }),
                    },
                  );
                  const json = (await res.json()) as { error?: string };
                  if (!res.ok) {
                    throw new Error(json.error ?? 'Could not save resume edit.');
                  }
                  const fresh = await loadResumes();
                  setData(fresh);
                  showToast(notice);
                }}
              />
            ) : null}

            {/* Best / Approve / Delete bar */}
            <div className="flex flex-wrap items-center justify-center gap-2 px-4 py-1.5">
              <button
                type="button"
                disabled={viewerCard.isBest || !viewerCard.versionId}
                onClick={() => handleSetBest(viewerCard.versionId)}
                className="min-h-[40px] px-4 rounded-full border border-[#5F5E5A] text-[13px] text-[#F7F5F0] disabled:border-transparent disabled:text-[#CFCBC2] cursor-pointer"
              >
                {viewerCard.isBest ? '★ Your best resume' : '☆ Set as best'}
              </button>
              {viewerCard.versionId ? (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      handleToggleApprove(
                        viewerCard.versionId!,
                        viewerCard.status === 'approved' ? 'approved' : 'draft',
                      )
                    }
                    className="min-h-[40px] px-4 rounded-full border border-[#3D6B45] text-[13px] text-[#F7F5F0] cursor-pointer"
                  >
                    {viewerCard.status === 'approved' ? 'Approved ✓' : 'Approve'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteVersion(viewerCard.versionId!)}
                    className="min-h-[40px] px-3 rounded-full text-[13px] text-[#F08A78] hover:bg-[#B7341F]/20 cursor-pointer"
                  >
                    Delete
                  </button>
                </>
              ) : null}
            </div>

            {/* Bottom Controls */}
            <div className="flex gap-2.5 px-4 pb-5 pt-2">
              <button
                type="button"
                aria-label="Previous version"
                onClick={() => {
                  setViewerIndex((i) => (i - 1 + cards.length) % cards.length);
                  setViewerDoc('resume');
                }}
                className="w-12 h-12 rounded-[14px] border border-[#5F5E5A] text-[22px] flex items-center justify-center cursor-pointer"
              >
                ‹
              </button>
              <button
                type="button"
                aria-label="Next version"
                onClick={() => {
                  setViewerIndex((i) => (i + 1) % cards.length);
                  setViewerDoc('resume');
                }}
                className="w-12 h-12 rounded-[14px] border border-[#5F5E5A] text-[22px] flex items-center justify-center cursor-pointer"
              >
                ›
              </button>
              <button
                type="button"
                disabled={!hasVaultContent(viewerCard.vault)}
                onClick={() =>
                  setSheetState({
                    open: true,
                    index: viewerIndex,
                    doc: viewerDoc,
                  })
                }
                className="flex-1 h-12 rounded-[14px] bg-[#F7F5F0] text-[#1C1C1E] text-[14px] font-semibold cursor-pointer"
              >
                Download
              </button>
              <button
                type="button"
                disabled={!hasVaultContent(viewerCard.vault)}
                onClick={() => handleShare(viewerIndex)}
                className="flex-1 h-12 rounded-[14px] border border-[#F7F5F0] text-[#F7F5F0] text-[14px] font-semibold cursor-pointer"
              >
                Share
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Download Format Bottom Sheet (PDF / Word) */}
      {sheetState.open && sheetCard ? (
        <div
          onClick={() => setSheetState((s) => ({ ...s, open: false }))}
          className="no-print fixed inset-0 z-50 bg-[#1C1C1E]/45 flex items-end justify-center"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="download-sheet-heading"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[460px] bg-[#F7F5F0] rounded-t-[24px] p-5 pb-6"
          >
            <h3
              id="download-sheet-heading"
              className="font-heading text-[20px] font-semibold text-[#1C1C1E] mb-3"
            >
              {sheetState.doc === 'letter'
                ? 'Download cover letter as'
                : 'Download resume as'}
            </h3>
            <button
              type="button"
              onClick={() => handleDownloadPdf(sheetState.index, sheetState.doc)}
              className="w-full min-h-[60px] mb-2.5 px-4 rounded-[16px] bg-[#FFFFFF] border border-[#E4E0D7] flex items-center justify-between text-left hover:border-[#1C1C1E] cursor-pointer"
            >
              <div>
                <div className="font-semibold text-[16px] text-[#1C1C1E]">
                  PDF
                </div>
                <div className="text-[12.5px] text-[#5F5E5A]">
                  One clean A4 page with selectable text
                </div>
              </div>
              <span aria-hidden="true" className="text-[20px] text-[#5F5E5A]">
                ›
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleDownloadWord(sheetState.index, sheetState.doc)}
              className="w-full min-h-[60px] mb-2.5 px-4 rounded-[16px] bg-[#FFFFFF] border border-[#E4E0D7] flex items-center justify-between text-left hover:border-[#1C1C1E] cursor-pointer"
            >
              <div>
                <div className="font-semibold text-[16px] text-[#1C1C1E]">
                  Word (.doc)
                </div>
                <div className="text-[12.5px] text-[#5F5E5A]">
                  Opens in Microsoft Word &amp; Google Docs
                </div>
              </div>
              <span aria-hidden="true" className="text-[20px] text-[#5F5E5A]">
                ›
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSheetState((s) => ({ ...s, open: false }))}
              className="w-full min-h-[48px] text-[15px] text-[#5F5E5A] font-medium cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      <TemplateGalleryModal
        open={galleryOpen}
        activeResumeStyle={activeStyle}
        activeCoverStyle={activeCoverStyle}
        favResumeStyle={favoriteStyle}
        favCoverStyle={favoriteCoverStyle}
        onSelectResumeStyle={(id) => {
          setSelectedStyle(id);
          showToast(`Previewing ${getResumeStyle(id).name}`);
        }}
        onSelectCoverStyle={(id) => {
          setSelectedCoverStyle(id);
          showToast(`Cover letter: ${getCoverStyle(id).name}`);
        }}
        onSetFavResumeStyle={(id) => void handleToggleFavoriteStyle(id)}
        onSetFavCoverStyle={(id) => void handleToggleFavoriteCoverStyle(id)}
        onClose={() => setGalleryOpen(false)}
      />

      <GuidedCoverLetterModal
        open={coverModalOpen}
        initialJobText={jobPost}
        versionId={(viewerOpen ? viewerCard?.versionId : activeCard?.versionId) ?? null}
        coverStyleId={activeCoverStyle}
        onGenerated={async () => {
          const fresh = await loadResumes();
          setData(fresh);
          if (viewerOpen) setViewerDoc('letter');
          showToast('Human cover letter saved & ready to export');
        }}
        onClose={() => setCoverModalOpen(false)}
      />

      {/* Toast */}
      {toastMsg ? (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed left-1/2 bottom-24 -translate-x-1/2 z-60 max-w-[calc(100%-40px)] px-4 py-2.5 rounded-[14px] bg-[#1C1C1E] text-[#F7F5F0] text-[14px] shadow-md text-center"
        >
          {toastMsg}
        </div>
      ) : null}
    </AppShell>
  );
}
