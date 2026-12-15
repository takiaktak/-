-- หมูหยอง app: real backend (Supabase / Postgres). Mirrors store.js so app.js does not change.
-- Run once in Supabase SQL editor when moving out of demo mode.

create table profiles (
  id uuid primary key references auth.users on delete cascade,  -- account deletion cascades (App Store 5.1.1(v))
  name text not null,
  email text not null unique,
  role text not null default 'member' check (role in ('owner','admin','member')),
  plan text not null default 'free' check (plan in ('free','m1','m6','y1')),
  trial_end timestamptz,
  expires timestamptz,
  status text not null default 'active' check (status in ('active','banned')),
  line_user_id text unique,           -- links to the existing LINE bot approval list (ACC_<userId>)
  created timestamptz not null default now()
);

create table payments (
  id text primary key,                -- Omise charge id
  user_id uuid not null references profiles on delete cascade,
  plan text not null,
  amount int not null,                -- baht
  method text not null,               -- promptpay | card
  status text not null,               -- pending | paid | failed | refunded
  at timestamptz not null default now()
);

create table lookups (                -- free tier: 3 lookups per day
  user_id uuid references profiles on delete cascade,
  day date not null default current_date,
  n int not null default 0,
  primary key (user_id, day)
);

create table settings (k text primary key, v jsonb not null);
insert into settings values ('safeWords','true'),('trialDays','14'),('aiDailyCap','150');

create table audit_log (id bigserial primary key, at timestamptz default now(), who uuid, what text not null);

-- Row level security: members read only their own rows, admins read all.
alter table profiles enable row level security;
alter table payments enable row level security;
alter table lookups enable row level security;
create function is_admin() returns boolean language sql stable as
  $$ select exists(select 1 from profiles where id = auth.uid() and role in ('owner','admin')) $$;
create policy own_profile on profiles for select using (id = auth.uid() or is_admin());
create policy admin_edit on profiles for update using (is_admin());
create policy own_pay on payments for select using (user_id = auth.uid() or is_admin());
create policy own_lookups on lookups for all using (user_id = auth.uid());
-- payments rows are inserted only by the Omise webhook (service role), never by the browser.
