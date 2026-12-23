import type { SupabaseClient } from '@supabase/supabase-js';
import {
  refreshGmailTokenIfNeeded,
  type GoogleTokens,
} from '@/lib/gmail/client';
import {
  decryptJson,
  encryptJson,
  type EncryptedPayload,
} from '@/lib/security/crypto';

export interface WorkspaceSyncResult {
  provider: 'notion' | 'figma' | 'google_drive' | 'google_calendar';
  ok: boolean;
  importedCount: number;
  summary: string;
  error?: string;
}

function makeWorkspaceFact(
  userId: string,
  order: number,
  fields: {
    fact_type: 'education' | 'experience' | 'project' | 'skill' | 'achievement';
    title: string;
    subtitle?: string;
    organization?: string;
    start_date?: string;
    bullets?: string[];
    metadata?: Record<string, string>;
    source: string;
  },
) {
  return {
    user_id: userId,
    fact_type: fields.fact_type,
    title: fields.title,
    subtitle: fields.subtitle ?? '',
    organization: fields.organization ?? '',
    location: '',
    start_date: fields.start_date ?? '',
    end_date: '',
    is_current: false,
    bullets: fields.bullets ?? [],
    metadata: fields.metadata ?? {},
    source: fields.source,
    verified: true,
    sort_order: order,
  };
}

async function replaceSourceFacts(
  supabase: SupabaseClient,
  userId: string,
  source: string,
  rows: Record<string, unknown>[],
) {
  await supabase
    .from('facts')
    .delete()
    .eq('user_id', userId)
    .eq('source', source);

  if (rows.length > 0) {
    const { error } = await supabase.from('facts').insert(rows);
    if (error) throw new Error(error.message);
  }
}

export async function syncNotionWorkspace(
  supabase: SupabaseClient,
  userId: string,
  rawToken?: string,
): Promise<WorkspaceSyncResult> {
  try {
    let token = rawToken?.trim() ?? '';
    let label = 'Notion Workspace';

    if (!token) {
      const { data: conn } = await supabase
        .from('connections')
        .select('encrypted_tokens, account_label')
        .eq('user_id', userId)
        .eq('provider', 'notion')
        .eq('status', 'connected')
        .maybeSingle();

      if (!conn?.encrypted_tokens) {
        throw new Error('Paste your Notion integration token first.');
      }
      const decrypted = decryptJson<{ token: string }>(
        conn.encrypted_tokens as EncryptedPayload,
      );
      token = decrypted.token;
      label = conn.account_label || label;
    }

    const res = await fetch('https://api.notion.com/v1/search', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        page_size: 8,
        sort: { direction: 'descending', timestamp: 'last_edited_time' },
      }),
    });

    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as {
        message?: string;
      };
      throw new Error(
        errBody.message || `Notion API returned ${res.status}.`,
      );
    }

    const data = (await res.json()) as {
      results?: {
        id: string;
        object: 'page' | 'database';
        url?: string;
        last_edited_time?: string;
        properties?: Record<
          string,
          {
            type?: string;
            title?: { plain_text?: string }[];
          }
        >;
        title?: { plain_text?: string }[];
      }[];
    };

    const pages = data.results ?? [];
    const factRows: Record<string, unknown>[] = [];

    pages.slice(0, 5).forEach((item, idx) => {
      let title = 'Notion Page';
      if (Array.isArray(item.title)) {
        title = item.title.map((t) => t.plain_text ?? '').join('').trim() || title;
      } else if (item.properties) {
        for (const prop of Object.values(item.properties)) {
          if (prop.type === 'title' && Array.isArray(prop.title)) {
            const found = prop.title.map((t) => t.plain_text ?? '').join('').trim();
            if (found) {
              title = found;
              break;
            }
          }
        }
      }

      factRows.push(
        makeWorkspaceFact(userId, 500 + idx, {
          fact_type: 'project',
          title,
          subtitle: 'Synced from Notion',
          start_date: (item.last_edited_time ?? '').slice(0, 4),
          bullets: [`Shared Notion ${item.object} imported for resume & journal reference.`],
          metadata: { link: item.url ?? '' },
          source: 'notion',
        }),
      );
    });

    await replaceSourceFacts(supabase, userId, 'notion', factRows);

    const summary = `Synced ${pages.length} shared Notion item(s)`;
    await supabase.from('connections').upsert(
      {
        user_id: userId,
        provider: 'notion',
        account_label: label,
        status: 'connected',
        scopes: ['notion.search'],
        encrypted_tokens: encryptJson({ token }),
        last_synced_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,provider,account_label' },
    );

    return {
      provider: 'notion',
      ok: true,
      importedCount: factRows.length,
      summary,
    };
  } catch (err) {
    return {
      provider: 'notion',
      ok: false,
      importedCount: 0,
      summary: '',
      error: err instanceof Error ? err.message : 'Notion sync failed.',
    };
  }
}

