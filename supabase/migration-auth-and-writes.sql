-- Chat Broker / LEPGO — migration: real accounts and real writes.
--
-- Run this once, after supabase/schema.sql and before anyone signs up:
--   Supabase → SQL Editor → New query → paste this whole file → Run.
--
-- It is re-runnable. Nothing here touches the rows that already exist: the
-- seeded categories, profiles, products, product_images, reviews and offers
-- stay exactly as they are, and every id sequence is set to continue after the
-- highest id that is already there.
--
-- What it adds:
--   1. public.profiles.auth_id — the link between a Supabase Auth user (uuid)
--      and the profile row the app uses (bigint id). Existing profiles keep
--      auth_id = null, so the seeded products still belong to their old owners
--      and nobody can write to them.
--   2. Ids for rows the app creates (profiles, products), starting after the
--      highest id already in the table.
--   3. public.favorites — one row per (user, product).
--   4. A trigger that creates the profile row when someone signs up.
--   5. Row level security that matches the product: everybody reads listings,
--      a signed-in user writes only their own products, their own favourites
--      and their own profile.
--   6. Two public Storage buckets for the pictures the app uploads: avatars and
--      products, each writable only inside the owner's own folder.

begin;

-- ------------------------- 1. profiles ← auth.users -------------------------

alter table public.profiles
  add column if not exists auth_id uuid references auth.users (id) on delete cascade;

create unique index if not exists profiles_auth_id_key
  on public.profiles (auth_id);

-- --------------------------- 2. ids for new rows ---------------------------

create sequence if not exists public.profiles_id_seq;
create sequence if not exists public.products_id_seq;

-- Continue after the highest id already in the table, whatever it is.
select setval(
  'public.profiles_id_seq',
  coalesce((select max(id) from public.profiles), 0) + 1,
  false
);
select setval(
  'public.products_id_seq',
  coalesce((select max(id) from public.products), 0) + 1,
  false
);

-- Only set a default when the column is not already an identity column, so
-- this stays safe to run again.
do $$
begin
  if not exists (
    select 1
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'profiles'
      and a.attname = 'id'
      and a.attidentity <> ''
  ) then
    alter table public.profiles
      alter column id set default nextval('public.profiles_id_seq');
  end if;

  if not exists (
    select 1
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'products'
      and a.attname = 'id'
      and a.attidentity <> ''
  ) then
    alter table public.products
      alter column id set default nextval('public.products_id_seq');
  end if;
end
$$;

-- ----------------------------- 3. favourites -------------------------------

create table if not exists public.favorites (
  id bigserial primary key,
  user_id bigint not null references public.profiles (id) on delete cascade,
  product_id bigint not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, product_id)
);

create index if not exists favorites_user_idx on public.favorites (user_id);

-- ---------------------- 4. a profile for every signup ----------------------

