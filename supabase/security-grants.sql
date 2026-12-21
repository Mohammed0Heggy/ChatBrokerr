-- Chat Broker — hardening grants and one storage policy.
--
-- Run in Supabase → SQL Editor → New query → Run. Safe to run more than once:
-- every step checks before it changes anything.
--
-- What this file does, and why:
--   1. The chat bucket's write policies only checked the bucket name, so a
--      signed-in person could write into another person's folder. They now
--      also require the first folder to be the caller's own id, the same rule
--      the avatars and products buckets already had.
--   2. The two backup tables left behind by the 19 December migration are
--      readable by the API roles. They are empty of policies so nobody gets a
--      row today, but nothing that is a copy of live data should be reachable
--      at all: the API roles lose every right on them.
--   3. The admin functions answer «الصفحة دي للإدارة بس» when they are called
--      without an admin, which is the real defence. This removes the anon
--      role's right to call them at all, so a public caller cannot even reach
--      that check.
--
-- Deliberately NOT changed here: public.my_profile. It is a definer view, but
-- it selects `where p.auth_id = auth.uid()`, so it can only ever return the
-- caller's own row, and it is granted to authenticated only — anon gets
-- «permission denied». Converting it to security_invoker would make it depend
-- on a direct SELECT policy on profiles, which is narrower than the view by
-- design. It is correct as it stands.

-- =========================================================================
-- 1. chat storage: own folder only
-- =========================================================================

drop policy if exists "chat media write" on storage.objects;
create policy "chat media write" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'chat'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "chat media change" on storage.objects;
create policy "chat media change" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'chat'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'chat'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "chat media remove" on storage.objects;
create policy "chat media remove" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'chat'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- =========================================================================
-- 2. the 19 December backup tables
-- =========================================================================

do $$
begin
  if to_regclass('public.messages_backup_20261219') is not null then
    revoke all on public.messages_backup_20261219 from public, anon, authenticated;
  end if;
  if to_regclass('public.products_backup_20261219') is not null then
    revoke all on public.products_backup_20261219 from public, anon, authenticated;
  end if;
end $$;

-- =========================================================================
-- 3. admin functions: no anon caller
-- =========================================================================

do $$
declare
  fn record;
begin
  for fn in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname like 'admin\_%'
  loop
    execute format('revoke execute on function %s from anon, public', fn.sig);
  end loop;
end $$;

-- =========================================================================
-- what changed — one row
-- =========================================================================

select
  (select count(*) from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname in ('chat media write', 'chat media change', 'chat media remove')
      and coalesce(qual, with_check)::text like '%foldername%') as chat_policies_with_folder_check,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'admin\_%'
      and has_function_privilege('anon', p.oid, 'execute')) as admin_functions_still_open_to_anon,
  'security grants applied' as result;
