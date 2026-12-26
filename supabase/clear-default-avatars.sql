-- =========================================================================
-- إزالة الصورة الافتراضية من الحسابات اللي معندهاش صورة حقيقية
--
-- لحد دلوقتي أي حساب جديد كان بيظهر بصورة جاهزة من الموقع (avatar.png) كأنها
-- صورته. الموقع بقى مش بيحط أي صورة بديلة: بيعرض أول حرف من الاسم في دايرة.
-- السكربت ده بيمسح الصورة الافتراضية من الصفوف القديمة اللي لسه شايلاها، وبس.
-- أي صورة رفعها صاحب الحساب بنفسه مش بتتلمس: بتتخزن كرابط https في Storage،
-- والشروط تحت بتستثني كل رابط.
--
-- بيتشغل مرة واحدة من Supabase → SQL Editor.
-- =========================================================================

begin;

-- 1) نسخة احتياطية من الجدول قبل أي تعديل (زي باقي سكربتاتنا).
--    لو اتشغل السكربت قبل كده، الجدول موجود والنسخة القديمة هي اللي بتفضل —
--    وهي كفاية للرجوع لحالة ما قبل أول تشغيل.
create table if not exists public.profiles_backup_avatars as
select * from public.profiles;

-- 2) الصفوف اللي شايلة مفتاح الصورة الافتراضية.
update public.profiles
   set image_key = null
 where image_key = 'avatar';

-- 3) الصفوف اللي حاطة مسار الملف الجاهز في عمود الصورة نفسه، بدل رابط رفع
--    حقيقي. الصور المرفوعة كلها بتبدأ بـ http، فالسطر ده مابيلمسش ولا واحدة
--    منها.
update public.profiles
   set image = null
 where image is not null
   and image not like 'http://%'
   and image not like 'https://%'
   and (
     image = 'avatar'
     or image like '%/avatar.png'
     or image like '%/avatar.%.png'
   );

-- 4) تأكيد: الرقم ده المفروض يطلع 0.
select count(*) as profiles_still_on_default_avatar
  from public.profiles
 where image_key = 'avatar'
    or (
      image is not null
      and image not like 'http://%'
      and image not like 'https://%'
      and (
        image = 'avatar'
        or image like '%/avatar.png'
        or image like '%/avatar.%.png'
      )
    );

commit;
