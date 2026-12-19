-- Chat Broker / LEPGO — stage 1 of payments: orders, and the deal-closed flow.
--
-- No money moves in this file. It creates the tables the payment stage will
-- need, and the one thing he can use today: two people confirming that a deal
-- on a listing really happened, which then marks the listing sold / swapped /
-- rented and unlocks the buyer's review.
--
-- The rule the whole design follows: the money must never pass through his
-- personal account. A licensed payment provider holds and releases it, and the
-- app only ever asks it to. So there is no wallet, no balance and no transfer
-- in here — only orders, a trail, and empty bookkeeping tables waiting for a
-- provider.
--
-- Run it in Supabase → SQL Editor → New query → paste → Run.
-- Safe to run twice: every table, index, policy and function checks first.
-- No row is deleted, no column is dropped, no existing value is overwritten.
-- Needs, already in the database: products (with listing_state and rent_until,
-- supabase/listing-state-20261219.sql), profiles, reviews, and the admin check
-- public.is_admin() from supabase/security.sql.

begin;

-- =============================== 1. tables =================================

-- One row per deal attempt on one listing. `amount` is what the deal is worth
-- on paper; nothing charges it in stage 1. `payment_ref` is where the payment
-- stage will hang the provider's intent id, and it stays null until then.
create table if not exists public.orders (
  id                  bigserial primary key,
  product_id          bigint not null references public.products(id) on delete restrict,
  buyer_id            bigint not null references public.profiles(id) on delete restrict,
  seller_id           bigint not null references public.profiles(id) on delete restrict,
  deal                text not null default 'buy',
  amount              numeric(12,2) not null default 0,
  currency            text not null default 'EGP',
  status              text not null default 'created',
  payment_ref         text,
  buyer_confirmed_at  timestamptz,
  seller_confirmed_at timestamptz,
  closed_at           timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint orders_deal_check check (deal in ('buy', 'rent', 'swap')),
  -- The four money states are defined here and unreachable in stage 1: the
  -- transition function below has no move into them until a provider exists.
  constraint orders_status_check check (
    status in (
      'created', 'agreed', 'completed', 'cancelled', 'disputed',
      'paid', 'held', 'released', 'refunded'
    )
  ),
  constraint orders_amount_check check (amount >= 0),
  constraint orders_currency_check check (currency = 'EGP'),
  constraint orders_two_people_check check (buyer_id <> seller_id)
);

create index if not exists orders_buyer_idx  on public.orders (buyer_id, created_at desc);
create index if not exists orders_seller_idx on public.orders (seller_id, created_at desc);
create index if not exists orders_product_idx on public.orders (product_id, created_at desc);

-- One live deal per listing. A listing is one unique item: while a deal is
-- open (or in dispute) nobody else can start a second one on it. Cancelled
-- and completed orders are history and do not block anything.
create unique index if not exists orders_one_live_deal
  on public.orders (product_id)
  where status in ('created', 'agreed', 'disputed');

-- The trail. Append-only: written by transition_order() alone, never edited
-- and never deleted, so "who moved this and when" always has an answer.
create table if not exists public.order_events (
  id          bigserial primary key,
  order_id    bigint not null references public.orders(id) on delete cascade,
  from_status text,
  to_status   text not null,
  actor_id    bigint references public.profiles(id) on delete set null,
  reason      text,
  created_at  timestamptz not null default now()
);

create index if not exists order_events_order_idx
  on public.order_events (order_id, created_at);

create or replace function public.order_events_append_only()
returns trigger
language plpgsql
as $$
begin
  raise exception 'order_events is append-only: a move is a new row, never an edit';
end $$;

drop trigger if exists order_events_no_change on public.order_events;
create trigger order_events_no_change
  before update or delete on public.order_events
  for each row execute function public.order_events_append_only();

-- What the provider tells us about one order's money. Empty in stage 1.
create table if not exists public.payments (
  id                 bigserial primary key,
  order_id           bigint not null references public.orders(id) on delete cascade,
  provider           text not null default 'none',
  provider_intent_id text,
  provider_event_id  text,
  amount             numeric(12,2) not null,
  currency           text not null default 'EGP',
  status             text not null default 'pending',
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint payments_status_check check (
    status in ('pending', 'held', 'released', 'refunded', 'failed')
  ),
  constraint payments_amount_check check (amount > 0),
  -- The webhook may be delivered twice; the provider's event id is what makes
  -- a second delivery a no-op instead of a second payment.
  constraint payments_event_unique unique (provider, provider_event_id)
);

create index if not exists payments_order_idx on public.payments (order_id);

