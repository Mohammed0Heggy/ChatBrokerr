-- Chat Broker / LEPGO — stage 2 of payments: paying for the cart through Paymob.
--
-- Stage 1 (supabase/orders-stage1-20261219.sql) recorded a deal between two
-- people. This file adds the one thing it left out: the money. A cart is paid
-- once, and each listing in it becomes its own order, because an order is one
-- deal with one seller and a cart can hold several sellers.
--
-- The shape:
--
--   checkouts            one payment attempt for a whole cart (the provider's
--                        intention, the amount, pending → paid / failed)
--   orders.checkout_id   which payment attempt an order belongs to
--   payments             one row per order, written only when the callback
--                        confirms the money actually arrived
--
-- The rule stage 1 already set stays: no money passes through his account. The
-- provider holds it, this database only records what the provider says, and the
-- only thing that may write a money status is the payment server (a
-- service-role call), never a browser.
--
-- Run it in Supabase → SQL Editor → New query → paste → Run.
-- Safe to run twice: every table, index, policy and function checks first.
-- No row is deleted, no column is dropped, no existing value is overwritten.
-- Needs: supabase/orders-stage1-20261219.sql (orders, order_events, payments,
-- transition_order), supabase/security.sql (is_admin, profiles.auth_id) and
-- supabase/chat.sql (current_profile_id).

begin;

-- ============================== 1. checkouts ===============================

-- One row per "pay for this cart" attempt. `merchant_reference` is the string
-- we hand the provider and it comes back on the callback, so it is how a
-- payment finds its way home; `provider_transaction_id` is the provider's own
-- transaction id, kept unique so a callback delivered twice cannot pay twice.
create table if not exists public.checkouts (
  id                     bigserial primary key,
  buyer_id               bigint not null references public.profiles(id) on delete restrict,
  provider               text not null default 'paymob',
  merchant_reference     text not null unique,
  provider_intention_id  text,
  provider_order_id      text,
  provider_transaction_id text,
  amount                 numeric(12,2) not null,
  currency               text not null default 'EGP',
  status                 text not null default 'pending',
  failure_reason         text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  paid_at                timestamptz,
  constraint checkouts_status_check check (
    status in ('pending', 'paid', 'failed', 'cancelled')
  ),
  constraint checkouts_amount_check check (amount > 0),
  constraint checkouts_currency_check check (currency = 'EGP')
);

-- The provider's transaction may only ever land on one checkout.
create unique index if not exists checkouts_transaction_once
  on public.checkouts (provider, provider_transaction_id)
  where provider_transaction_id is not null;

create index if not exists checkouts_buyer_idx
  on public.checkouts (buyer_id, created_at desc);

-- Which orders one payment covers. An order belongs to at most one attempt.
alter table public.orders
  add column if not exists checkout_id bigint references public.checkouts(id) on delete set null;

create index if not exists orders_checkout_idx on public.orders (checkout_id);

-- A paid order still owns its listing: until the deal is completed or
-- cancelled nobody else may open a second deal on the same item. Stage 1's
-- index covered created / agreed / disputed; paying moved an order into a
-- state the index did not know, which would have let a second buyer start on a
-- listing that was already paid for.
drop index if exists public.orders_one_live_deal;
create unique index if not exists orders_one_live_deal
  on public.orders (product_id)
  where status in ('created', 'agreed', 'paid', 'disputed');

-- ================================ 2. RLS ==================================

alter table public.checkouts enable row level security;

drop policy if exists "read my checkouts" on public.checkouts;
create policy "read my checkouts" on public.checkouts
  for select using (
    buyer_id = public.current_profile_id() or public.is_admin()
  );

-- No writes from a browser, at the grant level as well as the policy level:
-- a checkout is opened and closed by the functions below only.
revoke insert, update, delete, truncate on public.checkouts from anon, authenticated;
grant select on public.checkouts to authenticated;