export async function syncFigmaWorkspace(
  supabase: SupabaseClient,
  userId: string,
  rawToken?: string,
  isBearer = false,
): Promise<WorkspaceSyncResult> {
  try {
    let token = rawToken?.trim() ?? '';
    let bearerMode = isBearer;

    if (!token) {
      const { data: conn } = await supabase
        .from('connections')
        .select('encrypted_tokens')
        .eq('user_id', userId)
        .eq('provider', 'figma')
        .eq('status', 'connected')
        .maybeSingle();

      if (!conn?.encrypted_tokens) {
        throw new Error('Paste your Figma Personal Access Token first.');
      }
      const decrypted = decryptJson<{ token: string; isBearer?: boolean }>(
        conn.encrypted_tokens as EncryptedPayload,
      );
      token = decrypted.token;
      bearerMode = Boolean(decrypted.isBearer);
    }

    const res = await fetch('https://api.figma.com/v1/me', {
      headers: bearerMode
        ? { Authorization: `Bearer ${token}` }
        : { 'X-Figma-Token': token },
    });

    if (!res.ok) {
      throw new Error(
        res.status === 403
          ? 'Invalid Figma token or expired authorization.'
          : `Figma API returned ${res.status}.`,
      );
    }

    const me = (await res.json()) as {
      id: string;
      handle?: string;
      email?: string;
    };
    const label = me.handle || me.email || 'Figma';

    const factRows = [
      makeWorkspaceFact(userId, 550, {
        fact_type: 'skill',
        title: 'Design Tools (Figma)',
        bullets: [`Verified Figma Designer (${label})`],
        source: 'figma',
      }),
    ];

    await replaceSourceFacts(supabase, userId, 'figma', factRows);

    const summary = `Connected Figma (${label})`;
    await supabase.from('connections').upsert(
      {
        user_id: userId,
        provider: 'figma',
        account_label: label,
        status: 'connected',
        scopes: ['files:read'],
        encrypted_tokens: encryptJson({ token, isBearer: bearerMode }),
        last_synced_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,provider,account_label' },
    );

    return {
      provider: 'figma',
      ok: true,
      importedCount: factRows.length,
      summary,
    };
  } catch (err) {
    return {
      provider: 'figma',
      ok: false,
      importedCount: 0,
      summary: '',
      error: err instanceof Error ? err.message : 'Figma sync failed.',
    };
  }
}

export async function syncConnectedGoogleExtras(
  supabase: SupabaseClient,
  userId: string,
): Promise<WorkspaceSyncResult[]> {
  const { data: conns } = await supabase
    .from('connections')
    .select('*')
    .eq('user_id', userId)
    .in('provider', ['google_drive', 'google_calendar'])
    .eq('status', 'connected');

  const results: WorkspaceSyncResult[] = [];

  for (const conn of conns ?? []) {
    const provider = conn.provider as 'google_drive' | 'google_calendar';
    try {
      const decrypted = decryptJson<GoogleTokens>(
        conn.encrypted_tokens as EncryptedPayload,
      );
      const { tokens, refreshed } = await refreshGmailTokenIfNeeded(decrypted);
      if (refreshed) {
        await supabase
          .from('connections')
          .update({ encrypted_tokens: encryptJson(tokens) })
          .eq('id', conn.id)
          .eq('user_id', userId);
      }

      if (provider === 'google_drive') {
        const res = await fetch(
          "https://www.googleapis.com/drive/v3/files?q=trashed%3Dfalse%20and%20(name%20contains%20'resume'%20or%20name%20contains%20'cv'%20or%20name%20contains%20'certificate')&pageSize=6&fields=files(id,name,webViewLink,modifiedTime)",
          { headers: { Authorization: `Bearer ${tokens.access_token}` } },
        );
        if (!res.ok) {
          throw new Error(`Google Drive API returned ${res.status}.`);
        }
        const json = (await res.json()) as {
          files?: { id: string; name: string; webViewLink?: string; modifiedTime?: string }[];
        };
        const files = json.files ?? [];
        const factRows = files.slice(0, 4).map((f, idx) =>
          makeWorkspaceFact(userId, 600 + idx, {
            fact_type: 'achievement',
            title: f.name,
            organization: 'Google Drive',
            start_date: (f.modifiedTime ?? '').slice(0, 4),
            metadata: { link: f.webViewLink ?? '' },
            source: 'google_drive',
          }),
        );
        await replaceSourceFacts(supabase, userId, 'google_drive', factRows);
        await supabase
          .from('connections')
          .update({ last_synced_at: new Date().toISOString() })
          .eq('id', conn.id);

        results.push({
          provider: 'google_drive',
          ok: true,
          importedCount: factRows.length,
          summary: `Found ${files.length} resume/certificate doc(s) in Drive`,
        });
      } else {
        const nowIso = new Date().toISOString();
        const res = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(nowIso)}&singleEvents=true&orderBy=startTime&maxResults=10&q=interview`,
          { headers: { Authorization: `Bearer ${tokens.access_token}` } },
        );
        if (!res.ok) {
          throw new Error(`Google Calendar API returned ${res.status}.`);
        }
        const json = (await res.json()) as { items?: { id: string; summary?: string }[] };
        const count = json.items?.length ?? 0;
        await supabase
          .from('connections')
          .update({ last_synced_at: new Date().toISOString() })
          .eq('id', conn.id);

        results.push({
          provider: 'google_calendar',
          ok: true,
          importedCount: 0,
          summary: `Checked Calendar (${count} upcoming interview event(s))`,
        });
      }
    } catch (err) {
      results.push({
        provider,
        ok: false,
        importedCount: 0,
        summary: '',
        error: err instanceof Error ? err.message : 'Google app sync failed.',
      });
    }
  }

  return results;
}
