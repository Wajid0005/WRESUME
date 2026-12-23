-- Add profile avatar image and onboarding completion state
-- Paste and run in Supabase Dashboard -> SQL Editor.

alter table public.profiles
  add column if not exists avatar_url text not null default '';

alter table public.settings
  add column if not exists onboarding_completed boolean not null default false;
