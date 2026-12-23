'use client';

import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import Link from 'next/link';
import { useVault } from '@/components/VaultProvider';
import { ResumeSheet } from '@/components/resume/ResumeSheet';
import type { VaultData } from '@/types/vault';

interface FirstImpression {
  score: number;
  verdict: string;
  strengths: string[];
  improvements: string[];
}

interface ResumePdfImporterProps {
  compact?: boolean;
  onSuccess?: (importedCount: number) => void;
}

const UPLOAD_STEPS = [
  'Uploading your PDF...',
  'Extracting education, experience & projects with AI...',
  'Scoring recruiter first impression...',
];

export function ResumePdfImporter({
  compact = false,
  onSuccess,
}: ResumePdfImporterProps) {
  const { refresh } = useVault();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState(0);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [firstImpression, setFirstImpression] =
    useState<FirstImpression | null>(null);
  const [uploadedVault, setUploadedVault] = useState<VaultData | null>(null);
  const [enhancedVault, setEnhancedVault] = useState<VaultData | null>(null);
  const [enhancedScore, setEnhancedScore] = useState<number | null>(null);
  const [activePreview, setActivePreview] = useState<'uploaded' | 'enhanced'>(
    'uploaded',
  );
  const [isEnhancing, setIsEnhancing] = useState(false);

  useEffect(() => {
    if (!isUploading) return;
    const timer = setInterval(() => {
      setUploadStage((prev) => (prev < UPLOAD_STEPS.length - 1 ? prev + 1 : prev));
    }, 1800);
    return () => clearInterval(timer);
  }, [isUploading]);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setStatus(null);
    setEnhancedVault(null);
    setEnhancedScore(null);
    setActivePreview('uploaded');
    setUploadStage(0);
    setIsUploading(true);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/onboarding/parse-resume', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error ?? 'Failed to read resume PDF.');
      }

      await refresh();
      if (json.firstImpression) {
        setFirstImpression(json.firstImpression as FirstImpression);
      }
      if (json.previewVault) {
        setUploadedVault(json.previewVault as VaultData);
      }
      setStatus(
        `Imported ${json.importedCount} career facts from "${file.name}" using ${json.providerUsed}.`,
      );
      onSuccess?.(json.importedCount ?? 0);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to parse resume PDF.',
      );
    } finally {
      setIsUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleEnhance = async () => {
    setIsEnhancing(true);
    setError(null);
    try {
      const res = await fetch('/api/resumes/enhance', { method: 'POST' });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error ?? 'Failed to enhance resume.');
      }
      if (json.version?.content?.vault) {
        setEnhancedVault(json.version.content.vault as VaultData);
        setActivePreview('enhanced');
      }
      if (typeof json.projectedScore === 'number') {
        setEnhancedScore(json.projectedScore);
      }
      setStatus(
        `Enhanced resume saved using ${json.providerUsed}. Review it below or open Resume to export A4 PDF.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enhance failed.');
    } finally {
      setIsEnhancing(false);
    }
  };

  const previewVault =
    activePreview === 'enhanced' && enhancedVault ? enhancedVault : uploadedVault;
  const activeScore =
    activePreview === 'enhanced' && enhancedScore !== null
      ? enhancedScore
      : (firstImpression?.score ?? 0);
  const meterColor =
    activeScore >= 75
      ? '#3D6B45'
      : activeScore >= 50
        ? '#8A5A12'
        : '#B7341F';
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (activeScore / 100) * circumference;

  return (
    <div
      className={`rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7]/80 ${
        compact ? 'p-5' : 'p-6'
      } flex flex-col gap-3`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="font-heading text-[20px] font-semibold text-[#1C1C1E]">
            Import from resume PDF
          </div>
          <p className="text-[13px] text-[#5F5E5A] mt-0.5">
            Upload your existing resume PDF and AI will fill your Personal info automatically.
          </p>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          onChange={handleFileChange}
          className="sr-only"
          id="resume-pdf-upload"
        />
        <button
          type="button"
          disabled={isUploading}
          onClick={() => inputRef.current?.click()}
          className="min-h-[44px] px-5 rounded-[14px] bg-[#1C1C1E] text-[#F7F5F0] text-[14px] font-semibold hover:bg-[#1C1C1E]/90 disabled:opacity-50 transition-colors cursor-pointer shrink-0"
        >
          {isUploading ? 'Reading PDF with AI...' : 'Upload resume PDF'}
        </button>
      </div>

      {isUploading ? (
        <div className="rounded-[14px] bg-[#F7F5F0] border border-[#E4E0D7] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between text-[13px] font-medium text-[#1C1C1E]">
            <span className="flex items-center gap-2">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#B7341F] animate-ping" />
              {UPLOAD_STEPS[uploadStage]}
            </span>
            <span className="text-[12px] text-[#5F5E5A]">
              Step {uploadStage + 1} / {UPLOAD_STEPS.length}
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

      {status ? <p className="text-[13px] text-[#3D6B45]">{status}</p> : null}
      {error ? <p className="text-[13px] text-[#B7341F]">{error}</p> : null}

      {firstImpression && previewVault ? (
        <div className="pt-2 border-t border-[#E4E0D7] flex flex-col gap-4">
          {/* First-impression score meter + Enhance button */}
          <div className="rounded-[16px] bg-[#F7F5F0] border border-[#E4E0D7] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="relative w-[84px] h-[84px] shrink-0 flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 84 84">
                  <circle
                    cx="42"
                    cy="42"
                    r={radius}
                    fill="none"
                    stroke="#E4E0D7"
                    strokeWidth="6"
                  />
                  <circle
                    cx="42"
                    cy="42"
                    r={radius}
                    fill="none"
                    stroke={meterColor}
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                    className="transition-all duration-700"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-heading text-[20px] font-semibold text-[#1C1C1E] leading-none">
                    {activeScore}%
                  </span>
                  <span className="text-[10px] text-[#5F5E5A] mt-0.5">
                    10s scan
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-1 min-w-0">
                <div className="text-[11px] uppercase tracking-wider text-[#5F5E5A] font-medium">
                  First-impression meter
                </div>
                <div className="font-semibold text-[15px] text-[#1C1C1E]">
                  {activePreview === 'enhanced' && enhancedScore !== null
                    ? `Enhanced version · ${enhancedScore}% score`
                    : firstImpression.verdict}
                </div>
                {firstImpression.improvements.length > 0 ? (
                  <p className="text-[12px] text-[#5F5E5A]">
                    Tip: {firstImpression.improvements[0]}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isEnhancing}
                onClick={handleEnhance}
                className="min-h-[44px] px-4 rounded-[14px] bg-[#B7341F] text-[#F7F5F0] text-[13px] font-semibold hover:bg-[#B7341F]/90 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {isEnhancing
                  ? 'Enhancing resume...'
                  : enhancedVault
                    ? 'Re-enhance resume'
                    : 'Enhance resume'}
              </button>
              <Link
                href="/resume"
                className="min-h-[44px] px-4 rounded-[14px] border border-[#D8D4CA] bg-[#FFFFFF] text-[#1C1C1E] text-[13px] font-semibold inline-flex items-center justify-center hover:border-[#1C1C1E]"
              >
                Open Resume →
              </Link>
            </div>
          </div>

          {/* Strengths & improvements */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12px]">
            {firstImpression.strengths.length > 0 ? (
              <div className="rounded-[14px] border border-[#E4E0D7] p-3.5">
                <div className="font-semibold text-[#3D6B45] mb-1">
                  What works
                </div>
                <ul className="list-disc pl-4 space-y-1 text-[#5F5E5A]">
                  {firstImpression.strengths.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {firstImpression.improvements.length > 0 ? (
              <div className="rounded-[14px] border border-[#E4E0D7] p-3.5">
                <div className="font-semibold text-[#8A5A12] mb-1">
                  What to sharpen
                </div>
                <ul className="list-disc pl-4 space-y-1 text-[#5F5E5A]">
                  {firstImpression.improvements.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>

          {/* Version preview toggle + Resume preview */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-[#5F5E5A]">
                Resume preview ({activePreview === 'enhanced' ? 'Enhanced' : 'Uploaded'})
              </span>
              {enhancedVault ? (
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActivePreview('uploaded')}
                    className={`min-h-[32px] px-3 rounded-full text-[12px] font-medium cursor-pointer ${
                      activePreview === 'uploaded'
                        ? 'bg-[#1C1C1E] text-[#F7F5F0]'
                        : 'bg-[#F7F5F0] text-[#5F5E5A]'
                    }`}
                  >
                    Uploaded
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivePreview('enhanced')}
                    className={`min-h-[32px] px-3 rounded-full text-[12px] font-medium cursor-pointer ${
                      activePreview === 'enhanced'
                        ? 'bg-[#B7341F] text-[#F7F5F0]'
                        : 'bg-[#F7F5F0] text-[#5F5E5A]'
                    }`}
                  >
                    Enhanced
                  </button>
                </div>
              ) : null}
            </div>
            <div className="max-h-[520px] overflow-y-auto rounded-[14px] border border-[#E4E0D7]">
              <ResumeSheet vault={previewVault} />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
