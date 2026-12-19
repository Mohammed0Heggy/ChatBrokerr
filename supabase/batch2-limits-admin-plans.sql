-- Chat Broker: the new-account listing cap, the admin's user search, and the
-- plans/subscriptions tables the payment gateway will use later.
--
-- Run order (every file is re-runnable; this one goes last):
--   1. supabase/schema.sql
--   2. supabase/migration-auth-and-writes.sql
--   3. supabase/chat.sql
--   4. supabase/notifications.sql
--   5. supabase/security.sql
--   6. supabase/privacy-limits-and-llm.sql
--   7. supabase/batch2-limits-admin-plans.sql   <- this file
--
-- What it changes, and nothing else:
--   0. Eight write policies from migration-auth-and-writes.sql that the privacy
--      pass broke (they looked the caller up in public.profiles, whose SELECT
--      is now column-level). Signed-in posting, editing, deleting a listing,
--      its pictures and favourites failed with "permission denied for table
--      profiles" until this file. Same rules, read through current_profile_id().
--   1. profiles.is_verified / profiles.phone_verified, with a guard so only an
--      admin (or the service role) can set them.
--   2. A trigger next to the existing rate limits: an unverified account can
--      publish 3 listings, then it has to be verified. The sentence it raises
--      is the Arabic message the form shows.
--   3. public.admin_search_users() and public.admin_user_detail(): the two
--      reads behind /admin/users, both refused to anyone who is not an admin.
--   4. public.plans (the price list, as data) and public.subscriptions (read
--      your own row and nothing else). No gateway code, no checkout: a row in
--      subscriptions can only be written by the service role, which is what
--      the Paymob callback will be.
--
-- Nothing here changes a row the site already shows, renames a column the app
-- reads, or alters the picture cap (still 6 per listing, see
-- privacy-limits-and-llm.sql).

begin;

-- =========================================================================
-- 0. the write policies the privacy pass broke
-- =========================================================================
-- privacy-limits-and-llm.sql took SELECT on public.profiles down to a named
-- column list, and it did not grant auth_id. The policies below (written in
-- migration-auth-and-writes.sql, before that change) look the caller up with
-- an inline `select ... from public.profiles where auth_id = auth.uid()`, and
-- a policy expression runs with the caller's own privileges: PostgreSQL now
-- answers those with `permission denied for table profiles`. In practice, as a
-- signed-in user, posting a listing, editing or deleting one, adding its
-- pictures, and the heart (favourites) all fail before they reach the database.
--
-- public.current_profile_id() (supabase/chat.sql) is the same lookup as a
-- security definer function, which is how every policy added since then reads
-- the caller. Same rules, same names, no new permission.

drop policy if exists "own products insert" on public.products;
create policy "own products insert" on public.products for insert to authenticated
  with check (user_id = public.current_profile_id());

drop policy if exists "own products update" on public.products;
create policy "own products update" on public.products for update to authenticated
  using (user_id = public.current_profile_id())
  with check (user_id = public.current_profile_id());

drop policy if exists "own products delete" on public.products;
create policy "own products delete" on public.products for delete to authenticated
  using (user_id = public.current_profile_id());

drop policy if exists "own product images insert" on public.product_images;
create policy "own product images insert" on public.product_images for insert to authenticated
  with check (
    exists (
      select 1 from public.products p
      where p.id = product_id
        and p.user_id = public.current_profile_id()
    )
  );

drop policy if exists "own product images delete" on public.product_images;
create policy "own product images delete" on public.product_images for delete to authenticated
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id
        and p.user_id = public.current_profile_id()
    )
  );

drop policy if exists "own favorites select" on public.favorites;
create policy "own favorites select" on public.favorites for select to authenticated
  using (user_id = public.current_profile_id());

drop policy if exists "own favorites insert" on public.favorites;
create policy "own favorites insert" on public.favorites for insert to authenticated
  with check (user_id = public.current_profile_id());

drop policy if exists "own favorites delete" on public.favorites;
create policy "own favorites delete" on public.favorites for delete to authenticated
  using (user_id = public.current_profile_id());

-- =========================================================================
-- 1. profiles: who counts as verified
-- =========================================================================
-- Two flags, one rule: an account is verified when either one is true.
--   is_verified     an admin flipped it (the accounts page or the SQL editor)
--   phone_verified  reserved for an OTP flow; nothing sets it today
-- Both are false on a fresh account, so the listing cap below applies from
-- the first listing until one of them is set.

-- The columns and the grandfathering go together: on the first run the column
-- does not exist yet, so every account that is already here is marked verified
-- and keeps publishing as before. On a re-run the column exists and nothing is
-- touched, so an account created after this file stays unverified.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'is_verified'
  ) then
    alter table public.profiles add column is_verified boolean not null default false;
    alter table public.profiles add column phone_verified boolean not null default false;
    update public.profiles set is_verified = true where auth_id is not null;
  end if;
end $$;

