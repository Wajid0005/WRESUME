'use client';

import { useCallback, useEffect, useState } from 'react';
import type { AppProviderId, ConnectorCatalogItem } from '@/lib/connectors/catalog';

interface ConnectionItem {
  id: string;
  provider: string;
  status: string;
  account_label: string;
  scopes: string[];
  last_synced_at: string | null;
}

interface CatalogResponse {
  track: 'IT' | 'Non-IT';
  catalog: ConnectorCatalogItem[];
  connections: ConnectionItem[];
  suggestedHandles: Partial<Record<AppProviderId, string>>;
  oauthConfigured?: Partial<Record<AppProviderId, boolean>>;
}

function AppLogo({ id }: { id: AppProviderId }) {
  const styles: Record<AppProviderId, { bg: string; glyph: React.ReactNode }> = {
    github: {
      bg: '#181717',
      glyph: (
        <path
          d="M12 3a9 9 0 0 0-2.8 17.5c.4.1.6-.2.6-.4v-1.6c-2.5.5-3-1.1-3-1.1-.4-1-1-1.3-1-1.3-.8-.6.1-.6.1-.6.9.1 1.4.9 1.4.9.8 1.4 2.1 1 2.6.8.1-.6.3-1 .6-1.2-2-.2-4.1-1-4.1-4.4 0-1 .3-1.8.9-2.4-.1-.2-.4-1.1.1-2.3 0 0 .8-.2 2.5.9a8.6 8.6 0 0 1 4.5 0c1.7-1.1 2.5-.9 2.5-.9.5 1.2.2 2.1.1 2.3.6.6.9 1.4.9 2.4 0 3.4-2.1 4.2-4.1 4.4.3.3.6.8.6 1.7v2.5c0 .2.2.5.6.4A9 9 0 0 0 12 3z"
          fill="#fff"
        />
      ),
    },
    leetcode: {
      bg: '#FFA116',
      glyph: (
        <path
          d="M13 6l-5 6 5 6M10 12h7"
          fill="none"
          stroke="#fff"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ),
    },
    kaggle: {
      bg: '#20BEFF',
      glyph: (
        <path
          d="M8 5v14M8 13l6-6M10.5 11.5L15 19"
          stroke="#fff"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      ),
    },
    huggingface: {
      bg: '#D97706',
      glyph: (
        <>
          <circle cx="12" cy="12" r="7" fill="none" stroke="#fff" strokeWidth="2" />
          <circle cx="9.5" cy="10.5" r="1" fill="#fff" />
          <circle cx="14.5" cy="10.5" r="1" fill="#fff" />
          <path d="M9 14c1 1.5 5 1.5 6 0" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
        </>
      ),
    },
    gmail: {
      bg: '#EA4335',
      glyph: (
        <>
          <path d="M4 7l8 6 8-6v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7z" fill="none" stroke="#fff" strokeWidth="2" />
          <path d="M4 7l8 6 8-6" fill="none" stroke="#fff" strokeWidth="2" />
        </>
      ),
    },
    google_drive: {
      bg: '#1A73E8',
      glyph: (
        <path
          d="M12 4l6.5 11H14L8.5 5.5 12 4zM5.5 15L12 4l2.5 4.2L8 19H5.5zM8 19l2-3.5h8.5L16.5 19H8z"
          fill="#fff"
        />
      ),
    },
    google_calendar: {
      bg: '#264A73',
      glyph: (
        <>
          <rect x="5" y="6" width="14" height="13" rx="2" fill="none" stroke="#fff" strokeWidth="2" />
          <path d="M8 4v3M16 4v3M5 10h14" stroke="#fff" strokeWidth="2" />
        </>
      ),
    },
    notion: {
      bg: '#1C1C1E',
      glyph: (
        <>
          <path d="M6 6h10l2 2v10H6V6z" fill="none" stroke="#fff" strokeWidth="2" />
          <path d="M9 15V9l5 6V9" fill="none" stroke="#fff" strokeWidth="2" />
        </>
      ),
    },
    figma: {
      bg: '#A259FF',
      glyph: (
        <>
          <circle cx="14" cy="12" r="2.2" fill="#fff" />
          <path
            d="M9.5 6.5h3v3h-3a1.5 1.5 0 0 1 0-3zM12.5 6.5h1.5a1.5 1.5 0 0 1 0 3h-1.5v-3zM9.5 10.5h3v3h-3a1.5 1.5 0 0 1 0-3zM9.5 14.5h3v1.5a1.5 1.5 0 0 1-3 0v-1.5z"
            fill="#fff"
          />
        </>
      ),
    },
  };

  const entry = styles[id];
  return (
    <span
      className="w-9 h-9 rounded-[11px] flex items-center justify-center shrink-0"
      style={{ backgroundColor: entry.bg }}
      aria-hidden="true"
    >
      <svg width="19" height="19" viewBox="0 0 24 24">
        {entry.glyph}
      </svg>
    </span>
  );
}