-- What the seller is owed, and whether it has left the provider.
create table if not exists public.payouts (
  id          bigserial primary key,
  order_id    bigint not null references public.orders(id) on delete restrict,
  seller_id   bigint not null references public.profiles(id) on delete restrict,
  amount      numeric(12,2) not null,
  currency    text not null default 'EGP',
  status      text not null default 'pending',
  provider_ref text,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz,
  constraint payouts_status_check check (status in ('pending', 'sent', 'failed')),
  constraint payouts_amount_check check (amount > 0)
);

create index if not exists payouts_order_idx on public.payouts (order_id);

-- Double-entry bookkeeping. Every movement is a group of rows that debits one
-- account and credits another for the same amount; the constraint trigger at
-- the bottom refuses to commit a group that does not balance.
create table if not exists public.ledger_entries (
  id         bigserial primary key,
  group_id   uuid not null default gen_random_uuid(),
  order_id   bigint references public.orders(id) on delete restrict,
  payment_id bigint references public.payments(id) on delete restrict,
  payout_id  bigint references public.payouts(id) on delete restrict,
  account    text not null,
  direction  text not null,
  amount     numeric(12,2) not null,
  currency   text not null default 'EGP',
  created_at timestamptz not null default now(),
  constraint ledger_account_check check (
    account in ('buyer', 'seller', 'platform_fee', 'psp_clearing', 'escrow')
  ),
  constraint ledger_direction_check check (direction in ('debit', 'credit')),
  constraint ledger_amount_check check (amount > 0)
);

create index if not exists ledger_group_idx on public.ledger_entries (group_id);
create index if not exists ledger_order_idx on public.ledger_entries (order_id);

-- A deal that went wrong. One open dispute per order.
create table if not exists public.disputes (
  id          bigserial primary key,
  order_id    bigint not null references public.orders(id) on delete cascade,
  opened_by   bigint not null references public.profiles(id) on delete restrict,
  reason      text not null,
  details     text,
  status      text not null default 'open',
  resolution  text,
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  constraint disputes_status_check check (status in ('open', 'resolved', 'cancelled'))
);

create unique index if not exists disputes_one_open
  on public.disputes (order_id)
  where status = 'open';

-- Where a seller wants to be paid, once there is something to pay. Only the
-- last four digits or an alias belong here, never a full account number.
create table if not exists public.seller_payout_accounts (
  id           bigserial primary key,
  seller_id    bigint not null references public.profiles(id) on delete cascade,
  method       text not null,
  account_name text,
  account_ref  text,
  is_default   boolean not null default false,
  verified_at  timestamptz,
  created_at   timestamptz not null default now(),
  constraint seller_payout_method_check check (method in ('instapay', 'vodafone_cash', 'bank'))
);

create index if not exists seller_payout_accounts_seller_idx
  on public.seller_payout_accounts (seller_id);

-- ---------------------- the ledger must balance ----------------------------
-- Deferred, so the rows of one group can be inserted one by one inside a
-- transaction and the check only runs at commit. An unbalanced group never
-- lands: the transaction rolls back.
create or replace function public.ledger_group_balanced()
returns trigger
language plpgsql
as $$
declare
  debits  numeric;
  credits numeric;
begin
  select coalesce(sum(amount) filter (where direction = 'debit'), 0),
         coalesce(sum(amount) filter (where direction = 'credit'), 0)
    into debits, credits
    from public.ledger_entries
   where group_id = new.group_id;

  if debits <> credits then
    raise exception 'ledger group % does not balance: debit % <> credit %',
      new.group_id, debits, credits;
  end if;
  return null;
end $$;

drop trigger if exists ledger_entries_balanced on public.ledger_entries;
create constraint trigger ledger_entries_balanced
  after insert on public.ledger_entries
  deferrable initially deferred
  for each row execute function public.ledger_group_balanced();

-- ================================= 2. RLS ==================================
-- Read: the two people in the deal, and an admin. Write: nobody from the
-- browser — no insert, update or delete policy exists on any of these tables,
-- and the grants are taken away too, so the only way in is a function below.

alter table public.orders                 enable row level security;
alter table public.order_events           enable row level security;
alter table public.payments               enable row level security;
alter table public.payouts                enable row level security;
alter table public.ledger_entries         enable row level security;
alter table public.disputes               enable row level security;
alter table public.seller_payout_accounts enable row level security;

-- The admin check is public.is_admin() in this repo (supabase/security.sql).
-- If it is ever renamed, rename it here too — everything below leans on it.
drop policy if exists "read my orders" on public.orders;
create policy "read my orders" on public.orders
  for select using (
    buyer_id = public.current_profile_id()
    or seller_id = public.current_profile_id()
    or public.is_admin()
  );

drop policy if exists "read my order events" on public.order_events;
create policy "read my order events" on public.order_events
  for select using (
    exists (
      select 1
        from public.orders o
       where o.id = order_events.order_id
         and (
           o.buyer_id = public.current_profile_id()
           or o.seller_id = public.current_profile_id()
           or public.is_admin()
         )
    )
  );

