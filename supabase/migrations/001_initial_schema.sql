-- Enable UUID generation
create extension if not exists "pgcrypto";

-- Job Applications
create table if not exists job_applications (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid references auth.users(id) on delete cascade not null,
  title           text not null,
  company         text not null,
  location        text,
  salary_min      integer,
  salary_max      integer,
  salary_currency text default 'USD',
  job_url         text,
  description     text,
  requirements    text[] default '{}',
  status          text not null default 'saved'
                    check (status in ('saved','applied','interview','offer','closed')),
  screenshot_url  text,
  applied_at      timestamptz,
  deadline        timestamptz,
  created_at      timestamptz default now(),
  updated_at      timestamptz default now()
);

-- AI Drafts (cover letters, emails)
create table if not exists ai_drafts (
  id         uuid primary key default gen_random_uuid(),
  job_id     uuid references job_applications(id) on delete cascade not null,
  user_id    uuid references auth.users(id) on delete cascade not null,
  type       text not null check (type in ('cover_letter','email','notes')),
  content    text not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Calendar Events
create table if not exists calendar_events (
  id              uuid primary key default gen_random_uuid(),
  job_id          uuid references job_applications(id) on delete cascade not null,
  user_id         uuid references auth.users(id) on delete cascade not null,
  google_event_id text,
  title           text not null,
  scheduled_at    timestamptz not null,
  description     text default '',
  type            text not null check (type in ('follow_up','interview','deadline')),
  created_at      timestamptz default now()
);

-- Notes
create table if not exists notes (
  id         uuid primary key default gen_random_uuid(),
  job_id     uuid references job_applications(id) on delete cascade not null,
  user_id    uuid references auth.users(id) on delete cascade not null,
  content    text not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Google OAuth tokens per user
create table if not exists user_integrations (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid references auth.users(id) on delete cascade not null unique,
  google_access_token  text,
  google_refresh_token text,
  google_token_expiry  timestamptz,
  created_at           timestamptz default now(),
  updated_at           timestamptz default now()
);

-- Row Level Security
alter table job_applications  enable row level security;
alter table ai_drafts         enable row level security;
alter table calendar_events   enable row level security;
alter table notes             enable row level security;
alter table user_integrations enable row level security;

-- Policies: users can only see/modify their own rows
create policy "own jobs"         on job_applications  for all using (auth.uid() = user_id);
create policy "own drafts"       on ai_drafts         for all using (auth.uid() = user_id);
create policy "own cal events"   on calendar_events   for all using (auth.uid() = user_id);
create policy "own notes"        on notes             for all using (auth.uid() = user_id);
create policy "own integrations" on user_integrations for all using (auth.uid() = user_id);

-- Auto-update updated_at
create or replace function update_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end; $$;

create trigger trg_jobs_updated    before update on job_applications  for each row execute function update_updated_at();
create trigger trg_drafts_updated  before update on ai_drafts         for each row execute function update_updated_at();
create trigger trg_notes_updated   before update on notes             for each row execute function update_updated_at();
create trigger trg_integr_updated  before update on user_integrations for each row execute function update_updated_at();
