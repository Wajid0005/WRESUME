-- WRESUME Initial Schema & Row Level Security
-- Paste and run this entire script in the Supabase Dashboard -> SQL Editor.

create extension if not exists pgcrypto;

-- 1. Auto-update updated_at timestamp on row changes
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 2. User profile basics (1 row per user)
create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  full_name text not null default '',
  headline text not null default '',
  city text not null default '',
  email text not null default '',
  phone text not null default '',
  links jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Verified career facts (source of truth for resumes & AI drafts)
create table if not exists public.facts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  fact_type text not null check (fact_type in ('education', 'experience', 'project', 'skill', 'achievement')),
  title text not null,
  subtitle text not null default '',
  organization text not null default '',
  location text not null default '',
  start_date text not null default '',
  end_date text not null default '',
  is_current boolean not null default false,
  bullets jsonb not null default '[]'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  source text not null default 'manual',
  verified boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_facts_user_type on public.facts(user_id, fact_type);

-- 4. Jobs & application pipeline (used in full Jobs workflow)
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  company text not null default '',
  source text not null default 'manual',
  job_url text not null default '',
  description text not null default '',
  status text not null default 'saved' check (status in ('saved', 'waiting', 'interview', 'offer', 'rejected', 'archived')),
  fit_score integer,
  fit_summary jsonb not null default '{}'::jsonb,
  applied_at timestamptz,
  deadline_at timestamptz,
  last_contact_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_jobs_user_status on public.jobs(user_id, status);

-- 5. Job status history
create table if not exists public.job_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  event_type text not null,
  detail jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. Resumes & AI/manual versions
create table if not exists public.resumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'General Resume',
  target_role text not null default '',
  is_primary boolean not null default false,
  status text not null default 'ready' check (status in ('draft', 'ready')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.resume_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  resume_id uuid not null references public.resumes(id) on delete cascade,
  job_id uuid references public.jobs(id) on delete set null,
  title text not null,
  summary text not null default '',
  fact_ids uuid[] not null default '{}'::uuid[],
  content jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'approved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 7. Follow-up email drafts & sent records
create table if not exists public.emails (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid references public.jobs(id) on delete set null,
  recipient text not null default '',
  subject text not null default '',
  body text not null default '',
  status text not null default 'draft' check (status in ('draft', 'approved', 'sent')),
  source_thread text not null default '',
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 8. Tracked projects, notes, and sync events
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  slug text not null default '',
  repo_url text not null default '',
  status text not null default 'active',
  next_milestone text not null default '',
  progress integer not null default 0 check (progress >= 0 and progress <= 100),
  readme_draft text not null default '',
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  body text not null,
  source text not null default 'manual',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.project_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  source text not null default 'manual',
  title text not null,
  detail jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 9. Portfolio config
create table if not exists public.portfolio (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  slug text unique,
  is_public boolean not null default false,
  intro text not null default '',
  show_projects boolean not null default true,
  show_experience boolean not null default true,
  show_education boolean not null default true,
  show_proof boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 10. Connected apps (tokens stay server-side only)
create table if not exists public.connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  status text not null default 'disconnected' check (status in ('disconnected', 'connected', 'error')),
  account_label text not null default '',
  scopes text[] not null default '{}'::text[],
  encrypted_tokens jsonb not null default '{}'::jsonb,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);

-- 11. User settings
create table if not exists public.settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  ask_before_sending boolean not null default true,
  send_from_own_gmail boolean not null default true,
  nudge_after_days integer not null default 14 check (nudge_after_days >= 1 and nudge_after_days <= 90),
  preferred_ai_provider text not null default 'gemini' check (preferred_ai_provider in ('gemini', 'groq')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 12. Attach updated_at triggers to all tables
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles',
    'facts',
    'jobs',
    'job_events',
    'resumes',
    'resume_versions',
    'emails',
    'projects',
    'notes',
    'project_events',
    'portfolio',
    'connections',
    'settings'
  ]
  loop
    execute format('drop trigger if exists trg_%I_updated_at on public.%I;', tbl, tbl);
    execute format(
      'create trigger trg_%I_updated_at before update on public.%I for each row execute function public.set_updated_at();',
      tbl, tbl
    );
  end loop;
end;
$$;

-- 13. Auto-provision profile + settings + default resume on user signup / first Google login
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  display_name text;
begin
  display_name := coalesce(
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'name',
    ''
  );

  insert into public.profiles (user_id, full_name, email)
  values (new.id, display_name, coalesce(new.email, ''))
  on conflict (user_id) do nothing;

  insert into public.settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.portfolio (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.resumes (user_id, title, is_primary, status)
  select new.id, 'General Resume', true, 'ready'
  where not exists (select 1 from public.resumes where user_id = new.id);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 14. Enable Row Level Security and owner-only policies on every table
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles',
    'facts',
    'jobs',
    'job_events',
    'resumes',
    'resume_versions',
    'emails',
    'projects',
    'notes',
    'project_events',
    'portfolio',
    'connections',
    'settings'
  ]
  loop
    execute format('alter table public.%I enable row level security;', tbl);

    execute format('drop policy if exists "Users can view own %I" on public.%I;', tbl, tbl);
    execute format('drop policy if exists "Users can insert own %I" on public.%I;', tbl, tbl);
    execute format('drop policy if exists "Users can update own %I" on public.%I;', tbl, tbl);
    execute format('drop policy if exists "Users can delete own %I" on public.%I;', tbl, tbl);

    execute format(
      'create policy "Users can view own %I" on public.%I for select to authenticated using (auth.uid() = user_id);',
      tbl, tbl
    );
    execute format(
      'create policy "Users can insert own %I" on public.%I for insert to authenticated with check (auth.uid() = user_id);',
      tbl, tbl
    );
    execute format(
      'create policy "Users can update own %I" on public.%I for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);',
      tbl, tbl
    );
    execute format(
      'create policy "Users can delete own %I" on public.%I for delete to authenticated using (auth.uid() = user_id);',
      tbl, tbl
    );
  end loop;
end;
$$;
