-- Chat Broker / LEPGO — a rented listing is out of play until its date passes,
-- and whoever was waiting gets told when it comes back.
--
-- What was already there (supabase/listing-state-20261219.sql): a listing can
-- be 'rented' with a rent_until date, and the app counts it as offered again
-- once that date is behind us.
--
-- What this file adds:
--   * one place that answers "is this listing out on rent right now",
--     public.listing_rented_out(), used by the pages, by the deal function and
--     by the review rule, so they can never disagree;
--   * a rental is not dealt on: create_order refuses it until the date passes;
--   * the review form stays shut while the rental runs, even for a completed
--     deal (product_order_state, and the insert rule on reviews);
--   * public.rental_notices — the people who asked to be told when a listing
--     comes back, and public.flush_rental_notices(), which turns a due notice
--     into a real notification for that person.
--
-- The notice needs nothing running in the background: it is due on the day the
-- rental ends, and the app asks for due notices whenever it loads the
-- notifications list, so the row is written the moment it is due and shows up
-- in the bell.
--
-- Run it in Supabase → SQL Editor → New query → paste this whole file → Run.
-- Safe to run twice: every step checks first. No row is deleted, no column is
-- dropped, and no existing value is overwritten.
-- Needs, already in the database: supabase/listing-state-20261219.sql,
-- supabase/orders-stage1-20261219.sql and supabase/notifications.sql.

begin;

-- ------------------- 1. is this listing out on rent right now? --------------
-- 'rented' with no date counts as out (somebody marked it rented and never
-- said until when). A date of today still counts: the item comes back
-- tomorrow.
create or replace function public.listing_rented_out(
  p_listing_state text,
  p_rent_until date
)
returns boolean
language sql
stable
as $$
  select coalesce(lower(p_listing_state), 'active') = 'rented'
     and (p_rent_until is null or p_rent_until >= current_date);
$$;

grant execute on function public.listing_rented_out(text, date) to anon, authenticated;

-- ------------------ 2. the notifications get one more kind ----------------
-- 'rental': the listing you asked about is offered again.
do $$
begin
  if exists (
    select 1 from pg_tables
     where schemaname = 'public' and tablename = 'notifications'
  ) then
    execute $sql$alter table public.notifications
                 drop constraint if exists notifications_kind_check$sql$;
    execute $sql$alter table public.notifications
                 add constraint notifications_kind_check
                 check (kind in ('message', 'favorite', 'discount', 'rental'))$sql$;
  end if;
end $$;

-- ------------------- 3. who asked to be told when it is back --------------
-- One row per person per listing. `notify_on` is the day the notice becomes
-- due (the day the rental ends), `notified_at` is when it was actually
-- written, so a notice is never sent twice.
create table if not exists public.rental_notices (
  id          bigserial primary key,
  product_id  bigint not null references public.products(id) on delete cascade,
  user_id     bigint not null references public.profiles(id) on delete cascade,
  notify_on   date not null,
  notified_at timestamptz,
  created_at  timestamptz not null default now(),
  constraint rental_notices_once unique (product_id, user_id)
);

create index if not exists rental_notices_due_idx
  on public.rental_notices (user_id, notify_on) where notified_at is null;

alter table public.rental_notices enable row level security;

-- You can see your own requests. Nobody writes here directly: the three
-- functions below do, and each one checks who is calling.
drop policy if exists "read my rental notices" on public.rental_notices;
create policy "read my rental notices" on public.rental_notices
  for select using (user_id = public.current_profile_id());

grant select on public.rental_notices to authenticated;

-- --------------------- 4. ask, un-ask, and check --------------------------

create or replace function public.watch_rented_listing(p_product_id bigint)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me      bigint;
  listing public.products;
  day     date;
begin
  me := public.current_profile_id();
  if me is null then
    raise exception 'لازم تسجل الدخول الأول' using errcode = '42501';
  end if;

  select * into listing from public.products where id = p_product_id;
  if not found then
    raise exception 'الإعلان مش موجود' using errcode = 'P0002';
  end if;
  if listing.user_id = me then
    raise exception 'ده إعلانك انت' using errcode = '42501';
  end if;
  if not public.listing_rented_out(listing.listing_state, listing.rent_until) then
    raise exception 'الإعلان ده رجع متاح خلاص، تقدر تتعامل عليه عادي' using errcode = 'P0001';
  end if;

  -- The notice is due the day the rental ends; a listing marked rented with
  -- no date is checked again the next time the person opens the app.
  day := greatest(coalesce(listing.rent_until, current_date), current_date);

  insert into public.rental_notices (product_id, user_id, notify_on, notified_at)
  values (p_product_id, me, day, null)
  on conflict (product_id, user_id) do update
     set notify_on = excluded.notify_on,
         notified_at = null,
         created_at = now();

  return json_build_object('watching', true, 'notify_on', day);
