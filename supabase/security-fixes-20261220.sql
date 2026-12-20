-- Chat Broker / LEPGO — the security fixes of 20 December 2026.
--
-- Run it last, after every file that came before it. This file assumes all of
-- these are already applied (that is the order the project already uses):
--
--   1.  supabase/schema.sql
--   2.  supabase/migration-auth-and-writes.sql
--   3.  supabase/chat.sql
--   4.  supabase/notifications.sql
--   5.  supabase/security.sql
--   6.  supabase/privacy-limits-and-llm.sql
--   7.  supabase/batch2-limits-admin-plans.sql      (is_verified, phone_verified)
--   8.  supabase/listing-state-20261219.sql         (search_products, listing_state)
--   9.  supabase/orders-stage1-20261219.sql
--   10. supabase/payments-stage2-20261219.sql       (checkout_start)
--   11. supabase/admin-disputes-20261219.sql
--   12. supabase/rental-availability-20261220.sql   (listing_rented_out)
--   13. supabase/chat-message-tools.sql
--   14. supabase/deal-multi.sql
--   15. supabase/deal-swap.sql
--   16. supabase/security-fixes-20261220.sql        <- this file
--
-- What it changes, and nothing else:
--
--   1. The chat bucket becomes private. A chat picture or voice note is only
--      readable by the two people in that conversation, and only through a
--      signed link. (Before: anyone with the site's public key could list the
--      bucket and download every file in it.)
--   2. Uploads go into your own folder, in all three buckets, and only for the
--      file types those buckets are for. (Before: any signed-in account could
--      write any file, of any type, into any folder — including a web page on
--      the project's own domain.)
--   3. public.seller_contact() is dropped. It handed any signed-in account the
--      email and phone of any seller, and nothing in the site called it.
--   4. A profile row can no longer be INSERTed with is_admin / is_verified /
--      can_view_dashboard set: the guards that existed only ran on UPDATE.
--   5. search_products() skips listings whose owner is blocked, like the rest
--      of the site already did.
--   6. A seller can no longer write their own products.rate; only the review
--      trigger sets it.
--   7. The "a favourite got a discount" notification fires at most once a day
--      per person per listing.
--   8. A review is signed with the reviewer's own name, not a typed one.
--   9. An order can no longer be opened on a listing that is rented out, and a
--      listing cannot be held hostage by unpaid carts: a stale attempt is
--      released, and one account may hold at most three open attempts.
--
-- Every step checks before it changes anything, so running the file twice is
-- safe. Nothing here touches the money states, the Paymob callback or the
-- delete-account function.

begin;

-- =========================================================================
-- 1. the chat bucket: private, and readable only by the two people in it
-- =========================================================================
-- The files stay where they are; only who may read them changes. The app now
-- asks for a signed link (valid one hour) instead of using the public URL, so
-- this and the new front end go together.

update storage.buckets set public = false where id = 'chat';

-- The old rules: "anyone reads files" (security.sql) let every role select any
-- row in the three buckets, and "chat media read" (chat.sql) did the same for
-- chat. Both are replaced here: the two picture buckets stay publicly
-- readable (they are product photos and avatars, shown by URL), the chat
-- bucket is readable only by a participant of the conversation the file
-- belongs to.

drop policy if exists "anyone reads files" on storage.objects;
create policy "anyone reads files" on storage.objects
  for select
  using (bucket_id in ('avatars', 'products'));

drop policy if exists "chat media read" on storage.objects;
create policy "chat media read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'chat'
    and exists (
      select 1
        from public.messages m
        join public.conversations c on c.id = m.conversation_id
       where m.media_url like '%' || storage.objects.name
         and (
           c.buyer_id = public.current_profile_id()
           or c.seller_id = public.current_profile_id()
           or public.is_admin()
         )
    )
  );

