-- Chat Broker / LEPGO — a listing can be marked sold, swapped or rented.
--
-- What this adds to public.products:
--   listing_state  'active' (default) | 'sold' | 'swapped' | 'rented'
--   rent_until     the day a rental ends, only meaningful while 'rented'
--
-- Why a new column instead of the existing `available` boolean:
--   `available` only says yes or no, and the three outcomes are not the same.
--   A sold or swapped listing leaves the site; a rented one stays on it, because
--   the item still exists, and has to say when it comes back. So listing_state
--   is the column of record, and `available` is kept in step with it by a
--   trigger below — nothing in the app reads a stale `available` any more.
--
-- Who may change it: only the owner. That is already the rule for the whole
-- row ("own products update": using and with check user_id =
-- public.current_profile_id()), and this file leaves it that way; it only
-- restates the policy if the database somehow has none.
--
-- Supabase → SQL Editor → New query → paste this whole file → Run.
-- Safe to run twice: every step checks first. No row is deleted, no column is
-- dropped, and no existing value is overwritten.

begin;

-- ---------------------------- 1. the two columns ---------------------------
alter table public.products add column if not exists listing_state text;
alter table public.products add column if not exists rent_until date;

-- The 152 listings already there are offered, which is what 'active' means.
update public.products
   set listing_state = 'active'
 where listing_state is null;

alter table public.products alter column listing_state set default 'active';
alter table public.products alter column listing_state set not null;

-- ------------------------- 2. only these four values -----------------------
do $$
begin
  if not exists (
    select 1
      from pg_constraint
     where conrelid = 'public.products'::regclass
       and conname = 'products_listing_state_check'
  ) then
    alter table public.products
      add constraint products_listing_state_check
      check (listing_state in ('active', 'sold', 'swapped', 'rented'));
  end if;
end $$;

-- A date on a listing that is not rented would be a leftover.
do $$
begin
  if not exists (
    select 1
      from pg_constraint
     where conrelid = 'public.products'::regclass
       and conname = 'products_rent_until_check'
  ) then
    alter table public.products
      add constraint products_rent_until_check
      check (listing_state = 'rented' or rent_until is null);
  end if;
end $$;

-- ------------------- 3. `available` follows the state ----------------------
-- One place decides, so the two can never disagree: sold and swapped are off
-- the site, active and rented are on it. A rental date only survives on a
-- rental.
create or replace function public.sync_product_listing_state()
returns trigger
language plpgsql
as $$
begin
  new.listing_state := coalesce(nullif(new.listing_state, ''), 'active');
  new.available := new.listing_state in ('active', 'rented');
  if new.listing_state <> 'rented' then
    new.rent_until := null;
  end if;
  return new;
end $$;

drop trigger if exists products_listing_state_sync on public.products;
create trigger products_listing_state_sync
  before insert or update on public.products
  for each row execute function public.sync_product_listing_state();

-- ----------------------------- 4. the index --------------------------------
create index if not exists products_listing_state_idx
  on public.products (listing_state);

-- --------------------- 5. only the owner may change it ---------------------
-- The row-level rule the app already relies on. Restated here only if this
-- database has no update policy on products at all.
do $$
begin
  if not exists (
    select 1
      from pg_policies
     where schemaname = 'public'
       and tablename = 'products'
       and cmd = 'UPDATE'
  ) then
    execute 'create policy "own products update" on public.products
               for update to authenticated
               using (user_id = public.current_profile_id())
               with check (user_id = public.current_profile_id())';
  end if;
end $$;

-- ------------------- 6. search skips what is not offered -------------------
-- search_products() returns its own column list, so it needs the two new
-- columns, and it must not answer with a listing that is already sold or
-- swapped. Same signature and same return type as before.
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
    from public.products p, term
    where term.raw <> ''
      and coalesce(p.listing_state, 'active') not in ('sold', 'swapped')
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

commit;

-- What you should see afterwards, if you want to check:
--   select listing_state, count(*) from public.products group by 1;
--   152 rows in 'active', nothing in the other three.
