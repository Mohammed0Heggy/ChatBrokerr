-- ============================================================================
-- إصلاح عدّاد الإحصائيات — رجّع صلاحية الكتابة للزائر
--
-- المشكلة اللي الملف ده بيحلها:
--   supabase/security-hardening.sql (اللي اتشغل ٢٦ ديسمبر ١٢:١٤) بيسحب صلاحية
--   تنفيذ كل دوال public من anon، ما عدا قائمة أسماء محددة جواه. دالة
--   analytics_track — اللي المتصفح بيكتب بيها كل زيارة وكل سؤال للشات بوت —
--   مش في القائمة دي، فالصلاحية اتسحبت، والنداء بقى بيرجع
--   401 permission denied for function analytics_track.
--
--   يعني من ساعة ما security-hardening.sql اتشغل: مفيش زيارة اتسجلت، مفيش
--   سؤال شات بوت، مفيش بحث، مفيش تسجيل حساب. اللوحة بتعرض الأرقام القديمة
--   (أو صفر) وبتسكت — مفيش أي رسالة خطأ عند الزائر.
--
-- الملف ده بيرجّع الصلاحية بس. مش بيلمس أي جدول، ومش بيمسح ولا بيعدّل أي
-- بيانات، وآمن لو شغلته أكتر من مرة.
--
-- بعد ما تشغله: افتح الموقع من المتصفح، لف فيه دقيقة، وارجع للوحة. الأرقام
-- هتبدأ تتحرك تاني من اللحظة دي (اللي فات مش هيتحسب — الأحداث دي ما اتسجلتش).
-- ============================================================================

begin;

do $$
declare
  sig text;
begin
  select format('%I.%I(%s)', n.nspname, p.proname,
                pg_get_function_identity_arguments(p.oid))
    into sig
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'analytics_track'
  limit 1;

  if sig is null then
    raise exception 'دالة public.analytics_track مش موجودة — شغّل supabase/analytics.sql الأول.';
  end if;

  execute format('grant execute on function %s to anon, authenticated', sig);
end $$;

-- نفس السحب حصل لدالة تقرير الأخطاء error_report لو security-hardening.sql
-- اتشغل بعد error-monitoring.sql. لو الدالة موجودة بنرجّع صلاحيتها برضه، ولو
-- مش موجودة الملف بيكمّل عادي.
do $$
declare
  sig text;
begin
  select format('%I.%I(%s)', n.nspname, p.proname,
                pg_get_function_identity_arguments(p.oid))
    into sig
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'error_report'
  limit 1;

  if sig is not null then
    execute format('grant execute on function %s to anon, authenticated', sig);
  end if;
end $$;

commit;

-- --------------------------------------------------------------- التحقق ----
-- صف واحد بيتعرض في الآخر:
--   anon_can_track       لازم يكون true  ← ده المهم
--   signed_in_can_track  لازم يكون true
--   events_recorded      كام حدث متسجل عندك أصلاً
--   sessions_recorded    كام جلسة متسجلة
--   last_event_at        آخر حدث اتسجل إمتى (لو null يعني مفيش ولا حدث)

select
  (select has_function_privilege('anon', p.oid, 'EXECUTE')
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'analytics_track'
    limit 1) as anon_can_track,
  (select has_function_privilege('authenticated', p.oid, 'EXECUTE')
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'analytics_track'
    limit 1) as signed_in_can_track,
  (select count(*) from public.analytics_events)        as events_recorded,
  (select count(*) from public.analytics_sessions)      as sessions_recorded,
  (select max(created_at) from public.analytics_events) as last_event_at;
