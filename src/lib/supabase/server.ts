import { createClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getSupabaseEnv } from './config';

export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  const { url, key } = getSupabaseEnv();

  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Called from a Server Component where setting cookies is handled by proxy.ts
        }
      },
    },
  });
}

/**
 * Checks login on the server for protected Server Components and layouts.
 */
export async function requireServerUser() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    redirect('/login');
  }

  return { supabase, user };
}

/**
 * Checks login on the server for API route handlers.
 */
export async function getApiUser() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }

  return { supabase, user };
}

/**
 * Checks login on the server for extension and API routes.
 * Accepts either a Supabase Bearer access token (for MV3 service workers)
 * or standard Supabase SSR cookies. Uses only the publishable key + RLS.
 */
export async function getExtensionUser(request: Request) {
  const authHeader = request.headers.get('authorization');
  const bearer = authHeader?.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : '';

  if (bearer) {
    const { url, key } = getSupabaseEnv();
    const supabase = createClient(url, key, {
      global: { headers: { Authorization: `Bearer ${bearer}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser(bearer);

    if (!error && user) {
      return { supabase, user, accessToken: bearer };
    }
  }

  const cookieAuth = await getApiUser();
  if (!cookieAuth) {
    return null;
  }

  const {
    data: { session },
  } = await cookieAuth.supabase.auth.getSession();

  return {
    ...cookieAuth,
    accessToken: session?.access_token ?? null,
  };
}
