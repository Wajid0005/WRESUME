import type { SupabaseClient } from '@supabase/supabase-js';
import {
  decryptJson,
  encryptJson,
  type EncryptedPayload,
} from '@/lib/security/crypto';

export interface GitHubWriteStatus {
  connected: boolean;
  handle: string;
  hasWriteAccess: boolean;
  oauthConfigured: boolean;
}

interface StoredGitHubConnectionPayload {
  handle?: string;
  summary?: string;
  calendar?: Record<string, number>;
  encryptedAccessToken?: EncryptedPayload;
}

function isEncryptedPayload(value: unknown): value is EncryptedPayload {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.iv === 'string' &&
    typeof v.tag === 'string' &&
    typeof v.data === 'string'
  );
}

/**
 * Inspects whether GitHub is connected and whether a write-capable OAuth/PAT token is saved.
 */
export async function getGitHubWriteStatus(
  supabase: SupabaseClient,
  userId: string,
): Promise<GitHubWriteStatus> {
  const oauthConfigured = Boolean(
    process.env.GITHUB_CLIENT_ID?.trim() &&
      process.env.GITHUB_CLIENT_SECRET?.trim(),
  );

  const { data } = await supabase
    .from('connections')
    .select('account_label, status, encrypted_tokens')
    .eq('user_id', userId)
    .eq('provider', 'github')
    .eq('status', 'connected')
    .order('last_synced_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!data) {
    return {
      connected: false,
      handle: '',
      hasWriteAccess: false,
      oauthConfigured,
    };
  }

  const payload = (data.encrypted_tokens ?? {}) as StoredGitHubConnectionPayload;
  const handle = (payload.handle || data.account_label || '').trim();
  const hasWriteAccess = isEncryptedPayload(payload.encryptedAccessToken);

  return {
    connected: true,
    handle,
    hasWriteAccess,
    oauthConfigured,
  };
}

/**
 * Returns the decrypted GitHub OAuth/PAT token for repo inspection and README pushes, or null.
 */
export async function getGitHubAccessToken(
  supabase: SupabaseClient,
  userId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from('connections')
    .select('encrypted_tokens')
    .eq('user_id', userId)
    .eq('provider', 'github')
    .eq('status', 'connected')
    .order('last_synced_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const payload = (data?.encrypted_tokens ??
    {}) as StoredGitHubConnectionPayload;
  if (!isEncryptedPayload(payload.encryptedAccessToken)) return null;

  try {
    const decrypted = decryptJson<{ token?: string }>(
      payload.encryptedAccessToken,
    );
    return decrypted.token?.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Validates a GitHub Personal Access Token or OAuth token and stores it encrypted alongside
 * the user's GitHub connection metadata (preserving handle, summary, and contribution calendar).
 */
export async function saveGitHubAccessToken(
  supabase: SupabaseClient,
  userId: string,
  rawToken: string,
  handleOverride?: string,
): Promise<GitHubWriteStatus> {
  const token = rawToken.trim();
  if (!token) {
    throw new Error('Paste a valid GitHub token first.');
  }

  const userRes = await fetch('https://api.github.com/user', {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'WRESUME-App',
    },
  });

  if (!userRes.ok) {
    throw new Error(
      userRes.status === 401
        ? 'GitHub rejected this token. Generate a token with Contents (Read & Write) permission.'
        : `GitHub verification failed (${userRes.status}).`,
    );
  }

  const ghUser = (await userRes.json()) as { login?: string };
  const handle = (handleOverride || ghUser.login || '').trim();
  if (!handle) {
    throw new Error('Could not determine GitHub username from token.');
  }

  const { data: existing } = await supabase
    .from('connections')
    .select('encrypted_tokens')
    .eq('user_id', userId)
    .eq('provider', 'github')
    .eq('account_label', handle)
    .maybeSingle();

  const prev = (existing?.encrypted_tokens ??
    {}) as StoredGitHubConnectionPayload;

  const nextPayload: StoredGitHubConnectionPayload = {
    handle,
    summary: prev.summary ?? `Connected github.com/${handle} with write access`,
    ...(prev.calendar ? { calendar: prev.calendar } : {}),
    encryptedAccessToken: encryptJson({ token }),
  };

  const { error } = await supabase.from('connections').upsert(
    {
      user_id: userId,
      provider: 'github',
      account_label: handle,
      status: 'connected',
      scopes: ['public_profile', 'repo_write'],
      encrypted_tokens: nextPayload,
      last_synced_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,provider,account_label' },
  );

  if (error) {
    throw new Error(error.message);
  }

  return getGitHubWriteStatus(supabase, userId);
}