-- ============================ 3. the helpers ==============================

-- Is the caller the payment server? The callback runs with the service key and
-- nothing else may write a money status.
create or replace function public.is_service_role()
returns boolean
language sql
stable
as $$
  select coalesce(
    current_setting('request.jwt.claims', true)::jsonb ->> 'role',
    ''
  ) = 'service_role';
$$;

-- ======================= 4. transition_order, extended ====================
-- Same function as stage 1, with the two money moves the payment adds:
--
--   created → paid       (the callback, after the provider confirmed the money)
--   paid    → completed | cancelled | disputed
--
-- and a guard so that only the payment server can write a money state. A
-- browser asking for 'paid' is refused, whatever order id it sends.

create or replace function public.transition_order(
  p_order_id bigint,
  p_new_status text,
  p_actor bigint default null,
  p_reason text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  o           public.orders;
  me          bigint;
  admin       boolean;
  from_status text;
  target      text;
  rental_days integer;
begin
  target := lower(trim(coalesce(p_new_status, '')));
  if target not in ('created', 'agreed', 'completed', 'cancelled', 'disputed',
                    'paid', 'held', 'released', 'refunded') then
    raise exception 'حالة غير معروفة: %', p_new_status using errcode = '22023';
  end if;

  -- Money states belong to the payment server. Nobody from a browser, not
  -- even the buyer, can mark an order paid.
  if target in ('paid', 'held', 'released', 'refunded')
     and not public.is_service_role() then
    raise exception 'حالة الدفع دي بتتكتب من سيرفر الدفع بس' using errcode = '42501';
  end if;

  select * into o from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'الأوردر مش موجود' using errcode = 'P0002';
  end if;

  me := public.current_profile_id();
  admin := public.is_admin();
  if me is null and p_actor is not null then
    me := p_actor;
  elsif p_actor is not null and me is not null and p_actor <> me then
    raise exception 'مش مسموح تعمل الحركة باسم حد تاني' using errcode = '42501';
  end if;
  if me is null then
    raise exception 'لازم تسجل الدخول الأول' using errcode = '42501';
  end if;
  if not (me = o.buyer_id or me = o.seller_id or admin) then
    raise exception 'الأوردر ده مش بتاعك' using errcode = '42501';
  end if;

  from_status := o.status;
  if not (
       (from_status = 'created'  and target in ('agreed', 'cancelled', 'paid'))
    or (from_status = 'agreed'   and target in ('completed', 'cancelled', 'disputed'))
    or (from_status = 'paid'     and target in ('completed', 'cancelled', 'disputed'))
    or (from_status = 'disputed' and target in ('completed', 'cancelled') and admin)
  ) then
    raise exception 'مش مسموح تنقل الأوردر من % لـ %', from_status, target
      using errcode = '23514';
  end if;

  -- Confirming stamps only your own side. Paying stamps the buyer's side: the
  -- money is their confirmation, so the seller's one click is what completes
  -- the deal, exactly as it was in stage 1.
  if target in ('agreed', 'completed', 'paid') then
    update public.orders
       set buyer_confirmed_at = case
             when me = buyer_id then coalesce(buyer_confirmed_at, now())
             else buyer_confirmed_at end,
           seller_confirmed_at = case
             when me = seller_id then coalesce(seller_confirmed_at, now())
             else seller_confirmed_at end
     where id = o.id;
    select * into o from public.orders where id = o.id;

    if target = 'completed'
       and from_status <> 'disputed'
       and (o.buyer_confirmed_at is null or o.seller_confirmed_at is null) then
      raise exception 'لسه مستني تأكيد الطرف التاني' using errcode = 'P0001';
    end if;
  end if;

  update public.orders
     set status = target,
         updated_at = now(),
         closed_at = case
           when target in ('completed', 'cancelled') then now()
           else closed_at end
   where id = o.id;

  insert into public.order_events (order_id, from_status, to_status, actor_id, reason)
  values (o.id, from_status, target, me, nullif(trim(coalesce(p_reason, '')), ''));

  if target = 'completed' then
    select greatest(1, least(365, coalesce(nullif(p.duration, 0), 7)))
      into rental_days
      from public.products p
     where p.id = o.product_id;

    update public.products p
       set listing_state = case o.deal
             when 'buy'  then 'sold'
             when 'swap' then 'swapped'
             else 'rented' end,
           rent_until = case
             when o.deal = 'rent' then current_date + coalesce(rental_days, 7)
             else null end
     where p.id = o.product_id;
  end if;

  if target in ('completed', 'cancelled') then
    update public.disputes
       set status = 'resolved',
           resolved_at = now(),
           resolution = coalesce(resolution, 'الأوردر اتقفل: ' || target)
     where order_id = o.id and status = 'open';
  end if;

  return public.order_json(o.id);
end $$;

-- ========================= 5. opening a checkout ==========================
-- Called by the payment function with the buyer's own token. It reads every
-- price from the database (never from the browser), creates one order per
-- listing in the cart, and returns what the provider has to be asked for.
--
-- An unpaid attempt of the same buyer is replaced by this one. Somebody
-- else's unpaid attempt is expired first by public.expire_unpaid_orders()
-- (the payment server calls it, because a buyer may not move another buyer's
-- order), so a listing never stays held by an abandoned cart.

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

  select * into buyer from public.profiles where id = me;

  foreach pid in array p_product_ids loop
    select * into listing from public.products where id = pid;
    if not found then
      -- The row is gone, so there is no title left to name here; the cart
      -- does know it, and the page names it by that. The id stays in the
      -- message so the logs can be matched to it.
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

-- ==================== 6. what the provider tells us =======================

-- The intention id, once the provider accepted the request. Payment server
-- only.
create or replace function public.checkout_attach(
  p_checkout_id bigint,
  p_intention_id text,
  p_provider_order_id text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_service_role() then
    raise exception 'ده بيتكتب من سيرفر الدفع بس' using errcode = '42501';
  end if;

  update public.checkouts
     set provider_intention_id = p_intention_id,
         provider_order_id = coalesce(p_provider_order_id, provider_order_id),
         updated_at = now()
   where id = p_checkout_id and status = 'pending';

  return json_build_object('checkout_id', p_checkout_id, 'attached', found);
end $$;

-- The callback. `p_success` false closes the attempt and releases the orders
-- so the listing is free again. `p_success` true pays every order in the
-- attempt, writes one payments row per order, and stamps the provider's
-- transaction id on both the checkout and the orders.
--
-- Idempotent: a second delivery of the same transaction finds status 'paid'
-- and answers without touching anything.
create or replace function public.checkout_confirm(
  p_reference text,
  p_transaction_id text,
  p_amount_cents bigint,
  p_success boolean,
  p_details jsonb default '{}'::jsonb
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  c        public.checkouts;
  o        public.orders;
  expected bigint;
  paid_orders integer := 0;
begin
  if not public.is_service_role() then
    raise exception 'ده بيتكتب من سيرفر الدفع بس' using errcode = '42501';
  end if;

  select * into c from public.checkouts
   where merchant_reference = p_reference
   for update;
  if not found then
    raise exception 'مفيش دفعة بالرقم ده: %', p_reference using errcode = 'P0002';
  end if;

  -- The money has to be the money we asked for, whatever else the callback
  -- says. Checked before the "already paid" shortcut so a different amount can
  -- never ride along on a paid attempt.
  expected := round(c.amount * 100)::bigint;
  if p_amount_cents is distinct from expected then
    raise exception 'المبلغ اللي رجع من بوابة الدفع مش مطابق: % بدل %',
      p_amount_cents, expected using errcode = '23514';
  end if;

  if c.status = 'paid' then
    if c.provider_transaction_id is not null
       and p_transaction_id is not null
       and c.provider_transaction_id <> p_transaction_id then
      raise exception 'الدفعة دي اتقفلت بمعاملة تانية: %',
        c.provider_transaction_id using errcode = '23505';
    end if;
    return json_build_object(
      'checkout_id', c.id, 'status', 'paid', 'already', true
    );
  end if;

  if not coalesce(p_success, false) then
    update public.checkouts
       set status = 'failed',
           failure_reason = coalesce(
             nullif(p_details ->> 'data_message', ''),
             'الدفع ماحصلش'
           ),
           provider_transaction_id = coalesce(provider_transaction_id, p_transaction_id),
           updated_at = now()
     where id = c.id;

    for o in select * from public.orders where checkout_id = c.id and status = 'created'
    loop
      perform public.transition_order(o.id, 'cancelled', c.buyer_id, 'الدفع ماحصلش');
    end loop;

    return json_build_object('checkout_id', c.id, 'status', 'failed');
  end if;

  update public.checkouts
     set status = 'paid',
         provider_transaction_id = p_transaction_id,
         paid_at = now(),
         updated_at = now()
   where id = c.id;

  for o in select * from public.orders where checkout_id = c.id and status = 'created'
  loop
    perform public.transition_order(o.id, 'paid', c.buyer_id, 'اتدفعت أونلاين');

    update public.orders set payment_ref = p_transaction_id where id = o.id;

    insert into public.payments
      (order_id, provider, provider_intent_id, provider_event_id, amount, currency, status)
    values
      (o.id, 'paymob', c.provider_intention_id, null, o.amount, o.currency, 'held');

    paid_orders := paid_orders + 1;
  end loop;

  -- Money that arrived against an attempt whose orders were all cancelled (a
  -- second tab, an abandoned first attempt) is still money. It is recorded,
  -- and flagged, rather than quietly dropped: the attempt needs a refund.
  if paid_orders = 0 then
    update public.checkouts
       set failure_reason = 'دفعة وصلت من غير أوردرات شغالة — محتاجة استرجاع'
     where id = c.id;
  end if;

  return json_build_object(
    'checkout_id', c.id, 'status', 'paid', 'orders_paid', paid_orders
  );
end $$;

-- The attempt could not even be opened at the provider (bad keys, network).
-- Same effect as a failed payment: the orders are released.
create or replace function public.checkout_fail(
  p_checkout_id bigint,
  p_reason text
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.checkouts;
  o public.orders;
begin
  if not public.is_service_role() then
    raise exception 'ده بيتكتب من سيرفر الدفع بس' using errcode = '42501';
  end if;

  select * into c from public.checkouts where id = p_checkout_id for update;
  if not found then
    raise exception 'الدفعة مش موجودة' using errcode = 'P0002';
  end if;
  if c.status <> 'pending' then
    return json_build_object('checkout_id', c.id, 'status', c.status);
  end if;

  update public.checkouts
     set status = 'failed',
         failure_reason = nullif(trim(coalesce(p_reason, '')), ''),
         updated_at = now()
   where id = c.id;

  for o in select * from public.orders where checkout_id = c.id and status = 'created'
  loop
    perform public.transition_order(o.id, 'cancelled', c.buyer_id, 'الدفع ماحصلش');
  end loop;

  return json_build_object('checkout_id', c.id, 'status', 'failed');
end $$;

-- What the buyer's browser is allowed to see while it waits: the attempt and
-- its orders. The buyer or an admin, nobody else.
create or replace function public.checkout_get(p_checkout_id bigint)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  c public.checkouts;
begin
  select * into c from public.checkouts where id = p_checkout_id;
  if not found then
    raise exception 'الدفعة مش موجودة' using errcode = 'P0002';
  end if;
  if not (c.buyer_id = public.current_profile_id() or public.is_admin()) then
    raise exception 'الدفعة دي مش بتاعتك' using errcode = '42501';
  end if;

  return json_build_object(
    'checkout_id', c.id,
    'status',      c.status,
    'amount',      c.amount,
    'currency',    c.currency,
    'failure_reason', c.failure_reason,
    'created_at',  c.created_at,
    'paid_at',     c.paid_at,
    'orders', coalesce((
      select json_agg(public.order_json(o.id) order by o.id)
        from public.orders o
       where o.checkout_id = c.id
    ), '[]'::json)
  );
end $$;

-- An unpaid order that nobody ever finished keeps its listing off the market
-- (orders_one_live_deal). This releases them after 30 minutes. The payment
-- server calls it before opening a new attempt; it is not reachable from a
-- browser, because a buyer may not move another buyer's order.
create or replace function public.expire_unpaid_orders(p_minutes integer default 30)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  o     public.orders;
  spent integer := 0;
begin
  if not public.is_service_role() then
    raise exception 'ده بيتكتب من سيرفر الدفع بس' using errcode = '42501';
  end if;

  for o in
    select * from public.orders
     where status = 'created'
       and created_at < now() - make_interval(mins => greatest(5, least(1440, coalesce(p_minutes, 30))))
     for update
  loop
    perform public.transition_order(o.id, 'cancelled', o.buyer_id, 'محاولة دفع منتهية');
    -- The page waiting on this attempt must stop waiting too.
    if o.checkout_id is not null then
      update public.checkouts
         set status = 'failed',
             failure_reason = coalesce(failure_reason, 'محاولة دفع منتهية'),
             updated_at = now()
       where id = o.checkout_id and status = 'pending';
    end if;
    spent := spent + 1;
  end loop;

  return json_build_object('expired', spent);
end $$;

-- ============================== 7. the grants =============================
-- The browser may open an attempt and read its own; everything that writes
-- money is for the service role alone (which bypasses these grants, and which
-- each function checks for on its own).

revoke all on function public.is_service_role() from public, anon;
revoke all on function public.checkout_start(bigint[]) from public, anon;
revoke all on function public.checkout_get(bigint) from public, anon;
revoke all on function public.checkout_attach(bigint, text, text) from public, anon, authenticated;
revoke all on function public.checkout_confirm(text, text, bigint, boolean, jsonb) from public, anon, authenticated;
revoke all on function public.checkout_fail(bigint, text) from public, anon, authenticated;
revoke all on function public.expire_unpaid_orders(integer) from public, anon, authenticated;

-- The payment server runs with the service key. Revoking from PUBLIC also
-- takes the function away from service_role, so it has to be given back by
-- name or the callback would be told "permission denied" for its own function.
grant execute on function public.checkout_attach(bigint, text, text) to service_role;
grant execute on function public.checkout_confirm(text, text, bigint, boolean, jsonb) to service_role;
grant execute on function public.checkout_fail(bigint, text) to service_role;
grant execute on function public.expire_unpaid_orders(integer) to service_role;

grant execute on function public.checkout_start(bigint[]) to authenticated;
grant execute on function public.checkout_get(bigint) to authenticated;
grant execute on function public.transition_order(bigint, text, bigint, text) to authenticated;

commit;

-- What you should see afterwards, if you want to check:
--   select column_name from information_schema.columns
--    where table_name = 'checkouts';                                  -- 15 rows
--   select indexname from pg_indexes
--    where tablename = 'checkouts';                                   -- 3 rows
--   select proname from pg_proc where proname in
--     ('checkout_start','checkout_get','checkout_attach',
--      'checkout_confirm','checkout_fail','expire_unpaid_orders',
--      'is_service_role');                                           -- 7 rows
--   select tablename, rowsecurity from pg_tables
--    where tablename = 'checkouts';                                   -- true
--
-- The old index orders_one_live_deal is replaced by one that also knows
-- 'paid'; nothing else in stage 1 changed.