-- Also outside the block, in case an earlier run added one column and not the
-- other.
alter table public.profiles add column if not exists is_verified boolean not null default false;
alter table public.profiles add column if not exists phone_verified boolean not null default false;

-- privacy-limits-and-llm.sql took SELECT on profiles down to a named column
-- list; a new column is not readable through the API until it is named too.
grant select (is_verified, phone_verified) on public.profiles to authenticated;

-- Only an admin may verify somebody (same reason as guard_is_admin: RLS cannot
-- protect a single column, so a signed-in user could otherwise PATCH their own
-- row to verified). The service role and the SQL editor are not touched by
-- this: auth.role() is only 'anon' or 'authenticated' for the browser.
create or replace function public.guard_is_verified()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_verified is distinct from old.is_verified
     or new.phone_verified is distinct from old.phone_verified then
    if auth.role() in ('anon', 'authenticated')
       and not coalesce(
         (select p.is_admin from public.profiles p where p.auth_id = auth.uid()),
         false
       ) then
      new.is_verified := old.is_verified;
      new.phone_verified := old.phone_verified;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists profiles_guard_is_verified on public.profiles;
create trigger profiles_guard_is_verified
  before update on public.profiles
  for each row execute function public.guard_is_verified();

-- =========================================================================
-- 2. the new-account listing cap
-- =========================================================================
-- Sits next to the hourly and daily rate limits in security.sql and answers
-- with the same kind of sentence. 3 listings while unverified; after that the
-- normal limits apply (10 an hour, 30 a day).
--
-- It counts the listings the account holds now, so deleting one frees a slot:
-- this is a guard against a throwaway account flooding the site, not a
-- permanent ledger.

create or replace function public.limit_new_account_products()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  verified boolean;
  held int;
begin
  select coalesce(p.is_verified, false) or coalesce(p.phone_verified, false)
    into verified
  from public.profiles p
  where p.id = new.user_id;

  if coalesce(verified, false) then
    return new;
  end if;

  select count(*) into held
  from public.products
  where user_id = new.user_id;

  if held >= 3 then
    raise exception
      'الحساب الجديد مسموح له بـ٣ إعلانات بس لحد ما يتوثّق. كلم الإدارة توثّق حسابك (أو وثّق رقمك) وبعدها تنشر من غير الحد ده.'
      using errcode = 'P0001';
  end if;

  return new;
end $$;

drop trigger if exists products_new_account_limit on public.products;
create trigger products_new_account_limit
  before insert on public.products
  for each row execute function public.limit_new_account_products();

-- =========================================================================
-- 3. the admin's user search and one user's page
-- =========================================================================
-- The browser cannot read somebody else's email any more (the privacy pass),
-- and searching by email is the whole point of this page. So the search runs
-- here, behind is_admin(), and returns only what the accounts page shows.

-- The return shape changed once while this was being written, and CREATE OR
-- REPLACE cannot change it: drop it first, then create it.
drop function if exists public.admin_search_users(text, int);

create or replace function public.admin_search_users(
  p_query text default null,
  p_limit int default 20
)
returns table (
  id bigint,
  name text,
  email text,
  image text,
  image_key text,
  is_admin boolean,
  is_blocked boolean,
  is_verified boolean,
  phone_verified boolean,
  created_at timestamptz,
  listings_count bigint,
  reports_count bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  q text := btrim(coalesce(p_query, ''));
  cap int := least(greatest(coalesce(p_limit, 20), 1), 50);
begin
  if not public.is_admin() then
    raise exception 'الصفحة دي للمشرف بس.' using errcode = '42501';
  end if;

  return query
  select
    p.id,
    p.name,
    p.email,
    p.image,
    p.image_key,
    coalesce(p.is_admin, false),
    coalesce(p.is_blocked, false),
    coalesce(p.is_verified, false),
    coalesce(p.phone_verified, false),
    p.created_at,
    (select count(*) from public.products pr where pr.user_id = p.id),
    (
      select count(*)
      from public.reports r
      join public.products pr on pr.id = r.product_id
      where pr.user_id = p.id
    )
  from public.profiles p
  where p.auth_id is not null
    and (
      q = ''
      or p.name ilike '%' || q || '%'
      or coalesce(p.email, '') ilike '%' || q || '%'
    )
  order by p.created_at desc, p.id desc
  limit cap;
end $$;

revoke all on function public.admin_search_users(text, int) from public, anon, authenticated;
grant execute on function public.admin_search_users(text, int) to authenticated;

-- Everything the accounts page shows for one person: the row, their listings,
-- and the reports filed on those listings. One call, so the page does not have
-- to fire a query per section.
create or replace function public.admin_user_detail(p_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'الصفحة دي للمشرف بس.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'user', (
      select jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'email', p.email,
        'image', p.image,
        'image_key', p.image_key,
        'is_admin', coalesce(p.is_admin, false),
        'is_blocked', coalesce(p.is_blocked, false),
        'is_verified', coalesce(p.is_verified, false),
        'phone_verified', coalesce(p.phone_verified, false),
        'created_at', p.created_at,
        'listings_count', (select count(*) from public.products pr where pr.user_id = p.id),
        'reports_count', (
          select count(*)
          from public.reports r
          join public.products pr on pr.id = r.product_id
          where pr.user_id = p.id
        )
      )
      from public.profiles p
      where p.id = p_id
    ),
    'listings', (
      select coalesce(jsonb_agg(to_jsonb(l) order by l.created_at desc), '[]'::jsonb)
      from (
        select
          pr.id,
          pr.title,
          pr.price,
          pr.image,
          pr.image_key,
          pr.city,
          pr.available,
          pr.created_at,
          (select count(*) from public.reports r where r.product_id = pr.id) as reports
        from public.products pr
        where pr.user_id = p_id
        order by pr.created_at desc
        limit 60
      ) l
    ),
    'reports', (
      select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc), '[]'::jsonb)
      from (
        select
          rp.id,
          rp.reason,
          rp.details,
          rp.status,
          rp.created_at,
          rp.product_id,
          pr.title as product_title,
          reporter.name as reporter_name
        from public.reports rp
        join public.products pr on pr.id = rp.product_id
        left join public.profiles reporter on reporter.id = rp.reporter_id
        where pr.user_id = p_id
        order by rp.created_at desc
        limit 50
      ) r
    )
  ) into result;

  return result;
