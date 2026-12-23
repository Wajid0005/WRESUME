import { createBrowserClient } from '@supabase/ssr';
import { getSupabaseEnv } from './config';

export function createSupabaseBrowserClient() {
  const { url, key } = getSupabaseEnv();
  return createBrowserClient(url, key);
}