export function SmartConnectorsPanel({
  returnTo = '/settings',
  onConnected,
}: {
  returnTo?: string;
  onConnected?: () => void;
}) {
  const [data, setData] = useState<CatalogResponse | null>(null);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [expandedManual, setExpandedManual] = useState<Record<string, boolean>>({});
  const [busyProvider, setBusyProvider] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [statusLines, setStatusLines] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadCatalog = useCallback(async () => {
    const res = await fetch('/api/connections/catalog');
    const json = (await res.json()) as CatalogResponse & { error?: string };
    if (!res.ok) throw new Error(json.error ?? 'Failed to load apps.');
    return json;
  }, []);

  useEffect(() => {
    let active = true;
    loadCatalog()
      .then((json) => {
        if (!active) return;
        setData(json);

        setInputs((prev) => {
          const next = { ...prev };
          for (const [k, v] of Object.entries(json.suggestedHandles ?? {})) {
            if (!next[k] && v) next[k] = v;
          }
          for (const conn of json.connections) {
            if (!next[conn.provider] && conn.account_label) {
              next[conn.provider] = conn.account_label;
            }
          }
          return next;
        });

        setChecked((prev) => {
          if (Object.keys(prev).length > 0) return prev;
          const next: Record<string, boolean> = {};
          for (const [k, v] of Object.entries(json.suggestedHandles ?? {})) {
            if (v) next[k] = true;
          }
          return next;
        });
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load apps.');
        }
      });
    return () => {
      active = false;
    };
  }, [loadCatalog]);

  const connectionsByProvider = new Map<string, ConnectionItem[]>();
  for (const c of data?.connections ?? []) {
    const list = connectionsByProvider.get(c.provider) ?? [];
    list.push(c);
    connectionsByProvider.set(c.provider, list);
  }

  const toggleCheck = (id: string) => {
    setChecked((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleQuickApprove = async (item: ConnectorCatalogItem) => {
    setError(null);
    setStatusLines([]);
    setBusyProvider(item.id);

    try {
      if (item.authKind === 'google_bundle') {
        const res = await fetch('/api/connections/gmail/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            returnTo,
            googleApps:
              item.id === 'google_drive' || item.id === 'google_calendar'
                ? [item.id]
                : [],
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.url) {
          throw new Error(json.error ?? 'Could not start Google approval.');
        }
        window.location.assign(json.url);
        return;
      }

      if (
        (item.id === 'github' || item.id === 'notion' || item.id === 'figma') &&
        data?.oauthConfigured?.[item.id]
      ) {
        const res = await fetch(
          `/api/connections/oauth/${encodeURIComponent(item.id)}/start`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ returnTo }),
          },
        );
        const json = await res.json();
        if (!res.ok || !json.url) {
          throw new Error(json.error ?? `Could not start ${item.name} OAuth.`);
        }
        window.location.assign(json.url);
        return;
      }

      const val = (inputs[item.id] ?? '').trim();
      if (!val) {
        setChecked((prev) => ({ ...prev, [item.id]: true }));
        setExpandedManual((prev) => ({ ...prev, [item.id]: true }));
        return;
      }

      const res = await fetch('/api/connections/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apps: [{ provider: item.id, handle: val }] }),
      });
      const json = (await res.json()) as {
        results?: {
          provider: string;
          ok: boolean;
          summary: string;
          error?: string;
        }[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error ?? `Failed to connect ${item.name}.`);

      const first = json.results?.[0];
      if (first && !first.ok) throw new Error(first.error ?? 'Sync failed.');

      const fresh = await loadCatalog();
      setData(fresh);
      if (first?.summary) setStatusLines([`${item.name}: ${first.summary}`]);
      onConnected?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection failed.');
    } finally {
      setBusyProvider(null);
    }
  };

  const handleDisconnect = async (connId: string) => {
    await fetch(`/api/connections/${encodeURIComponent(connId)}`, {
      method: 'DELETE',
    });
    const fresh = await loadCatalog();
    setData(fresh);
  };

  const handleConnectSelected = async () => {
    if (!data) return;
    setError(null);
    setStatusLines([]);
    setIsConnecting(true);

    try {
      const selectedIds = Object.entries(checked)
        .filter(([, on]) => on)
        .map(([id]) => id as AppProviderId);

      if (selectedIds.length === 0) {
        throw new Error('Tick at least one app first.');
      }

      const batchApps: { provider: AppProviderId; handle?: string }[] = [];
      const googleExtrasToAuth: ('google_drive' | 'google_calendar')[] = [];
      let needsGmailOAuth = false;

      for (const id of selectedIds) {
        const item = data.catalog.find((c) => c.id === id);
        if (!item) continue;

        if (item.authKind === 'google_bundle') {
          const existingConns = connectionsByProvider.get(id) ?? [];
          if (existingConns.length > 0 && id !== 'gmail') {
            batchApps.push({ provider: id });
          } else {
            if (id === 'gmail') needsGmailOAuth = true;
            if (id === 'google_drive' || id === 'google_calendar') {
              googleExtrasToAuth.push(id);
            }
          }
        } else {
          const val = (inputs[id] ?? '').trim();
          const alreadyConnected = (connectionsByProvider.get(id) ?? []).length > 0;
          if (!val && !alreadyConnected) {
            throw new Error(`Enter your handle or token for ${item.name}.`);
          }
          batchApps.push({ provider: id, handle: val });
        }
      }

      const lines: string[] = [];

      if (batchApps.length > 0) {
        const res = await fetch('/api/connections/batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ apps: batchApps }),
        });
        const json = (await res.json()) as {
          results?: {
            provider: string;
            ok: boolean;
            summary: string;
            error?: string;
          }[];
          error?: string;
        };
        if (!res.ok) throw new Error(json.error ?? 'Batch connect failed.');

        for (const r of json.results ?? []) {
          lines.push(
            r.ok
              ? `${r.provider}: ${r.summary}`
              : `${r.provider} error: ${r.error}`,
          );
        }
        const fresh = await loadCatalog();
        setData(fresh);
        onConnected?.();
      }

      setStatusLines(lines);

      if (needsGmailOAuth || googleExtrasToAuth.length > 0) {
        const oauthRes = await fetch('/api/connections/gmail/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            returnTo,
            googleApps: googleExtrasToAuth,
          }),
        });
        const oauthJson = await oauthRes.json();
        if (!oauthRes.ok || !oauthJson.url) {
          throw new Error(oauthJson.error ?? 'Could not start Google sign-in.');
        }
        window.location.assign(oauthJson.url);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to connect selected apps.',
      );
    } finally {
      setIsConnecting(false);
    }
  };

  if (!data) {
    return (
      <div className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7]/80 p-5 text-[14px] text-[#5F5E5A]">
        Detecting your career track &amp; free connectors...
      </div>
    );
  }

  const recommended = data.catalog.filter(
    (c) => c.category === data.track || c.category === 'Both',
  );
  const otherSide = data.catalog.filter(
    (c) => c.category !== data.track && c.category !== 'Both',
  );

  const selectedCount = Object.values(checked).filter(Boolean).length;

  const renderGroup = (title: string, items: ConnectorCatalogItem[]) => (
    <div className="flex flex-col gap-2">
      <h3 className="text-[12px] font-semibold uppercase tracking-wider text-[#5F5E5A]">
        {title}
      </h3>
      <div className="rounded-[20px] bg-[#FFFFFF] border border-[#E4E0D7]/80 divide-y divide-[#E4E0D7] px-4">
        {items.map((item) => {
          const isChecked = Boolean(checked[item.id]);
          const existing = connectionsByProvider.get(item.id) ?? [];
          const isConnected = existing.length > 0;

          return (
            <div key={item.id} className="py-3.5 flex flex-col gap-2.5">
              <div className="flex items-start justify-between gap-3">
                <label className="flex items-start gap-3 cursor-pointer flex-1 min-w-0">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => toggleCheck(item.id)}
                    className="mt-2 w-5 h-5 rounded accent-[#B7341F] cursor-pointer shrink-0"
                  />
                  <AppLogo id={item.id} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[15px] text-[#1C1C1E]">
                        {item.name}
                      </span>
                      <span className="rounded-full bg-[#3D6B45]/10 text-[#3D6B45] px-2 py-0.5 text-[11px] font-semibold">
                        {item.costLabel}
                      </span>
                      {isConnected ? (
                        <span className="rounded-full bg-[#1C1C1E]/8 text-[#1C1C1E] px-2 py-0.5 text-[11px] font-medium">
                          Connected ({existing.map((e) => e.account_label).join(', ')})
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[12.5px] text-[#5F5E5A] mt-0.5">
                      {item.tagline}
                    </p>
                  </div>
                </label>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyProvider === item.id}
                    onClick={() => handleQuickApprove(item)}
                    className="min-h-[34px] px-3 rounded-[10px] border border-[#D8D4CA] bg-[#FFFFFF] text-[12px] font-semibold text-[#1C1C1E] hover:border-[#1C1C1E] disabled:opacity-50 cursor-pointer"
                  >
                    {busyProvider === item.id
                      ? 'Opening...'
                      : item.authKind === 'google_bundle' ||
                          data?.oauthConfigured?.[item.id]
                        ? isConnected
                          ? 'Re-approve'
                          : 'Approve →'
                        : isConnected
                          ? 'Sync now'
                          : 'Connect'}
                  </button>
                  {isConnected ? (
                    <button
                      type="button"
                      onClick={() => handleDisconnect(existing[0].id)}
                      className="text-[12px] text-[#B7341F] hover:underline py-1 cursor-pointer"
                    >
                      Disconnect
                    </button>
                  ) : null}
                </div>
              </div>

              {(isChecked || expandedManual[item.id]) &&
              item.authKind !== 'google_bundle' &&
              !data?.oauthConfigured?.[item.id] ? (
                <div className="pl-8 flex flex-col gap-1.5">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <input
                      type={item.authKind === 'token_batch' ? 'password' : 'text'}
                      value={inputs[item.id] ?? ''}
                      onChange={(e) =>
                        setInputs((prev) => ({
                          ...prev,
                          [item.id]: e.target.value,
                        }))
                      }
                      placeholder={item.placeholder}
                      className="flex-1 h-[40px] rounded-[12px] border border-[#D8D4CA] bg-[#F7F5F0]/50 px-3 text-[13px] text-[#1C1C1E] focus:outline-none focus:border-[#1C1C1E]"
                    />
                    {item.helpUrl ? (
                      <a
                        href={item.helpUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[12px] font-medium text-[#B7341F] hover:underline shrink-0"
                      >
                        {item.helpLabel} ↗
                      </a>
                    ) : null}
                  </div>
                  {item.authKind === 'token_batch' ? (
                    <p className="text-[11px] text-[#5F5E5A]">
                      Or add <code>{item.id.toUpperCase()}_CLIENT_ID</code> &amp;{' '}
                      <code>SECRET</code> in <code>.env.local</code> for 1-tap OAuth approval.
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-[16px] bg-[#FFFFFF] border border-[#E4E0D7] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-[#5F5E5A] font-medium">
            Smart field detection
          </div>
          <div className="text-[14px] font-semibold text-[#1C1C1E]">
            Detected track: {data.track === 'IT' ? 'IT & Tech' : 'Non-IT & General'}
          </div>
        </div>
        <span className="rounded-full bg-[#B7341F]/10 text-[#B7341F] px-3 py-1 text-[12px] font-semibold">
          All free connectors
        </span>
      </div>

      {renderGroup(
        `Recommended for your field (${data.track})`,
        recommended,
      )}
      {otherSide.length > 0
        ? renderGroup('Other free apps (connect anytime)', otherSide)
        : null}

      {error ? (
        <div
          role="alert"
          className="rounded-[14px] bg-[#FFFFFF] border border-[#B7341F]/40 px-4 py-3 text-[13px] text-[#B7341F]"
        >
          {error}
        </div>
      ) : null}

      {statusLines.length > 0 ? (
        <div className="rounded-[14px] bg-[#FFFFFF] border border-[#3D6B45]/40 px-4 py-3 text-[13px] text-[#3D6B45] space-y-1">
          {statusLines.map((line, idx) => (
            <div key={idx}>{line}</div>
          ))}
        </div>
      ) : null}

      <button
        type="button"
        disabled={isConnecting || selectedCount === 0}
        onClick={handleConnectSelected}
        className="min-h-[50px] w-full rounded-[14px] bg-[#1C1C1E] text-[#F7F5F0] text-[15px] font-semibold hover:bg-[#1C1C1E]/90 disabled:opacity-45 transition-colors cursor-pointer"
      >
        {isConnecting
          ? 'Connecting selected apps...'
          : selectedCount === 0
            ? 'Tick apps above to connect'
            : `Connect & sync ${selectedCount} selected ${selectedCount === 1 ? 'app' : 'apps'}`}
      </button>
    </div>
  );
}