end $$;

create or replace function public.unwatch_rented_listing(p_product_id bigint)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me bigint;
begin
  me := public.current_profile_id();
  if me is null then
    raise exception 'لازم تسجل الدخول الأول' using errcode = '42501';
  end if;

  delete from public.rental_notices
   where product_id = p_product_id and user_id = me;

  return json_build_object('watching', false);
end $$;

-- What the button on the listing page shows: did this person already ask?
create or replace function public.my_rental_watch(p_product_id bigint)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  me  bigint;
  row_notice public.rental_notices;
begin
  me := public.current_profile_id();
  if me is null then
    return json_build_object('watching', false, 'notify_on', null);
  end if;

  select * into row_notice
    from public.rental_notices
   where product_id = p_product_id and user_id = me
   limit 1;

  if not found then
    return json_build_object('watching', false, 'notify_on', null);
  end if;

  return json_build_object(
    'watching', row_notice.notified_at is null,
    'notify_on', row_notice.notify_on
  );
end $$;

-- ------------------- 5. due notices become notifications -------------------
-- Called by the app right before it reads the notification list. Every notice
-- of this person whose listing is offered again turns into one notification,
-- once. A listing that was sold or swapped instead is not "back": its notice
-- is dropped quietly.
create or replace function public.flush_rental_notices()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  me     bigint;
  due    public.rental_notices;
  listing public.products;
  sent   integer := 0;
begin
  me := public.current_profile_id();
  if me is null then
    return 0;
  end if;

  -- Listings that left the site instead of coming back.
  delete from public.rental_notices rn
   using public.products p
   where rn.product_id = p.id
     and rn.user_id = me
     and rn.notified_at is null
     and coalesce(p.listing_state, 'active') in ('sold', 'swapped');

  for due in
    select * from public.rental_notices
     where user_id = me and notified_at is null
     order by notify_on
  loop
    select * into listing from public.products where id = due.product_id;
    if not found then
      continue;
    end if;
    if public.listing_rented_out(listing.listing_state, listing.rent_until) then
      continue;
    end if;

    insert into public.notifications (user_id, kind, title, body, link, actor_id)
    values (
      me,
      'rental',
      'الإعلان اللي كنت مستنيه رجع متاح',
      listing.title,
      '/product/' || listing.id,
      null
    );
    update public.rental_notices
       set notified_at = now()
     where id = due.id;
    sent := sent + 1;
  end loop;

  return sent;
end $$;

revoke all on function public.watch_rented_listing(bigint) from public, anon;
revoke all on function public.unwatch_rented_listing(bigint) from public, anon;
revoke all on function public.my_rental_watch(bigint) from public, anon;
revoke all on function public.flush_rental_notices() from public, anon;

grant execute on function public.watch_rented_listing(bigint) to authenticated;
grant execute on function public.unwatch_rented_listing(bigint) to authenticated;
grant execute on function public.my_rental_watch(bigint) to authenticated;
grant execute on function public.flush_rental_notices() to authenticated;

-- --------------- 6. no review while the item is out on rent ----------------
-- The page already hides the form; this is the same rule in the database, so
-- it holds even for a request sent by hand.
drop policy if exists "write my review" on public.reviews;
create policy "write my review" on public.reviews
  for insert with check (
    author_id = public.current_profile_id()
    and rate between 1 and 5
    and exists (
      select 1 from public.products p
       where p.id = reviews.product_id
         and not public.listing_rented_out(p.listing_state, p.rent_until)
    )
  );

