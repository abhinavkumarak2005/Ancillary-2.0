-- PTU B.Tech Batch 2025-2029 Ancillary Choice & Allocation Portal Schema
-- Run this script once in Supabase Dashboard -> SQL Editor.

create extension if not exists pgcrypto;

create table if not exists public.departments (
  code text primary key,
  name text not null,
  short_label text not null,
  seat_limit integer check (seat_limit is null or seat_limit >= 0),
  sort_order integer not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.students (
  reg_no text primary key,
  sl_no integer not null unique,
  section_sl_no integer not null,
  name text not null,
  dept_code text not null references public.departments(code),
  dept_name text not null,
  section text not null,
  batch text not null default '2025-2029',
  email text not null unique,
  cgpa numeric(5, 3) check (cgpa is null or (cgpa >= 0 and cgpa <= 10)),
  cgpa_display text,
  cgpa_updated_at timestamptz,
  otp_request_count integer not null default 0,
  last_otp_requested_at timestamptz,
  last_otp_error text,
  login_count integer not null default 0,
  first_login_at timestamptz,
  last_login_at timestamptz,
  allocated_dept_code text references public.departments(code),
  allocated_preference_rank integer,
  allocation_status text not null default 'pending' check (
    allocation_status in (
      'pending',
      'allocated',
      'unallocated_full',
      'unallocated_no_choices',
      'unallocated_no_cgpa'
    )
  ),
  allocated_at timestamptz
);

create index if not exists idx_students_dept_code on public.students(dept_code);
create index if not exists idx_students_section on public.students(section);
create index if not exists idx_students_allocation_status on public.students(allocation_status);

create table if not exists public.student_choices (
  reg_no text primary key references public.students(reg_no) on delete cascade,
  preferences text[] not null,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  edit_count integer not null default 0
);

create table if not exists public.portal_settings (
  id integer primary key default 1 check (id = 1),
  accepting_responses boolean not null default true,
  allow_edits boolean not null default true,
  seat_limits_configured boolean not null default false,
  results_published boolean not null default false,
  results_published_at timestamptz,
  last_allocation_at timestamptz,
  last_cgpa_upload_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.portal_settings
  add column if not exists results_published boolean not null default false,
  add column if not exists results_published_at timestamptz;

create table if not exists public.otp_challenges (
  id uuid primary key default gen_random_uuid(),
  role text not null check (role in ('student', 'admin')),
  reg_no text references public.students(reg_no) on delete cascade,
  email text not null,
  code_hash text not null,
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_otp_challenges_role_email on public.otp_challenges(role, email, created_at desc);

create table if not exists public.otp_logs (
  id uuid primary key default gen_random_uuid(),
  role text not null check (role in ('student', 'admin')),
  reg_no text references public.students(reg_no) on delete cascade,
  event_type text not null check (
    event_type in (
      'otp_requested',
      'otp_sent',
      'otp_failed',
      'login_verified',
      'login_rejected',
      'choices_submitted',
      'choices_updated'
    )
  ),
  detail text,
  created_at timestamptz not null default now()
);

create index if not exists idx_otp_logs_created_at on public.otp_logs(created_at desc);
create index if not exists idx_otp_logs_reg_no on public.otp_logs(reg_no);

-- Enable Row Level Security across all tables.
-- Student PII, CGPAs, OTP challenges, and choices are served strictly through
-- authenticated Next.js API routes using SUPABASE_SECRET_KEY.
alter table public.departments enable row level security;
alter table public.students enable row level security;
alter table public.student_choices enable row level security;
alter table public.portal_settings enable row level security;
alter table public.otp_challenges enable row level security;
alter table public.otp_logs enable row level security;

drop policy if exists "Public read departments" on public.departments;
create policy "Public read departments"
  on public.departments for select
  to anon, authenticated
  using (true);

drop policy if exists "Public read portal_settings" on public.portal_settings;
create policy "Public read portal_settings"
  on public.portal_settings for select
  to anon, authenticated
  using (true);

-- Explicit role grants required on Supabase projects using sb_secret_* keys
grant usage on schema public to anon, authenticated, service_role;
grant all privileges on table
  public.departments,
  public.students,
  public.student_choices,
  public.portal_settings,
  public.otp_challenges,
  public.otp_logs
to service_role;
grant all privileges on all sequences in schema public to service_role;
grant select on public.departments, public.portal_settings to anon, authenticated;

insert into public.portal_settings (id, accepting_responses, allow_edits, seat_limits_configured)
values (1, true, true, false)
on conflict (id) do nothing;
