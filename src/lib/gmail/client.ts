export interface GoogleTokens {
  access_token: string;
  refresh_token?: string;
  expiry_date: number;
  scope?: string;
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  from: string;
  replyTo: string;
  to: string;
  subject: string;
  date: string;
  snippet: string;
  labelIds: string[];
}

const NO_REPLY_PATTERN =
  /(^|[._+\-])(no[\-_]?reply|do[\-_]?not[\-_]?reply|noreply|donotreply|mailer[\-_]?daemon|notifications?|alert|digest|newsletter|automated|bounce|postmaster)(@|[._+\-])/i;

export function isNoReplyEmail(email: string): boolean {
  const trimmed = email.trim();
  if (!trimmed) return true;
  return NO_REPLY_PATTERN.test(trimmed);
}

export function extractEmailAddress(raw: string): string {
  const match = raw.match(/<([^>]+@[^>]+)>/);
  if (match?.[1]) return match[1].trim();
  const plain = raw.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return plain?.[0]?.trim() ?? '';
}

const GMAIL_BASE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/userinfo.email',
];

const EXTRA_GOOGLE_SCOPES: Record<'google_drive' | 'google_calendar', string> = {
  google_drive: 'https://www.googleapis.com/auth/drive.readonly',
  google_calendar: 'https://www.googleapis.com/auth/calendar.readonly',
};

export function getGoogleOAuthConfig(origin: string) {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret) {
    throw new Error(
      'Missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET in server environment.',
    );
  }

  return {
    clientId,
    clientSecret,
    redirectUri: `${origin}/api/connections/gmail/callback`,
  };
}

export function buildGmailAuthUrl(
  origin: string,
  state: string,
  extraApps: ('google_drive' | 'google_calendar')[] = [],
): string {
  const { clientId, redirectUri } = getGoogleOAuthConfig(origin);
  const scopes = [...GMAIL_BASE_SCOPES];
  for (const app of extraApps) {
    const scope = EXTRA_GOOGLE_SCOPES[app];
    if (scope && !scopes.includes(scope)) scopes.push(scope);
  }
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: scopes.join(' '),
    include_granted_scopes: 'true',
    access_type: 'offline',
    prompt: 'consent',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeGmailCode(
  origin: string,
  code: string,
): Promise<GoogleTokens> {
  const { clientId, clientSecret, redirectUri } = getGoogleOAuthConfig(origin);
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });

  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error_description?: string;
    error?: string;
  };

  if (!res.ok || !data.access_token) {
    throw new Error(
      data.error_description ?? data.error ?? 'Failed to exchange Gmail code.',
    );
  }

  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expiry_date: Date.now() + (data.expires_in ?? 3600) * 1000,
    scope: data.scope,
  };
}

export async function refreshGmailTokenIfNeeded(
  tokens: GoogleTokens,
): Promise<{ tokens: GoogleTokens; refreshed: boolean }> {
  if (tokens.expiry_date > Date.now() + 60_000) {
    return { tokens, refreshed: false };
  }

  if (!tokens.refresh_token) {
    throw new Error('Gmail refresh token missing. Reconnect this Gmail account.');
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error('Missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET.');
  }

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      refresh_token: tokens.refresh_token,
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'refresh_token',
    }),
  });

  const data = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    error_description?: string;
    error?: string;
  };

  if (!res.ok || !data.access_token) {
    throw new Error(
      data.error_description ??
        data.error ??
        'Gmail session expired. Reconnect this account.',
    );
  }

  return {
    refreshed: true,
    tokens: {
      ...tokens,
      access_token: data.access_token,
      expiry_date: Date.now() + (data.expires_in ?? 3600) * 1000,
    },
  };
}

export async function fetchGmailProfileEmail(
  accessToken: string,
): Promise<string> {
  const res = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/profile',
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
  const data = (await res.json()) as {
    emailAddress?: string;
    error?: { message?: string };
  };
  if (!res.ok || !data.emailAddress) {
    throw new Error(data.error?.message ?? 'Unable to fetch Gmail address.');
  }
  return data.emailAddress;
}

