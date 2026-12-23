import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import { syncGitHubProfile } from '@/lib/connectors/syncPublic';
import { saveGitHubAccessToken } from '@/lib/github/repoTokens';
import {
  syncFigmaWorkspace,
  syncNotionWorkspace,
} from '@/lib/connectors/syncWorkspaceApps';

export async function GET(
  request: Request,
  context: { params: Promise<{ provider: string }> },
) {
  const { provider } = await context.params;
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const oauthError = searchParams.get('error');

  if (provider !== 'github' && provider !== 'notion' && provider !== 'figma') {
    return NextResponse.redirect(`${origin}/settings`);
  }

  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.redirect(`${origin}/login`);
  }

  const cookieStore = await cookies();
  const expectedState = cookieStore.get(`wresume_${provider}_state`)?.value;
  const rawReturn = cookieStore.get(`wresume_${provider}_return`)?.value;
  const returnPath =
    rawReturn && rawReturn.startsWith('/') && !rawReturn.startsWith('//')
      ? rawReturn
      : '/settings';
  const sep = returnPath.includes('?') ? '&' : '?';

  if (oauthError || !code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(
      `${origin}${returnPath}${sep}connect_error=${encodeURIComponent(oauthError ?? 'OAuth approval was cancelled or invalid.')}`,
    );
  }

  const redirectUri = `${origin}/api/connections/oauth/${provider}/callback`;

  try {
    if (provider === 'github') {
      const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          client_id: process.env.GITHUB_CLIENT_ID?.trim(),
          client_secret: process.env.GITHUB_CLIENT_SECRET?.trim(),
          code,
          redirect_uri: redirectUri,
        }),
      });
      const tokenJson = (await tokenRes.json()) as {
        access_token?: string;
        error_description?: string;
      };
      if (!tokenJson.access_token) {
        throw new Error(tokenJson.error_description || 'GitHub token error.');
      }

      const userRes = await fetch('https://api.github.com/user', {
        headers: {
          Authorization: `Bearer ${tokenJson.access_token}`,
          'User-Agent': 'WRESUME-App',
        },
      });
      const ghUser = (await userRes.json()) as { login?: string };
      if (!ghUser.login) throw new Error('Could not read GitHub username.');

      await saveGitHubAccessToken(
        auth.supabase,
        auth.user.id,
        tokenJson.access_token,
        ghUser.login,
      );
      await syncGitHubProfile(auth.supabase, auth.user.id, ghUser.login);
    } else if (provider === 'notion') {
      const creds = Buffer.from(
        `${process.env.NOTION_CLIENT_ID?.trim()}:${process.env.NOTION_CLIENT_SECRET?.trim()}`,
      ).toString('base64');
      const tokenRes = await fetch('https://api.notion.com/v1/oauth/token', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${creds}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          grant_type: 'authorization_code',
          code,
          redirect_uri: redirectUri,
        }),
      });
      const tokenJson = (await tokenRes.json()) as {
        access_token?: string;
        message?: string;
      };
      if (!tokenJson.access_token) {
        throw new Error(tokenJson.message || 'Notion OAuth failed.');
      }
      await syncNotionWorkspace(
        auth.supabase,
        auth.user.id,
        tokenJson.access_token,
      );
    } else {
      const tokenRes = await fetch('https://api.figma.com/v1/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: process.env.FIGMA_CLIENT_ID?.trim() ?? '',
          client_secret: process.env.FIGMA_CLIENT_SECRET?.trim() ?? '',
          redirect_uri: redirectUri,
          code,
          grant_type: 'authorization_code',
        }),
      });
      const tokenJson = (await tokenRes.json()) as {
        access_token?: string;
        message?: string;
      };
      if (!tokenJson.access_token) {
        throw new Error(tokenJson.message || 'Figma OAuth failed.');
      }
      await syncFigmaWorkspace(
        auth.supabase,
        auth.user.id,
        tokenJson.access_token,
        true,
      );
    }

    const response = NextResponse.redirect(
      `${origin}${returnPath}${sep}connected=${provider}`,
    );
    response.cookies.delete(`wresume_${provider}_state`);
    response.cookies.delete(`wresume_${provider}_return`);
    return response;
  } catch (err) {
    return NextResponse.redirect(
      `${origin}${returnPath}${sep}connect_error=${encodeURIComponent(
        err instanceof Error ? err.message : `Failed to connect ${provider}.`,
      )}`,
    );
  }
}