drop policy if exists "admins read payments" on public.payments;
create policy "admins read payments" on public.payments
  for select using (public.is_admin());

drop policy if exists "read my payouts" on public.payouts;
create policy "read my payouts" on public.payouts
  for select using (seller_id = public.current_profile_id() or public.is_admin());

drop policy if exists "admins read the ledger" on public.ledger_entries;
create policy "admins read the ledger" on public.ledger_entries
  for select using (public.is_admin());

drop policy if exists "read disputes on my orders" on public.disputes;
create policy "read disputes on my orders" on public.disputes
  for select using (
    exists (
      select 1
        from public.orders o
       where o.id = disputes.order_id
         and (
           o.buyer_id = public.current_profile_id()
           or o.seller_id = public.current_profile_id()
           or public.is_admin()
         )
    )
  );

drop policy if exists "read my payout accounts" on public.seller_payout_accounts;
create policy "read my payout accounts" on public.seller_payout_accounts
  for select using (seller_id = public.current_profile_id() or public.is_admin());

-- No writes from a browser, at the grant level as well as the policy level.
revoke insert, update, delete, truncate
  on public.orders, public.order_events, public.payments, public.payouts,
     public.ledger_entries, public.disputes, public.seller_payout_accounts
  from anon, authenticated;

grant select
  on public.orders, public.order_events, public.payments, public.payouts,
     public.ledger_entries, public.disputes, public.seller_payout_accounts
  to authenticated;

-- ============================== 3. the shapes ==============================

-- One order as the app reads it: the row, the listing it is about, and the
-- two names. Internal only — never granted to a browser, so nobody can read
-- somebody else's order by guessing an id.
create or replace function public.order_json(p_order_id bigint)
returns json
language sql
stable
security definer
set search_path = public
as $$
  select json_build_object(
    'id',                   o.id,
    'product_id',           o.product_id,
    'buyer_id',             o.buyer_id,
    'seller_id',            o.seller_id,
    'deal',                 o.deal,
    'amount',               o.amount,
    'currency',             o.currency,
    'status',               o.status,
    'created_at',           o.created_at,
    'updated_at',           o.updated_at,
    'closed_at',            o.closed_at,
    'buyer_confirmed_at',   o.buyer_confirmed_at,
    'seller_confirmed_at',  o.seller_confirmed_at,
    'product_title',        p.title,
    'product_image',        coalesce(p.image, p.image_key),
    'product_state',        p.listing_state,
    'buyer_name',           b.name,
    'seller_name',          s.name
  )
  from public.orders o
  left join public.products p on p.id = o.product_id
  left join public.profiles b on b.id = o.buyer_id
  left join public.profiles s on s.id = o.seller_id
  where o.id = p_order_id;
$$;

revoke all on function public.order_json(bigint) from public, anon, authenticated;

-- ============================ 4. the deal flow =============================

-- A buyer saying "we did the deal on this listing". The order is created and
-- moved to agreed in one go: the buyer's confirmation is stamped, and the
-- seller is the one who has to confirm for it to count.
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

-- The only way an order's status moves. Legal moves are listed here and
-- nowhere else, so a typo in a page cannot invent a state:
--
--   created  → agreed | cancelled
--   agreed   → completed | cancelled | disputed
--   disputed → completed | cancelled            (admin only)
--   completed, cancelled → nothing
--   paid, held, released, refunded → nothing yet: no move into them exists
--   until the payment stage adds the provider's webhook.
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

  select * into o from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'الأوردر مش موجود' using errcode = 'P0002';
  end if;

  -- The actor is the signed-in person. p_actor exists for a server-side caller
  -- (the service role, later the webhook); a browser cannot use it to act as
  -- somebody else.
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
       (from_status = 'created'  and target in ('agreed', 'cancelled'))
    or (from_status = 'agreed'   and target in ('completed', 'cancelled', 'disputed'))
    or (from_status = 'disputed' and target in ('completed', 'cancelled') and admin)
  ) then
    raise exception 'مش مسموح تنقل الأوردر من % لـ %', from_status, target
      using errcode = '23514';
  end if;

  -- Confirming stamps only your own side. Completion needs both sides, so one
  -- person can never close a deal alone.
  if target in ('agreed', 'completed') then
    update public.orders
       set buyer_confirmed_at = case
             when me = buyer_id then coalesce(buyer_confirmed_at, now())
             else buyer_confirmed_at end,
           seller_confirmed_at = case
             when me = seller_id then coalesce(seller_confirmed_at, now())
             else seller_confirmed_at end
     where id = o.id;
    select * into o from public.orders where id = o.id;

    -- Both sides, always — except when an admin is closing a disputed order:
    -- a dispute exists precisely because one side never confirmed, and the
    -- admin's decision is what ends it.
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

  -- A finished deal takes the listing off the market with the state the
  -- listing work already understands (supabase/listing-state-20261219.sql),
  -- and a rental comes back by itself when its days run out.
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

  -- A dispute never outlives the order it is about.
  if target in ('completed', 'cancelled') then
    update public.disputes
       set status = 'resolved',
           resolved_at = now(),
           resolution = coalesce(resolution, 'الأوردر اتقفل: ' || target)
     where order_id = o.id and status = 'open';
  end if;

  return public.order_json(o.id);
