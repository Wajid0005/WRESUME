-- Allow 'suggested' status for job portal recommendations not yet applied to.
-- Paste and run in Supabase Dashboard -> SQL Editor.

alter table public.jobs
  drop constraint if exists jobs_status_check;

alter table public.jobs
  add constraint jobs_status_check
  check (status in ('suggested', 'saved', 'waiting', 'interview', 'offer', 'rejected', 'archived'));
