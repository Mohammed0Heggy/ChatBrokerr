-- Chat Broker — تعديل الرسالة، حذفها، وعلامات الإرسال/التوصيل/القراءة.
--
-- شغّله في Supabase → SQL Editor → New query → Run.
-- بيتشغّل أكتر من مرة من غير مشاكل (كل خطوة بتتأكد قبل ما تعمل حاجة).
-- لازم يتشغّل **قبل** ما تحط ملفات src، وإلا الشات مش هيفتح.
--
-- اللي بيضيفه على public.messages:
--   delivered_at  وقت ما تطبيق الطرف التاني استلم الرسالة
--   edited_at     وقت ما المُرسِل عدّلها
--   deleted_at    وقت ما المُرسِل حذفها للطرفين
--
-- واللي بيمنعه (trigger قبل أي تعديل):
--   • مفيش حد يعدّل أو يحذف رسالة مش بتاعته
--   • التعديل نصّي بس، وفي أول ٥ دقايق من الإرسال
--   • الحذف كمان في أول ٥ دقايق بس، وبيفضّي النص والملف ويسيب الصف مكانه
--   • delivered_at و read_at بيتغيّروا من المستلم بس، وبيزيدوا للأمام بس

alter table public.messages add column if not exists delivered_at timestamptz;
alter table public.messages add column if not exists edited_at timestamptz;
alter table public.messages add column if not exists deleted_at timestamptz;

-- الرسالة المحذوفة نصها فاضي، فلازم القيد القديم يسمح بكده.
alter table public.messages drop constraint if exists messages_content_check;
alter table public.messages
  add constraint messages_content_check
  check (
    kind in ('text', 'image', 'audio')
    and (
      length(btrim(body)) > 0
      or media_url is not null
      or deleted_at is not null
    )
  );

create index if not exists messages_undelivered_idx
  on public.messages (conversation_id) where delivered_at is null;

-- ------------------------------------------------------------ the rules ----

create or replace function public.guard_message_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  me bigint := public.current_profile_id();
begin
  -- مفيش مستخدم مسجّل (SQL Editor، service role، migration): سيبه يعدّي.
  if auth.uid() is null then
    return new;
  end if;

  if new.conversation_id <> old.conversation_id
     or new.sender_id <> old.sender_id
     or new.created_at <> old.created_at then
    raise exception 'مش مسموح تغيّر صاحب الرسالة أو المحادثة بتاعتها';
  end if;

  -- التعديل والحذف: للمُرسِل بس.
  if new.body is distinct from old.body
     or new.kind is distinct from old.kind
     or new.media_url is distinct from old.media_url
     or new.edited_at is distinct from old.edited_at
     or new.deleted_at is distinct from old.deleted_at then

    if old.sender_id <> me then
      raise exception 'مش مسموح تعدّل أو تحذف رسالة مش بتاعتك';
    end if;
    if old.deleted_at is not null then
      raise exception 'الرسالة دي اتحذفت خلاص';
    end if;

    if new.deleted_at is not null then
      -- حذف للطرفين: في أول ٥ دقايق بس، زي التعديل بالظبط.
      if old.created_at < now() - interval '5 minutes' then
        raise exception 'مدة الحذف خلصت — الحذف مسموح في أول ٥ دقايق من الإرسال';
      end if;
      -- النص والملف بيتمسحوا، والصف بيفضل مكانه عشان الطرف التاني يشوف
      -- «اتحذفت الرسالة» في نفس الترتيب.
      if length(btrim(coalesce(new.body, ''))) > 0 or new.media_url is not null then
        raise exception 'حذف الرسالة لازم يفضّي نصها والملف اللي فيها';
      end if;
      new.deleted_at := now();
      new.edited_at := old.edited_at;
    else
      if old.kind <> 'text' or new.kind <> 'text' then
        raise exception 'التعديل للرسائل النصية بس';
      end if;
      if length(btrim(coalesce(new.body, ''))) = 0 then
        raise exception 'الرسالة فاضية';
      end if;
      if old.created_at < now() - interval '5 minutes' then
        raise exception 'مدة التعديل خلصت — التعديل مسموح في أول ٥ دقايق من الإرسال';
      end if;
      new.edited_at := now();
      new.deleted_at := null;
    end if;
  end if;

  -- التوصيل والقراءة: من المستلم بس، وبيزيدوا للأمام بس.
  if new.delivered_at is distinct from old.delivered_at
     or new.read_at is distinct from old.read_at then
    if old.sender_id = me then
      raise exception 'حالة التوصيل والقراءة بتتغيّر من الطرف التاني';
    end if;
    if old.delivered_at is not null and new.delivered_at is null then
      raise exception 'مش مسموح ترجّع حالة التوصيل لورا';
    end if;
    if old.read_at is not null and new.read_at is null then
      raise exception 'مش مسموح ترجّع حالة القراءة لورا';
    end if;
    -- اللي اتقرا يبقى اتوصل.
    if new.read_at is not null and new.delivered_at is null then
      new.delivered_at := coalesce(old.delivered_at, now());
    end if;
  end if;

  return new;
end $$;

drop trigger if exists messages_guard_change on public.messages;
create trigger messages_guard_change
  before update on public.messages
  for each row execute function public.guard_message_change();

-- Realtime already publishes public.messages (supabase/chat.sql), so the
-- UPDATE of a message reaches the other side live: the ticks turn from one
-- check to two, then blue, and an edit or a delete shows up without a refresh.