end $$;

-- One side saying the deal did not happen as agreed. The reason is required:
-- a dispute with no sentence behind it cannot be looked at later.
create or replace function public.open_dispute(
  p_order_id bigint,
  p_reason text,
  p_details text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  o      public.orders;
  me     bigint;
  reason text;
begin
  me := public.current_profile_id();
  if me is null then
    raise exception 'لازم تسجل الدخول الأول' using errcode = '42501';
  end if;

  select * into o from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'الأوردر مش موجود' using errcode = 'P0002';
  end if;
  if not (me = o.buyer_id or me = o.seller_id) then
    raise exception 'الأوردر ده مش بتاعك' using errcode = '42501';
  end if;
  if o.status <> 'agreed' then
    raise exception 'النزاع بيتفتح على صفقة متفق عليها ولسه ما خلصتش' using errcode = '23514';
  end if;

  reason := nullif(trim(coalesce(p_reason, '')), '');
  if reason is null then
    raise exception 'اكتب سبب النزاع' using errcode = '22023';
  end if;

  insert into public.disputes (order_id, opened_by, reason, details)
  values (o.id, me, reason, nullif(trim(coalesce(p_details, '')), ''));

  perform public.transition_order(o.id, 'disputed', me, reason);

  return public.order_json(o.id);
end $$;

-- What the signed-in person has going: what they are buying, what they are
-- selling.
create or replace function public.my_orders()
returns json
language plpgsql
stable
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

  return json_build_object(
    'buying', coalesce((
      select json_agg(public.order_json(o.id) order by o.created_at desc)
        from public.orders o
       where o.buyer_id = me
    ), '[]'::json),
    'selling', coalesce((
      select json_agg(public.order_json(o.id) order by o.created_at desc)
        from public.orders o
       where o.seller_id = me
    ), '[]'::json)
  );
end $$;

-- Every order, for the admin's list. Refused to everyone else.
create or replace function public.admin_orders(p_limit integer default 200)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'الصفحة دي للإدارة بس' using errcode = '42501';
  end if;

  return coalesce((
    select json_agg(public.order_json(o.id) order by o.created_at desc)
      from (
        select id, created_at
          from public.orders
         order by created_at desc
         limit greatest(1, least(coalesce(p_limit, 200), 500))
      ) o
  ), '[]'::json);
end $$;

-- What the listing page needs to know about the viewer and this listing: the
-- order they already have on it, whether the review form should be open, and
-- whether they reviewed it before.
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

  select exists (
    select 1 from public.orders
     where product_id = p_product_id and buyer_id = me and status = 'completed'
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

-- ============================== 5. the grants ==============================
-- Only these four are callable from the browser, and each one checks who is
-- calling on its own. order_json stays internal.

revoke all on function public.create_order(bigint, text) from public, anon;
revoke all on function public.transition_order(bigint, text, bigint, text) from public, anon;
revoke all on function public.open_dispute(bigint, text, text) from public, anon;
revoke all on function public.my_orders() from public, anon;
revoke all on function public.admin_orders(integer) from public, anon;
revoke all on function public.product_order_state(bigint) from public, anon;

grant execute on function public.create_order(bigint, text) to authenticated;
grant execute on function public.transition_order(bigint, text, bigint, text) to authenticated;
grant execute on function public.open_dispute(bigint, text, text) to authenticated;
grant execute on function public.my_orders() to authenticated;
grant execute on function public.admin_orders(integer) to authenticated;
grant execute on function public.product_order_state(bigint) to authenticated;

commit;

-- What you should see afterwards, if you want to check:
--   select status, count(*) from public.orders group by 1;        -- empty
--   select proname from pg_proc where proname in
--     ('create_order','transition_order','open_dispute','my_orders',
--      'admin_orders','product_order_state');                     -- 6 rows
--   select tablename, rowsecurity from pg_tables
--    where tablename in ('orders','order_events','payments','payouts',
--      'ledger_entries','disputes','seller_payout_accounts');      -- all true
--
-- Nothing in this file moves money. The next stage adds the provider's
-- checkout, its webhook, and the moves into paid / held / released / refunded.