-- =========================================================================
-- 2. uploads: your own folder only, and only the types the bucket is for
-- =========================================================================
-- security.sql added "signed in uploads files", which allowed any signed-in
-- person to insert into any path of the three buckets. Permissive policies are
-- OR-ed, so it overrode the folder-checked rules in
-- migration-auth-and-writes.sql. It goes away; the folder-checked rules stay.

drop policy if exists "signed in uploads files" on storage.objects;

-- The chat rule (chat.sql) only checked the bucket. Same rule as the other
-- two now: the first folder of the path has to be your own auth user id.
drop policy if exists "chat media write" on storage.objects;
create policy "chat media write" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'chat'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- File types. SVG and HTML are deliberately absent: both render as a page on
-- the project's own domain, which is how a public bucket turns into a phishing
-- host. application/octet-stream is allowed because the upload sends it when
-- the browser reports no type, and a file served as octet-stream downloads
-- instead of running.
update storage.buckets
   set allowed_mime_types = array[
     'image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif',
     'image/heic', 'image/avif', 'application/octet-stream'
   ]
 where id in ('avatars', 'products');

update storage.buckets
   set allowed_mime_types = array[
     'image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif',
     'image/heic', 'image/avif',
     'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav',
     'video/mp4', 'video/webm', 'application/octet-stream'
   ]
 where id = 'chat';

-- =========================================================================
-- 3. the seller's contact details are not a public endpoint
-- =========================================================================
-- privacy-limits-and-llm.sql added this so a "contact the seller" button would
-- have one sanctioned route. Nothing ever called it, and it answered any
-- signed-in account with the email and phone of any seller, for any product id
-- in a loop. It comes back when a button actually needs it, scoped to a
-- conversation the person is already part of.

drop function if exists public.seller_contact(bigint);

-- =========================================================================
-- 4. a profile row cannot be born an admin
-- =========================================================================
-- guard_is_admin / guard_is_blocked / guard_is_verified / guard_dashboard are
-- BEFORE UPDATE triggers. An INSERT was unguarded: any account whose profile
-- row was missing could POST its own row with is_admin = true. The flags are
-- forced to false for anything the browser does; the SQL editor and the
-- service role are untouched (auth.role() is only 'anon' / 'authenticated'
-- for the browser).

create or replace function public.guard_profile_flags_on_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() in ('anon', 'authenticated') then
    new.is_admin := false;
    new.is_blocked := false;
    new.can_view_dashboard := false;
    new.is_verified := false;
    new.phone_verified := false;
  end if;
  return new;
end $$;

drop trigger if exists profiles_guard_flags_insert on public.profiles;
create trigger profiles_guard_flags_insert
  before insert on public.profiles
  for each row execute function public.guard_profile_flags_on_insert();

-- =========================================================================
-- 5. search skips a blocked seller, like the rest of the site
-- =========================================================================
-- The restrictive policy "hide blocked sellers" (security.sql) is what keeps a
-- blocked account off the site, but a security definer function is not subject
-- to it. Same signature and same return shape as
-- listing-state-20261219.sql; only the join on profiles is new.

create or replace function public.search_products(
  q text,
  page_size int default 12,
  page int default 1
)
returns json
language sql
stable
security definer
set search_path = public
as $$
  with term as (
    select
      coalesce(nullif(trim(q), ''), '') as raw,
      websearch_to_tsquery('simple', coalesce(nullif(trim(q), ''), '')) as tsq
  ),
  hits as (
    select
      p.*,
      greatest(
        ts_rank_cd(p.search_vector, term.tsq),
        similarity(p.title, term.raw)
      ) as rank
    from public.products p
    left join public.profiles seller_profile on seller_profile.id = p.user_id,
    term
    where term.raw <> ''
      and coalesce(p.listing_state, 'active') not in ('sold', 'swapped')
      and coalesce(seller_profile.is_blocked, false) = false
      and (
        p.search_vector @@ term.tsq
        or p.title ilike '%' || term.raw || '%'
        or p.description ilike '%' || term.raw || '%'
        or similarity(p.title, term.raw) > 0.25
      )
  )
  select json_build_object(
    'items', coalesce((
      select json_agg(row_to_json(t))
      from (
        select h.id, h.title, h.description, h.price, h.city, h.category_id,
               h.user_id, h.image, h.image_key, h.duration, h.enum_durations,
               h.rate, h.available, h.rooms, h.size_m2, h.deal, h.discount,
               h.listing_state, h.rent_until,
               h.created_at
        from hits h
        order by h.rank desc, h.created_at desc, h.id desc
        limit greatest(1, least(coalesce(page_size, 12), 50))
        offset greatest(0, (greatest(1, coalesce(page, 1)) - 1) * greatest(1, least(coalesce(page_size, 12), 50)))
      ) t
    ), '[]'::json),
    'total', (select count(*) from hits)
  );
