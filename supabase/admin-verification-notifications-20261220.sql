-- Chat Broker — التوثيق، إشعارات الصفقات، وصندوق رسائل الإدارة
-- =============================================================================
-- شغّله في Supabase → SQL Editor → New query → الصق الملف كله → Run.
-- بيشتغل بعد كل الملفات اللي قبله، وآمن لو شغّلته أكتر من مرة.
-- مفيش صف بيتحذف ولا عمود بيتشال.
--
-- اللي بيعمله:
--   ١. التوثيق: حالة لكل حساب، طلب من صاحبه، وقرار من الأدمن. الموافقة بتفتح
--      حد الإعلانات (٣ لحساب مش موثّق) وبتظهر علامة «موثّق» على الإعلانات.
--   ٢. إشعارات الصفقات: كل حركة على الأوردر بتوصل للطرف التاني مرة واحدة.
--   ٣. صندوق رسائل الإدارة: شكاوى واقتراحات وأسئلة، بحالة ورد.
--   ٤. الأوردر بيرجّع تاريخ حركاته عشان الصفحة تعرضها.
--
-- آخر سطر بيرجّع صف واحد قصير: أربع t يعني كله نزل صح.
-- =============================================================================

begin;

-- =========================================================================
-- ١. الإشعارات: أنواع أكتر، ومنع التكرار
-- =========================================================================
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications
  add constraint notifications_kind_check
  check (kind in ('message', 'favorite', 'discount', 'rental',
                  'report', 'order', 'verification', 'admin'));

alter table public.notifications add column if not exists dedupe_key text;

create unique index if not exists notifications_dedupe_idx
  on public.notifications (user_id, dedupe_key)
  where dedupe_key is not null;

-- =========================================================================
-- ٢. التوثيق: أعمدة الحالة
-- =========================================================================
alter table public.profiles add column if not exists verification_status text;
alter table public.profiles add column if not exists verification_note text;
alter table public.profiles add column if not exists verification_reason text;
alter table public.profiles add column if not exists verification_requested_at timestamptz;
alter table public.profiles add column if not exists verification_reviewed_at timestamptz;
alter table public.profiles add column if not exists verification_reviewed_by bigint;

update public.profiles
   set verification_status = case
         when coalesce(is_verified, false) then 'approved'
         else 'none'
       end
 where verification_status is null;

alter table public.profiles alter column verification_status set default 'none';
alter table public.profiles alter column verification_status set not null;

alter table public.profiles drop constraint if exists profiles_verification_status_check;
alter table public.profiles
  add constraint profiles_verification_status_check
  check (verification_status in ('none', 'pending', 'approved', 'rejected'));

-- علامة «موثّق» بتظهر للزائر اللي مش مسجل، فـis_verified لازم تكون مقروءة للكل.
grant select (is_verified) on public.profiles to anon, authenticated;

-- الحالة ما بتتكتبش من البراوزر: الطلب والقرار بيمشوا من الدوال اللي تحت.
create or replace function public.guard_verification_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.verification_status is distinct from old.verification_status
     or new.verification_reason is distinct from old.verification_reason
     or new.verification_reviewed_at is distinct from old.verification_reviewed_at
     or new.verification_reviewed_by is distinct from old.verification_reviewed_by then
    if auth.role() in ('anon', 'authenticated')
       and coalesce(current_setting('chatbroker.verification', true), 'off') <> 'on'
       and not coalesce(
         (select p.is_admin from public.profiles p where p.auth_id = auth.uid()),
         false
       ) then
      new.verification_status := old.verification_status;
      new.verification_reason := old.verification_reason;
      new.verification_reviewed_at := old.verification_reviewed_at;
      new.verification_reviewed_by := old.verification_reviewed_by;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists profiles_guard_verification on public.profiles;
create trigger profiles_guard_verification
  before update on public.profiles
  for each row execute function public.guard_verification_status();

