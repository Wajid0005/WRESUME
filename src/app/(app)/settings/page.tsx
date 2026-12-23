'use client';

import { Suspense, useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell, WBadge } from '@/components/AppShell';
import { SmartConnectorsPanel } from '@/components/SmartConnectorsPanel';
import { useVault } from '@/components/VaultProvider';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

interface SettingsState {
  ask_before_sending: boolean;
  send_from_own_gmail: boolean;
  nudge_after_days: number;
  preferred_ai_provider: 'gemini' | 'groq';
}

interface ConnectionRow {
  id: string;
  provider: string;
  status: string;
  account_label: string;
  last_synced_at: string | null;
}

function SettingsContent() {
  const router = useRouter();
  const { isJevSyncing, jevSummary, runJevSync } = useVault();
  const searchParams = useSearchParams();
  const gmailStatus = searchParams.get('gmail');
  const connectedAccount = searchParams.get('account');
  const gmailError = searchParams.get('gmail_error');

  const [account, setAccount] = useState<{ email: string; fullName: string }>({
    email: '',
    fullName: '',
  });
  const [settings, setSettings] = useState<SettingsState | null>(null);
  const [connections, setConnections] = useState<ConnectionRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [isUpdatingPass, setIsUpdatingPass] = useState(false);
  const [passMessage, setPassMessage] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    const res = await fetch('/api/settings');
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? 'Failed to load settings');
    return json as {
      account: { email: string; fullName: string };
      settings: SettingsState;
      connections: ConnectionRow[];
    };
  }, []);

  useEffect(() => {
    let active = true;
    loadSettings()
      .then((json) => {
        if (active) {
          setAccount(json.account);
          setSettings(json.settings);
          setConnections(json.connections ?? []);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Unable to load settings.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [loadSettings]);

  const updateSettings = async (patch: Partial<SettingsState>) => {
    if (!settings) return;
    const next = { ...settings, ...patch };
    setSettings(next);
    await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
  };

  const handleUpdatePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPassMessage(null);
    if (newPassword.length < 8) {
      setPassMessage('Password must be at least 8 characters.');
      return;
    }
    setIsUpdatingPass(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: updateErr } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (updateErr) throw updateErr;
      setNewPassword('');
      setPassMessage(
        'Password updated! You can now sign in with Email + Password on laptop and phone.',
      );
    } catch (err) {
      setPassMessage(
        err instanceof Error ? err.message : 'Could not update password.',
      );
    } finally {
      setIsUpdatingPass(false);
    }
  };

  const handleConnectGmail = async () => {
    setError(null);
    try {
      const res = await fetch('/api/connections/gmail/start', {
        method: 'POST',
      });
      const json = await res.json();
      if (!res.ok || !json.url) {
        throw new Error(json.error ?? 'Unable to start Gmail OAuth.');
      }
      window.location.assign(json.url);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to start Gmail OAuth.',
      );
    }
  };

  const handleDisconnect = async (id: string) => {
    const res = await fetch(`/api/connections/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      const fresh = await loadSettings();
      setConnections(fresh.connections ?? []);
    }
  };

  const handleSyncNow = async () => {
    setIsSyncing(true);
    setSyncNotice(null);
    try {
      const res = await fetch('/api/sync/gmail', { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Sync failed.');
      const fresh = await loadSettings();
      setConnections(fresh.connections ?? []);
      setSyncNotice(
        `Synced ${json.accountsSynced} inbox(es): scanned ${json.totalScanned} new emails, imported ${json.totalImported} jobs.`,
      );
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSignOut = async () => {
    setIsSigningOut(true);
    await fetch('/api/auth/signout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  };

  const gmailConnections = connections.filter((c) => c.provider === 'gmail');

  return (
    <div className="flex flex-col gap-6 max-w-[680px]">
      <header className="flex items-end justify-between gap-4">
        <h1 className="font-heading text-[34px] md:text-[42px] font-semibold leading-tight text-[#1C1C1E]">
          Settings
        </h1>
        <WBadge />
      </header>

      {gmailStatus === 'connected' ? (
        <div className="rounded-[16px] bg-[#FFFFFF] border border-[#3D6B45]/40 px-4 py-3 text-[14px] text-[#3D6B45]">
          Connected {connectedAccount || 'Gmail account'}! You can connect up to
          3+ Gmail accounts or sync jobs now.
        </div>
      ) : null}

      {gmailError ? (
        <div className="rounded-[16px] bg-[#FFFFFF] border border-[#B7341F]/40 px-4 py-3 text-[14px] text-[#B7341F]">
          Gmail connection error: {gmailError}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-[20px] bg-[#FFFFFF] border border-[#B7341F]/30 p-5 text-[14px] text-[#B7341F]">
          {error}
        </div>
      ) : null}

      {/* Account */}
      <section className="flex flex-col gap-2">
        <h2 className="text-[13px] font-semibold text-[#5F5E5A]">Account</h2>
        <div className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7]/80 divide-y divide-[#E4E0D7] px-5">
          <div className="py-4 flex items-center justify-between gap-4">
            <span className="font-medium text-[15px]">Name</span>
            <span className="text-[14px] text-[#5F5E5A]">
              {account.fullName || 'Not set yet'}
            </span>
          </div>
          <div className="py-4 flex items-center justify-between gap-4">
            <span className="font-medium text-[15px]">Email</span>
            <span className="text-[14px] text-[#5F5E5A]">
              {account.email || '—'}
            </span>
          </div>
          <div className="py-2">
            <button
              type="button"
              onClick={handleSignOut}
              disabled={isSigningOut}
              className="min-h-[44px] w-full text-left font-medium text-[15px] text-[#B7341F] cursor-pointer"
            >
              {isSigningOut ? 'Signing out...' : 'Sign out'}
            </button>
          </div>
        </div>
      </section>

      {/* Set / Update Password for Phone & Email Sign-In */}
      <section className="flex flex-col gap-2">
        <h2 className="text-[13px] font-semibold text-[#5F5E5A]">
          Set / Update Password
        </h2>
        <form
          onSubmit={handleUpdatePassword}
          className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7]/80 p-5 flex flex-col gap-3"
        >
          <p className="text-[13px] text-[#5F5E5A]">
            Save or change your account password so Email + Password login works on both laptop and phone Wi-Fi.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (min 8 characters)"
              autoComplete="new-password"
              className="flex-1 h-[46px] rounded-[12px] border border-[#D8D4CA] px-3.5 text-[15px] focus:outline-none focus:border-[#1C1C1E]"
            />
            <button
              type="submit"
              disabled={isUpdatingPass}
              className="h-[46px] px-5 rounded-[12px] bg-[#1C1C1E] text-[#F7F5F0] text-[14px] font-semibold hover:bg-[#1C1C1E]/90 disabled:opacity-50 cursor-pointer shrink-0"
            >
              {isUpdatingPass ? 'Saving...' : 'Save password'}
            </button>
          </div>
          {passMessage ? (
            <p className="text-[13px] text-[#3D6B45]">{passMessage}</p>
          ) : null}
        </form>
      </section>

      {/* Multi-Gmail Connections */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[13px] font-semibold text-[#5F5E5A]">
            Gmail accounts ({gmailConnections.length})
          </h2>
          {gmailConnections.length > 0 ? (
            <button
              type="button"
              onClick={handleSyncNow}
              disabled={isSyncing}
              className="text-[13px] font-semibold text-[#B7341F] hover:underline cursor-pointer disabled:opacity-50"
            >
              {isSyncing ? 'Syncing...' : 'Sync all now'}
            </button>
          ) : null}
        </div>

        <div className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7]/80 divide-y divide-[#E4E0D7] px-5">
          {gmailConnections.length === 0 ? (
            <div className="py-4 text-[14px] text-[#5F5E5A]">
              No Gmail inboxes connected yet. Connect all 3 of your job-search
              emails so AI can track replies automatically.
            </div>
          ) : (
            gmailConnections.map((conn) => (
              <div
                key={conn.id}
                className="py-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="font-medium text-[15px] text-[#1C1C1E] truncate">
                    {conn.account_label}
                  </div>
                  <div className="text-[12px] text-[#3D6B45]">
                    Connected
                    {conn.last_synced_at
                      ? ` · synced ${new Date(conn.last_synced_at).toLocaleDateString('en-GB')}`
                      : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDisconnect(conn.id)}
                  className="min-h-[40px] px-3 rounded-[12px] text-[13px] text-[#B7341F] hover:bg-[#B7341F]/5 cursor-pointer shrink-0"
                >
                  Disconnect
                </button>
              </div>
            ))
          )}

          <div className="py-3">
            <button
              type="button"
              onClick={handleConnectGmail}
              className="min-h-[44px] w-full rounded-[14px] bg-[#1C1C1E] text-[#F7F5F0] text-[14px] font-semibold flex items-center justify-center hover:bg-[#1C1C1E]/90 transition-colors cursor-pointer"
            >
              + Connect Gmail account
            </button>
          </div>
        </div>

        {syncNotice ? (
          <p className="text-[13px] text-[#5F5E5A] px-1">{syncNotice}</p>
        ) : null}
        <p className="text-[12px] text-[#5F5E5A] px-1">
          Auto-syncs in the background when opened (&gt;30 min since last sync).
          Daily Vercel Cron will be enabled on deployment.
        </p>
      </section>

      {/* Setup Wizard */}
      <section className="flex flex-col gap-2">
        <h2 className="text-[13px] font-semibold text-[#5F5E5A]">Onboarding</h2>
        <div className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7]/80 px-5">
          <Link
            href="/onboarding"
            className="min-h-[52px] flex items-center justify-between text-[15px] font-medium hover:text-[#B7341F]"
          >
            <span>Resume upload &amp; email setup wizard</span>
            <span className="text-[14px] text-[#5F5E5A]">Open ›</span>
          </Link>
        </div>
      </section>

      {/* Chrome Extension Setup */}
      <section className="flex flex-col gap-2">
        <h2 className="text-[13px] font-semibold text-[#5F5E5A]">
          Chrome Extension (Job Portal Fit + Direct PDF Attach)
        </h2>
        <div className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7]/80 p-5 flex flex-col gap-2.5 text-[13.5px] text-[#5F5E5A]">
          <div className="font-semibold text-[15px] text-[#1C1C1E]">
            Install on Chrome in 3 steps (no disk download needed)
          </div>
          <ol className="list-decimal pl-5 space-y-1">
            <li>Open <code>chrome://extensions</code> and switch <strong>Developer mode</strong> ON (top-right).</li>
            <li>Click <strong>Load unpacked</strong> and select the folder <code>D:\WRESUME\extension</code>.</li>
            <li>Pin <strong>WRESUME</strong> in your Chrome toolbar—sign in once here and open any job portal to score fit, fill contacts, or attach your PDF directly in memory.</li>
          </ol>
          <div className="pt-1 flex flex-wrap items-center gap-3">
            <a
              href="/api/resumes/pdf"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[13px] font-semibold text-[#B7341F] hover:underline"
            >
              Preview generated A4 PDF bytes ↗
            </a>
          </div>
        </div>
      </section>

      {/* Smart Field-Aware Free Multi-App Connectors */}
      <section className="flex flex-col gap-2">
        <h2 className="text-[13px] font-semibold text-[#5F5E5A]">
          Connected apps (GitHub, LeetCode, Kaggle, Hugging Face, Drive, Calendar, Notion, Figma)
        </h2>
        <SmartConnectorsPanel
          returnTo="/settings"
          onConnected={() => {
            loadSettings()
              .then((json) => {
                setAccount(json.account);
                setSettings(json.settings);
                setConnections(json.connections ?? []);
              })
              .catch(() => {});
          }}
        />
      </section>

      {/* JEV Hourly Autopilot */}
      <section className="flex flex-col gap-2">
        <h2 className="text-[13px] font-semibold text-[#5F5E5A]">
          JEV Autopilot (Hourly Sync & Deduplication)
        </h2>
        <div className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7]/80 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex flex-col gap-1">
            <div className="text-[15px] font-semibold text-[#1C1C1E]">
              Every 60 minutes: Gmail + Apps + Duplicate Cleanup
            </div>
            <p className="text-[13px] text-[#5F5E5A]">
              {jevSummary
                ? `Last run: removed ${jevSummary.duplicateFactsRemoved} duplicate facts & ${jevSummary.duplicateJobsRemoved} duplicate jobs. Quality ${jevSummary.readinessScore}%${jevSummary.passesGate ? ' (≥85% pass)' : ' (<85% Enhance suggested)'}.`
                : 'Keeps Personal info, Resume, Jobs, and Portfolio clean and updated without duplicate entries.'}
            </p>
          </div>
          <button
            type="button"
            disabled={isJevSyncing}
            onClick={() => {
              runJevSync(true)
                .then((res) => {
                  if (res) {
                    setSyncNotice(
                      `JEV synced: ${res.duplicateFactsRemoved} dup facts & ${res.duplicateJobsRemoved} dup jobs cleaned.`,
                    );
                  }
                  return loadSettings();
                })
                .then((json) => {
                  setConnections(json.connections ?? []);
                })
                .catch(() => {});
            }}
            className="min-h-[44px] px-4 rounded-[14px] bg-[#1C1C1E] text-[#F7F5F0] text-[13px] font-semibold hover:bg-[#323236] shrink-0 disabled:opacity-50"
          >
            {isJevSyncing ? 'Running JEV...' : 'Run JEV Sync Now'}
          </button>
        </div>
      </section>

      {/* AI & Follow-up settings */}
      {settings ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-[13px] font-semibold text-[#5F5E5A]">
            AI & Follow-up emails
          </h2>
          <div className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7]/80 divide-y divide-[#E4E0D7] px-5">
            <div className="py-4 flex items-center justify-between gap-4">
              <div>
                <div className="font-medium text-[15px]">
                  Preferred AI agent
                </div>
                <div className="text-[13px] text-[#5F5E5A]">
                  Used for Resume Tailor, Job Fit, and Gmail analysis
                </div>
              </div>
              <div className="inline-flex rounded-[12px] bg-[#F7F5F0] p-1 gap-1">
                {(['gemini', 'groq'] as const).map((provider) => (
                  <button
                    key={provider}
                    type="button"
                    onClick={() =>
                      updateSettings({ preferred_ai_provider: provider })
                    }
                    className={`min-h-[36px] px-3 rounded-[9px] text-[13px] font-semibold capitalize cursor-pointer ${
                      settings.preferred_ai_provider === provider
                        ? 'bg-[#1C1C1E] text-[#F7F5F0]'
                        : 'text-[#5F5E5A]'
                    }`}
                  >
                    {provider}
                  </button>
                ))}
              </div>
            </div>

            <div className="py-4 flex items-center justify-between gap-4">
              <div>
                <div className="font-medium text-[15px]">
                  Ask me before sending
                </div>
                <div className="text-[13px] text-[#5F5E5A]">
                  Nothing goes out without your tap
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.ask_before_sending}
                onClick={() =>
                  updateSettings({
                    ask_before_sending: !settings.ask_before_sending,
                  })
                }
                className={`w-[54px] h-[32px] rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
                  settings.ask_before_sending ? 'bg-[#3D6B45]' : 'bg-[#D8D4CA]'
                }`}
              >
                <span
                  className={`block w-6 h-6 rounded-full bg-[#FFFFFF] transition-transform ${
                    settings.ask_before_sending
                      ? 'translate-x-[22px]'
                      : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* Data Export */}
      <section className="flex flex-col gap-2">
        <h2 className="text-[13px] font-semibold text-[#5F5E5A]">Your data</h2>
        <div className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7]/80 px-5">
          <a
            href="/api/export"
            className="min-h-[52px] flex items-center justify-between text-[15px] font-medium hover:text-[#B7341F]"
          >
            <span>Export everything</span>
            <span className="text-[14px] text-[#5F5E5A]">JSON ›</span>
          </a>
        </div>
      </section>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <SettingsContent />
      </Suspense>
    </AppShell>
  );
}