export async function fetchRecentJobEmails(
  accessToken: string,
  maxResults = 160,
): Promise<GmailMessageSummary[]> {
  const query =
    '((application OR applied OR interview OR assessment OR shortlisted OR internship OR intern OR position OR recruiter OR hiring OR offer OR "thank you for applying") OR (in:sent (resume OR cv OR application OR internship OR role OR applying))) newer_than:200d';

  const allIds: { id: string; threadId: string }[] = [];
  let pageToken: string | undefined;

  while (allIds.length < maxResults) {
    const batchSize = Math.min(50, maxResults - allIds.length);
    const listUrl = new URL(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages',
    );
    listUrl.searchParams.set('q', query);
    listUrl.searchParams.set('maxResults', String(batchSize));
    if (pageToken) {
      listUrl.searchParams.set('pageToken', pageToken);
    }

    const listRes = await fetch(listUrl.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const listData = (await listRes.json()) as {
      messages?: { id: string; threadId: string }[];
      nextPageToken?: string;
      error?: { message?: string };
    };

    if (!listRes.ok) {
      throw new Error(
        listData.error?.message ?? 'Failed to list Gmail messages.',
      );
    }

    const pageItems = listData.messages ?? [];
    allIds.push(...pageItems);
    if (!listData.nextPageToken || pageItems.length === 0) break;
    pageToken = listData.nextPageToken;
  }

  if (allIds.length === 0) return [];

  const details: (GmailMessageSummary | null)[] = [];
  for (let i = 0; i < allIds.length; i += 20) {
    const slice = allIds.slice(i, i + 20);
    const chunk = await Promise.all(
      slice.map(async (item) => {
        const msgUrl = new URL(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(item.id)}`,
        );
        msgUrl.searchParams.set('format', 'metadata');
        msgUrl.searchParams.append('metadataHeaders', 'Subject');
        msgUrl.searchParams.append('metadataHeaders', 'From');
        msgUrl.searchParams.append('metadataHeaders', 'Reply-To');
        msgUrl.searchParams.append('metadataHeaders', 'To');
        msgUrl.searchParams.append('metadataHeaders', 'Date');

        const msgRes = await fetch(msgUrl.toString(), {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!msgRes.ok) return null;

        const msg = (await msgRes.json()) as {
          id: string;
          threadId: string;
          snippet?: string;
          labelIds?: string[];
          payload?: {
            headers?: { name: string; value: string }[];
          };
        };

        const headers = msg.payload?.headers ?? [];
        const findHeader = (name: string) =>
          headers.find((h) => h.name.toLowerCase() === name)?.value ?? '';

        return {
          id: msg.id,
          threadId: msg.threadId,
          from: findHeader('from'),
          replyTo: findHeader('reply-to'),
          to: findHeader('to'),
          subject: findHeader('subject'),
          date: findHeader('date'),
          snippet: msg.snippet ?? '',
          labelIds: msg.labelIds ?? [],
        } satisfies GmailMessageSummary;
      }),
    );
    details.push(...chunk);
  }

  return details.filter((m): m is GmailMessageSummary => m !== null);
}

export async function sendGmailMessage(
  accessToken: string,
  input: { to: string; subject: string; body: string },
): Promise<{ id: string }> {
  const mime = [
    `To: ${input.to}`,
    `Subject: ${input.subject}`,
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    input.body,
  ].join('\r\n');

  const raw = Buffer.from(mime, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const res = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw }),
    },
  );

  const data = (await res.json()) as {
    id?: string;
    error?: { message?: string };
  };

  if (!res.ok || !data.id) {
    throw new Error(data.error?.message ?? 'Failed to send Gmail message.');
  }

  return { id: data.id };
}

/**
 * Searches a connected Gmail inbox for a real human/recruiting contact email
 * matching the given company name (skipping noreply addresses).
 */
export async function findRecruiterEmailInGmail(
  accessToken: string,
  companyName: string,
): Promise<string> {
  const cleanCompany = companyName.replace(/["']/g, '').trim();
  if (!cleanCompany || cleanCompany.toLowerCase() === 'unknown company') {
    return '';
  }

  const listUrl = new URL(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages',
  );
  listUrl.searchParams.set('q', `"${cleanCompany}"`);
  listUrl.searchParams.set('maxResults', '8');

  const listRes = await fetch(listUrl.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!listRes.ok) return '';
  const listData = (await listRes.json()) as {
    messages?: { id: string }[];
  };

  for (const item of listData.messages ?? []) {
    const msgUrl = new URL(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(item.id)}`,
    );
    msgUrl.searchParams.set('format', 'metadata');
    msgUrl.searchParams.append('metadataHeaders', 'Reply-To');
    msgUrl.searchParams.append('metadataHeaders', 'From');
    msgUrl.searchParams.append('metadataHeaders', 'To');

    const msgRes = await fetch(msgUrl.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!msgRes.ok) continue;
    const msg = (await msgRes.json()) as {
      payload?: { headers?: { name: string; value: string }[] };
    };
    const headers = msg.payload?.headers ?? [];
    for (const hName of ['reply-to', 'from', 'to']) {
      const val =
        headers.find((h) => h.name.toLowerCase() === hName)?.value ?? '';
      const addr = extractEmailAddress(val);
      if (addr && !isNoReplyEmail(addr)) {
        return addr;
      }
    }
  }

  return '';
}
