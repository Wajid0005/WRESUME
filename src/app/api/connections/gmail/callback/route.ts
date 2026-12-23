import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import {
  exchangeGmailCode,
  fetchGmailProfileEmail,
} from '@/lib/gmail/client';
import { encryptJson } from '@/lib/security/crypto';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const oauthError = searchParams.get('error');

  if (oauthError) {
    return NextResponse.redirect(
      `${origin}/settings?gmail_error=${encodeURIComponent(oauthError)}`,
    );
  }

  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.redirect(`${origin}/login`);
  }

  const cookieStore = await cookies();
  const expectedState = cookieStore.get('wresume_gmail_state')?.value;
  const rawReturn = cookieStore.get('wresume_gmail_return')?.value;
  const returnPath =
    rawReturn && rawReturn.startsWith('/') && !rawReturn.startsWith('//')
      ? rawReturn
      : '/settings';
  const sep = returnPath.includes('?') ? '&' : '?';

  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(
      `${origin}/settings?gmail_error=${encodeURIComponent('Invalid OAuth state. Try connecting again.')}`,
    );
  }

  try {
    const tokens = await exchangeGmailCode(origin, code);
    const emailAddress = await fetchGmailProfileEmail(tokens.access_token);

    // Preserve any existing refresh_token if Google did not re-issue one
    const { data: existing } = await auth.supabase
      .from('connections')
      .select('encrypted_tokens')
      .eq('user_id', auth.user.id)
      .eq('provider', 'gmail')
      .eq('account_label', emailAddress)
      .maybeSingle();

    let finalTokens = tokens;
    if (!tokens.refresh_token && existing?.encrypted_tokens?.data) {
      try {
        const { decryptJson } = await import('@/lib/security/crypto');
        const prev = decryptJson<typeof tokens>(existing.encrypted_tokens);
        if (prev.refresh_token) {
          finalTokens = { ...tokens, refresh_token: prev.refresh_token };
        }
      } catch {
        // Ignore stale encrypted blob
      }
    }

    const encrypted = encryptJson(finalTokens);
    const grantedScopes = (tokens.scope ?? '').split(/\s+/).filter(Boolean);

    const providersToUpsert: string[] = ['gmail'];
    if (grantedScopes.some((s) => s.includes('drive.readonly'))) {
      providersToUpsert.push('google_drive');
    }
    if (grantedScopes.some((s) => s.includes('calendar.readonly'))) {
      providersToUpsert.push('google_calendar');
    }

    for (const providerName of providersToUpsert) {
      const { error: upsertErr } = await auth.supabase
        .from('connections')
        .upsert(
          {
            user_id: auth.user.id,
            provider: providerName,
            status: 'connected',
            account_label: emailAddress,
            scopes: grantedScopes,
            encrypted_tokens: encrypted,
          },
          { onConflict: 'user_id,provider,account_label' },
        );

      if (upsertErr) {
        throw new Error(upsertErr.message);
      }
    }

    const response = NextResponse.redirect(
      `${origin}${returnPath}${sep}gmail=connected&account=${encodeURIComponent(emailAddress)}`,
    );
    response.cookies.delete('wresume_gmail_state');
    response.cookies.delete('wresume_gmail_return');
    return response;
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Failed to connect Gmail.';
    return NextResponse.redirect(
      `${origin}/settings?gmail_error=${encodeURIComponent(msg)}`,
    );
  }
}