end $$;

revoke all on function public.admin_user_detail(bigint) from public, anon, authenticated;
grant execute on function public.admin_user_detail(bigint) to authenticated;

-- =========================================================================
-- 4. plans: the price list, as data
-- =========================================================================
-- Nothing reads these yet beyond the numbers below; they are here so the
-- checkout and the picture cap can read one row instead of hard-coding tiers.
-- Prices are in EGP. The product limit is how many listings an account may
-- hold at once on that plan; the photo limit is per listing.

create table if not exists public.plans (
  id text primary key,
  name_ar text not null,
  name_en text not null,
  price_egp numeric(10,2) not null default 0 check (price_egp >= 0),
  currency text not null default 'EGP',
  product_limit integer not null check (product_limit > 0),
  photo_limit integer not null check (photo_limit > 0),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.plans
  (id, name_ar, name_en, price_egp, currency, product_limit, photo_limit, sort_order)
values
  ('free', 'مجاني', 'Free', 0,   'EGP', 5,   3,  1),
  ('plus', 'بلس',   'Plus', 99,  'EGP', 30,  10, 2),
  ('pro',  'برو',   'Pro',  249, 'EGP', 100, 20, 3)
on conflict (id) do update set
  name_ar = excluded.name_ar,
  name_en = excluded.name_en,
  price_egp = excluded.price_egp,
  currency = excluded.currency,
  product_limit = excluded.product_limit,
  photo_limit = excluded.photo_limit,
  sort_order = excluded.sort_order;

alter table public.plans enable row level security;

-- A price list is public: the plans page, if you add one, reads it signed out.
drop policy if exists "everyone reads plans" on public.plans;
create policy "everyone reads plans" on public.plans
  for select using (true);

revoke all on public.plans from anon, authenticated;
grant select on public.plans to anon, authenticated;

-- =========================================================================
-- 5. subscriptions: who is on which plan
-- =========================================================================
-- A seller reads their own row and nothing else. There is deliberately no
-- insert/update/delete policy and no grant for the browser: a subscription is
-- written by the service role, which is where the Paymob callback will run.
-- Nobody can give themselves Pro from the console.

create table if not exists public.subscriptions (
  id bigint generated by default as identity primary key,
  user_id bigint not null references public.profiles(id) on delete cascade,
  plan_id text not null references public.plans(id),
  status text not null default 'active'
    check (status in ('active', 'past_due', 'canceled', 'expired')),
  started_at timestamptz not null default now(),
  current_period_end timestamptz,
  canceled_at timestamptz,
  -- Filled by the gateway later: 'paymob', and its own transaction id.
  provider text,
  provider_ref text,
  created_at timestamptz not null default now()
);

create index if not exists subscriptions_user_idx
  on public.subscriptions (user_id, created_at desc);

-- One live subscription per person. Past ones stay as history.
create unique index if not exists subscriptions_one_active
  on public.subscriptions (user_id)
  where status = 'active';

alter table public.subscriptions enable row level security;

drop policy if exists "read my subscription" on public.subscriptions;
create policy "read my subscription" on public.subscriptions
  for select using (
    user_id = public.current_profile_id() or public.is_admin()
  );

revoke all on public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;

-- The service role is the only writer, and it bypasses RLS. It needs the table
-- and the id sequence when the Paymob callback inserts a row.
grant select on public.plans to service_role;
grant select, insert, update, delete on public.subscriptions to service_role;
grant usage, select on sequence public.subscriptions_id_seq to service_role;

commit;
