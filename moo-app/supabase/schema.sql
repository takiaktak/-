-- หมูหยองแอป: ระบบสมาชิกจริง (Supabase / Postgres). ตรงกับ store-supabase.js
-- วิธีใช้: Supabase → SQL Editor → วางทั้งไฟล์ → Run (รันครั้งเดียว)
-- ยังไม่มีการเก็บเงิน: ตาราง payments รอไว้ให้ Omise webhook ในอนาคต

create table profiles (
  id uuid primary key references auth.users on delete cascade,  -- ลบบัญชีแล้วข้อมูลหายตาม (App Store 5.1.1(v))
  name text not null,
  email text not null unique,
  role text not null default 'member' check (role in ('owner','admin','member')),
  plan text not null default 'free' check (plan in ('free','m1','m6','y1')),
  trial_end timestamptz,
  expires timestamptz,
  status text not null default 'active' check (status in ('active','banned')),
  line_user_id text unique,           -- ไว้เชื่อมกับรายชื่ออนุมัติของบอท LINE ภายหลัง
  created timestamptz not null default now()
);

create table payments (
  id text primary key,
  user_id uuid not null references profiles on delete cascade,
  plan text not null, amount int not null, method text not null,
  status text not null, at timestamptz not null default now()
);

create table lookups (
  user_id uuid references profiles on delete cascade,
  day date not null default current_date,
  n int not null default 0,
  primary key (user_id, day)
);

create table settings (k text primary key, v jsonb not null);
insert into settings values ('safeWords','true'),('trialDays','14'),('aiDailyCap','150');

create table audit_log (id bigserial primary key, at timestamptz not null default now(), who uuid, what text not null);

-- helpers
create function is_admin() returns boolean language sql stable security definer set search_path = public as
  $$ select exists(select 1 from profiles where id = auth.uid() and role in ('owner','admin') and status = 'active') $$;
create function is_owner() returns boolean language sql stable security definer set search_path = public as
  $$ select exists(select 1 from profiles where id = auth.uid() and role = 'owner') $$;

-- new sign-up gets a profile + free trial (days from settings)
create function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, name, email, trial_end)
  values (new.id, split_part(new.email, '@', 1), new.email,
          now() + make_interval(days => coalesce((select (v)::text::int from settings where k = 'trialDays'), 14)));
  insert into audit_log (who, what) values (new.id, 'สมัครใหม่ + เริ่มทดลองฟรี: ' || new.email);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

create function set_my_name(n text) returns void language sql security definer set search_path = public as
  $$ update profiles set name = left(n, 60) where id = auth.uid() $$;

create function use_lookup() returns void language sql security definer set search_path = public as
  $$ insert into lookups (user_id, n) values (auth.uid(), 1) on conflict (user_id, day) do update set n = lookups.n + 1 $$;

create function delete_me() returns void language plpgsql security definer set search_path = public as $$
begin
  if is_owner() then raise exception 'owner cannot self-delete'; end if;
  insert into audit_log (who, what) select auth.uid(), 'ลบบัญชีตัวเอง: ' || email from profiles where id = auth.uid();
  delete from auth.users where id = auth.uid();
end $$;

-- only the owner may change roles (admins can still extend, ban and unban members)
create function guard_role() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and new.role is distinct from old.role and not is_owner() then
    raise exception 'only the owner can change roles';
  end if;
  new.id := old.id; new.email := old.email;
  return new;
end $$;
create trigger profiles_guard before update on profiles for each row execute function guard_role();

-- Row Level Security
alter table profiles enable row level security;
alter table payments enable row level security;
alter table lookups enable row level security;
alter table settings enable row level security;
alter table audit_log enable row level security;

create policy read_profiles on profiles for select using (id = auth.uid() or is_admin());
-- admins edit members; only the owner edits admins; nobody edits the owner row from the browser
create policy edit_profiles on profiles for update
  using (is_admin() and role <> 'owner' and (role = 'member' or is_owner()))
  with check (role <> 'owner');
create policy read_pay on payments for select using (user_id = auth.uid() or is_admin());
create policy read_lookups on lookups for select using (user_id = auth.uid());
create policy read_settings on settings for select using (true);
create policy owner_settings on settings for all using (is_owner()) with check (is_owner());
create policy read_log on audit_log for select using (is_admin());
create policy write_log on audit_log for insert with check (is_admin() and who = auth.uid());

-- หลังสมัครครั้งแรกด้วยอีเมลของพี่ ให้รันบรรทัดนี้ครั้งเดียว (แก้อีเมลก่อน) เพื่อตั้งพี่เป็นเจ้าของ:
-- update profiles set role = 'owner' where email = 'อีเมลของพี่';
-- หมูหยองแอป: สิทธิ์ให้เว็บอ่าน/เขียนตาราง (กฎ Row Level Security ยังคุมว่าแต่ละคนเห็นแถวไหน)
grant usage on schema public to anon, authenticated;
grant select on settings to anon, authenticated;
grant insert, update, delete on settings to authenticated;
grant select, update on profiles to authenticated;
grant select on payments, lookups to authenticated;
grant select, insert on audit_log to authenticated;
grant usage on sequence audit_log_id_seq to authenticated;
grant execute on function is_admin(), is_owner(), set_my_name(text), use_lookup(), delete_me() to authenticated;
