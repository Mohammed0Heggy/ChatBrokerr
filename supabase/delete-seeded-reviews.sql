-- Chat Broker — حذف التقييمات التجريبية اللي اتزرعت مع البيانات الأولى.
--
-- دي ١٤٤ تقييم اتزرعوا مع الداتا (٣ لكل إعلان): «دينا أحمد» ٤ نجوم،
-- «محمد حجي» ٥ نجوم، «كريم إسماعيل» ٣ نجوم، بنفس النص بالحرف على كل إعلان.
-- المشكلة إنها بتظهر كتقييمات حقيقية على إعلانات مش بتاعتهم.
--
-- إزاي بنعرفهم بالظبط: التقييم الحقيقي بيتكتب من الموقع ومعاه author_id
-- (صاحب الحساب)، والمزروع مالوش author_id خالص، وكمان بنطابق الاسم والنص
-- بالحرف. فمفيش تقييم حقيقي هيتلمس، ولا أي حاجة تانية في الداتابيز.
--
-- شغّله في Supabase → SQL Editor → New query → الصق الملف كله → Run.
-- تقدر تشغّله أكتر من مرة: المرة التانية هتلاقي صفر ويتشال صفر.

begin;

create temp table _seed_reviews on commit drop as
select r.id, r.product_id
  from public.reviews r
 where r.author_id is null
   and r.author_name in ('دينا أحمد', 'محمد حجي', 'كريم إسماعيل')
   and r.description in (
     'جيد وسعره مناسب والتعامل كان راقي جدا.',
     'نفس الصور بالظبط وأنصح بالتعامل معاه.',
     'جيد وسعره مناسب ولكن ليس كما هو في الصورة.'
   );

-- الأول: اللي هيتشال، قبل ما يتشال.
select
  (select count(*) from _seed_reviews)                          as "تقييمات هتتشال",
  (select count(distinct product_id) from _seed_reviews)        as "إعلانات هتتأثر",
  (select count(*) from public.reviews)                         as "إجمالي التقييمات دلوقتي";

delete from public.reviews
 where id in (select id from _seed_reviews);

-- نجمة الإعلان = متوسط التقييمات اللي فضلت. الترجر بيعمل كده لوحده، والسطر
-- ده بيضمنه حتى لو الترجر مش موجود، فمفيش إعلان يفضل شايل نجمة من تقييمات
-- اتشالت.
update public.products p
   set rate = coalesce((
     select round(avg(r.rate)::numeric, 1)
       from public.reviews r
      where r.product_id = p.id
   ), 0)
 where p.id in (select product_id from _seed_reviews);

-- صف واحد أخير: اتشال كام، فضل كام، وكام إعلان نجمته لسه غلط (لازم ٠).
select
  (select count(*) from _seed_reviews) as deleted,
  (select count(*) from public.reviews) as remaining,
  (
    select count(*)
      from public.products p
     where p.id in (select product_id from _seed_reviews)
       and p.rate <> coalesce((
         select round(avg(r.rate)::numeric, 1)
           from public.reviews r
          where r.product_id = p.id
       ), 0)
  ) as ratings_wrong;

commit;
