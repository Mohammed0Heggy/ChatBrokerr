-- Chat Broker: closing the public contact leak, capping pictures, and
-- metering the model function.
--
-- Run order (every file below is re-runnable, and this one goes last):
--   1. supabase/schema.sql
--   2. supabase/migration-auth-and-writes.sql
--   3. supabase/chat.sql
--   4. supabase/notifications.sql
--   5. supabase/security.sql
--   6. supabase/privacy-limits-and-llm.sql   <- this file
--
-- What it changes:
--   1. public.profiles: a name and a picture stay readable by everyone (the
--      listing cards and the product page read them); an email address and a
--      phone number are no longer readable by anyone but their owner.
--   2. Storage: a hard size limit on the three picture buckets, matching the
--      numbers the form checks in the browser.
--   3. public.product_images: a listing can hold 6 pictures, in the database.
--   4. public.llm_usage + public.llm_check_quota(): the per-person meter the
--      hyper-worker function calls before it spends a model request.
--
-- Nothing here changes a row the site already shows, and nothing here renames
-- a column the app reads. The only thing the front end has to do is ask for the
-- seller's name and picture instead of their contact details, and read its own
-- contact details from public.my_profile.

begin;

-- =========================================================================
-- 1. profiles: public display, private contact
-- =========================================================================
-- Row level security can only allow or refuse a whole row, and everybody
-- needs to read somebody else's row (the seller of a listing, the other side
-- of a chat, the author of a notification). So the row stays readable and the
-- two contact columns are taken away with column privileges, which Postgres
-- checks in addition to the policy. `select *` from the API now fails for
-- those columns instead of handing the data over, and every query the app
-- makes names the columns it wants.

revoke select on public.profiles from anon, authenticated;

-- Everybody: what a listing or a chat bubble shows.
grant select (id, name, image, image_key, created_at)
  on public.profiles to anon, authenticated;

-- A signed-in person also reads the flags their own pages branch on. These
-- are not secrets, and a profile can only be edited by its owner anyway.
grant select (is_admin, is_blocked, can_view_dashboard)
  on public.profiles to authenticated;

-- The owner's own row, contact details included. A view runs with its owner's
-- privileges, so it can read the columns the API cannot; the where clause is
-- what keeps it to one person's row, the caller's.
create or replace view public.my_profile as
select
  p.id,
  p.auth_id,
  p.name,
  p.email,
  p.phone_number,
  p.image,
  p.image_key,
  p.is_admin,
  p.is_blocked,
  p.can_view_dashboard,
  p.created_at
from public.profiles p
where p.auth_id = auth.uid();

comment on view public.my_profile is
  'The signed-in person''s own profiles row, contact details included. The profiles table itself no longer exposes email or phone_number to the API.';

revoke all on public.my_profile from public, anon, authenticated;
grant select on public.my_profile to authenticated;

-- A seller's contact details, for a signed-in person only, and only for the
-- seller of one named listing. Nothing in the site calls this today (the
-- product page shows the name and the picture and opens a chat); it is here so
-- that "contact this seller" has one sanctioned route if a page ever needs it,
-- instead of the column being public again.
create or replace function public.seller_contact(p_product_id bigint)
returns table (email text, phone_number text)
language sql
stable
security definer
set search_path = public
as $$
  select p.email, p.phone_number
  from public.products pr
  join public.profiles p on p.id = pr.user_id
  where pr.id = p_product_id
    and auth.uid() is not null;
$$;

revoke all on function public.seller_contact(bigint) from public, anon, authenticated;
grant execute on function public.seller_contact(bigint) to authenticated;

-- =========================================================================
-- 2. Storage: the size cap, enforced by the storage API itself
-- =========================================================================
-- security.sql asked for these numbers to be typed into the dashboard. This
-- sets them in the database instead, so a re-run of the SQL restores them and
-- nobody has to remember. The form refuses the same sizes before it uploads.

insert into storage.buckets (id, name, public, file_size_limit)
values
  ('avatars',  'avatars',  true, 2097152),   -- 2 MB, a profile picture
  ('products', 'products', true, 5242880),   -- 5 MB, one listing photo
  ('chat',     'chat',     true, 10485760)   -- 10 MB, a chat photo or voice note
on conflict (id) do update set file_size_limit = excluded.file_size_limit;

