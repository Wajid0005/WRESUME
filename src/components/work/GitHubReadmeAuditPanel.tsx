'use client';

import { useState, type FormEvent } from 'react';
import type { GitHubWriteStatus } from '@/lib/github/repoTokens';
import type { JevRepoAuditResult } from '@/lib/jev/repoAudit';

interface RepoPanelCard {
  key: string;
  projectRowId: string | null;
  title: string;
  repoUrl: string;
  readmeDraft: string;
  audit: JevRepoAuditResult | null;
}

const README_STATUS_STYLE: Record<
  JevRepoAuditResult['readmeStatus'],
  { label: string; cls: string }
> = {
  missing: {
    label: 'README Missing',
    cls: 'bg-[#B7341F]/12 text-[#B7341F] border-[#B7341F]/30',
  },
  weak: {
    label: 'Weak README',
    cls: 'bg-[#D97706]/12 text-[#B45309] border-[#D97706]/30',
  },
  fair: {
    label: 'Fair README',
    cls: 'bg-[#264A73]/12 text-[#264A73] border-[#264A73]/30',
  },
  strong: {
    label: 'Strong README',
    cls: 'bg-[#3D6B45]/12 text-[#3D6B45] border-[#3D6B45]/30',
  },
};

const COMPLETION_LABEL: Record<
  JevRepoAuditResult['completionStatus'],
  string
> = {
  early_prototype: 'Early Prototype',
  in_progress: 'In Progress',
  mostly_complete: 'Mostly Complete',
  production_ready: 'Production Ready',
};

/**
 * JEV GitHub README reviewer, honest README writer, completion auditor, and GitHub pusher.
 */
