-- Chat Broker / LEPGO — allow "swap" in products.deal.
--
-- schema.sql created the column as:  deal text check (deal in ('rent', 'buy'))
-- so a listing marked للاستبدال is rejected by the database (error 23514).
-- This widens the check to the three values the form now offers.
--
-- Supabase → SQL Editor → New query → paste this whole file → Run.
-- Re-runnable: it finds the existing check on deal, drops it, and adds the
-- wider one. No row is touched, and nothing else in the table changes.

begin;

do $$
declare
  con record;
begin
  for con in
    select conname
    from pg_constraint
    where conrelid = 'public.products'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%deal%'
  loop
    execute format('alter table public.products drop constraint %I', con.conname);
  end loop;

  alter table public.products
    add constraint products_deal_check
    check (deal is null or deal in ('rent', 'buy', 'swap'));
end
$$;

commit;
