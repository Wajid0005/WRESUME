-- WRESUME Multi-Gmail Connections & Email Deduplication
-- Paste and run in Supabase Dashboard -> SQL Editor.

-- 1. Allow multiple accounts per provider (e.g. up to 3+ Gmail addresses for one user)
alter table public.connections
  drop constraint if exists connections_user_id_provider_key;

alter table public.connections
  add constraint connections_user_id_provider_account_key
  unique (user_id, provider, account_label);

-- 2. Track source Gmail address and external message ID to prevent duplicate imports
alter table public.jobs
  add column if not exists source_account text not null default '',
  add column if not exists contact_email text not null default '';

alter table public.job_events
  add column if not exists external_message_id text;

create unique index if not exists idx_job_events_user_ext_msg
  on public.job_events (user_id, external_message_id)
  where external_message_id is not null;
