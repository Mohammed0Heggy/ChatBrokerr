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
    line := case
              when coalesce(new.reason, '') <> ''
                then '«' || product_title || '» — ' || new.reason
              else '«' || product_title || '» رجعت متاحة تاني.'
            end;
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
-- ٧. صندوق رسائل الإدارة: تذكرة بمحادثة، مش رسالة ورد
-- =========================================================================
-- ليه جدول جديد مش public.reports؟
--   reports مربوطة بإعلان (product_id إجباري)، وقراءتها مفتوحة لطرفي الإعلان،
--   والواجهة بتعاملها كبلاغ على إعلان بأزرار «احذف الإعلان» و«احظر». الشكوى على
--   حساب أو على الدفع، أو اقتراح، مش مربوطة بإعلان، ومحتاجة محادثة وخصوصية بين
--   صاحبها والأدمن. خلطهم كان هيوسّع صلاحيات جدول البلاغات ويخلط طابورين.
--
-- ليه تذكرة مش رسالة ورد؟
--   الشكوى اللي بتتقفل من ناحية الأدمن ولسه فيها مشكلة لازم ترجع على نفس
--   التذكرة، مش تفتح واحدة جديدة، وإلا الأدمن مش هيعرف مين مع مين. فالتذكرة
--   عندها محادثة (admin_message_entries) ودور (awaiting):
--     admin   مستنية رد الأدمن  → بتبان في الطابور
--     user    مستنية رد صاحبها
--     closed  مقفولة بقرار واضح
--   رد صاحبها بيرجّعها 'admin' حتى لو كانت مقفولة (بتتفتح تاني)، ورد الأدمن
--   بيرجّعها 'user'. القفل بس بأمر صريح: الأدمن يقفلها كمحلولة، أو صاحبها
--   يقفلها بنفسه.
create table if not exists public.admin_messages (
  id          bigserial primary key,
  user_id     bigint not null references public.profiles(id) on delete cascade,
  kind        text not null default 'complaint',
  subject     text not null,
  body        text not null,
  product_id  bigint references public.products(id) on delete set null,
  status      text not null default 'open',
  awaiting    text not null default 'admin',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  last_entry_at timestamptz not null default now(),
  -- قديمة، مش مستخدمة: سايبينها عشان أي نسخة سابقة من الملف كانت شغّلتها.
  reply       text,
  replied_at  timestamptz,
  replied_by  bigint references public.profiles(id) on delete set null
);

alter table public.admin_messages add column if not exists awaiting text;
alter table public.admin_messages add column if not exists updated_at timestamptz;
alter table public.admin_messages add column if not exists last_entry_at timestamptz;

create table if not exists public.admin_message_entries (
  id          bigserial primary key,
  message_id  bigint not null references public.admin_messages(id) on delete cascade,
  author      text not null,
  author_id   bigint references public.profiles(id) on delete set null,
  body        text not null,
  created_at  timestamptz not null default now()
);

alter table public.admin_message_entries drop constraint if exists admin_message_entries_author_check;
alter table public.admin_message_entries
  add constraint admin_message_entries_author_check
  check (author in ('user', 'admin'));

create index if not exists admin_message_entries_ticket_idx
  on public.admin_message_entries (message_id, created_at);

-- الحالة القديمة (new / read / closed) بقت (open / closed)، والدور بيتحدد منها.
alter table public.admin_messages drop constraint if exists admin_messages_status_check;
update public.admin_messages set status = 'open' where status in ('new', 'read');
update public.admin_messages set status = 'closed' where status not in ('open', 'closed');
alter table public.admin_messages alter column status set default 'open';
alter table public.admin_messages alter column status set not null;
alter table public.admin_messages
  add constraint admin_messages_status_check check (status in ('open', 'closed'));

update public.admin_messages
   set awaiting = case
         when status = 'closed' then 'closed'
         when coalesce(reply, '') <> '' then 'user'
         else 'admin'
       end
 where awaiting is null or awaiting not in ('admin', 'user', 'closed');

alter table public.admin_messages alter column awaiting set default 'admin';
alter table public.admin_messages alter column awaiting set not null;
alter table public.admin_messages drop constraint if exists admin_messages_awaiting_check;
alter table public.admin_messages
  add constraint admin_messages_awaiting_check check (awaiting in ('admin', 'user', 'closed'));

-- الرسالة الأولى والرد القديم بيتحوّلوا لمحادثة، مرة واحدة بس.
insert into public.admin_message_entries (message_id, author, author_id, body, created_at)
select m.id, 'user', m.user_id, m.body, m.created_at
  from public.admin_messages m
 where coalesce(m.body, '') <> ''
   and not exists (select 1 from public.admin_message_entries e where e.message_id = m.id);

insert into public.admin_message_entries (message_id, author, author_id, body, created_at)
select m.id, 'admin', m.replied_by, m.reply, coalesce(m.replied_at, m.created_at)
  from public.admin_messages m
 where coalesce(m.reply, '') <> ''
   and not exists (
     select 1 from public.admin_message_entries e
      where e.message_id = m.id and e.author = 'admin'
   );

update public.admin_messages m
   set last_entry_at = coalesce(
         (select max(e.created_at) from public.admin_message_entries e where e.message_id = m.id),
         m.created_at
       ),
       updated_at = coalesce(m.updated_at, m.created_at);