$$;

-- =========================================================================
-- 6. a seller cannot write their own rating
-- =========================================================================
-- "owner updates product" (security.sql) lets an owner update every column of
-- their row, products.rate included, so a listing could carry 5.0 with no
-- reviews behind it. The only writer of rate is the review trigger, and it
-- says so with a session flag so this guard can tell the two apart.

create or replace function public.refresh_product_rate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target bigint;
begin
  target := coalesce(new.product_id, old.product_id);
  perform set_config('chatbroker.rating_update', 'on', true);
  update public.products
     set rate = coalesce(
       (select round(avg(rate)::numeric, 1) from public.reviews where product_id = target),
       0
     )
   where id = target;
  perform set_config('chatbroker.rating_update', 'off', true);
  return null;
end $$;

create or replace function public.guard_product_rating()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(current_setting('chatbroker.rating_update', true), 'off') <> 'on'
     and auth.role() in ('anon', 'authenticated')
     and not public.is_admin() then
    new.rate := old.rate;
  end if;
  return new;
end $$;

drop trigger if exists products_guard_rating on public.products;
create trigger products_guard_rating
  before update on public.products
  for each row execute function public.guard_product_rating();

-- =========================================================================
-- 7. the discount notification, once a day per person per listing
-- =========================================================================
-- Every change of products.discount notifies every person who favourited the
-- listing, and an owner can change it as often as they like. Same function,
-- with a check that the same person has not already been told about this
-- listing in the last day.

create or replace function public.notify_discount()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.discount is null or new.discount <= 0 then
    return new;
  end if;
  if coalesce(old.discount, 0) = new.discount then
    return new;
  end if;

  insert into public.notifications (user_id, kind, title, body, link, actor_id)
  select
    f.user_id,
    'discount',
    'خصم ' || new.discount || '% على منتج في مفضلتك',
    new.title,
    '/product/' || new.id,
    null
  from public.favorites f
  where f.product_id = new.id
    and f.user_id <> new.user_id
    and not exists (
      select 1
        from public.notifications n
       where n.user_id = f.user_id
         and n.kind = 'discount'
         and n.link = '/product/' || new.id
         and n.created_at > now() - interval '24 hours'
    );

  return new;
end $$;

-- =========================================================================
-- 8. a review carries the reviewer's own name
-- =========================================================================
-- reviews.author_name is free text sent by the browser, so a review could be
-- signed with somebody else's name while the row still belongs to the writer.
-- The row keeps its author_id; this makes the visible name match it.

create or replace function public.pin_review_author()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  real_name text;
begin
  if auth.uid() is not null and new.author_id is not null then
    select name into real_name from public.profiles where id = new.author_id;
    if real_name is not null then
      new.author_name := real_name;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists reviews_pin_author on public.reviews;
create trigger reviews_pin_author
  before insert on public.reviews
  for each row execute function public.pin_review_author();

-- schema.sql made (product_id, author_name) unique, from when a review had no
-- author_id at all. Now that the name comes from the profile, two people with
-- the same display name would collide on the same listing; the row's identity
-- is author_id (reviews_one_per_person), so the name does not need to be
-- unique.
alter table public.reviews
  drop constraint if exists reviews_product_id_author_name_key;

