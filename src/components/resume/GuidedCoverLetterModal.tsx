'use client';

import { useState } from 'react';

type Tone = 'concise-direct' | 'builder-pitch' | 'executive-formal';

/**
 * Small guided modal (#21): explains the JD in 2-4 plain lines, asks what mindset/angle
 * the candidate wants highlighted, then crafts a human, zero-slop Cover Letter.
 */
export function GuidedCoverLetterModal({
  open,
  initialJobText = '',
  versionId,
  coverStyleId,
  onGenerated,
  onClose,
}: {
  open: boolean;
  initialJobText?: string;
  versionId: string | null;
  coverStyleId: string;
  onGenerated: (coverLetter: string) => Promise<void>;
  onClose: () => void;
}) {
  const [jobText, setJobText] = useState(initialJobText);
  const [roleBrief, setRoleBrief] = useState<string[]>([]);
  const [questions, setQuestions] = useState<string[]>([]);
  const [userThoughts, setUserThoughts] = useState('');
  const [tone, setTone] = useState<Tone>('concise-direct');
  const [busyAnalyze, setBusyAnalyze] = useState(false);
  const [busyGen, setBusyGen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const handleAnalyzeRole = async () => {
    if (jobText.trim().length < 20) {
      setErrorMsg('Paste the job description (at least a few lines) first.');
      return;
    }
    setBusyAnalyze(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/resumes/cover-guide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step: 'analyze', jobText }),
      });
      const json = (await res.json()) as {
        roleBrief?: string[];
        promptQuestions?: string[];
        suggestedTone?: Tone;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error ?? 'Could not analyze job post.');
      setRoleBrief(json.roleBrief ?? []);
      setQuestions(json.promptQuestions ?? []);
      if (json.suggestedTone) setTone(json.suggestedTone);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Role brief failed.');
    } finally {
      setBusyAnalyze(false);
    }
  };

  const handleGenerate = async () => {
    if (jobText.trim().length < 20) {
      setErrorMsg('Paste the job description first.');
      return;
    }
    setBusyGen(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/resumes/cover-guide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 'generate',
          jobText,
          userThoughts,
          tone,
          coverStyleId,
          versionId,
        }),
      });
      const json = (await res.json()) as {
        coverLetter?: string;
        error?: string;
      };
      if (!res.ok || !json.coverLetter) {
        throw new Error(json.error ?? 'Could not draft cover letter.');
      }
      await onGenerated(json.coverLetter);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Cover letter generation failed.',
      );
    } finally {
      setBusyGen(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="no-print fixed inset-0 z-50 bg-[#1C1C1E]/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Human Cover Letter Guide"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[520px] rounded-t-[24px] sm:rounded-[24px] bg-[#F7F5F0] text-[#1C1C1E] p-5 flex flex-col gap-3.5 shadow-2xl border border-[#E4E0D7] max-h-[88vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-heading text-[20px] font-semibold">
              Craft a Human Cover Letter
            </h3>
            <p className="text-[12px] text-[#5F5E5A]">
              WRESUME explains what this role actually wants, asks your real angle, and writes without AI slop.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full border border-[#D8D4CA] text-[16px] cursor-pointer"
          >
            ×
          </button>
        </div>

        <div className="flex flex-col gap-2">
          <textarea
            value={jobText}
            onChange={(e) => setJobText(e.target.value)}
            rows={4}
            placeholder="Paste job description here..."
            className="w-full rounded-[12px] border border-[#D8D4CA] bg-[#FFFFFF] p-3 text-[13px] resize-y"
          />
          <button
            type="button"
            disabled={busyAnalyze || jobText.trim().length < 20}
            onClick={() => void handleAnalyzeRole()}
            className="self-start min-h-[36px] px-3.5 rounded-[10px] bg-[#1C1C1E] text-[#F7F5F0] text-[12.5px] font-semibold cursor-pointer disabled:opacity-45 inline-flex items-center gap-2"
          >
            {busyAnalyze ? (
              <>
                <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-[#F7F5F0]/30 border-t-[#F7F5F0] animate-spin" />
                Explaining JD...
              </>
            ) : (
              '1. Explain this JD in 3 lines'
            )}
          </button>
        </div>

        {busyAnalyze ? (
          <div className="rounded-[14px] bg-[#FFFFFF] border border-[#B7341F]/35 p-3.5 flex flex-col gap-2">
            <div className="flex items-center gap-2 text-[12px] font-semibold text-[#B7341F]">
              <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-[#B7341F]/30 border-t-[#B7341F] animate-spin" />
              Reading job description &amp; extracting core requirements...
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#E9E6DE] overflow-hidden">
              <div className="h-full w-2/3 bg-[#B7341F] animate-pulse rounded-full" />
            </div>
          </div>
        ) : roleBrief.length > 0 ? (
          <div className="rounded-[14px] bg-[#FFFFFF] border border-[#E4E0D7] p-3.5 flex flex-col gap-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#B7341F]">
              What this role actually cares about
            </div>
            <ul className="space-y-1 text-[12.5px] text-[#1C1C1E] list-disc pl-4">
              {roleBrief.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
            {questions.length > 0 ? (
              <div className="pt-2 border-t border-[#E4E0D7] text-[12px] text-[#5F5E5A] space-y-1">
                <div className="font-semibold text-[#1C1C1E]">
                  Your quick note (makes it 100% real):
                </div>
                {questions.map((q, i) => (
                  <p key={i}>• {q}</p>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <label className="text-[12px] font-semibold text-[#1C1C1E]">
            Your honest thoughts / mind state for this job (1–3 rough lines OK)
          </label>
          <textarea
            value={userThoughts}
            onChange={(e) => setUserThoughts(e.target.value)}
            rows={3}
            placeholder="e.g. I built REENO using LangChain + Groq and saw their production eval problem — I genuinely want to debug messy agent pipelines."
            className="w-full rounded-[12px] border border-[#D8D4CA] bg-[#FFFFFF] p-3 text-[13px] resize-y"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'concise-direct', label: 'Direct Startup (130w)' },
              { id: 'builder-pitch', label: 'Builder Pitch (160w)' },
              { id: 'executive-formal', label: 'Formal Classic' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTone(t.id)}
              className={`px-3 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer ${
                tone === t.id
                  ? 'bg-[#B7341F] text-[#F7F5F0]'
                  : 'bg-[#FFFFFF] border border-[#E4E0D7] text-[#5F5E5A]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {errorMsg ? (
          <p className="text-[12.5px] text-[#B7341F]">{errorMsg}</p>
        ) : null}

        {busyGen ? (
          <div className="rounded-[12px] bg-[#1C1C1E] text-[#F7F5F0] p-3 flex flex-col gap-2">
            <div className="flex items-center gap-2 text-[12px] font-semibold">
              <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-[#F7F5F0]/30 border-t-[#B7341F] animate-spin" />
              Weaving your thoughts + verified builds into a clean human letter...
            </div>
            <div className="h-1 w-full rounded-full bg-[#3A3A3C] overflow-hidden">
              <div className="h-full w-3/4 bg-[#B7341F] animate-pulse rounded-full" />
            </div>
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="h-[40px] px-4 rounded-[12px] text-[13px] text-[#5F5E5A] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busyGen || jobText.trim().length < 20}
            onClick={() => void handleGenerate()}
            className="h-[40px] px-5 rounded-[12px] bg-[#B7341F] text-[#F7F5F0] text-[13px] font-semibold cursor-pointer disabled:opacity-45"
          >
            {busyGen ? 'Crafting letter...' : '2. Write & Polish Letter'}
          </button>
        </div>
      </div>
    </div>
  );
}
