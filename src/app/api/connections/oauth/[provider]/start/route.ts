import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';

type OAuthProvider = 'github' | 'notion' | 'figma';

function buildAuthUrl(
  provider: OAuthProvider,
  origin: string,
  state: string,
): { url?: string; missingEnv?: string } {
  const redirectUri = `${origin}/api/connections/oauth/${provider}/callback`;

  if (provider === 'github') {
    const clientId = process.env.GITHUB_CLIENT_ID?.trim();
    if (!clientId) return { missingEnv: 'GITHUB_CLIENT_ID' };
    const p = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: 'read:user public_repo',
      state,
    });
    return { url: `https://github.com/login/oauth/authorize?${p.toString()}` };
  }

  if (provider === 'notion') {
    const clientId = process.env.NOTION_CLIENT_ID?.trim();
    if (!clientId) return { missingEnv: 'NOTION_CLIENT_ID' };
    const p = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      owner: 'user',
      redirect_uri: redirectUri,
      state,
    });
    return { url: `https://api.notion.com/v1/oauth/authorize?${p.toString()}` };
  }

  const clientId = process.env.FIGMA_CLIENT_ID?.trim();
  if (!clientId) return { missingEnv: 'FIGMA_CLIENT_ID' };
  const p = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: 'file_read',
    state,
    response_type: 'code',
  });
  return { url: `https://www.figma.com/oauth?${p.toString()}` };
}

export async function POST(
  request: Request,
  context: { params: Promise<{ provider: string }> },
) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { provider } = await context.params;
  if (provider !== 'github' && provider !== 'notion' && provider !== 'figma') {
    return NextResponse.json(
      { error: 'Unsupported OAuth provider.' },
      { status: 400 },
    );
  }

  let returnTo = '/settings';
  try {
    const body = (await request.json()) as { returnTo?: string };
    if (
      body.returnTo &&
      body.returnTo.startsWith('/') &&
      !body.returnTo.startsWith('//')
    ) {
      returnTo = body.returnTo;
    }
  } catch {
    // Optional body
  }

  const { origin } = new URL(request.url);
  const state = crypto.randomBytes(20).toString('hex');
  const built = buildAuthUrl(provider, origin, state);

  if (built.missingEnv || !built.url) {
    return NextResponse.json(
      {
        needsSetup: true,
        error: `1-tap ${provider} OAuth needs ${built.missingEnv} in .env.local (or use the quick handle/token input below).`,
      },
      { status: 400 },
    );
  }

  const response = NextResponse.json({ url: built.url });
  response.cookies.set(`wresume_${provider}_state`, state, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 600,
  });
  response.cookies.set(`wresume_${provider}_return`, returnTo, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 600,
  });
  return response;
}