-- =========================================================================
-- 9. no order on a rented listing, and no listing held by an unpaid cart
-- =========================================================================
-- The money states, the callback and the amount checks are untouched; these
-- two functions only refuse a deal that should not start, and release one that
-- was abandoned.

-- 9a. create_order: the listing has to be free to deal on.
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
  if public.listing_rented_out(listing.listing_state, listing.rent_until) then
    raise exception 'الإعلان ده متأجر دلوقتي، مش متاح للتعامل' using errcode = 'P0001';
  end if;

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

  perform public.transition_order(new_id, 'agreed', me, 'المشتري قال إن الصفقة تمت');

  return public.order_json(new_id);
exception
  when unique_violation then
    raise exception 'فيه صفقة مفتوحة على الإعلان ده بالفعل' using errcode = 'P0001';
end $$;

-- 9b. checkout_start: same price reads and the same rows as
-- payments-stage2-20261219.sql, plus three refusals/releases that stop one
-- account from parking every listing on the site:
--   * a listing that is rented out is refused, like the payment function does
--   * an attempt somebody else left open for more than 30 minutes is released
--   * one account may hold at most three open attempts
create or replace function public.checkout_start(p_product_ids bigint[])
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me          bigint;
  pid         bigint;
  listing     public.products;
  wanted      text;
  new_checkout bigint;
  total       numeric(12,2) := 0;
  order_ids   bigint[] := '{}';
  new_order   bigint;
  ref         text;
  stale       public.orders;
  busy        public.orders;
  buyer       public.profiles;
  open_mine   integer;