-- ------------- 7. a rented listing takes no new deal until it ends ---------
create or replace function public.create_order(
  p_product_id bigint,
  p_deal text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me      bigint;
  listing public.products;
  wanted  text;
  new_id  bigint;
begin
  me := public.current_profile_id();
  if me is null then
    raise exception 'لازم تسجل الدخول الأول' using errcode = '42501';
  end if;

  select * into listing from public.products where id = p_product_id;
  if not found then
    raise exception 'الإعلان مش موجود' using errcode = 'P0002';
  end if;
  if listing.user_id is null then
    raise exception 'الإعلان ده ملوش صاحب' using errcode = 'P0001';
  end if;
  if listing.user_id = me then
    raise exception 'ده إعلانك انت، مش صفقة مع نفسك' using errcode = '42501';
  end if;
  if coalesce(listing.listing_state, 'active') in ('sold', 'swapped') then
    raise exception 'الإعلان ده خلص' using errcode = 'P0001';
  end if;

  -- A rental that has not ended is somebody else's item right now.
  if public.listing_rented_out(listing.listing_state, listing.rent_until) then
    raise exception 'الإعلان ده متأجر لحد %، مش متاح للصفقات دلوقتي', listing.rent_until
      using errcode = 'P0001';
  end if;

  -- Which kind of deal. Nothing said: the listing's first offer, else a sale.
  wanted := lower(nullif(trim(coalesce(p_deal, '')), ''));
  if wanted is null then
    wanted := lower(coalesce(nullif(trim(split_part(coalesce(listing.deal, ''), ',', 1)), ''), 'buy'));
  end if;
  if wanted not in ('buy', 'rent', 'swap') then
    raise exception 'نوع الصفقة غير معروف: %', p_deal using errcode = '22023';
  end if;
  if coalesce(trim(listing.deal), '') <> ''
     and not (wanted = any (string_to_array(replace(listing.deal, ' ', ''), ','))) then
    raise exception 'الإعلان ده مش معروض للنوع ده من الصفقات' using errcode = '23514';
  end if;

  insert into public.orders (product_id, buyer_id, seller_id, deal, amount, currency, status)
  values (
    listing.id,
    me,
    listing.user_id,
    wanted,
    case when wanted = 'swap' then 0 else coalesce(listing.price, 0) end,
    'EGP',
    'created'
  )
  returning id into new_id;

  -- created → agreed, with the buyer's confirmation. transition_order is the
  -- only thing that moves a status, here and everywhere else.
  perform public.transition_order(new_id, 'agreed', me, 'المشتري قال إن الصفقة تمت');

  return public.order_json(new_id);
exception
  when unique_violation then
    raise exception 'فيه صفقة مفتوحة على الإعلان ده بالفعل' using errcode = 'P0001';
end $$;
revoke all on function public.create_order(bigint, text) from public, anon;
grant execute on function public.create_order(bigint, text) to authenticated;

-- ------- 8. and the review stays shut for the person who rented it ---------
create or replace function public.product_order_state(p_product_id bigint)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  me      bigint;
  last_id bigint;
  done    boolean;
  wrote   boolean;
begin
  me := public.current_profile_id();
  if me is null then
    return json_build_object('order', null, 'can_review', false, 'already_reviewed', false);
  end if;

  select id into last_id
    from public.orders
   where product_id = p_product_id
     and (buyer_id = me or seller_id = me)
   order by created_at desc
   limit 1;

  -- A completed deal is not enough while the listing is out on rent: the
  -- rental has to end first, so the review is about a finished deal.
  select (
    exists (
      select 1 from public.orders
       where product_id = p_product_id and buyer_id = me and status = 'completed'
    )
    and not exists (
      select 1 from public.products p
       where p.id = p_product_id
         and public.listing_rented_out(p.listing_state, p.rent_until)
    )
  ) into done;

  select exists (
    select 1 from public.reviews
     where product_id = p_product_id and author_id = me
  ) into wrote;

  return json_build_object(
    'order', case when last_id is null then null else public.order_json(last_id) end,
    'can_review', done,
    'already_reviewed', wrote
  );
end $$;
revoke all on function public.product_order_state(bigint) from public, anon;
grant execute on function public.product_order_state(bigint) to authenticated;

commit;

-- What you should see afterwards, if you want to check:
--   select proname from pg_proc where proname in
--     ('listing_rented_out','watch_rented_listing','unwatch_rented_listing',
--      'my_rental_watch','flush_rental_notices');                   -- 5 rows
--   select conname from pg_constraint where conname = 'rental_notices_once'; -- 1