export function GitHubReadmeAuditPanel({
  card,
  writeStatus,
  onWriteStatusChanged,
  onDataChanged,
  onToast,
}: {
  card: RepoPanelCard;
  writeStatus: GitHubWriteStatus | null;
  onWriteStatusChanged: (status: GitHubWriteStatus) => void;
  onDataChanged: () => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const [repoUrlInput, setRepoUrlInput] = useState(card.repoUrl);
  const [draftText, setDraftText] = useState(card.readmeDraft);
  const [audit, setAudit] = useState<JevRepoAuditResult | null>(card.audit);
  const [editorMode, setEditorMode] = useState<'edit' | 'preview'>('edit');
  const [busyAudit, setBusyAudit] = useState(false);
  const [busySave, setBusySave] = useState(false);
  const [busyPush, setBusyPush] = useState(false);
  const [busyToken, setBusyToken] = useState(false);
  const [showTokenBox, setShowTokenBox] = useState(false);
  const [tokenInput, setTokenInput] = useState('');
  const [commitMessage, setCommitMessage] = useState(
    'docs: update honest README.md via WRESUME JEV',
  );
  const [pushedCommitUrl, setPushedCommitUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeAudit = audit ?? card.audit;
  const activeRepoUrl = (repoUrlInput || card.repoUrl).trim();
  const isGitHubRepo = /github\.com\/[^/]+\/[^/]+/i.test(activeRepoUrl);

  const handleRunAudit = async () => {
    if (!activeRepoUrl) {
      setErrorMsg('Enter a GitHub repository URL first.');
      return;
    }
    setBusyAudit(true);
    setErrorMsg(null);
    setPushedCommitUrl(null);
    try {
      const res = await fetch('/api/projects/github-readme', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'audit',
          projectId: card.projectRowId,
          title: card.title,
          repoUrl: activeRepoUrl,
        }),
      });
      const json = (await res.json()) as {
        audit?: JevRepoAuditResult;
        writeStatus?: GitHubWriteStatus;
        error?: string;
      };
      if (!res.ok || !json.audit) {
        throw new Error(json.error ?? 'JEV repo audit failed.');
      }
      setAudit(json.audit);
      setDraftText(json.audit.honestReadme);
      if (json.writeStatus) onWriteStatusChanged(json.writeStatus);
      await onDataChanged();
      onToast(
        `JEV reviewed ${json.audit.filesInspected.length} files · ${json.audit.completionScore}% complete`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to audit GitHub repo.',
      );
    } finally {
      setBusyAudit(false);
    }
  };

  const handleSaveDraft = async () => {
    setBusySave(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/projects/github-readme', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_draft',
          projectId: card.projectRowId,
          title: card.title,
          repoUrl: activeRepoUrl,
          readmeDraft: draftText,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? 'Could not save draft.');
      await onDataChanged();
      onToast('README draft saved in WRESUME');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to save README draft.',
      );
    } finally {
      setBusySave(false);
    }
  };

  const handlePushToGitHub = async () => {
    if (!draftText.trim()) {
      setErrorMsg('Write or generate a README before pushing to GitHub.');
      return;
    }
    setBusyPush(true);
    setErrorMsg(null);
    setPushedCommitUrl(null);
    try {
      const res = await fetch('/api/projects/github-readme', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'push',
          projectId: card.projectRowId,
          title: card.title,
          repoUrl: activeRepoUrl,
          readmeDraft: draftText,
          commitMessage,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        needsWriteToken?: boolean;
        writeStatus?: GitHubWriteStatus;
        commitUrl?: string;
        created?: boolean;
        error?: string;
      };
      if (json.writeStatus) onWriteStatusChanged(json.writeStatus);
      if (json.needsWriteToken) {
        setShowTokenBox(true);
        throw new Error(json.error ?? 'GitHub write token required to push.');
      }
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? 'Failed to push README to GitHub.');
      }
      setPushedCommitUrl(json.commitUrl ?? null);
      await onDataChanged();
      onToast(
        json.created
          ? 'Created README.md and pushed to GitHub!'
          : 'Updated README.md and pushed to GitHub!',
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'GitHub README push failed.',
      );
    } finally {
      setBusyPush(false);
    }
  };

  const handleSaveToken = async (e: FormEvent) => {
    e.preventDefault();
    if (!tokenInput.trim()) return;
    setBusyToken(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/projects/github-readme', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_token',
          token: tokenInput.trim(),
        }),
      });
      const json = (await res.json()) as {
        writeStatus?: GitHubWriteStatus;
        error?: string;
      };
      if (!res.ok || !json.writeStatus) {
        throw new Error(json.error ?? 'Invalid GitHub token.');
      }
      onWriteStatusChanged(json.writeStatus);
      setTokenInput('');
      setShowTokenBox(false);
      onToast(
        `GitHub push connected for @${json.writeStatus.handle || 'your account'}`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not validate GitHub token.',
      );
    } finally {
      setBusyToken(false);
    }
  };

  const handleConnectOAuth = async () => {
    setErrorMsg(null);
    try {
      const res = await fetch('/api/connections/oauth/github/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ returnTo: '/work' }),
      });
      const json = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !json.url) {
        setShowTokenBox(true);
        throw new Error(json.error ?? 'GitHub OAuth is not configured yet.');
      }
      window.location.href = json.url;
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to start GitHub OAuth.',
      );
    }
  };

  const statusMeta = activeAudit
    ? README_STATUS_STYLE[activeAudit.readmeStatus]
    : null;

  return (
    <div className="flex flex-col gap-4">
      {/* JEV Audit Controls Bar */}
      <div className="rounded-[18px] bg-[#F7F5F0] border border-[#E4E0D7] p-4 flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#5F5E5A]">
              JEV Repo Inspector & Honest README Writer
            </div>
            <p className="text-[13px] text-[#5F5E5A] mt-0.5">
              Reads real files in your repo, checks if README is missing/weak, audits what is incomplete, and writes an honest README you can push.
            </p>
          </div>
          <button
            type="button"
            disabled={busyAudit || !isGitHubRepo}
            onClick={() => void handleRunAudit()}
            className="min-h-[42px] px-4 rounded-[12px] bg-[#1C1C1E] text-[#F7F5F0] text-[13px] font-semibold hover:bg-[#B7341F] transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            {busyAudit ? 'Analyzing repo files...' : '✦ Audit repo with JEV'}
          </button>
        </div>

        {!isGitHubRepo ? (
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={repoUrlInput}
              onChange={(e) => setRepoUrlInput(e.target.value)}
              placeholder="Paste GitHub repo URL (e.g. https://github.com/Wajid0005/my-app)"
              className="flex-1 h-[40px] rounded-[10px] border border-[#D8D4CA] bg-[#FFFFFF] px-3 text-[13px]"
            />
          </div>
        ) : null}

        {activeAudit ? (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {statusMeta ? (
              <span
                className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11.5px] font-bold border ${statusMeta.cls}`}
              >
                {statusMeta.label} · {activeAudit.readmeScore}/100
              </span>
            ) : null}
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11.5px] font-bold bg-[#1C1C1E] text-[#F7F5F0]">
              {activeAudit.completionScore}% complete ·{' '}
              {COMPLETION_LABEL[activeAudit.completionStatus]}
            </span>
            <span className="text-[11.5px] text-[#5F5E5A]">
              Inspected {activeAudit.filesInspected.length} files
            </span>
          </div>
        ) : null}
      </div>

      {errorMsg ? (
        <div className="rounded-[14px] bg-[#B7341F]/10 border border-[#B7341F]/30 px-3.5 py-2.5 text-[13px] text-[#B7341F]">
          {errorMsg}
        </div>
      ) : null}

      {pushedCommitUrl ? (
        <div className="rounded-[14px] bg-[#3D6B45]/10 border border-[#3D6B45]/30 px-3.5 py-2.5 text-[13px] text-[#3D6B45] flex items-center justify-between gap-3">
          <span className="font-medium">
            README.md pushed cleanly to GitHub!
          </span>
          <a
            href={pushedCommitUrl}
            target="_blank"
            rel="noreferrer"
            className="font-bold underline shrink-0"
          >
            View commit ↗
          </a>
        </div>
      ) : null}

      {/* JEV Completion & Code Edit Review */}
      {activeAudit ? (
        <div className="rounded-[18px] bg-[#FFFFFF] border border-[#E4E0D7] p-4 flex flex-col gap-3.5">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#5F5E5A]">
              JEV README Verdict
            </div>
            <p className="text-[13.5px] text-[#1C1C1E] font-medium mt-0.5">
              {activeAudit.readmeVerdict}
            </p>
            {activeAudit.readmeIssues.length > 0 ? (
              <ul className="mt-1.5 space-y-1 text-[12.5px] text-[#5F5E5A] list-disc pl-4">
                {activeAudit.readmeIssues.map((issue, idx) => (
                  <li key={idx}>{issue}</li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1 border-t border-[#E4E0D7]">
            <div className="rounded-[14px] bg-[#3D6B45]/6 border border-[#3D6B45]/20 p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#3D6B45] mb-1.5">
                Verified Working
              </div>
              {activeAudit.completedFeatures.length === 0 ? (
                <p className="text-[12.5px] text-[#5F5E5A]">
                  Initial scaffold only.
                </p>
              ) : (
                <ul className="space-y-1 text-[12.5px] text-[#1C1C1E] list-disc pl-4">
                  {activeAudit.completedFeatures.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-[14px] bg-[#B7341F]/6 border border-[#B7341F]/20 p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#B7341F] mb-1.5">
                Incomplete / Missing
              </div>
              {activeAudit.missingOrIncomplete.length === 0 ? (
                <p className="text-[12.5px] text-[#3D6B45]">
                  No major blockers flagged.
                </p>
              ) : (
                <ul className="space-y-1 text-[12.5px] text-[#1C1C1E] list-disc pl-4">
                  {activeAudit.missingOrIncomplete.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {activeAudit.editSuggestions.length > 0 ? (
            <div className="pt-1 border-t border-[#E4E0D7] flex flex-col gap-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#5F5E5A]">
                Suggested Edits to Finish Project
              </div>
              {activeAudit.editSuggestions.map((item, idx) => (
                <div
                  key={idx}
                  className="rounded-[12px] bg-[#F7F5F0] border border-[#E4E0D7] p-3 flex flex-col gap-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12.5px] font-bold text-[#1C1C1E]">
                      {item.area}
                    </span>
                    <div className="flex items-center gap-2">
                      <code className="text-[11px] bg-[#FFFFFF] border border-[#E4E0D7] px-2 py-0.5 rounded-[6px] text-[#5F5E5A]">
                        {item.filePath}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(
                            `${item.filePath}: ${item.fixSuggestion}`,
                          );
                          onToast('Copied fix suggestion');
                        }}
                        className="text-[11px] font-semibold text-[#B7341F] hover:underline cursor-pointer"
                      >
                        Copy fix
                      </button>
                    </div>
                  </div>
                  <p className="text-[12px] text-[#5F5E5A]">{item.issue}</p>
                  <p className="text-[12.5px] text-[#1C1C1E]">
                    <span className="font-semibold">Fix:</span>{' '}
                    {item.fixSuggestion}
                  </p>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Editable Honest README + Push to GitHub */}
      <div className="rounded-[18px] bg-[#F7F5F0] border border-[#E4E0D7] p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[12px] font-bold uppercase tracking-wider text-[#1C1C1E]">
            README.md Draft
          </div>
          <div className="inline-flex rounded-[10px] bg-[#E9E6DE] p-0.5 gap-0.5">
            <button
              type="button"
              onClick={() => setEditorMode('edit')}
              className={`px-3 py-1 rounded-[8px] text-[12px] font-semibold cursor-pointer ${
                editorMode === 'edit'
                  ? 'bg-[#FFFFFF] text-[#1C1C1E]'
                  : 'text-[#5F5E5A]'
              }`}
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => setEditorMode('preview')}
              className={`px-3 py-1 rounded-[8px] text-[12px] font-semibold cursor-pointer ${
                editorMode === 'preview'
                  ? 'bg-[#FFFFFF] text-[#1C1C1E]'
                  : 'text-[#5F5E5A]'
              }`}
            >
              Preview
            </button>
          </div>
        </div>

        {editorMode === 'edit' ? (
          <textarea
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            rows={12}
            placeholder="Run 'Audit repo with JEV' above to inspect your code and draft an honest README.md, or write your README here..."
            className="w-full rounded-[14px] border border-[#D8D4CA] bg-[#FFFFFF] p-3.5 font-mono text-[12.5px] leading-relaxed text-[#1C1C1E] resize-y"
          />
        ) : (
          <div className="rounded-[14px] border border-[#E4E0D7] bg-[#FFFFFF] p-4 text-[13.5px] leading-relaxed text-[#1C1C1E] whitespace-pre-wrap max-h-[380px] overflow-y-auto">
            {draftText ||
              'No README draft yet. Click "Audit repo with JEV" above to generate an honest README from your code.'}
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <input
            value={commitMessage}
            onChange={(e) => setCommitMessage(e.target.value)}
            placeholder="Commit message"
            className="flex-1 h-[40px] rounded-[10px] border border-[#D8D4CA] bg-[#FFFFFF] px-3 text-[12.5px]"
          />
          <button
            type="button"
            disabled={busySave}
            onClick={() => void handleSaveDraft()}
            className="h-[40px] px-4 rounded-[10px] border border-[#1C1C1E] bg-[#FFFFFF] text-[#1C1C1E] text-[13px] font-semibold hover:bg-[#E9E6DE] transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            {busySave ? 'Saving...' : 'Save draft'}
          </button>
          <button
            type="button"
            disabled={busyPush || !isGitHubRepo || !draftText.trim()}
            onClick={() => void handlePushToGitHub()}
            className="h-[40px] px-4 rounded-[10px] bg-[#B7341F] text-[#F7F5F0] text-[13px] font-semibold hover:brightness-95 transition-all cursor-pointer disabled:opacity-50 shrink-0"
          >
            {busyPush ? 'Pushing...' : 'Push README to GitHub'}
          </button>
        </div>

        {/* Inline GitHub Write Token Helper when push access is missing */}
        {(!writeStatus?.hasWriteAccess || showTokenBox) && (
          <div className="rounded-[14px] bg-[#FFFFFF] border border-[#E4E0D7] p-3.5 flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[12.5px] font-semibold text-[#1C1C1E]">
                {writeStatus?.hasWriteAccess
                  ? `GitHub push ready (@${writeStatus.handle})`
                  : 'Enable 1-click Push to GitHub'}
              </div>
              <div className="flex items-center gap-3">
                {writeStatus?.oauthConfigured ? (
                  <button
                    type="button"
                    onClick={() => void handleConnectOAuth()}
                    className="text-[12px] font-bold text-[#B7341F] hover:underline cursor-pointer"
                  >
                    1-tap GitHub OAuth ↗
                  </button>
                ) : null}
                <a
                  href="https://github.com/settings/tokens/new?scopes=public_repo&description=WRESUME+JEV+README+Push"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[12px] font-semibold text-[#5F5E5A] hover:text-[#1C1C1E] underline"
                >
                  Create GitHub token ↗
                </a>
              </div>
            </div>
            <p className="text-[12px] text-[#5F5E5A]">
              Reading public repos works without a token. Paste a GitHub token with <code className="text-[#1C1C1E]">public_repo</code> / Contents write access once so WRESUME can commit <code className="text-[#1C1C1E]">README.md</code> directly.
            </p>
            <form onSubmit={handleSaveToken} className="flex gap-2">
              <input
                type="password"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="ghp_... or github_pat_..."
                className="flex-1 h-[38px] rounded-[10px] border border-[#D8D4CA] bg-[#F7F5F0]/60 px-3 text-[12.5px]"
              />
              <button
                type="submit"
                disabled={busyToken || !tokenInput.trim()}
                className="h-[38px] px-4 rounded-[10px] bg-[#1C1C1E] text-[#F7F5F0] text-[12.5px] font-semibold cursor-pointer disabled:opacity-50 shrink-0"
              >
                {busyToken ? 'Checking...' : 'Save token'}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