begin
  me := public.current_profile_id();
  if me is null then
    raise exception 'لازم تسجل الدخول الأول' using errcode = '42501';
  end if;

  if p_product_ids is null or array_length(p_product_ids, 1) is null then
    raise exception 'العربة فاضية' using errcode = '22023';
  end if;
  if array_length(p_product_ids, 1) > 20 then
    raise exception 'أقصى عدد إعلانات في الدفعة الواحدة ٢٠' using errcode = '22023';
  end if;
  if (select count(*) from (select distinct unnest(p_product_ids)) d)
     <> array_length(p_product_ids, 1) then
    raise exception 'نفس الإعلان متكرر في العربة' using errcode = '22023';
  end if;

  -- Three open attempts is more than a cart ever needs, and it is what stops
  -- one account from holding the whole site.
  select count(*) into open_mine
    from public.orders
   where buyer_id = me
     and status = 'created'
     and product_id <> all (p_product_ids);
  if open_mine >= 3 then
    raise exception 'عندك ٣ محاولات دفع مفتوحة بالفعل. استنى شوية أو كمّل واحدة منهم.'
      using errcode = 'P0001';
  end if;

  select * into buyer from public.profiles where id = me;

  foreach pid in array p_product_ids loop
    select * into listing from public.products where id = pid;
    if not found then
      raise exception 'الإعلان رقم % مش موجود (يمكن صاحبه شاله من الموقع)', pid
        using errcode = 'P0002';
    end if;
    if listing.user_id is null then
      raise exception 'الإعلان «%» ملوش صاحب', listing.title using errcode = 'P0001';
    end if;
    if listing.user_id = me then
      raise exception 'الإعلان «%» ده إعلانك انت، مش صفقة مع نفسك', listing.title
        using errcode = '42501';
    end if;
    if coalesce(listing.listing_state, 'active') in ('sold', 'swapped') then
      raise exception 'الإعلان «%» خلص', listing.title using errcode = 'P0001';
    end if;
    if public.listing_rented_out(listing.listing_state, listing.rent_until) then
      raise exception 'الإعلان «%» متأجر دلوقتي، مش متاح للدفع', listing.title
        using errcode = 'P0001';
    end if;

    wanted := lower(coalesce(
      nullif(trim(split_part(coalesce(listing.deal, ''), ',', 1)), ''),
      'buy'
    ));
    if wanted = 'swap' then
      raise exception 'الإعلان «%» للاستبدال، مفيش فلوس تتدفع عليه. اتعامل معاه من صفحته.',
        listing.title using errcode = '23514';
    end if;
    if coalesce(listing.price, 0) <= 0 then
      raise exception 'الإعلان «%» ملوش سعر، مينفعش يتدفع في العربة', listing.title
        using errcode = 'P0001';
    end if;

    -- An unpaid order of mine on this listing is replaced by this attempt.
    for stale in
      select * from public.orders
       where product_id = pid
         and buyer_id = me
         and status = 'created'
       for update
    loop
      perform public.transition_order(stale.id, 'cancelled', me, 'محاولة دفع جديدة');
    end loop;

    -- Somebody else's attempt that nobody finished in half an hour is
    -- released here, so a listing never stays held by an abandoned cart. The
    -- money states are untouched: only a 'created' row can be released, and a
    -- payment in progress is well inside the 30 minutes.
    for stale in
      select * from public.orders
       where product_id = pid
         and buyer_id <> me
         and status = 'created'
         and created_at < now() - interval '30 minutes'
       for update
    loop
      update public.orders
         set status = 'cancelled',
             updated_at = now(),
             closed_at = now()
       where id = stale.id and status = 'created';

      insert into public.order_events (order_id, from_status, to_status, actor_id, reason)
      values (stale.id, 'created', 'cancelled', null, 'محاولة دفع منتهية — اتلغت تلقائيًا');

      if stale.checkout_id is not null then
        update public.checkouts
           set status = 'failed',
               failure_reason = coalesce(failure_reason, 'محاولة دفع منتهية'),
               updated_at = now()
         where id = stale.checkout_id and status = 'pending';
      end if;
    end loop;

    select * into busy from public.orders
     where product_id = pid
       and status in ('created', 'agreed', 'paid', 'disputed')
     limit 1;
    if found then
      if busy.status = 'created' then
        raise exception 'الإعلان «%» فيه حد بيدفع عليه دلوقتي. جرّب تاني بعد شوية.',
          listing.title using errcode = 'P0001';
      else
        raise exception 'الإعلان «%» فيه صفقة مفتوحة بالفعل.', listing.title
          using errcode = 'P0001';
      end if;
    end if;

    insert into public.orders (product_id, buyer_id, seller_id, deal, amount, currency, status)
    values (listing.id, me, listing.user_id, wanted, listing.price, 'EGP', 'created')
    returning id into new_order;

    order_ids := order_ids || new_order;
    total := total + listing.price;
  end loop;

  ref := 'cb-' || to_char(now(), 'YYYYMMDD') || '-'
         || substr(md5(random()::text || clock_timestamp()::text), 1, 12);

  insert into public.checkouts (buyer_id, merchant_reference, amount, currency, status)
  values (me, ref, total, 'EGP', 'pending')
  returning id into new_checkout;

  update public.orders set checkout_id = new_checkout where id = any (order_ids);

  return json_build_object(
    'checkout_id',  new_checkout,
    'reference',    ref,
    'amount',       total,
    'currency',     'EGP',
    'buyer', json_build_object(
      'name',  buyer.name,
      'email', buyer.email,
      'phone', buyer.phone_number
    ),
    'orders', coalesce((
      select json_agg(public.order_json(o.id) order by o.id)
        from public.orders o
       where o.id = any (order_ids)
    ), '[]'::json)
  );
end $$;

-- create or replace keeps the existing grants; these two lines only matter if
-- this file is ever run against a database where the functions were dropped.
revoke all on function public.create_order(bigint, text) from public, anon;
revoke all on function public.checkout_start(bigint[]) from public, anon;
grant execute on function public.create_order(bigint, text) to authenticated;
grant execute on function public.checkout_start(bigint[]) to authenticated;

commit;
