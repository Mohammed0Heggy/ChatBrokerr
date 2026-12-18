-- Chat Broker / LEPGO — a listing can be offered more than one way at once.
--
-- products.deal is text. It used to hold one of: rent, buy, swap.
-- Now it holds a comma separated list, e.g. "buy,rent", "buy,swap",
-- "buy,rent,swap". Old single values still pass, so no data change is needed.
--
-- Run this in the Supabase SQL Editor (Project → SQL Editor → New query).
-- Re-runnable: it drops whatever check the column has now, then adds the list
-- check, so running it twice is safe.

do $$
declare
  existing record;
begin
  for existing in
    select conname
    from pg_constraint
    where conrelid = 'public.products'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%deal%'
  loop
    execute format('alter table public.products drop constraint %I', existing.conname);
  end loop;
end $$;

alter table public.products
  add constraint products_deal_check
  check (
    deal is null
    or deal ~ '^(buy|rent|swap)(,(buy|rent|swap))*$'
  );