-- تذكرة مفتوحة واحدة لكل موضوع لنفس الشخص: الفهر ده بيمنع التكرار من الأساس،
-- والدالة تحت بترجّع التذكرة المفتوحة بدل ما تعمل واحدة جديدة.
do $$
begin
  if not exists (
    select 1 from (
      select user_id, lower(btrim(subject)) as s
        from public.admin_messages
       where status = 'open'
       group by 1, 2
      having count(*) > 1
    ) dup
  ) then
    execute 'create unique index if not exists admin_messages_open_subject_idx
               on public.admin_messages (user_id, lower(btrim(subject)))
               where status = ''open''';
  end if;
end $$;

alter table public.admin_messages enable row level security;
alter table public.admin_message_entries enable row level security;

drop policy if exists "read my admin messages" on public.admin_messages;
create policy "read my admin messages" on public.admin_messages
  for select using (user_id = public.current_profile_id() or public.is_admin());

drop policy if exists "read my admin message entries" on public.admin_message_entries;
create policy "read my admin message entries" on public.admin_message_entries
  for select using (
    public.is_admin()
    or exists (
      select 1 from public.admin_messages m
       where m.id = admin_message_entries.message_id
         and m.user_id = public.current_profile_id()
    )
  );

-- الكتابة كلها من الدوال تحت.
revoke all on public.admin_messages from anon, authenticated;
revoke all on public.admin_message_entries from anon, authenticated;
grant select on public.admin_messages, public.admin_message_entries to authenticated;

-- ------------------------------------------------------------------ الدوال --

-- رسالة جديدة من صاحب الحساب. لو عنده تذكرة مفتوحة بنفس الموضوع، الرسالة
-- بتتضاف عليها بدل ما تفتح واحدة جديدة.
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
  me       bigint;
  kind_    text;
  subject_ text;
  body_    text;
  ticket   bigint;
  entry    bigint;
  my_name  text;
  opened   boolean := false;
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
  subject_ := left(subject_, 120);

  select id into ticket
    from public.admin_messages
   where user_id = me
     and status = 'open'
     and lower(btrim(subject)) = lower(btrim(subject_))
   order by id desc
   limit 1;

  if ticket is null then
    insert into public.admin_messages (user_id, kind, subject, body, product_id, status, awaiting)
    values (me, kind_, subject_, left(body_, 4000), p_product_id, 'open', 'admin')
    returning id into ticket;
    opened := true;
  else
    update public.admin_messages
       set awaiting = 'admin',
           status = 'open',
           updated_at = now(),
           last_entry_at = now()
     where id = ticket;
  end if;

  insert into public.admin_message_entries (message_id, author, author_id, body)
  values (ticket, 'user', me, left(body_, 4000))
  returning id into entry;

  select name into my_name from public.profiles where id = me;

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
    'admin-entry:' || entry || ':' || p.id
  from public.profiles p
  where p.is_admin;

  return json_build_object(
    'id', ticket,
    'entry', entry,
    'opened', opened,
    'status', 'open',
    'awaiting', 'admin'
  );
end $$;

grant execute on function public.send_admin_message(text, text, text, bigint) to authenticated;

-- رد صاحب الحساب على تذكرته. بيرجّعها للطابور حتى لو كانت مقفولة.
create or replace function public.user_reply_message(p_id bigint, p_body text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me     bigint;
  ticket public.admin_messages;
  body_  text;
  entry  bigint;
  my_name text;
begin
  me := public.current_profile_id();
  if me is null then
    raise exception 'لازم تسجل الدخول الأول' using errcode = '42501';
  end if;

  body_ := nullif(trim(coalesce(p_body, '')), '');
  if body_ is null then
    raise exception 'اكتب ردك الأول' using errcode = '22023';
  end if;

  select * into ticket from public.admin_messages where id = p_id for update;
  if not found then
    raise exception 'التذكرة مش موجودة' using errcode = 'P0002';
  end if;
  if ticket.user_id <> me then
    raise exception 'التذكرة دي مش بتاعتك' using errcode = '42501';
  end if;

  insert into public.admin_message_entries (message_id, author, author_id, body)
  values (ticket.id, 'user', me, left(body_, 4000))
  returning id into entry;

  update public.admin_messages
     set awaiting = 'admin',
         status = 'open',
         updated_at = now(),
         last_entry_at = now()
   where id = ticket.id;

  select name into my_name from public.profiles where id = me;

  insert into public.notifications (user_id, kind, title, body, link, actor_id, dedupe_key)
  select
    p.id,
    'admin',
    'رد جديد على تذكرة',
    coalesce(my_name, 'مستخدم') || ': ' || left(ticket.subject, 80),
    '/admin?tab=inbox',
    me,
    'admin-entry:' || entry || ':' || p.id
  from public.profiles p
  where p.is_admin;

  return json_build_object('id', ticket.id, 'entry', entry, 'status', 'open', 'awaiting', 'admin');
end $$;

grant execute on function public.user_reply_message(bigint, text) to authenticated;

-- صاحب الحساب يقفل تذكرته بنفسه (مشكلة اتحلت من عنده).
create or replace function public.user_close_message(p_id bigint)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me     bigint;
  ticket public.admin_messages;
begin
  me := public.current_profile_id();
  if me is null then
    raise exception 'لازم تسجل الدخول الأول' using errcode = '42501';
  end if;

  select * into ticket from public.admin_messages where id = p_id for update;
  if not found then
    raise exception 'التذكرة مش موجودة' using errcode = 'P0002';
  end if;
  if ticket.user_id <> me then
    raise exception 'التذكرة دي مش بتاعتك' using errcode = '42501';
  end if;

  update public.admin_messages
     set status = 'closed',
         awaiting = 'closed',
         updated_at = now()
   where id = ticket.id;

  return json_build_object('id', ticket.id, 'status', 'closed', 'awaiting', 'closed');
end $$;

grant execute on function public.user_close_message(bigint) to authenticated;

-- رد الأدمن أو قفله. الرد بيرجّع الدور لصاحب الحساب، والقفل بس بأمر صريح.
-- الدالة القديمة كان اسمها p_status، و CREATE OR REPLACE مش بيقدر يغيّر اسم
-- باراميتر، فبنشيلها الأول.
drop function if exists public.admin_reply_message(bigint, text, text);

create or replace function public.admin_reply_message(
  p_id bigint,
  p_reply text,
  p_action text default 'reply'
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me      bigint;
  ticket  public.admin_messages;
  reply_  text;
  action_ text;
  entry   bigint;
begin
  if not public.is_admin() then
    raise exception 'الصفحة دي للإدارة بس' using errcode = '42501';
  end if;

  me := public.current_profile_id();
  reply_ := nullif(trim(coalesce(p_reply, '')), '');
  action_ := lower(nullif(trim(coalesce(p_action, '')), ''));
  if action_ is null or action_ not in ('reply', 'close') then
    action_ := case when reply_ is null then 'close' else 'reply' end;
  end if;
  if action_ = 'reply' and reply_ is null then
    raise exception 'اكتب الرد الأول' using errcode = '22023';
  end if;

  select * into ticket from public.admin_messages where id = p_id for update;
  if not found then
    raise exception 'التذكرة مش موجودة' using errcode = 'P0002';
  end if;

  if reply_ is not null then
    insert into public.admin_message_entries (message_id, author, author_id, body)
    values (ticket.id, 'admin', me, left(reply_, 4000))
    returning id into entry;

    update public.admin_messages
       set reply = reply_,
           replied_at = now(),
           replied_by = me
     where id = ticket.id;
  end if;

  update public.admin_messages
     set status = case when action_ = 'close' then 'closed' else 'open' end,
         awaiting = case when action_ = 'close' then 'closed' else 'user' end,
         updated_at = now(),
         last_entry_at = case when reply_ is null then last_entry_at else now() end
   where id = ticket.id;

  insert into public.notifications (user_id, kind, title, body, link, actor_id, dedupe_key)
  values (
    ticket.user_id,
    'admin',
    case when action_ = 'close' then 'تذكرتك اتقفلت' else 'رد الإدارة على تذكرتك' end,
    case
      when reply_ is not null then left(reply_, 200)
      else 'تذكرة «' || left(ticket.subject, 80) || '» اتقفلت. لو لسه عندك مشكلة، رد عليها وهترجع للإدارة.'
    end,
    '/profile/messages',
    me,
    'admin-reply:' || ticket.id || ':' || coalesce(entry::text, 'close') || ':' || extract(epoch from now())::bigint
  );

  return json_build_object(
    'id', ticket.id,
    'status', case when action_ = 'close' then 'closed' else 'open' end,
    'awaiting', case when action_ = 'close' then 'closed' else 'user' end,
    'entry', entry,
    'replied', reply_ is not null
  );
end $$;

grant execute on function public.admin_reply_message(bigint, text, text) to authenticated;

-- تذاكر صاحب الحساب، كل واحدة بمحادثتها.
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
    select json_agg(row_to_json(q) order by q.last_entry_at desc)
      from (
        select
          m.id, m.kind, m.subject, m.status, m.awaiting,
          m.created_at, m.updated_at, m.last_entry_at,
          (select count(*) from public.admin_message_entries e where e.message_id = m.id) as entries_count,
          coalesce((
            select json_agg(json_build_object(
                     'id', e.id, 'author', e.author, 'body', e.body,
                     'at', e.created_at, 'name', pr.name
                   ) order by e.created_at, e.id)
              from public.admin_message_entries e
              left join public.profiles pr on pr.id = e.author_id
             where e.message_id = m.id
          ), '[]'::json) as entries
        from public.admin_messages m
       where m.user_id = me
      ) q
  ), '[]'::json);
end $$;

grant execute on function public.my_admin_messages() to authenticated;

-- طابور الأدمن: تذاكر، مش رسايل. اللي مستني رد الأدمن بيطلع الأول.
drop function if exists public.admin_messages_list(text);

create or replace function public.admin_messages_list(p_filter text default 'waiting')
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

  wanted := lower(nullif(trim(coalesce(p_filter, '')), ''));
  if wanted is null then
    wanted := 'waiting';
  end if;

  return coalesce((
    select json_agg(row_to_json(q) order by q.waiting_on_me desc, q.last_entry_at desc)
      from (
        select
          m.id, m.kind, m.subject, m.body, m.status, m.awaiting,
          m.created_at, m.updated_at, m.last_entry_at,
          (m.awaiting = 'admin' and m.status = 'open') as waiting_on_me,
          m.user_id,
          u.name  as user_name,
          u.email as user_email,
          u.image as user_image,
          u.image_key as user_image_key,
          m.product_id,
          pr.title as product_title,
          (select count(*) from public.admin_message_entries e where e.message_id = m.id) as entries_count,
          coalesce((
            select json_agg(json_build_object(
                     'id', e.id, 'author', e.author, 'body', e.body,
                     'at', e.created_at, 'name', ep.name
                   ) order by e.created_at, e.id)
              from public.admin_message_entries e
              left join public.profiles ep on ep.id = e.author_id
             where e.message_id = m.id
          ), '[]'::json) as entries
        from public.admin_messages m
        left join public.profiles u on u.id = m.user_id
        left join public.products pr on pr.id = m.product_id
       where case wanted
               when 'waiting' then m.awaiting = 'admin' and m.status = 'open'
               when 'open'    then m.status = 'open'
               when 'closed'  then m.status = 'closed'
               when 'mine'    then m.awaiting = 'user'
               else true
             end
      ) q
  ), '[]'::json);
end $$;

grant execute on function public.admin_messages_list(text) to authenticated;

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
    'messages', (select count(*) from public.admin_messages where awaiting = 'admin' and status = 'open'),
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

-- =========================================================================
-- ٨. الإعلان بيفضل معروض لحد ما الصفقة تخلص فعلاً
-- =========================================================================
-- الصفقة اللي لسه ماشية مش بتحجز الإعلان: أي حد تاني يقدر يبدأ صفقته،
-- والإعلان بيفضل معروض ومتاح للتواصل. الإعلان بيخرج من السوق بس لما الصفقة
-- تخلص بجد: دفع اتأكد، أو صاحبه قال إنه اتباع / اتأجر / اتستبدل.
--
-- اللي اتشال:
--   * orders_one_live_deal: فهر unique كان بيمنع صفقة تانية على نفس الإعلان.
--   * رفض checkout_start لأي عربة فيها إعلان عليه صفقة حد تاني.
--
-- اللي اتضاف:
--   * settle_listing(): لما صفقة تخلص (أو الإعلان يتقفل)، كل الصفقات التانية
--     المفتوحة على نفس الإعلان بتتقفل، وأصحابها بيوصلهم إشعار بالسبب.
drop index if exists public.orders_one_live_deal;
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
grant execute on function public.checkout_start(bigint[]) to authenticated;

-- ---------------------------------------------------------------------------
-- settle_listing: صفقة كسبت، والباقي بيتقفل ويتقاله ليه.
-- ---------------------------------------------------------------------------
-- بتتنادى من مكانين: الأوردر لما يوصل completed أو paid، والإعلان لما حالته
-- تتغيّر لـ sold / swapped / rented. p_keep_order هو الصفقة اللي كسبت (أو null
-- لو الإعلان اتقفل من صفحة منتجاتي من غير أوردر).
create or replace function public.settle_listing(
  p_product_id bigint,
  p_keep_order bigint default null,
  p_reason text default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  owner_id bigint;
  other    public.orders;
  reason_  text;
  closed   integer := 0;
begin
  select user_id into owner_id from public.products where id = p_product_id;
  reason_ := coalesce(
    nullif(trim(coalesce(p_reason, '')), ''),
    'الإعلان خلص — صفقة تانية تمت عليه'
  );

  for other in
    select * from public.orders
     where product_id = p_product_id
       and (p_keep_order is null or id <> p_keep_order)
       and status in ('created', 'agreed')
     for update
  loop
    update public.orders
       set status = 'cancelled',
           closed_at = now(),
           updated_at = now()
     where id = other.id;

    -- نفس اللي transition_order بيكتبه، عشان الإشعار يطلع من الـtrigger
    -- اللي فوق ومن غير ما نعدّي على شروط الأدمن.
    insert into public.order_events (order_id, from_status, to_status, actor_id, reason)
    values (other.id, other.status, 'cancelled', owner_id, reason_);

    closed := closed + 1;
  end loop;

  return closed;
end $$;

revoke all on function public.settle_listing(bigint, bigint, text) from public, anon, authenticated;

-- صفقة وصلت لآخرها (دفع اتأكد أو اتقفلت كمكتملة): الباقي بيتقفل.
create or replace function public.orders_settle_listing()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status in ('completed', 'paid') and old.status is distinct from new.status then
    perform public.settle_listing(new.product_id, new.id, null);
  end if;
  return new;
end $$;

drop trigger if exists orders_settle_on_finish on public.orders;
create trigger orders_settle_on_finish
  after update on public.orders
  for each row execute function public.orders_settle_listing();

-- صاحب الإعلان قال إنه اتباع / اتأجر / اتستبدل: كل الصفقات المفتوحة بتتقفل.
create or replace function public.products_settle_listing()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.listing_state in ('sold', 'swapped', 'rented')
     and new.listing_state is distinct from old.listing_state then
    perform public.settle_listing(
      new.id,
      null,
      case new.listing_state
        when 'rented' then 'الإعلان اتأجر — صفقتك اتقفلت'
        when 'swapped' then 'الإعلان اتستبدل — صفقتك اتقفلت'
        else 'الإعلان اتباع — صفقتك اتقفلت'
      end
    );
  end if;
  return new;
end $$;

drop trigger if exists products_settle_listing on public.products;
create trigger products_settle_listing
  after update on public.products
  for each row execute function public.products_settle_listing();

-- =========================================================================
-- ٩. الدفع: صفقة تانية على نفس الإعلان مش بتتقبل بعد ما حد دفع
-- =========================================================================
-- الإعلان بقى مفتوح للكل، فممكن اتنين يفتحوا دفع على نفس الإعلان في نفس
-- اللحظة. أول دفعة بتخلص الصفقة، والتانية بتترفض قبل ما تتسجل مدفوعة،
-- والدفعة اللي وصلت فلوسها بتتعلّم إنها محتاجة استرجاع بدل ما تتبلع.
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
  c            public.checkouts;
  o            public.orders;
  expected     bigint;
  paid_orders  integer := 0;
  gone_orders  integer := 0;
  listing_busy boolean;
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

  expected := round(c.amount * 100)::bigint;
  if p_amount_cents is distinct from expected then
    raise exception 'المبلغ اللي رجع من بوابة الدفع مش مطابق: % بدل %',
      p_amount_cents, expected using errcode = '23514';
  end if;

  if c.status = 'paid' then
    return json_build_object('checkout_id', c.id, 'status', 'paid', 'already', true);
  end if;

  if not coalesce(p_success, false) then
    update public.checkouts
       set status = 'failed',
           failure_reason = coalesce(nullif(p_details ->> 'data_message', ''), 'الدفع ماحصلش'),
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
    -- الإعلان خلص أو اتأجر من حد تاني قبل ما الدفعة دي توصل: الأوردر بيتقفل،
    -- والفلوس بتتعلّم إنها محتاجة استرجاع.
    select coalesce(listing_state, 'active') in ('sold', 'swapped')
           or public.listing_rented_out(listing_state, rent_until)
      into listing_busy
      from public.products where id = o.product_id;

    if coalesce(listing_busy, false) then
      perform public.transition_order(o.id, 'cancelled', c.buyer_id, 'الإعلان خلص قبل وصول الدفعة');
      gone_orders := gone_orders + 1;
      continue;
    end if;

    perform public.transition_order(o.id, 'paid', c.buyer_id, 'اتدفعت أونلاين');

    update public.orders set payment_ref = p_transaction_id where id = o.id;

    insert into public.payments
      (order_id, provider, provider_intent_id, provider_event_id, amount, currency, status)
    values
      (o.id, 'paymob', c.provider_intention_id, null, o.amount, o.currency, 'held');

    paid_orders := paid_orders + 1;
  end loop;

  if paid_orders = 0 then
    update public.checkouts
       set failure_reason = case
             when gone_orders > 0 then 'الإعلان خلص قبل الدفعة — محتاجة استرجاع'
             else 'دفعة وصلت من غير أوردرات شغالة — محتاجة استرجاع'
           end
     where id = c.id;
  end if;

  return json_build_object(
    'checkout_id', c.id,
    'status', 'paid',
    'orders_paid', paid_orders,
    'orders_gone', gone_orders
  );
end $$;

-- =========================================================================
-- ١٠. البلاغ: واحد لكل شخص لكل إعلان، وصاحبه بيعرف إيه اللي حصل
-- =========================================================================
-- بلاغ واحد بس من نفس الشخص على نفس الإعلان. المحاولة التانية مش بتعمل صف
-- جديد، بترجّع له إنه بلّغ قبل كده وامتى. حد الخمسة في الساعة لكل شخص لسه
-- شغال زي ما هو، بس على إعلانات مختلفة.

-- الأول: البلاغات المكررة اللي موجودة. بنلزق نصها في أقدم واحد وبعدين بنشيل
-- الزيادة، عشان الفهر الجديد ما يفشلش ومفيش كلام يضيع.
do $$
begin
  if exists (
    select 1 from (
      select product_id, reporter_id
        from public.reports
       where product_id is not null and reporter_id is not null
       group by 1, 2
      having count(*) > 1
    ) d
  ) then
    with ranked as (
      select id, product_id, reporter_id, reason, details,
             first_value(id) over (
               partition by product_id, reporter_id order by created_at, id
             ) as keep_id,
             row_number() over (
               partition by product_id, reporter_id order by created_at, id
             ) as rn
        from public.reports
       where product_id is not null and reporter_id is not null
    ),
    extra as (
      select keep_id,
             string_agg(
               coalesce(reason, '') ||
               case when coalesce(details, '') <> '' then ': ' || details else '' end,
               ' | '
             ) as text
        from ranked
       where rn > 1
       group by keep_id
    )
    update public.reports r
       set details = left(
             coalesce(nullif(r.details, ''), '') ||
             case when coalesce(r.details, '') <> '' then ' | ' else '' end ||
             e.text,
             4000
           )
      from extra e
     where r.id = e.keep_id;

    with ranked as (
      select id,
             row_number() over (
               partition by product_id, reporter_id order by created_at, id
             ) as rn
        from public.reports
       where product_id is not null and reporter_id is not null
    )
    delete from public.reports r
     using ranked
     where r.id = ranked.id and ranked.rn > 1;
  end if;
end $$;

create unique index if not exists reports_one_per_person
  on public.reports (product_id, reporter_id)
  where product_id is not null and reporter_id is not null;

-- بلاغ من البراوزر: بيقول له لو كان بلّغ قبل كده بدل ما يفشل بخطأ قاعدة بيانات.
create or replace function public.file_report(
  p_product_id bigint,
  p_reason text,
  p_details text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me       bigint;
  owner_id bigint;
  existing public.reports;
  new_id   bigint;
  reason_  text;
begin
  me := public.current_profile_id();
  if me is null then
    raise exception 'لازم تسجل الدخول الأول' using errcode = '42501';
  end if;

  select user_id into owner_id from public.products where id = p_product_id;
  if owner_id is null then
    raise exception 'الإعلان مش موجود' using errcode = 'P0002';
  end if;
  if owner_id = me then
    raise exception 'ده إعلانك انت، مش هتبلّغ عنه' using errcode = '42501';
  end if;

  reason_ := nullif(trim(coalesce(p_reason, '')), '');
  if reason_ is null then
    raise exception 'اختار سبب البلاغ' using errcode = '22023';
  end if;

  select * into existing
    from public.reports
   where product_id = p_product_id and reporter_id = me
   order by id
   limit 1;

  if found then
    return json_build_object(
      'already', true,
      'id', existing.id,
      'status', existing.status,
      'at', existing.created_at
    );
  end if;

  insert into public.reports (product_id, reporter_id, reason, details)
  values (p_product_id, me, reason_, left(nullif(trim(coalesce(p_details, '')), ''), 1000))
  returning id into new_id;

  return json_build_object('already', false, 'id', new_id, 'status', 'open');
end $$;

grant execute on function public.file_report(bigint, text, text) to authenticated;

-- قرار الأدمن على البلاغ: بيقفل البلاغ، بينفّذ الإجراء، وبيقول لصاحب البلاغ
-- إيه اللي حصل. p_action واحد من:
--   reviewed  اتشاف ومفيش إجراء
--   removed   الإعلان اتشال
--   blocked   صاحب الإعلان اتحظر
create or replace function public.admin_resolve_report(
  p_report_id bigint,
  p_action text,
  p_reason text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me          bigint;
  rep         public.reports;
  action_     text;
  reason_     text;
  title_      text;
  seller_id   bigint;
  removed     boolean := false;
  blocked     boolean := false;
  head        text;
  line        text;
begin
  if not public.is_admin() then
    raise exception 'الصفحة دي للإدارة بس' using errcode = '42501';
  end if;

  me := public.current_profile_id();
  action_ := lower(nullif(trim(coalesce(p_action, '')), ''));
  if action_ is null or action_ not in ('reviewed', 'removed', 'blocked') then
    action_ := 'reviewed';
  end if;
  reason_ := nullif(trim(coalesce(p_reason, '')), '');

  select * into rep from public.reports where id = p_report_id for update;
  if not found then
    raise exception 'البلاغ مش موجود' using errcode = 'P0002';
  end if;

  select p.title, p.user_id into title_, seller_id
    from public.products p where p.id = rep.product_id;
  title_ := coalesce(title_, 'إعلان');

  if action_ = 'removed' then
    begin
      delete from public.products where id = rep.product_id;
      removed := true;
    exception
      when foreign_key_violation then
        removed := false;
    end;
  elsif action_ = 'blocked' and seller_id is not null then
    update public.profiles set is_blocked = true where id = seller_id;
    blocked := true;
  end if;

  -- الإعلان اللي اتشال بيشيل بلاغاته معاه (on delete cascade)، فبنقفل اللي
  -- لسه موجود بس.
  update public.reports
     set status = 'closed',
         closed_at = now()
   where id = rep.id and status <> 'closed';

  head := case action_
            when 'removed' then case when removed then 'الإعلان اللي بلّغت عنه اتشال' else 'بلاغك اتشاف' end
            when 'blocked' then case when blocked then 'صاحب الإعلان اتحظر' else 'بلاغك اتشاف' end
            else 'بلاغك اتشاف'
          end;

  line := case action_
            when 'removed' then
              case when removed
                then '«' || title_ || '» اتشال من الموقع بعد بلاغك. شكرًا.'
                else '«' || title_ || '» عليه صفقات مفتوحة فمقدرناش نشيله دلوقتي.'
              end
            when 'blocked' then
              case when blocked
                then '«' || title_ || '» — صاحب الإعلان اتحظر بعد بلاغك.'
                else '«' || title_ || '» — البلاغ اتقفل.'
              end
            else '«' || title_ || '» — البلاغ اتشاف ومفيش إجراء اتاخد.'
          end;

  if reason_ is not null then
    line := line || ' ملاحظة الإدارة: ' || left(reason_, 200);
  end if;

  if rep.reporter_id is not null then
    insert into public.notifications (user_id, kind, title, body, link, actor_id, dedupe_key)
    values (
      rep.reporter_id,
      'report',
      head,
      left(line, 400),
      case when removed then '/' else '/product/' || rep.product_id end,
      me,
      'report-done:' || rep.id
    )
    on conflict do nothing;
  end if;

  return json_build_object(
    'id', rep.id,
    'action', action_,
    'removed', removed,
    'blocked', blocked,
    'status', 'closed'
  );
end $$;

grant execute on function public.admin_resolve_report(bigint, text, text) to authenticated;

-- =========================================================================
-- ١١. صفحة المستخدم للأدمن، سجل الإجراءات، وصلاحيات أوسع
-- =========================================================================
-- كل حساب بقى ليه صفحة واحدة الأدمن بيفتحها ويشوف فيها كل حاجة: بياناته،
-- توثيقه، إعلاناته، الصفقات اللي على كل إعلان، البلاغات ضده، وتذاكرته.
--
-- وكل إجراء بغيّر حاجة بيتسجل في public.admin_actions: مين عمله، على مين،
-- إمتى، وليه. عشان بعد شهر يقدر يعرف سبب حظر حساب.
--
-- اللي مش داخل هنا بقصد: مفيش أي إجراء بيمسك فلوس (استرجاع أو صرف)، ومفيش
-- تعديل على إعلان حد أو أسعاره، ومفيش حذف حساب، ومفيش تغيير صلاحية أدمن
-- تاني. الأدمن بيدير المحتوى والحسابات، مش الفلوس.

-- ------------------------------------------------------------------ السجل --
create table if not exists public.admin_actions (
  id          bigserial primary key,
  admin_id    bigint references public.profiles(id) on delete set null,
  target_id   bigint references public.profiles(id) on delete set null,
  action      text not null,
  target_type text,
  target_ref  bigint,
  reason      text,
  created_at  timestamptz not null default now()
);

create index if not exists admin_actions_target_idx
  on public.admin_actions (target_id, created_at desc);
create index if not exists admin_actions_created_idx
  on public.admin_actions (created_at desc);

alter table public.admin_actions enable row level security;
drop policy if exists "admins read the action log" on public.admin_actions;
create policy "admins read the action log" on public.admin_actions
  for select using (public.is_admin());
revoke all on public.admin_actions from anon, authenticated;
grant select on public.admin_actions to authenticated;

create or replace function public.admin_log(
  p_action text,
  p_target_id bigint,
  p_target_type text default null,
  p_target_ref bigint default null,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.admin_actions (admin_id, target_id, action, target_type, target_ref, reason)
  values (
    public.current_profile_id(),
    p_target_id,
    p_action,
    p_target_type,
    p_target_ref,
    nullif(trim(coalesce(p_reason, '')), '')
  );
end $$;

revoke all on function public.admin_log(text, bigint, text, bigint, text) from public, anon, authenticated;

-- ------------------------------------------------------- إعلان مخفي -------
-- «شيل الإعلان من الموقع من غير ما تمسحه»: بيختفي من كل القوائم والبحث،
-- ويفضل موجود لصاحبه في منتجاتي وللأدمن.
alter table public.products add column if not exists is_hidden boolean not null default false;

create index if not exists products_hidden_idx
  on public.products (is_hidden) where is_hidden;

-- ---------------------------------------------------- نوع رسالة الإدارة ---
alter table public.admin_messages drop constraint if exists admin_messages_kind_check;
alter table public.admin_messages
  add constraint admin_messages_kind_check
  check (kind in ('complaint', 'suggestion', 'question', 'admin'));

-- ------------------------------------------------------- صفحة المستخدم -----
-- كل حاجة عن حساب واحد، في نداء واحد.
create or replace function public.admin_user_page(p_profile_id bigint)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  u public.profiles;
begin
  if not public.is_admin() then
    raise exception 'الصفحة دي للإدارة بس' using errcode = '42501';
  end if;

  select * into u from public.profiles where id = p_profile_id;
  if not found then
    raise exception 'المستخدم مش موجود' using errcode = 'P0002';
  end if;

  return json_build_object(
    'user', json_build_object(
      'id', u.id,
      'name', u.name,
      'email', u.email,
      'phone_number', u.phone_number,
      'city', u.city,
      'image', u.image,
      'image_key', u.image_key,
      'is_admin', coalesce(u.is_admin, false),
      'is_blocked', coalesce(u.is_blocked, false),
      'is_verified', coalesce(u.is_verified, false) or coalesce(u.phone_verified, false),
      'verification_status', coalesce(u.verification_status, 'none'),
      'verification_reason', u.verification_reason,
      'verification_requested_at', u.verification_requested_at,
      'created_at', u.created_at
    ),
    'stats', json_build_object(
      'listings', (select count(*) from public.products p where p.user_id = u.id),
      'live_listings', (select count(*) from public.products p
                         where p.user_id = u.id
                           and coalesce(p.listing_state, 'active') = 'active'
                           and not coalesce(p.is_hidden, false)),
      'deals', (select count(*) from public.orders o
                 where o.buyer_id = u.id or o.seller_id = u.id),
      'open_deals', (select count(*) from public.orders o
                      where (o.buyer_id = u.id or o.seller_id = u.id)
                        and o.status in ('created', 'agreed', 'paid', 'disputed')),
      'reports', (select count(*) from public.reports r
                   where r.product_id in (select id from public.products p where p.user_id = u.id)),
      'tickets', (select count(*) from public.admin_messages m where m.user_id = u.id),
      'open_tickets', (select count(*) from public.admin_messages m
                        where m.user_id = u.id and m.status = 'open')
    ),
    'listings', coalesce((
      select json_agg(row_to_json(l) order by l.created_at desc)
        from (
          select
            p.id, p.title, p.price, p.city, p.image, p.image_key,
            coalesce(p.listing_state, 'active') as listing_state,
            p.rent_until,
            coalesce(p.is_hidden, false) as is_hidden,
            p.created_at,
            (select count(*) from public.orders o where o.product_id = p.id) as deals_count,
            (select count(*) from public.orders o
              where o.product_id = p.id and o.status in ('created','agreed','paid','disputed')) as open_deals,
            coalesce((
              select json_agg(json_build_object(
                       'id', o.id,
                       'status', o.status,
                       'deal', o.deal,
                       'amount', o.amount,
                       'created_at', o.created_at,
                       'updated_at', o.updated_at,
                       'closed_at', o.closed_at,
                       'buyer_id', o.buyer_id,
                       'buyer_name', b.name,
                       'seller_id', o.seller_id,
                       'seller_name', s.name
                     ) order by o.created_at desc)
                from public.orders o
                left join public.profiles b on b.id = o.buyer_id
                left join public.profiles s on s.id = o.seller_id
               where o.product_id = p.id
            ), '[]'::json) as orders
          from public.products p
         where p.user_id = u.id
        ) l
    ), '[]'::json),
    'reports', coalesce((
      select json_agg(row_to_json(r) order by r.created_at desc)
        from (
          select rep.id, rep.reason, rep.details, rep.status, rep.created_at,
                 rep.product_id, pr.title as product_title,
                 rp.name as reporter_name
            from public.reports rep
            left join public.products pr on pr.id = rep.product_id
            left join public.profiles rp on rp.id = rep.reporter_id
           where rep.product_id in (select id from public.products p where p.user_id = u.id)
        ) r
    ), '[]'::json),
    'tickets', coalesce((
      select json_agg(row_to_json(tk) order by tk.last_entry_at desc)
        from (
          select m.id, m.kind, m.subject, m.status, m.awaiting,
                 m.created_at, m.last_entry_at, m.product_id,
                 pr.title as product_title,
                 (select count(*) from public.admin_message_entries e where e.message_id = m.id) as entries_count
            from public.admin_messages m
            left join public.products pr on pr.id = m.product_id
           where m.user_id = u.id
        ) tk
    ), '[]'::json),
    'actions', coalesce((
      select json_agg(row_to_json(a) order by a.created_at desc)
        from (
          select act.id, act.action, act.target_type, act.target_ref, act.reason,
                 act.created_at, ad.name as admin_name
            from public.admin_actions act
            left join public.profiles ad on ad.id = act.admin_id
           where act.target_id = u.id
        ) a
    ), '[]'::json)
  );
end $$;

grant execute on function public.admin_user_page(bigint) to authenticated;

-- --------------------------------------------------- رسالة عن إعلان ------
-- نفس نظام التذاكر، بس الأدمن هو اللي بيبدأها، والتذكرة مربوطة بالإعلان
-- عشان تبان في صندوق صاحبها وهي بتتكلم عن الإعلان ده.
create or replace function public.admin_send_message(
  p_user_id bigint,
  p_product_id bigint default null,
  p_subject text default null,
  p_body text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me       bigint;
  body_    text;
  subject_ text;
  ticket   bigint;
  entry    bigint;
  title_   text;
begin
  if not public.is_admin() then
    raise exception 'الصفحة دي للإدارة بس' using errcode = '42501';
  end if;

  me := public.current_profile_id();
  body_ := nullif(trim(coalesce(p_body, '')), '');
  if body_ is null then
    raise exception 'اكتب الرسالة الأول' using errcode = '22023';
  end if;

  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'المستخدم مش موجود' using errcode = 'P0002';
  end if;

  if p_product_id is not null then
    select title into title_ from public.products where id = p_product_id;
  end if;

  subject_ := nullif(trim(coalesce(p_subject, '')), '');
  if subject_ is null then
    subject_ := case when title_ is not null
                     then 'بخصوص إعلانك «' || title_ || '»'
                     else 'رسالة من الإدارة'
                   end;
  end if;
  subject_ := left(subject_, 120);

  select id into ticket
    from public.admin_messages
   where user_id = p_user_id
     and status = 'open'
     and lower(btrim(subject)) = lower(btrim(subject_))
   order by id desc
   limit 1;

  if ticket is null then
    insert into public.admin_messages (user_id, kind, subject, body, product_id, status, awaiting)
    values (p_user_id, 'admin', subject_, left(body_, 4000), p_product_id, 'open', 'user')
    returning id into ticket;
  else
    update public.admin_messages
       set awaiting = 'user', status = 'open', updated_at = now(), last_entry_at = now(),
           product_id = coalesce(product_id, p_product_id)
     where id = ticket;
  end if;

  insert into public.admin_message_entries (message_id, author, author_id, body)
  values (ticket, 'admin', me, left(body_, 4000))
  returning id into entry;

  insert into public.notifications (user_id, kind, title, body, link, actor_id, dedupe_key)
  values (
    p_user_id,
    'admin',
    'رسالة من الإدارة',
    left(subject_ || ' — ' || body_, 200),
    '/profile/messages',
    me,
    'admin-entry:' || entry || ':' || p_user_id
  );

  perform public.admin_log('message', p_user_id, 'product', p_product_id, subject_);

  return json_build_object('id', ticket, 'entry', entry, 'status', 'open', 'awaiting', 'user');
end $$;

grant execute on function public.admin_send_message(bigint, bigint, text, text) to authenticated;

-- ------------------------------------------------------- إجراءات الأدمن ----
-- كل واحدة بتعمل الحاجة وبتسجلها في نفس اللحظة.

create or replace function public.admin_set_blocked(
  p_profile_id bigint,
  p_blocked boolean,
  p_reason text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'الصفحة دي للإدارة بس' using errcode = '42501';
  end if;

  update public.profiles
     set is_blocked = coalesce(p_blocked, false)
   where id = p_profile_id;
  if not found then
    raise exception 'المستخدم مش موجود' using errcode = 'P0002';
  end if;

  perform public.admin_log(
    case when coalesce(p_blocked, false) then 'block' else 'unblock' end,
    p_profile_id, 'profile', p_profile_id, p_reason
  );

  return json_build_object('id', p_profile_id, 'is_blocked', coalesce(p_blocked, false));
end $$;

grant execute on function public.admin_set_blocked(bigint, boolean, text) to authenticated;

create or replace function public.admin_set_verified(
  p_profile_id bigint,
  p_verified boolean,
  p_reason text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'الصفحة دي للإدارة بس' using errcode = '42501';
  end if;

  perform set_config('chatbroker.verification', 'on', true);

  update public.profiles
     set is_verified = coalesce(p_verified, false),
         verification_status = case when coalesce(p_verified, false) then 'approved' else 'none' end,
         verification_reason = case when coalesce(p_verified, false) then verification_reason else null end,
         verification_reviewed_at = now(),
         verification_reviewed_by = public.current_profile_id()
   where id = p_profile_id;
  if not found then
    raise exception 'المستخدم مش موجود' using errcode = 'P0002';
  end if;

  perform public.admin_log(
    case when coalesce(p_verified, false) then 'verify' else 'unverify' end,
    p_profile_id, 'profile', p_profile_id, p_reason
  );

  return json_build_object('id', p_profile_id, 'is_verified', coalesce(p_verified, false));
end $$;

grant execute on function public.admin_set_verified(bigint, boolean, text) to authenticated;

create or replace function public.admin_set_hidden(
  p_product_id bigint,
  p_hidden boolean,
  p_reason text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  owner_id bigint;
begin
  if not public.is_admin() then
    raise exception 'الصفحة دي للإدارة بس' using errcode = '42501';
  end if;

  update public.products
     set is_hidden = coalesce(p_hidden, false)
   where id = p_product_id
  returning user_id into owner_id;

  if owner_id is null then
    raise exception 'الإعلان مش موجود' using errcode = 'P0002';
  end if;

  perform public.admin_log(
    case when coalesce(p_hidden, false) then 'hide_listing' else 'unhide_listing' end,
    owner_id, 'product', p_product_id, p_reason
  );

  return json_build_object('id', p_product_id, 'is_hidden', coalesce(p_hidden, false));
end $$;

grant execute on function public.admin_set_hidden(bigint, boolean, text) to authenticated;

create or replace function public.admin_delete_listing(
  p_product_id bigint,
  p_reason text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  owner_id bigint;
  removed  boolean := false;
begin
  if not public.is_admin() then
    raise exception 'الصفحة دي للإدارة بس' using errcode = '42501';
  end if;

  select user_id into owner_id from public.products where id = p_product_id;
  if owner_id is null then
    raise exception 'الإعلان مش موجود' using errcode = 'P0002';
  end if;

  begin
    delete from public.products where id = p_product_id;
    removed := true;
  exception
    when foreign_key_violation then
      removed := false;
  end;

  if removed then
    perform public.admin_log('delete_listing', owner_id, 'product', p_product_id, p_reason);
  else
    -- فيه صفقات مفتوحة، فبنخفيه بدل ما نمسحه.
    update public.products set is_hidden = true where id = p_product_id;
    perform public.admin_log('hide_listing', owner_id, 'product', p_product_id,
      coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'الإعلان عليه صفقات، فاتخفى بدل ما يتمسح'));
  end if;

  return json_build_object('id', p_product_id, 'removed', removed, 'hidden', not removed);
end $$;

grant execute on function public.admin_delete_listing(bigint, text) to authenticated;

-- قفل صفقة: بيستخدم transition_order عشان الحركة تتسجل في مسار الصفقة
-- والإشعارات تطلع زي أي حركة تانية.
create or replace function public.admin_close_order(
  p_order_id bigint,
  p_reason text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  o       public.orders;
  reason_ text;
begin
  if not public.is_admin() then
    raise exception 'الصفحة دي للإدارة بس' using errcode = '42501';
  end if;

  select * into o from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'الصفقة مش موجودة' using errcode = 'P0002';
  end if;
  if o.status in ('completed', 'cancelled') then
    return json_build_object('id', o.id, 'status', o.status, 'already', true);
  end if;

  reason_ := coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'قفلها الأدمن');

  update public.orders
     set status = 'cancelled',
         closed_at = now(),
         updated_at = now()
   where id = o.id;

  insert into public.order_events (order_id, from_status, to_status, actor_id, reason)
  values (o.id, o.status, 'cancelled', public.current_profile_id(), reason_);

  perform public.admin_log('close_order', o.seller_id, 'order', o.id, reason_);

  return json_build_object('id', o.id, 'status', 'cancelled', 'already', false);
end $$;

grant execute on function public.admin_close_order(bigint, text) to authenticated;

-- سجل الإجراءات، لصفحة واحد أو للكل.
create or replace function public.admin_actions_list(
  p_profile_id bigint default null,
  p_limit int default 50
)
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
    select json_agg(row_to_json(q) order by q.created_at desc)
      from (
        select act.id, act.action, act.target_type, act.target_ref, act.reason,
               act.created_at, act.target_id,
               ad.name as admin_name,
               tg.name as target_name
          from public.admin_actions act
          left join public.profiles ad on ad.id = act.admin_id
          left join public.profiles tg on tg.id = act.target_id
         where p_profile_id is null or act.target_id = p_profile_id
         order by act.created_at desc
         limit greatest(1, least(coalesce(p_limit, 50), 200))
      ) q
  ), '[]'::json);
end $$;

grant execute on function public.admin_actions_list(bigint, int) to authenticated;

-- البحث بقى بيخفي الإعلانات المخفية كمان.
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
      and not coalesce(p.is_hidden, false)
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

-- =========================================================================
-- ١٢. التوثيق والحظر: مصدر واحد للحقيقة، والحظر بيمنع فعلًا
-- =========================================================================
-- المشكلة اللي ظهرت: «شلت التوثيق ولسه موثّق»، و«حظرت حساب ولسه بيدخل».
-- السبب إن الحقيقة كانت في مكانين: is_verified و verification_status، وكل
-- كاتب كان بيكتب واحد منهم. والحظر كان بس بيقفل الكتابة على كام جدول، والباقي
-- زي ما هو.
--
-- الحل هنا:
--   * verification_status هو المصدر، و is_verified مرآة بتتكتب من trigger.
--     أي حد يكتب في أي واحد فيهم، التاني بيتظبط معاه. كل القارئين (الكارت،
--     اسم البايع، البروفايل، طابور الأدمن، حد الـ٣ إعلانات) بيقروا is_verified
--     فمستحيل يتناقضوا.
--   * الحظر بقى بيمنع الكتابة على الجداول اللي بتعمل حاجة (إعلانات، محادثات،
--     رسايل، مفضلة، تقييمات، بلاغات، أوردرات) من السيرفر نفسه، ومش من الواجهة،
--     وكمان بيحاول يقفل الحساب في auth نفسه فميعرفش يجدد توكن.

-- ---------------------------------------------------- ١٢أ. التوثيق --------
-- الأول بنظبط الموجود: التوثيق اللي اتشال بالإيد ولسه الحالة approved بيتحول
-- none، والحالة approved اللي is_verified بتاعها false بيترجع true.
update public.profiles
   set verification_status = 'none'
 where verification_status = 'approved' and not coalesce(is_verified, false);

update public.profiles
   set verification_status = 'approved'
 where verification_status <> 'approved' and coalesce(is_verified, false);

-- الحارس القديم كان بيوقف is_verified لوحده؛ دلوقتي المرآة هي اللي بتحكم.
drop trigger if exists profiles_guard_is_verified on public.profiles;

create or replace function public.sync_profile_verified()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.verification_status := coalesce(new.verification_status, 'none');
  new.is_verified := new.verification_status = 'approved';
  return new;
end $$;

drop trigger if exists profiles_sync_verified on public.profiles;
create trigger profiles_sync_verified
  before insert or update on public.profiles
  for each row execute function public.sync_profile_verified();

-- ------------------------------------------------------- ١٢ب. الحظر ------
create or replace function public.guard_blocked_actor()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null
     and coalesce(
           (select p.is_blocked from public.profiles p where p.auth_id = auth.uid()),
           false
         ) then
    raise exception 'الحساب ده محظور. مش هتقدر تنشر ولا تبعت ولا تتعامل لحد ما الإدارة تشيل الحظر.'
      using errcode = '42501';
  end if;
  return new;
end $$;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'products', 'conversations', 'messages', 'favorites',
    'reviews', 'reports', 'orders'
  ] loop
    if exists (select 1 from pg_tables where schemaname = 'public' and tablename = tbl) then
      execute format('drop trigger if exists %I on public.%I', 'blocked_no_write_' || tbl, tbl);
      execute format(
        'create trigger %I before insert or update on public.%I
           for each row execute function public.guard_blocked_actor()',
        'blocked_no_write_' || tbl, tbl
      );
    end if;
  end loop;
end $$;

-- الحظر بقى بيقفل الحساب في auth كمان، فمش هيقدر يجدد توكن ولا يدخل تاني.
-- لو الدالة مش مسموح لها تلمس auth.users، الحظر بيفضل شغال بالtrigger اللي فوق.
create or replace function public.admin_set_blocked(
  p_profile_id bigint,
  p_blocked boolean,
  p_reason text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  auth_id_ uuid;
begin
  if not public.is_admin() then
    raise exception 'الصفحة دي للإدارة بس' using errcode = '42501';
  end if;

  update public.profiles
     set is_blocked = coalesce(p_blocked, false)
   where id = p_profile_id
  returning auth_id into auth_id_;

  if auth_id_ is null then
    raise exception 'المستخدم مش موجود' using errcode = 'P0002';
  end if;

  begin
    if coalesce(p_blocked, false) then
      update auth.users set banned_until = 'infinity' where id = auth_id_;
    else
      update auth.users set banned_until = null where id = auth_id_;
    end if;
  exception
    when insufficient_privilege then
      null;
    when undefined_column then
      null;
    when others then
      null;
  end;

  perform public.admin_log(
    case when coalesce(p_blocked, false) then 'block' else 'unblock' end,
    p_profile_id, 'profile', p_profile_id, p_reason
  );

  return json_build_object(
    'id', p_profile_id,
    'is_blocked', coalesce(p_blocked, false),
    'auth_banned', exists (
      select 1 from auth.users u
       where u.id = auth_id_ and u.banned_until is not null
    )
  );
end $$;

grant execute on function public.admin_set_blocked(bigint, boolean, text) to authenticated;

-- =========================================================================
-- ١٣. بيانات التواصل للأدمن: الإيميل والموبايل في القايمة والبحث
-- =========================================================================
-- الأدمن لازم يقدر يوصل لصاحب الحساب. القايمة بقت بترجّع الموبايل كمان،
-- والبحث بيطابق الاسم أو الإيميل أو الموبايل. الحقول دي متاحة للأدمن بس:
-- الدالة محمية بـis_admin()، وقراءة profiles للباقي مقفولة على الأعمدة
-- العامة (supabase/privacy-limits-and-llm.sql).
drop function if exists public.admin_search_users(text, int);

create or replace function public.admin_search_users(
  p_query text default null,
  p_limit int default 20
)
returns table (
  id bigint,
  name text,
  email text,
  phone_number text,
  image text,
  image_key text,
  is_admin boolean,
  is_blocked boolean,
  is_verified boolean,
  phone_verified boolean,
  created_at timestamptz,
  listings_count bigint,
  reports_count bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  q     text := btrim(coalesce(p_query, ''));
  digits text := regexp_replace(coalesce(p_query, ''), '\D', '', 'g');
  cap   int := least(greatest(coalesce(p_limit, 20), 1), 50);
begin
  if not public.is_admin() then
    raise exception 'الصفحة دي للمشرف بس.' using errcode = '42501';
  end if;

  return query
  select
    p.id,
    p.name,
    p.email,
    p.phone_number,
    p.image,
    p.image_key,
    coalesce(p.is_admin, false),
    coalesce(p.is_blocked, false),
    coalesce(p.is_verified, false),
    coalesce(p.phone_verified, false),
    p.created_at,
    (select count(*) from public.products pr where pr.user_id = p.id),
    (
      select count(*)
      from public.reports r
      join public.products pr on pr.id = r.product_id
      where pr.user_id = p.id
    )
  from public.profiles p
  where p.auth_id is not null
    and (
      q = ''
      or p.name ilike '%' || q || '%'
      or coalesce(p.email, '') ilike '%' || q || '%'
      or coalesce(p.phone_number, '') ilike '%' || q || '%'
      or (length(digits) >= 4 and regexp_replace(coalesce(p.phone_number, ''), '\D', '', 'g') like '%' || digits || '%')
    )
  order by p.created_at desc, p.id desc
  limit cap;
end $$;

grant execute on function public.admin_search_users(text, int) to authenticated;

-- =========================================================================
-- ١٤. المحافظة على الحساب نفسه
-- =========================================================================
-- التسجيل بقى بياخد المحافظة، وبتتخزن على profiles.city مش على الإعلان بس،
-- عشان الأدمن يشوفها في القايمة وفي صفحة الشخص ويقدر يفلتر بيها بعدين.
-- نفس ليستة المحافظات اللي الإعلانات بتستخدمها، فهي واحدة في المكانين.
alter table public.profiles add column if not exists city text;

grant select (city) on public.profiles to authenticated;

-- التسجيل بيمرّر المحافظة في بيانات المستخدم، وhandle_new_user بيكتبها.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (auth_id, name, email, phone_number, city)
  values (
    new.id,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'name', ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'مستخدم'
    ),
    new.email,
    nullif(new.raw_user_meta_data ->> 'phone_number', ''),
    nullif(btrim(coalesce(new.raw_user_meta_data ->> 'city', '')), '')
  )
  on conflict (auth_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- صفحة الحساب بتقرا المدينة من نفس الـview.
-- مهم: create or replace view مابيغيرش ترتيب الأعمدة ولا اسم عمود قديم.
-- عشان كده بنمسح الـview ونعيد بناءه، فالترتيب القديم مش فارق.
-- (المدينة في الآخر برضه، عشان أي حد بيعمل select بالاسم يفضل شغال.)
drop view if exists public.my_profile;
create view public.my_profile as
select
  p.id,
  p.auth_id,
  p.name,
  p.email,
  p.phone_number,
  p.image,
  p.image_key,
  p.is_admin,
  p.is_blocked,
  p.can_view_dashboard,
  p.created_at,
  p.city
from public.profiles p
where p.auth_id = auth.uid();

comment on view public.my_profile is
  'The signed-in person''s own profiles row, contact details included. The profiles table itself no longer exposes email or phone_number to the API.';

revoke all on public.my_profile from public, anon, authenticated;
grant select on public.my_profile to authenticated;

-- القايمة بقت بترجّع المدينة كمان.
drop function if exists public.admin_search_users(text, int);

create or replace function public.admin_search_users(
  p_query text default null,
  p_limit int default 20
)
returns table (
  id bigint,
  name text,
  email text,
  phone_number text,
  city text,
  image text,
  image_key text,
  is_admin boolean,
  is_blocked boolean,
  is_verified boolean,
  phone_verified boolean,
  created_at timestamptz,
  listings_count bigint,
  reports_count bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  q      text := btrim(coalesce(p_query, ''));
  digits text := regexp_replace(coalesce(p_query, ''), '\D', '', 'g');
  cap    int := least(greatest(coalesce(p_limit, 20), 1), 50);
begin
  if not public.is_admin() then
    raise exception 'الصفحة دي للمشرف بس.' using errcode = '42501';
  end if;

  return query
  select
    p.id,
    p.name,
    p.email,
    p.phone_number,
    p.city,
    p.image,
    p.image_key,
    coalesce(p.is_admin, false),
    coalesce(p.is_blocked, false),
    coalesce(p.is_verified, false),
    coalesce(p.phone_verified, false),
    p.created_at,
    (select count(*) from public.products pr where pr.user_id = p.id),
    (
      select count(*)
      from public.reports r
      join public.products pr on pr.id = r.product_id
      where pr.user_id = p.id
    )
  from public.profiles p
  where p.auth_id is not null
    and (
      q = ''
      or p.name ilike '%' || q || '%'
      or coalesce(p.email, '') ilike '%' || q || '%'
      or coalesce(p.phone_number, '') ilike '%' || q || '%'
      or coalesce(p.city, '') ilike '%' || q || '%'
      or (length(digits) >= 4 and regexp_replace(coalesce(p.phone_number, ''), '\D', '', 'g') like '%' || digits || '%')
    )
  order by p.created_at desc, p.id desc
  limit cap;
end $$;

grant execute on function public.admin_search_users(text, int) to authenticated;

-- =========================================================================
-- ١٥) عدّاد المشاهدات + لوحة البائع
--
-- العدّاد بيتحسب على السيرفر: الزائر بيتحسب مرة واحدة لكل إعلان في اليوم،
-- والتكرار أو الريفريش مش بيزوّده. اللي بنحفظه مش الزائر، بنحفظ بصمة (md5)
-- لمعرّفه — الحساب لو داخل، أو رقم عشوائي المتصفح بيحتفظ بيه للغرض ده بس —
-- ومعاها اليوم والإعلان. مفيش IP ومفيش أي حاجة تانية بتتخزن.
-- =========================================================================
create table if not exists public.product_views (
  product_id   bigint not null references public.products(id) on delete cascade,
  day          date not null default current_date,
  visitor_hash text not null,
  created_at   timestamptz not null default now(),
  primary key (product_id, day, visitor_hash)
);

create index if not exists product_views_day_idx on public.product_views (day);

alter table public.product_views enable row level security;
revoke all on public.product_views from public, anon, authenticated;

comment on table public.product_views is
  'One row per listing, day and hashed visitor. Read only through public.seller_dashboard(); the raw table is closed to the API.';

drop function if exists public.product_view(bigint, text);

create or replace function public.product_view(p_id bigint, p_visitor text default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner bigint;
  v_me bigint;
  v_key text;
  v_views bigint;
  v_rows int := 0;
begin
  select p.user_id into v_owner from public.products p where p.id = p_id;
  if v_owner is null then
    return json_build_object('ok', false, 'counted', false, 'views', 0);
  end if;

  select pr.id into v_me from public.profiles pr where pr.auth_id = auth.uid() limit 1;

  -- صاحب الإعلان اللي بيفتح إعلانه مش زائر.
  if v_me is not null and v_me = v_owner then
    select count(*) into v_views from public.product_views where product_id = p_id;
    return json_build_object('ok', true, 'counted', false, 'views', v_views);
  end if;

  v_key := coalesce(auth.uid()::text, nullif(btrim(coalesce(p_visitor, '')), ''));
  if v_key is null or length(v_key) > 120 then
    select count(*) into v_views from public.product_views where product_id = p_id;
    return json_build_object('ok', true, 'counted', false, 'views', v_views);
  end if;

  insert into public.product_views (product_id, day, visitor_hash)
  values (p_id, current_date, md5(v_key))
  on conflict (product_id, day, visitor_hash) do nothing;
  get diagnostics v_rows = row_count;

  -- صفوف الأيام اللي فاتت مش محتاجة تفضل: بتتشال مع كل زيارة جديدة.
  delete from public.product_views
   where product_id = p_id and day < current_date - 120;

  select count(*) into v_views from public.product_views where product_id = p_id;
  return json_build_object('ok', true, 'counted', v_rows > 0, 'views', v_views);
end $$;

grant execute on function public.product_view(bigint, text) to anon, authenticated;

-- -------------------------------------------------------------------------
-- لوحة البائع: بيانات صاحب الحساب نفسه بس، من غير أي فلاج أدمن.
-- -------------------------------------------------------------------------
drop function if exists public.seller_dashboard();

create or replace function public.seller_dashboard()
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  me bigint;
  result json;
begin
  select p.id into me from public.profiles p where p.auth_id = auth.uid() limit 1;
  if me is null then
    raise exception 'unauthorized';
  end if;

  select json_build_object(
    'seller', (
      select json_build_object(
        'id', p.id, 'name', p.name, 'image', p.image, 'image_key', p.image_key,
        'verified', p.is_verified, 'created_at', p.created_at
      )
      from public.profiles p where p.id = me
    ),
    'totals', json_build_object(
      'listings', (select count(*) from public.products p where p.user_id = me),
      'live', (
        select count(*) from public.products p
        where p.user_id = me
          and coalesce(p.listing_state, 'active') not in ('sold', 'swapped')
          and coalesce(p.is_hidden, false) = false
      ),
      'views', (
        select count(*) from public.product_views v
        join public.products p on p.id = v.product_id
        where p.user_id = me
      ),
      'favorites', (
        select count(*) from public.favorites f
        join public.products p on p.id = f.product_id
        where p.user_id = me
      ),
      'conversations', (select count(*) from public.conversations c where c.seller_id = me),
      'messages', (
        select count(*) from public.messages m
        join public.conversations c on c.id = m.conversation_id
        where c.seller_id = me
      ),
      'unread', (
        select count(*) from public.messages m
        join public.conversations c on c.id = m.conversation_id
        where c.seller_id = me and m.sender_id <> me and m.read_at is null
      ),
      'deals_open', (
        select count(*) from public.orders o
        where o.seller_id = me and o.status in ('created', 'agreed', 'disputed', 'paid', 'held')
      ),
      'deals_done', (
        select count(*) from public.orders o
        where o.seller_id = me and o.status in ('completed', 'released')
      ),
      'reviews', (
        select count(*) from public.reviews r
        join public.products p on p.id = r.product_id
        where p.user_id = me
      ),
      'rating', (
        select coalesce(round(avg(r.rate)::numeric, 1), 0)
        from public.reviews r
        join public.products p on p.id = r.product_id
        where p.user_id = me
      )
    ),
    'listings', (
      select coalesce(json_agg(row_to_json(t) order by t.created_at desc), '[]'::json)
      from (
        select
          p.id, p.title, p.image, p.image_key, p.price, p.city,
          coalesce(p.listing_state, 'active') as state,
          p.created_at,
          (select count(*) from public.product_views v where v.product_id = p.id) as views,
          (select count(*) from public.favorites f where f.product_id = p.id) as favorites,
          (select count(*) from public.conversations c where c.product_id = p.id) as conversations,
          (select count(*) from public.messages m
             join public.conversations c2 on c2.id = m.conversation_id
            where c2.product_id = p.id) as messages,
          (select count(*) from public.orders o
            where o.product_id = p.id and o.status in ('created','agreed','disputed','paid','held')) as deals_open,
          (select count(*) from public.orders o
            where o.product_id = p.id and o.status in ('completed','released')) as deals_done
        from public.products p
        where p.user_id = me
      ) t
    ),
    'top_listings', (
      select coalesce(json_agg(row_to_json(t) order by t.views desc), '[]'::json)
      from (
        select p.id, p.title,
               (select count(*) from public.product_views v where v.product_id = p.id) as views
        from public.products p
        where p.user_id = me
        order by 3 desc, p.created_at desc
        limit 5
      ) t
    ),
    'monthly', (
      select coalesce(json_agg(row_to_json(t) order by t.month), '[]'::json)
      from (
        select
          to_char(m.month, 'YYYY-MM') as month,
          (select count(*) from public.product_views v
             join public.products p on p.id = v.product_id
            where p.user_id = me and date_trunc('month', v.day) = m.month) as views,
          (select count(*) from public.messages msg
             join public.conversations c on c.id = msg.conversation_id
            where c.seller_id = me and date_trunc('month', msg.created_at) = m.month) as messages,
          (select count(*) from public.conversations c
            where c.seller_id = me and date_trunc('month', c.created_at) = m.month) as chats
        from (
          select generate_series(
            date_trunc('month', now()) - interval '5 months',
            date_trunc('month', now()),
            interval '1 month'
          ) as month
        ) m
      ) t
    ),
    'deals', json_build_object(
      'by_status', (
        select coalesce(json_agg(row_to_json(t) order by t.count desc), '[]'::json)
        from (
          select o.status, count(*) as count
          from public.orders o where o.seller_id = me group by o.status
        ) t
      )
    ),
    'recent_reviews', (
      select coalesce(json_agg(row_to_json(t) order by t.created_at desc), '[]'::json)
      from (
        select r.author_name, r.rate, r.title, r.description, r.created_at, p.title as product_title
        from public.reviews r
        join public.products p on p.id = r.product_id
        where p.user_id = me
        order by r.created_at desc
        limit 5
      ) t
    )
  ) into result;

  return result;
end $$;

grant execute on function public.seller_dashboard() to authenticated;
revoke all on function public.seller_dashboard() from public, anon;


-- =========================================================================
-- ١٦) فلاتر البحث: محافظة، سعر، حالة، نوع العرض، وترتيب
--
-- كل الفلترة بتحصل جوه الدالة على السيرفر، فالنتايج صح مع الـpaging، ونفس
-- الدالة بتخدم البحث النصي المتسامح مع الأخطاء زي ما هو.
-- =========================================================================
alter table public.products add column if not exists condition text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.products'::regclass
      and conname = 'products_condition_check'
  ) then
    alter table public.products
      add constraint products_condition_check
      check (condition is null or condition in ('new', 'used'));
  end if;
end $$;

create index if not exists products_condition_idx on public.products (condition);
create index if not exists products_city_idx on public.products (city);
create index if not exists products_price_idx on public.products (price);

-- الدالة القديمة ليها توقيع تاني، فلازم تتمسح الأول.
drop function if exists public.search_products(text, int, int);

create or replace function public.search_products(
  q text,
  page_size int default 12,
  page int default 1,
  city text default null,
  min_price numeric default null,
  max_price numeric default null,
  p_condition text default null,
  deal text default null,
  sort text default null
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
  wanted as (
    select
      (select raw from term) as raw,
      (select tsq from term) as tsq,
      nullif(trim(coalesce(city, '')), '') as city,
      min_price as min_price,
      max_price as max_price,
      nullif(trim(coalesce(p_condition, '')), '') as cond,
      nullif(trim(coalesce(deal, '')), '') as deal,
      lower(nullif(trim(coalesce(sort, '')), '')) as sort
  ),
  hits as (
    select
      p.*,
      seller_profile.is_verified as seller_verified,
      greatest(
        ts_rank_cd(p.search_vector, w.tsq),
        similarity(p.title, w.raw)
      ) as rank
    from public.products p
    left join public.profiles seller_profile on seller_profile.id = p.user_id
    cross join wanted w
    where coalesce(p.listing_state, 'active') not in ('sold', 'swapped')
      and not coalesce(p.is_hidden, false)
      and coalesce(seller_profile.is_blocked, false) = false
      -- النص: لو مفيش كلمة مكتوبة، الفلاتر لوحدها هي اللي بتشغّل البحث
      and (
        w.raw = ''
        or p.search_vector @@ w.tsq
        or p.title ilike '%' || w.raw || '%'
        or p.description ilike '%' || w.raw || '%'
        or similarity(p.title, w.raw) > 0.25
      )
      and (w.city is null or p.city = w.city or p.city like w.city || '/%')
      and (w.min_price is null or p.price >= w.min_price)
      and (w.max_price is null or p.price <= w.max_price)
      and (w.cond is null or p.condition = w.cond)
      and (
        w.deal is null
        or w.deal = any(string_to_array(coalesce(p.deal, ''), ','))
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
               h.condition, h.created_at
        from hits h
        order by
          case when (select sort from wanted) = 'cheap' then h.price end asc nulls last,
          case when (select sort from wanted) = 'expensive' then h.price end desc nulls last,
          case when (select sort from wanted) in ('cheap', 'expensive') then h.id end desc,
          case when (select sort from wanted) not in ('cheap', 'expensive') then h.rank end desc nulls last,
          h.created_at desc, h.id desc
        limit greatest(1, least(coalesce(page_size, 12), 50))
        offset greatest(0, (greatest(1, coalesce(page, 1)) - 1) * greatest(1, least(coalesce(page_size, 12), 50)))
      ) t
    ), '[]'::json),
    'total', (select count(*) from hits)
  );
$$;

grant execute on function public.search_products(text, int, int, text, numeric, numeric, text, text, text)
  to anon, authenticated;


-- =========================================================================
-- ١٧) صفحة البايع العامة
--
-- المشكلة: public.profiles ممنوعة على anon (42501)، فصفحة البايع كانت بتقع
-- لأي زائر مش داخل. الدالة دي هي الطريق العام: بترجّع الاسم والصورة وعلامة
-- التوثيق وتاريخ الانضمام والتقييم والإعلانات المعروضة بس — مفيش إيميل ولا
-- موبايل ولا أي عمود تاني، ومفيش أي حاجة عن حساب مقفول.
-- =========================================================================
drop function if exists public.seller_public(bigint);

create or replace function public.seller_public(p_id bigint)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  seller public.profiles%rowtype;
  me bigint;
  blocked boolean;
  items json;
begin
  select * into seller from public.profiles where id = p_id;
  if not found then
    return null;
  end if;

  select pr.id into me from public.profiles pr where pr.auth_id = auth.uid() limit 1;
  blocked := coalesce(seller.is_blocked, false);

  -- حساب موقوف: صاحبه بس اللي يشوف إعلاناته. أي حد تاني بيشوف إنه موقوف.
  if blocked and (me is null or me <> seller.id) then
    items := '[]'::json;
  else
    select coalesce(json_agg(row_to_json(t) order by t.created_at desc, t.id desc), '[]'::json)
      into items
    from (
      select
        p.id, p.title, p.description, p.price, p.city, p.category_id, p.user_id,
        p.image, p.image_key, p.duration, p.enum_durations, p.rate, p.available,
        p.conditions, p.rooms, p.size_m2, p.deal, p.discount, p.listing_state,
        p.rent_until, p.condition, coalesce(p.is_hidden, false) as is_hidden,
        p.created_at,
        coalesce(seller.is_verified, false) as seller_verified
      from public.products p
      where p.user_id = seller.id
        and (
          me = seller.id
          or (
            coalesce(p.listing_state, 'active') not in ('sold', 'swapped')
            and not coalesce(p.is_hidden, false)
          )
        )
    ) t;
  end if;

  return json_build_object(
    'id', seller.id,
    'name', seller.name,
    -- المدينة اللي اختارها في التسجيل: ظاهرة أصلًا على إعلاناته، وصفحة
    -- «البيانات الشخصية» بتقراها من هنا.
    'city', seller.city,
    'image', seller.image,
    'image_key', seller.image_key,
    'verified', coalesce(seller.is_verified, false),
    'member_since', seller.created_at,
    'blocked', blocked,
    'is_owner', (me is not null and me = seller.id),
    'rating', (
      select coalesce(round(avg(r.rate)::numeric, 1), 0)
      from public.reviews r
      join public.products p on p.id = r.product_id
      where p.user_id = seller.id
    ),
    'reviews_count', (
      select count(*) from public.reviews r
      join public.products p on p.id = r.product_id
      where p.user_id = seller.id
    ),
    'listings_count', (
      select count(*) from public.products p
      where p.user_id = seller.id
        and coalesce(p.listing_state, 'active') not in ('sold', 'swapped')
        and not coalesce(p.is_hidden, false)
    ),
    'products', items
  );
end $$;

grant execute on function public.seller_public(bigint) to anon, authenticated;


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
  exists(select 1 from information_schema.tables
          where table_schema = 'public' and table_name = 'admin_message_entries') as thread_ok,
  not exists(select 1 from pg_indexes where indexname = 'orders_one_live_deal') as deals_ok,
  exists(select 1 from pg_indexes where indexname = 'reports_one_per_person') as report_ok,
  exists(select 1 from information_schema.tables
          where table_schema = 'public' and table_name = 'admin_actions') as admin_ok,
  exists(select 1 from pg_trigger where tgname = 'profiles_sync_verified') as verified_ok,
  exists(select 1 from pg_trigger where tgname = 'blocked_no_write_products') as block_ok,
  exists(select 1 from information_schema.tables
          where table_schema = 'public' and table_name = 'product_views') as views_ok,
  exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname = 'seller_dashboard') as dash_ok,
  exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname = 'search_products'
            and pg_get_function_identity_arguments(p.oid) like '%min_price%') as search_ok,
  has_function_privilege('anon', 'public.seller_public(bigint)', 'execute') as seller_page_ok;
