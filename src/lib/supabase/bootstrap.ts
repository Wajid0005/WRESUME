import type { SupabaseClient, User } from '@supabase/supabase-js';

const bootstrappedUsers = new Set<string>();

/**
 * Ensures baseline rows exist for an authenticated user (safe idempotent upsert).
 * Cached per server process after first confirmation to avoid extra DB round-trips.
 */
export async function ensureUserBootstrap(
  supabase: SupabaseClient,
  user: User,
) {
  if (bootstrappedUsers.has(user.id)) {
    return;
  }

  const displayName =
    (user.user_metadata?.full_name as string | undefined) ??
    (user.user_metadata?.name as string | undefined) ??
    '';

  await Promise.all([
    supabase.from('profiles').upsert(
      {
        user_id: user.id,
        full_name: displayName,
        email: user.email ?? '',
      },
      { onConflict: 'user_id', ignoreDuplicates: true },
    ),
    supabase.from('settings').upsert(
      { user_id: user.id },
      { onConflict: 'user_id', ignoreDuplicates: true },
    ),
    supabase.from('portfolio').upsert(
      { user_id: user.id },
      { onConflict: 'user_id', ignoreDuplicates: true },
    ),
  ]);

  const { data: existingResumes } = await supabase
    .from('resumes')
    .select('id')
    .eq('user_id', user.id)
    .limit(1);

  if (!existingResumes || existingResumes.length === 0) {
    await supabase.from('resumes').insert({
      user_id: user.id,
      title: 'General Resume',
      is_primary: true,
      status: 'ready',
    });
  }

  bootstrappedUsers.add(user.id);
}