-- Supabase Auth owns auth.users. This trigger copies the name and phone the
-- sign-up form sends (raw_user_meta_data) into a public.profiles row, so the
-- app has a bigint user id from the very first login.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (auth_id, name, email, phone_number)
  values (
    new.id,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'name', ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'مستخدم'
    ),
    new.email,
    nullif(new.raw_user_meta_data ->> 'phone_number', '')
  )
  on conflict (auth_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- --------------------------------- 5. RLS ----------------------------------

alter table public.categories enable row level security;
alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.reviews enable row level security;
alter table public.offers enable row level security;
alter table public.favorites enable row level security;

-- Public reads stay exactly as they were.
drop policy if exists "public read categories" on public.categories;
create policy "public read categories" on public.categories for select using (true);

drop policy if exists "public read profiles" on public.profiles;
create policy "public read profiles" on public.profiles for select using (true);

drop policy if exists "public read products" on public.products;
create policy "public read products" on public.products for select using (true);

drop policy if exists "public read product_images" on public.product_images;
create policy "public read product_images" on public.product_images for select using (true);

drop policy if exists "public read reviews" on public.reviews;
create policy "public read reviews" on public.reviews for select using (true);

drop policy if exists "public read offers" on public.offers;
create policy "public read offers" on public.offers for select using (true);

-- profiles: you may create and change your own row, and only that one.
-- (The policy on profiles never reads profiles — that would recurse.)
drop policy if exists "own profile insert" on public.profiles;
create policy "own profile insert" on public.profiles for insert to authenticated
  with check (auth_id = auth.uid());

drop policy if exists "own profile update" on public.profiles;
create policy "own profile update" on public.profiles for update to authenticated
  using (auth_id = auth.uid())
  with check (auth_id = auth.uid());

-- products: a signed-in user writes only rows whose user_id is their profile.
drop policy if exists "own products insert" on public.products;
create policy "own products insert" on public.products for insert to authenticated
  with check (
    user_id = (select p.id from public.profiles p where p.auth_id = auth.uid())
  );

drop policy if exists "own products update" on public.products;
create policy "own products update" on public.products for update to authenticated
  using (
    user_id = (select p.id from public.profiles p where p.auth_id = auth.uid())
  )
  with check (
    user_id = (select p.id from public.profiles p where p.auth_id = auth.uid())
  );

drop policy if exists "own products delete" on public.products;
create policy "own products delete" on public.products for delete to authenticated
  using (
    user_id = (select p.id from public.profiles p where p.auth_id = auth.uid())
  );

-- product images: writable only on a product you own.
drop policy if exists "own product images insert" on public.product_images;
create policy "own product images insert" on public.product_images for insert to authenticated
  with check (
    exists (
      select 1 from public.products p
      where p.id = product_id
        and p.user_id = (select id from public.profiles where auth_id = auth.uid())
    )
  );

drop policy if exists "own product images delete" on public.product_images;
create policy "own product images delete" on public.product_images for delete to authenticated
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id
        and p.user_id = (select id from public.profiles where auth_id = auth.uid())
    )
  );

-- favorites: yours alone. No policy means no access, for anyone else.
drop policy if exists "own favorites select" on public.favorites;
create policy "own favorites select" on public.favorites for select to authenticated
  using (
    user_id = (select id from public.profiles where auth_id = auth.uid())
  );

drop policy if exists "own favorites insert" on public.favorites;
create policy "own favorites insert" on public.favorites for insert to authenticated
  with check (
    user_id = (select id from public.profiles where auth_id = auth.uid())
  );

drop policy if exists "own favorites delete" on public.favorites;
create policy "own favorites delete" on public.favorites for delete to authenticated
  using (
    user_id = (select id from public.profiles where auth_id = auth.uid())
  );

-- ------------------------------- grants ------------------------------------

grant usage on schema public to anon, authenticated;

grant select on public.categories, public.profiles, public.products,
  public.product_images, public.reviews, public.offers to anon, authenticated;

grant insert, update, delete on public.profiles to authenticated;
grant insert, update, delete on public.products to authenticated;
grant insert, delete on public.product_images to authenticated;
grant select, insert, delete on public.favorites to authenticated;

grant usage, select on all sequences in schema public to authenticated;

-- ------------------------- 6. Storage for pictures -------------------------
-- Public buckets: anyone with the URL can see a picture (they are product
-- photos and avatars), but only the owner can write inside their own folder,
-- which the app names after their auth user id.

insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do update set public = true;

insert into storage.buckets (id, name, public)
values ('products', 'products', true)
on conflict (id) do update set public = true;

drop policy if exists "chat broker public pictures" on storage.objects;
create policy "chat broker public pictures" on storage.objects for select
  using (bucket_id in ('avatars', 'products'));

drop policy if exists "chat broker upload own pictures" on storage.objects;
create policy "chat broker upload own pictures" on storage.objects for insert to authenticated
  with check (
    bucket_id in ('avatars', 'products')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "chat broker replace own pictures" on storage.objects;
create policy "chat broker replace own pictures" on storage.objects for update to authenticated
  using (
    bucket_id in ('avatars', 'products')
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id in ('avatars', 'products')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "chat broker delete own pictures" on storage.objects;
create policy "chat broker delete own pictures" on storage.objects for delete to authenticated
  using (
    bucket_id in ('avatars', 'products')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

commit;
