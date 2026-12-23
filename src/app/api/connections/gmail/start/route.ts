import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import { buildGmailAuthUrl } from '@/lib/gmail/client';

function sanitizeReturnTo(value?: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//')) {
    return '/settings';
  }
  return value;
}

export async function POST(request: Request) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let returnTo = '/settings';
  let googleApps: ('google_drive' | 'google_calendar')[] = [];
  try {
    const body = (await request.json()) as {
      returnTo?: string;
      googleApps?: string[];
    };
    returnTo = sanitizeReturnTo(body?.returnTo);
    googleApps = (body?.googleApps ?? []).filter(
      (a): a is 'google_drive' | 'google_calendar' =>
        a === 'google_drive' || a === 'google_calendar',
    );
  } catch {
    // Optional JSON body
  }

  const { origin } = new URL(request.url);
  const state = crypto.randomBytes(24).toString('hex');

  try {
    const authUrl = buildGmailAuthUrl(origin, state, googleApps);
    const response = NextResponse.json({ url: authUrl });
    response.cookies.set('wresume_gmail_state', state, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 600,
    });
    response.cookies.set('wresume_gmail_return', returnTo, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 600,
    });
    return response;
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Unable to start Gmail OAuth.';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function GET(request: Request) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  const { origin } = new URL(request.url);
  const state = crypto.randomBytes(24).toString('hex');

  try {
    const authUrl = buildGmailAuthUrl(origin, state);
    const response = NextResponse.redirect(authUrl);
    response.cookies.set('wresume_gmail_state', state, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 600,
    });
    return response;
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Unable to start Gmail OAuth.';
    return NextResponse.redirect(
      `${origin}/settings?gmail_error=${encodeURIComponent(msg)}`,
    );
  }
}
