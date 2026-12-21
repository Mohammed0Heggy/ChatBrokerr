-- Chat Broker — «آخر ظهور» (last seen), for the admin only.
--
-- Run in Supabase → SQL Editor → New query → paste this whole file → Run.
-- Safe to run more than once: every step checks before it changes anything.
-- Run it after every other supabase file (it needs public.profiles and
-- public.is_admin() from security.sql).
--
-- What this file does:
--   1. public.user_presence: one row per person, holding last_seen_at only.
--   2. The table is closed to the API. Row level security is on and there is
--      no policy at all, and both API roles (anon, authenticated) lose every
--      privilege on it. A signed-in person cannot read their own row either,
--      and neither can the admin through the API.
--   3. public.touch_presence(): the one write path. It writes the caller's own
--      row and nothing else, and it will not write more than once every 30
--      seconds, so an open tab cannot hammer the database.
--   4. public.admin_last_seen(bigint[]): the one read path. It answers only
--      when public.is_admin() says the caller is the admin, and it returns
--      nothing but the ids it was asked about.
--
-- There is no trigger on purpose: a row is created the first time a person
-- opens the app, not when they sign up. Someone who registered and never came
-- back has no last seen, which is the honest answer, and it saves a write per
-- signup.

begin;

-- =========================================================================
-- 1. the table
-- =========================================================================

create table if not exists public.user_presence (
  profile_id   bigint primary key references public.profiles(id) on delete cascade,
  last_seen_at timestamptz not null default now()
);

comment on table public.user_presence is
  'When each person was last in the app. Admin-only: no API role has any privilege on it, and the only way in or out is touch_presence() / admin_last_seen().';

comment on column public.user_presence.last_seen_at is
  'The last heartbeat the person''s browser sent while the app was open.';

-- =========================================================================
-- 2. shut the table to everybody
-- =========================================================================
-- Two locks, because either one alone would be enough and neither depends on
-- the other: RLS with no policy hides every row, and revoking the privileges
-- stops the table being reachable at all even if a policy were ever added by
-- mistake. The owner (postgres) keeps its rights, which is how the two
-- functions below read and write it.

alter table public.user_presence enable row level security;

revoke all on table public.user_presence from public;
revoke all on table public.user_presence from anon;
revoke all on table public.user_presence from authenticated;

-- =========================================================================
-- 3. the heartbeat: the caller's own row, at most every 30 seconds
-- =========================================================================
-- The browser calls this while the tab is open (once a minute, and once when
-- the tab is hidden). The 30-second guard lives here, in the database, so it
-- holds no matter how many tabs a person has open or how often the page asks.

create or replace function public.touch_presence()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me bigint;
  seen timestamptz;
begin
  -- Who is calling. No auth user, no profile: nothing to record, no error.
  select p.id into me from public.profiles p where p.auth_id = auth.uid();
  if me is null then
    return null;
  end if;

  insert into public.user_presence as up (profile_id, last_seen_at)
  values (me, now())
  on conflict (profile_id) do update
    set last_seen_at = excluded.last_seen_at
    where up.last_seen_at < now() - interval '30 seconds'
  returning last_seen_at into seen;

  -- The update above is skipped when the row was written less than 30 seconds
  -- ago, and then nothing comes back: read what is already there.
  if seen is null then
    select up.last_seen_at into seen
    from public.user_presence up
    where up.profile_id = me;
  end if;

  return jsonb_build_object('last_seen_at', seen);
end $$;

comment on function public.touch_presence() is
  'Records the caller''s own last seen, at most once every 30 seconds. The only write path into public.user_presence.';

revoke all on function public.touch_presence() from public, anon, authenticated;
grant execute on function public.touch_presence() to authenticated;

-- =========================================================================
-- 4. the admin's read
-- =========================================================================
-- Same check the rest of the admin area uses (public.is_admin(), security.sql),
-- and the same answer when it fails: «الصفحة دي للمشرف بس».

create or replace function public.admin_last_seen(p_ids bigint[] default null)
returns table (profile_id bigint, last_seen_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'الصفحة دي للمشرف بس.' using errcode = '42501';
  end if;

  return query
  select up.profile_id, up.last_seen_at
  from public.user_presence up
  where p_ids is null or up.profile_id = any (p_ids);
end $$;

comment on function public.admin_last_seen(bigint[]) is
  'Last seen for the ids the admin asks about. Refuses everybody who is not the admin.';

revoke all on function public.admin_last_seen(bigint[]) from public, anon, authenticated;
grant execute on function public.admin_last_seen(bigint[]) to authenticated;

commit;

-- =========================================================================
-- آخر سطر: كله t يعني كله نزل صح.
-- =========================================================================
select
  exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'user_presence'
  )                                                              as table_ok,
  coalesce((
    select c.relrowsecurity from pg_class c
    where c.oid = to_regclass('public.user_presence')
  ), false)                                                      as rls_on,
  not has_table_privilege('anon', 'public.user_presence', 'select')          as anon_cannot_read,
  not has_table_privilege('authenticated', 'public.user_presence', 'select') as users_cannot_read,
  has_function_privilege('authenticated', 'public.touch_presence()', 'execute') as heartbeat_ok,
  not has_function_privilege('anon', 'public.admin_last_seen(bigint[])', 'execute') as admin_read_closed;

-- =========================================================================
-- إزاي تتأكد بنفسك إن الجدول مقفول (الصف اللي فوق كفاية، وده لو عايز تشوف بعينك).
--
-- شغّل التلات سطور دول في SQL Editor:
--
--   set role authenticated;                              -- أي مستخدم عادي
--   select * from public.user_presence;                  -- لازم ترد: permission denied
--   select public.admin_last_seen(null);                 -- لازم ترد: الصفحة دي للمشرف بس.
--   reset role;
--
-- وبعدها ادخل بحسابك (الأدمن) من الموقع: صفحة المستخدمين في /admin
-- هتلاقي آخر ظهور جنب كل واحد.
-- =========================================================================