-- =========================================================================
-- ٣. التوثيق: الطلب من صاحب الحساب
-- =========================================================================
create or replace function public.request_verification(p_note text default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me      bigint;
  cur     text;
  my_name text;
  stamp   bigint;
begin
  me := public.current_profile_id();
  if me is null then
    raise exception 'لازم تسجل الدخول الأول' using errcode = '42501';
  end if;

  select coalesce(verification_status, 'none'), name
    into cur, my_name
    from public.profiles
   where id = me
   for update;

  if cur in ('approved', 'pending') then
    return json_build_object('status', cur, 'already', true);
  end if;

  perform set_config('chatbroker.verification', 'on', true);

  update public.profiles
     set verification_status = 'pending',
         verification_note = nullif(trim(coalesce(p_note, '')), ''),
         verification_requested_at = now(),
         verification_reason = null
   where id = me;

  stamp := extract(epoch from now())::bigint;

  insert into public.notifications (user_id, kind, title, body, link, actor_id, dedupe_key)
  select
    p.id,
    'verification',
    'طلب توثيق جديد',
    coalesce(my_name, 'مستخدم') || ' طلب توثيق حسابه',
    '/admin?tab=verification',
    me,
    'verify-ask:' || me || ':' || stamp
  from public.profiles p
  where p.is_admin;

  return json_build_object('status', 'pending', 'already', false);
end $$;

grant execute on function public.request_verification(text) to authenticated;

-- اللي صفحة حسابي بتقراه: الحالة، سبب القرار، وعدد الإعلانات مقابل الحد.
create or replace function public.my_verification()
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  me   bigint;
  mine public.profiles;
  held int;
begin
  me := public.current_profile_id();
  if me is null then
    raise exception 'لازم تسجل الدخول الأول' using errcode = '42501';
  end if;

  select * into mine from public.profiles where id = me;
  select count(*) into held from public.products where user_id = me;

  return json_build_object(
    'status', coalesce(mine.verification_status, 'none'),
    'verified', coalesce(mine.is_verified, false) or coalesce(mine.phone_verified, false),
    'note', mine.verification_note,
    'reason', mine.verification_reason,
    'requested_at', mine.verification_requested_at,
    'reviewed_at', mine.verification_reviewed_at,
    'listings', held,
    'cap', case
             when coalesce(mine.is_verified, false) or coalesce(mine.phone_verified, false)
               then null
             else 3
           end
  );
end $$;

grant execute on function public.my_verification() to authenticated;

-- =========================================================================
-- ٤. التوثيق: طابور الأدمن والقرار
-- =========================================================================
create or replace function public.admin_verification_queue(p_status text default 'pending')
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  wanted text;
begin
  if not public.is_admin() then
    raise exception 'الصفحة دي للإدارة بس' using errcode = '42501';
  end if;

  wanted := nullif(trim(coalesce(p_status, '')), '');

  return coalesce((
    select json_agg(row_to_json(q) order by q.requested_at desc nulls last, q.id desc)
      from (
        select
          p.id,
          p.name,
          p.email,
          p.image,
          p.image_key,
          p.phone_number,
          p.is_verified,
          coalesce(p.verification_status, 'none')                    as status,
          p.verification_note                                        as note,
          p.verification_requested_at                                as requested_at,
          p.verification_reason                                      as reason,
          p.verification_reviewed_at                                 as reviewed_at,
          p.created_at,
          greatest(0, extract(day from now() - p.created_at)::int)   as days,
          (select count(*) from public.products pr where pr.user_id = p.id) as listings,
          (select count(*) from public.reports r
            where r.product_id in (select id from public.products pr2 where pr2.user_id = p.id))
                                                                     as reports
        from public.profiles p
        where wanted is null or coalesce(p.verification_status, 'none') = wanted
      ) q
  ), '[]'::json);
end $$;

grant execute on function public.admin_verification_queue(text) to authenticated;

create or replace function public.admin_review_verification(
  p_profile_id bigint,
  p_approve boolean,
  p_reason text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me      bigint;
  target  public.profiles;
  reason_ text;
  stamp   bigint;
begin
  if not public.is_admin() then
    raise exception 'الصفحة دي للإدارة بس' using errcode = '42501';
  end if;

  me := public.current_profile_id();
  reason_ := nullif(trim(coalesce(p_reason, '')), '');

  select * into target from public.profiles where id = p_profile_id for update;
  if not found then
    raise exception 'المستخدم مش موجود' using errcode = 'P0002';
  end if;

  if not coalesce(p_approve, false) and reason_ is null then
    raise exception 'اكتب سبب الرفض عشان المستخدم يعرف يعمل إيه' using errcode = '22023';
  end if;

  perform set_config('chatbroker.verification', 'on', true);

  update public.profiles
     set verification_status = case when coalesce(p_approve, false) then 'approved' else 'rejected' end,
         is_verified = coalesce(p_approve, false),
         verification_reason = reason_,
         verification_reviewed_at = now(),
         verification_reviewed_by = me
   where id = p_profile_id;

  stamp := extract(epoch from now())::bigint;

  insert into public.notifications (user_id, kind, title, body, link, actor_id, dedupe_key)
  values (
    p_profile_id,
    'verification',
    case when coalesce(p_approve, false) then 'حسابك اتوثّق' else 'طلب التوثيق اترفض' end,
    case
      when coalesce(p_approve, false)
        then 'بقى عندك علامة «موثّق» وتقدر تنشر من غير حد الإعلانات.'
      else 'السبب: ' || coalesce(reason_, 'مش واضح') || ' — عدّل بياناتك واطلب تاني.'
    end,
    '/profile/verification',
    me,
    'verify-res:' || p_profile_id || ':' || stamp
  );

  return json_build_object(
    'id', p_profile_id,
    'status', case when coalesce(p_approve, false) then 'approved' else 'rejected' end,
    'verified', coalesce(p_approve, false)
  );
end $$;

grant execute on function public.admin_review_verification(bigint, boolean, text) to authenticated;

-- =========================================================================
-- ٥. إشعارات الصفقات: كل حركة على الأوردر
-- =========================================================================
create or replace function public.notify_order_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  o             public.orders;
  actor_name    text;
  product_title text;
  head          text;
  line          text;
  party         bigint;
begin
  select * into o from public.orders where id = new.order_id;
  if not found then
    return new;
  end if;

  select coalesce(p.name, 'مستخدم') into actor_name
    from public.profiles p where p.id = new.actor_id;
  select coalesce(p.title, 'إعلان') into product_title
    from public.products p where p.id = o.product_id;

  if new.to_status = 'agreed' then
    head := 'صفقة جديدة على إعلانك';
    line := coalesce(actor_name, 'حد') || ' بدأ صفقة على «' || product_title || '»';
  elsif new.to_status = 'paid' then
    head := 'الصفقة اتدفعت';
    line := 'اتدفع ' || coalesce(o.amount, 0) || ' جنيه على «' || product_title || '»';
  elsif new.to_status = 'disputed' then
    head := 'نزاع مفتوح';
    line := coalesce(actor_name, 'حد') || ' فتح نزاع على «' || product_title || '»'
            || case when coalesce(new.reason, '') <> '' then ': ' || new.reason else '' end;
  elsif new.to_status = 'completed' then
    head := case when new.from_status = 'disputed' then 'النزاع اتقفل والصفقة تمت' else 'الصفقة تمت' end;
    line := '«' || product_title || '» اتقفلت، والتقييم بقى مفتوح.';
  elsif new.to_status = 'cancelled' then
    head := case when new.from_status = 'disputed' then 'النزاع اتقفل والصفقة اتلغت' else 'الصفقة اتلغت' end;
    line := '«' || product_title || '» رجعت متاحة تاني.';
  else
    return new;
  end if;

  foreach party in array array[o.buyer_id, o.seller_id] loop
    continue when party is null or party = new.actor_id;
    insert into public.notifications (user_id, kind, title, body, link, actor_id, dedupe_key)
    values (
      party,
      'order',
      head,
      line,
      '/orders',
      new.actor_id,
      'order:' || new.id || ':' || party
    )
    on conflict do nothing;
  end loop;

  return new;
end $$;

drop trigger if exists order_events_notify on public.order_events;
create trigger order_events_notify
  after insert on public.order_events
  for each row execute function public.notify_order_event();

-- =========================================================================
-- ٦. الأوردر بيرجّع تاريخ حركاته
-- =========================================================================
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
    'seller_name',          s.name,
    'events', coalesce((
      select json_agg(row_to_json(e2) order by e2.at, e2.id)
        from (
          select e.id,
                 e.from_status,
                 e.to_status,
                 e.created_at as at,
                 e.reason,
                 pr.name as actor
            from public.order_events e
            left join public.profiles pr on pr.id = e.actor_id
           where e.order_id = o.id
        ) e2
    ), '[]'::json)
  )
  from public.orders o
  left join public.products p on p.id = o.product_id
  left join public.profiles b on b.id = o.buyer_id
  left join public.profiles s on s.id = o.seller_id
  where o.id = p_order_id;
$$;

revoke all on function public.order_json(bigint) from public, anon, authenticated;

-- =========================================================================
-- ٧. صندوق رسائل الإدارة: شكاوى واقتراحات وأسئلة
-- =========================================================================
-- ليه جدول جديد مش public.reports؟
--   reports مربوطة بإعلان (product_id إجباري)، وقراءتها مفتوحة لطرفي الإعلان،
--   والواجهة بتعاملها كبلاغ على إعلان بأزرار «احذف الإعلان» و«احظر». الشكوى على
--   حساب أو على الدفع، أو اقتراح، مش مربوطة بإعلان، ومحتاجة رد وحالة وخصوصية
--   بين صاحبها والأدمن. خلطهم كان هيوسّع صلاحيات جدول البلاغات ويخلط طابورين.
--   فالاتنين قاعدين جانب بعض، وكل واحد بمعناه.
create table if not exists public.admin_messages (
  id          bigserial primary key,
  user_id     bigint not null references public.profiles(id) on delete cascade,
  kind        text not null default 'complaint',
  subject     text not null,
  body        text not null,
  product_id  bigint references public.products(id) on delete set null,
  status      text not null default 'new',
  reply       text,
  replied_at  timestamptz,
  replied_by  bigint references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);

alter table public.admin_messages drop constraint if exists admin_messages_kind_check;
alter table public.admin_messages
  add constraint admin_messages_kind_check
  check (kind in ('complaint', 'suggestion', 'question'));

alter table public.admin_messages drop constraint if exists admin_messages_status_check;
alter table public.admin_messages
  add constraint admin_messages_status_check
  check (status in ('new', 'read', 'closed'));

create index if not exists admin_messages_status_idx
  on public.admin_messages (status, created_at desc);
create index if not exists admin_messages_user_idx
  on public.admin_messages (user_id, created_at desc);

alter table public.admin_messages enable row level security;

drop policy if exists "read my admin messages" on public.admin_messages;
create policy "read my admin messages" on public.admin_messages
  for select using (
    user_id = public.current_profile_id() or public.is_admin()
  );

-- الكتابة كلها من الدوال تحت، زي جدول البلاغات: مفيش insert أو update مباشر.
revoke all on public.admin_messages from anon, authenticated;
grant select on public.admin_messages to authenticated;

create or replace function public.send_admin_message(
  p_kind text,
  p_subject text,
  p_body text,
  p_product_id bigint default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me      bigint;
  kind_   text;
  subject_ text;
  body_   text;
  new_id  bigint;
  my_name text;
  stamp   bigint;
begin
  me := public.current_profile_id();
  if me is null then
    raise exception 'لازم تسجل الدخول الأول' using errcode = '42501';
  end if;

  kind_ := lower(nullif(trim(coalesce(p_kind, '')), ''));
  if kind_ is null or kind_ not in ('complaint', 'suggestion', 'question') then
    kind_ := 'complaint';
  end if;

  subject_ := nullif(trim(coalesce(p_subject, '')), '');
  body_ := nullif(trim(coalesce(p_body, '')), '');
  if body_ is null then
    raise exception 'اكتب رسالتك الأول' using errcode = '22023';
  end if;
  if subject_ is null then
    subject_ := left(body_, 60);
  end if;

  insert into public.admin_messages (user_id, kind, subject, body, product_id)
  values (me, kind_, left(subject_, 120), left(body_, 4000), p_product_id)
  returning id into new_id;

  select name into my_name from public.profiles where id = me;
  stamp := extract(epoch from now())::bigint;

  insert into public.notifications (user_id, kind, title, body, link, actor_id, dedupe_key)
  select
    p.id,
    'admin',
    case kind_
      when 'suggestion' then 'اقتراح جديد'
      when 'question' then 'سؤال جديد'
      else 'شكوى جديدة'
    end,
    coalesce(my_name, 'مستخدم') || ': ' || left(subject_, 80),
    '/admin?tab=inbox',
    me,
    'admin-msg:' || new_id || ':' || p.id || ':' || stamp
  from public.profiles p
  where p.is_admin;

  return json_build_object('id', new_id, 'status', 'new');
end $$;

grant execute on function public.send_admin_message(text, text, text, bigint) to authenticated;

create or replace function public.my_admin_messages()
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

  return coalesce((
    select json_agg(row_to_json(q) order by q.created_at desc)
      from (
        select id, kind, subject, body, status, reply, replied_at, created_at
          from public.admin_messages
         where user_id = me
      ) q
  ), '[]'::json);
end $$;

grant execute on function public.my_admin_messages() to authenticated;

create or replace function public.admin_messages_list(p_status text default null)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  wanted text;
begin
  if not public.is_admin() then
    raise exception 'الصفحة دي للإدارة بس' using errcode = '42501';
  end if;

  wanted := nullif(trim(coalesce(p_status, '')), '');

  return coalesce((
    select json_agg(row_to_json(q) order by q.created_at desc)
      from (
        select m.id, m.kind, m.subject, m.body, m.status, m.reply,
               m.replied_at, m.created_at,
               m.user_id,
               u.name  as user_name,
               u.email as user_email,
               u.image as user_image,
               u.image_key as user_image_key,
               m.product_id,
               pr.title as product_title
          from public.admin_messages m
          left join public.profiles u on u.id = m.user_id
          left join public.products pr on pr.id = m.product_id
         where wanted is null or m.status = wanted
      ) q
  ), '[]'::json);
end $$;

grant execute on function public.admin_messages_list(text) to authenticated;

create or replace function public.admin_reply_message(
  p_id bigint,
  p_reply text,
  p_status text default 'closed'
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me      bigint;
  msg     public.admin_messages;
  reply_  text;
  status_ text;
  stamp   bigint;
begin
  if not public.is_admin() then
    raise exception 'الصفحة دي للإدارة بس' using errcode = '42501';
  end if;

  me := public.current_profile_id();
  reply_ := nullif(trim(coalesce(p_reply, '')), '');
  status_ := lower(nullif(trim(coalesce(p_status, '')), ''));
  if status_ is null or status_ not in ('new', 'read', 'closed') then
    status_ := 'closed';
  end if;

  select * into msg from public.admin_messages where id = p_id for update;
  if not found then
    raise exception 'الرسالة مش موجودة' using errcode = 'P0002';
  end if;

  update public.admin_messages
     set reply = reply_,
         replied_at = case when reply_ is null then replied_at else now() end,
         replied_by = case when reply_ is null then replied_by else me end,
         status = status_
   where id = p_id;

  if reply_ is not null then
    stamp := extract(epoch from now())::bigint;
    insert into public.notifications (user_id, kind, title, body, link, actor_id, dedupe_key)
    values (
      msg.user_id,
      'admin',
      'رد الإدارة على رسالتك',
      left(reply_, 200),
      '/profile/messages',
      me,
      'admin-reply:' || p_id || ':' || stamp
    );
  end if;

  return json_build_object('id', p_id, 'status', status_, 'replied', reply_ is not null);
end $$;

grant execute on function public.admin_reply_message(bigint, text, text) to authenticated;

-- أرقام لوحة الإدارة: عشان التابات تبان فيها العدادات من غير ما تفتحها.
create or replace function public.admin_overview()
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

  return json_build_object(
    'reports', (select count(*) from public.reports where status = 'open'),
    'verifications', (select count(*) from public.profiles where verification_status = 'pending'),
    'messages', (select count(*) from public.admin_messages where status = 'new'),
    'disputes', (select count(*) from public.disputes where status = 'open'),
    'users', (select count(*) from public.profiles),
    'listings', (select count(*) from public.products)
  );
end $$;

grant execute on function public.admin_overview() to authenticated;

-- بلاغ الإعلان بقى نوعه 'report' مش 'favorite'، عشان يبان بأيقونته الصح.
create or replace function public.notify_admins_of_report()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  title_text text;
  stamp      bigint;
begin
  select title into title_text from public.products where id = new.product_id;
  stamp := extract(epoch from now())::bigint;

  insert into public.notifications (user_id, kind, title, body, link, actor_id, dedupe_key)
  select
    p.id,
    'report',
    'بلاغ جديد على إعلان',
    coalesce(title_text, 'إعلان') || ' — ' || new.reason,
    '/admin?tab=reports',
    new.reporter_id,
    'report:' || new.id || ':' || p.id || ':' || stamp
  from public.profiles p
  where p.is_admin;

  return new;
end $$;

-- البحث بيرجّع كمان هل البايع موثّق، عشان الكارت يوريه.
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
      seller_profile.is_verified as seller_verified,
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
               h.listing_state, h.rent_until, h.seller_verified,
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

-- =========================================================================
-- آخر سطر: صف واحد قصير. أربع t يعني كله نزل صح.
-- =========================================================================
select
  exists(select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'profiles'
            and column_name = 'verification_status')                as verify_ok,
  exists(select 1 from pg_trigger where tgname = 'order_events_notify') as order_ok,
  exists(select 1 from information_schema.tables
          where table_schema = 'public' and table_name = 'admin_messages') as inbox_ok,
  exists(select 1 from pg_indexes where indexname = 'notifications_dedupe_idx') as dedupe_ok;