-- A restrictive policy ANDs with the existing permissive ones, so this can only
-- take permission away. A file whose recorded size is over its bucket's cap
-- cannot be written even if the API's own check were bypassed.
drop policy if exists "pictures under the size cap" on storage.objects;
create policy "pictures under the size cap" on storage.objects
  as restrictive for insert to authenticated
  with check (
    case bucket_id
      when 'avatars'  then coalesce((metadata ->> 'size')::bigint, 0) <= 2097152
      when 'products' then coalesce((metadata ->> 'size')::bigint, 0) <= 5242880
      when 'chat'     then coalesce((metadata ->> 'size')::bigint, 0) <= 10485760
      else true
    end
  );

-- =========================================================================
-- 3. product_images: 6 pictures per listing
-- =========================================================================
-- A row trigger cannot see the other rows of the same multi-row insert, so the
-- count is checked once per statement, after the rows are in: a listing that
-- arrives with 20 pictures in one call is refused as a whole.

create or replace function public.check_product_image_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  offender bigint;
begin
  select i.product_id
    into offender
  from public.product_images i
  where i.product_id in (select distinct n.product_id from new_rows n)
  group by i.product_id
  having count(*) > 6
  limit 1;

  if offender is not null then
    raise exception 'أقصى عدد صور للإعلان ٦ صور.' using errcode = 'P0001';
  end if;

  return null;
end $$;

-- One trigger per event: PostgreSQL does not allow a transition table on a
-- trigger that listens to more than one event.
drop trigger if exists product_images_count_cap_insert on public.product_images;
create trigger product_images_count_cap_insert
  after insert on public.product_images
  referencing new table as new_rows
  for each statement execute function public.check_product_image_count();

drop trigger if exists product_images_count_cap_update on public.product_images;
create trigger product_images_count_cap_update
  after update on public.product_images
  referencing new table as new_rows
  for each statement execute function public.check_product_image_count();

-- =========================================================================
-- 4. The model function's meter
-- =========================================================================
-- One row per accepted request. The function calls llm_check_quota() with the
-- service role before it spends anything, and gets back whether this caller is
-- still under their hourly and daily allowance.

create table if not exists public.llm_usage (
  id bigint generated by default as identity primary key,
  bucket text not null,
  created_at timestamptz not null default now()
);

create index if not exists llm_usage_bucket_time
  on public.llm_usage (bucket, created_at desc);
create index if not exists llm_usage_time
  on public.llm_usage (created_at desc);

alter table public.llm_usage enable row level security;
-- No policy and no grant: only the service role (which bypasses RLS) touches it.
revoke all on public.llm_usage from anon, authenticated;

create or replace function public.llm_check_quota(
  p_bucket text,
  p_hour_limit int default 20,
  p_day_limit int default 120
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  hour_cap int := greatest(1, coalesce(p_hour_limit, 20));
  day_cap int := greatest(1, coalesce(p_day_limit, 120));
  used_hour int;
  used_day int;
begin
  if p_bucket is null or length(trim(p_bucket)) = 0 then
    raise exception 'llm_check_quota needs a bucket';
  end if;

  -- Yesterday's rows can never affect today's answer; clear them here so the
  -- table stays small without a scheduled job.
  delete from public.llm_usage where created_at < now() - interval '2 days';

  select
    count(*) filter (where created_at > now() - interval '1 hour'),
    count(*)
  into used_hour, used_day
  from public.llm_usage
  where bucket = p_bucket
    and created_at > now() - interval '1 day';

  if used_hour >= hour_cap or used_day >= day_cap then
    return jsonb_build_object(
      'allowed', false,
      'used_hour', used_hour,
      'used_day', used_day,
      'hour_limit', hour_cap,
      'day_limit', day_cap,
      'retry_after_seconds', 3600
    );
  end if;

  insert into public.llm_usage (bucket) values (p_bucket);

  return jsonb_build_object(
    'allowed', true,
    'used_hour', used_hour + 1,
    'used_day', used_day + 1,
    'hour_limit', hour_cap,
    'day_limit', day_cap
  );
end $$;

revoke all on function public.llm_check_quota(text, int, int)
  from public, anon, authenticated;
grant execute on function public.llm_check_quota(text, int, int) to service_role;

commit;
