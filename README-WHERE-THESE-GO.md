# تحديث Chat Broker — أكتر من نوع عرض، صفحة العروض، قلب المفضلة في تفاصيل المنتج، والتصنيف والمكان

كل ملف جوه الزيب واقف في نفس مساره في المشروع. انسخهم كلهم فوق نسختك.

## ١) الملفات ومكانها

| # | الملف | إيه اللي فيه |
| --- | --- | --- |
| ١ | `src/components/Auth/AuthInput.js` | زرار إظهار/إخفاء كلمة السر |
| ٢ | `src/components/Auth/Register.js` | شرط الباسورد بقى يقبل الرموز |
| ٣ | `src/components/Home/Badge.js` | البادج بياخد نوع واحد ويعرضه، وفيه `dealsOf` |
| ٤ | `src/components/Home/ProductItem.jsx` | بادج لكل نوع عرض + قلب المفضلة |
| ٥ | `src/components/Product/ProductDetails.jsx` | **قلب المفضلة بقى شغال** + سطر التصنيف + «غير محدد» للمكان |
| ٦ | `src/components/FavoriteCard.js` | بادجات المفضلة |
| ٧ | `src/components/Header/Header.jsx` | البحث + رقم المفضلة الحقيقي |
| ٨ | `src/components/Header/MobileHeader.js` | نفس البحث في هيدر الموبايل |
| ٩ | `src/pages/Search.jsx` | صفحة نتائج البحث |
| ١٠ | `src/pages/NewProduct.jsx` | اختيار أكتر من نوع عرض، المحافظة بقت بتتبعت، ورسالة بتقول اللي اتسجل |
| ١١ | `src/pages/Offers.jsx` | صفحة العروض بقت بتجيب المنتجات اللي عليها خصم |
| ١٢ | `src/pages/Favorites.jsx` | بتعرض سبب المشكلة لو المفضلة فشلت |
| ١٣ | `src/App.js` | import + route البحث، وبس |
| ١٤ | `src/store/favoritesSlice.js` | إصلاح حذف عنصر من المفضلة |
| ١٦ | `src/store/cartSlice.js` | **جديد** — حالة العربة، محفوظة في المتصفح |
| ١٧ | `src/store/index.js` | تسجيل `cart` في الستور |
| ١٨ | `src/components/Cart/AddToCartButton.js` | **جديد** — زرار «أضف إلى العربة» |
| ١٩ | `src/pages/Cart.jsx` | **جديد** — صفحة العربة كاملة |
| ٢٠ | `src/components/Header/Aside.jsx` | رقم العربة الحقيقي + اللينك |
| ١٥ | `src/supabase/client.js` | `deal` كقائمة، فلتر الخصم، تصنيف المنتج في التفاصيل، و`saved` بعد الإضافة |
| ٢١ | `supabase/notifications.sql` | **جديد** — جدول الإشعارات + triggers + Realtime |
| ٢٢ | `src/components/Header/Notifications.jsx` | قائمة الإشعارات الحقيقية |
| ٢٣ | `src/components/Header/NotificationItem.jsx` | شكل الإشعار الواحد |
| ٢٤ | `supabase/chat.sql` | **جديد** — جداول الشات + RLS + Realtime |
| ٢٥ | `src/supabase/realtime.js` | **جديد** — اشتراك Realtime على الرسايل |
| ٢٦ | `src/pages/Chat.jsx` | الشات بجد: محادثات، رسايل، live |
| ٢٧ | `src/components/Chat/ChatArea.jsx` | الرسايل والإرسال |
| ٢٨ | `src/components/Chat/Person.jsx` | قائمة المحادثات |
| ٢٩ | `src/components/Chat/Message.jsx` | شكل الرسالة والتوقيت |
| ٣٠ | `src/pages/SingleProduct.jsx` | «تواصل معي» بيفتح محادثة عن المنتج |
| ٣١ | `supabase/deal-multi.sql` | **ملف SQL جديد، لازم تشغّله (تحت)** |
| ٣٢ | `supabase/deal-swap.sql` | القديم، للتاريخ |

## ٢) شكل المفضلة (جديد)

الكارت في المفضلة كان مبني على خلية grid معمولة لكارت صغير طولي، فكان بيطلع عريض وبالنص بايظ. بقى صف نضيف:

- صورة على جنب (بتصغر لوحدها على الموبايل)، والاسم سطرين بالكتير، والوصف سطرين، والمحافظة.
- تحت: السعر + المدة (لو إيجار) على الشمال، وبادج نوع العرض على اليمين.
- قلب الإزالة فوق على الطرف، ولو الحذف فشل بيقول السبب تحت الكارت.
- الصفحة نفسها بقت قائمة بمسافات منتظمة، «عرض المزيد» كل ١٠، وحالة فاضية لو مفيش حاجة.

**Responsive على تلات مقاسات:**
- ديسكتوب: صورة ١٥٠×١٥٠ جنب النص.
- تابلت (أقل من ٩٩٢px): الصورة ١٢٠×١٢٠.
- موبايل (أقل من ٥٧٦px): الكارت بيقلب — الصورة فوق بعرض الكارت وارتفاع ١٧٠، والمعلومات تحتها. العنوان والوصف سطرين بالكتير في كل الحالات (line-clamp)، والسعر والبادجات بيلفوا لو المساحة ضاقت.

الملفات: `src/components/FavoriteCard.js`، `src/components/FavoriteCard.module.css` (الستايل الجديد كله)، و`src/pages/Favorites.jsx`.

## ٣) اقتراحات البحث (جديد)

- **`src/components/Header/SearchBox.js`** — خانة البحث بقت مكوّن واحد يستخدمه الهيدر والموبايل هيدر. أول ما تكتب حرفين، بعد ٢٢٠ مللي ثانية (يعني مش طلب لكل حرف) بيجيلك dropdown بأول ٦ منتجات مطابقة: صورة، اسم، سعر، والمحافظة.
- تختار بالماوس، أو بأسهم الكيبورد (↑ ↓) وEnter، أو Esc تقفل. «كل النتايج» أو Enter من غير اختيار بيوديك على صفحة `/search` زي الأول.
- **`src/components/Header/Header.jsx` و`MobileHeader.js`** — بقوا يستخدموا `SearchBox` بدل الفورم القديم.
- **`src/supabase/client.js`** — `products?search=...&limit=6`: باراميتر `limit` جديد بدل ما كل طلب يرجّع صفحة كاملة.

## ٤) الإشعارات الحقيقية (جديد)

كانت ٧ إشعارات مكتوبين بالإيد في الكومبوننت. بقت من الداتابيز:

| النوع | بيتعمل إمتى | بيروح لمين |
| --- | --- | --- |
| `message` | رسالة جديدة في محادثة | الطرف التاني في المحادثة |
| `favorite` | حد ضاف منتجك للمفضلة | صاحب المنتج |
| `discount` | خصم نزل على منتج (أو اتغير) | كل اللي المنتج في مفضلتهم |

- **`supabase/notifications.sql`** — الجدول + RLS (كل واحد بيشوف إشعاراته بس) + التلات triggers اللي بتكتب الإشعارات + publish لـRealtime. الإشعارات بتتكتب من الداتابيز، مش من المتصفح، فمفيش طريقة حد يزوّرها.
- **`src/components/Header/Notifications.jsx`** — بتجيب إشعاراتك، «علم الكل كمقروء» بقى شغال، الضغط على إشعار بيعلمه مقروء وبيوديك لمكانه (المحادثة أو المنتج)، وحالة فاضية.
- **`src/components/Header/NotificationItem.jsx`** — صاحب الإشعار، العنوان، النص، و«منذ كام دقيقة/ساعة/يوم».
- **`src/components/Header/Header.jsx` و`Aside.jsx`** — الجرس بقى عليه رقم الإشعارات غير المقروءة بدل النقطة الثابتة، وبيتحدث live.
- **`src/pages/Chat.jsx`** — لو فتحت المحادثة من إشعار (`/chat?c=ID`) بيفتح المحادثة دي بالظبط.

## ٥) الشات الحقيقي

الشات كان وهمي بالكامل: `src/pages/Chat.jsx` بيقرا الcontacts من `src/utils/general.js`، ومفيش جدول رسائل في الداتابيز. بقى شات حقيقي بين اتنين:

- **`supabase/chat.sql`** — جدول `conversations` (طرفين + المنتج) وجدول `messages`، مع RLS إنك تشوف محادثاتك بس، وtrigger بيحدّث آخر رسالة، وpublish لـRealtime.
- **`src/supabase/realtime.js`** — اشتراك واحد على `messages` بـSupabase Realtime، وبيركب التوكن بتاع المستخدم علشان الـRLS يسمح له يسمع رسايله.
- **`src/pages/Chat.jsx`** — بيجيب محادثاتك من الداتابيز، بيفتح المحادثة، بيبعت، وبيستقبل الجديدة live من غير refresh. ولوحة فاضية لو مفيش محادثات.
- **`src/components/Chat/ChatArea.jsx`** — الرسايل، الإرسال بـEnter أو بالزرار، والـscroll بينزل لآخر رسالة لوحده.
- **`src/components/Chat/Person.jsx`** — كل محادثة: صورة واسم الطرف التاني، آخر رسالة، وقتها، وعدد غير المقروء.
- **`src/components/Chat/Message.jsx`** — رسالتي على جنب ورسايله على الجنب التاني، بالتوقيت.
- **`src/pages/SingleProduct.jsx`** — «تواصل معي» بقى بيفتح محادثة مع صاحب المنتج ده تحديداً (`/chat?product=ID`)، ولو المحادثة موجودة بيفتحها مش بيعمل جديدة.
- **`src/supabase/client.js`** — endpoints جديدة: `conversations`, `conversations/:id/messages`, `conversations/:id/read`.

### الصور والفويس ومؤشر «بيكتب»
- **صور**: زرار الكاميرا في الشات بيفتح معرض الموبايل/الجهاز، الصورة بتترفع على bucket اسمه `chat` في Supabase Storage، والرسالة بتتخزن بـ`kind = 'image'` و`media_url`، وتظهر في المحادثة بحجم مناسب والضغط عليها بيفتحها.
- **فويس**: زرار الميكروفون بيبدأ تسجيل (MediaRecorder)، والضغط تاني بيوقف ويبعت. الرسالة بتتخزن `kind = 'audio'`، وبتتشغل من مشغل صوت جوه الرسالة.
- **بيكتب...**: مش بيتخزن في الداتابيز — broadcast على قناة لكل محادثة، بيظهر لمدة ثانيتين ونص وبيروح لوحده، ومش بيتبعت أكتر من مرة كل ١.٥ ثانية.
- **الرسالة النصية** زي ما هي، وأي رسالة لسه بتوصل live للطرف التاني.

**مش موجود:** حذف رسالة، أو تعديل رسالة بعد ما اتبعتت.

## ٦) المطلوب منك (بالترتيب)

1. **`npm install @supabase/supabase-js`** — الباكدج دي جديدة، والبيلد هيفشل من غيرها.
2. **شغّل `supabase/chat.sql`** في Supabase → SQL Editor → New query → Run.
   الملف ده بيعمل كمان bucket اسمه `chat` للصور والفويس. **لو كنت شغّلته قبل كده، شغّله تاني** — النسخة الجديدة فيها أعمدة الصور والفويس والـbucket، والملف آمن لو اتشغّل أكتر من مرة.
3. **شغّل `supabase/notifications.sql`** — الإشعارات. (بيحتاج `chat.sql` يكون اتشغّل قبله.)
4. **شغّل `supabase/deal-multi.sql`** لو لسه مشغّلتهوش.
5. **`supabase/migration-auth-and-writes.sql`** لازم يكون اتشغّل قبل كده (جدول `favorites` والـRLS).
6. rebuild ونشر عادي.

## ٧) اللي اتغير قبل كده في نفس الزيب

### أ) العربة
- **زرار «أضف إلى العربة»** على كارت المنتج (أيقونة صغيرة جنب القلب) وفي صفحة تفاصيل المنتج (زرار عريض تحت السعر). الضغط تاني بيزوّد الكمية، والزرار بيقول «في العربة (٢)».
- **صفحة `/cart`** بقت صفحة حقيقية: صورة المنتج، الاسم، المكان، السعر، زيادة/تقليل الكمية، حذف عنصر، «امسح العربة»، والإجمالي. ولو فاضية بتقولك تبدأ منين.
- **رقم العربة في الهيدر** (والقائمة الجانبية) بقى حقيقي بدل ٠ الثابت.
- العربة محفوظة في المتصفح (`localStorage`)، فبتفضل بعد الـrefresh وبعد ما تقفل الصفحة، وشغالة من غير تسجيل دخول.

### ب) قلب المفضلة في صفحة تفاصيل المنتج
الزرار كان **مفيهوش `onClick` خالص** — شكله زرار وبس. بقى بيعمل نفس اللي بيعمله القلب على الكارت:
- مش مسجل دخول → بيوديك على تسجيل الدخول.
- ضغط = إضافة، ضغط تاني = إزالة.
- القلب بقى مليان وبلونه لو المنتج في المفضلة.
- لو الحفظ فشل، رسالة صغيرة تحت الهيدر بتقول السبب.

### ب) التصنيف والمكان
- **المحافظة**: الـselect كان بيعرض «الدقهلية» أول اختيار، لكن اللي في الـstate كان فاضي `""`. يعني اللي بتشوفه مش اللي بيتبعت، فكانت `city` بتتبعت فاضية والمنتج بيتسجل من غير مكان. بقى الافتراضي `الدقهلية` بجد، فأي منتج جديد بياخد مكان.
- **التصنيف**: الفورم بقى بيوقف برسالة «اختار نوع المنتج الأول» بدل ما يبعت طلب ناقص، وبعد الحفظ بتظهر خانة بتقول **اللي اتسجل فعلاً** في الداتابيز: رقم المنتج، التصنيف، المكان، ونوع العرض. كده لو حاجة ناقصة هتشوفها في نفس اللحظة مش بعدين.
- صفحة تفاصيل المنتج بقت بتعرض **التصنيف**، ولو المكان فاضي بتكتب «غير محدد» بدل ما تسيبه فاضي.

### ج) أكتر من نوع عرض على نفس المنتج
- التلات زراير بقوا اختيار متعدد: تنوّر وتطفي، وتقدر تختار بيع + إيجار، أو بيع + استبدال، أو التلاتة. مش هينفع تقفل آخر واحد.
- بتتخزن في `products.deal` كـ`"buy,rent"` أو `"buy,rent,swap"`.
- **مدة الحجز** بتظهر طول ما «إيجار» متختار.
- الكارت بيعرض بادج لكل نوع، فمنتج للبيع والإيجار هيبان عليه الاتنين. المنتجات القديمة زي ما هي.

### د) صفحة العروض
كانت ثابتة: ١٥ كارت من غير منتج، فكلهم بياخدوا نفس المنتج الافتراضي (عشان كده كنت شايف نفس طقم الجرانيت متكرر). بقت بتجيب `products?discount=1` بكروت حقيقية و«عرض المزيد».

### هـ) كلمة السر، البحث، المفضلة
زي الزيب اللي قبله: عين إظهار/إخفاء الباسورد في `AuthInput`، بحث شغال في الهيدر (ديسكتوب وموبايل) بيروح على `/search?q=...`، وإصلاح حذف عنصر من المفضلة + إظهار أي فشل في الحفظ.

## ٨) خطوات الـSQL القديمة (لو لسه)

1. **شغّل `supabase/deal-multi.sql`** في Supabase → SQL Editor → New query → الصق الملف كله → Run.
   الداتابيز كان فيها شرط بيسمح بقيمة واحدة بس، فأي منتج بأكتر من نوع هيرفض بخطأ 23514 لحد ما تشغّله. آمن لو شغّلته أكتر من مرة.
2. **لو لسه مشغّلتش `supabase/migration-auth-and-writes.sql`، شغّله الأول** (جدول `favorites` والـRLS).
3. rebuild عادي.

## ٩) المنتجات اللي رفعتها قبل كده

المنتجات القديمة اللي اتسجلت من غير تصنيف أو مكان **مش هتتصلح لوحدها** بالكود، لأن القيمة نفسها اتسجلت فاضية في الداتابيز. أسهل طريق:
- افتح المنتج من الموقع، أو
- قولّي وأنا أكتبلك جملة SQL واحدة تحط المحافظة على كل منتجاتك اللي مكانها فاضي، وتحدد التصنيف بتاعهم مرة واحدة.

## ١٠) اتأكدت من إيه

- كل الملفات عدّت على parser TypeScript بوضع JSX من غير أي خطأ syntax، و`client.js` عدّى `node --check`.
- منطق `dealsOf`، الاختيار المتعدد، وتحويل `deal` قبل الحفظ اتجربوا كدوال لوحدهم.

**اللي مش قادر أجرّبه:** تسجيل دخول حقيقي على مشروعك، وإدخال منتج فعلي في الداتابيز.

---

## Security & admin update (v3)

### 1) Run the SQL (once)
Open Supabase → SQL Editor → paste **`supabase/security.sql`** → Run.
It adds:
- `profiles.is_admin` + `is_admin()` function
- RLS on `products` and `product_images` (only the owner can write their own listing)
- Reviews: one review per person per product, and `refresh_product_rate()` keeps `rate` / `rate_count` correct
- `reports` table + its RLS, plus a trigger that notifies every admin on a new report

### 2) Make your account the superadmin (once)
Replace the email and run it in the SQL Editor:

```sql
update public.profiles
set is_admin = true
where email = 'YOUR_EMAIL_HERE';
```

That flag is the whole "superadmin": anyone with `is_admin = true` sees `/admin`,
gets a notification for every new report, can close a report, delete any product,
and read every report. You can promote more than one account.

### 3) Deploy the LLM proxy (so the API key leaves the browser)
```bash
supabase functions deploy chat
supabase secrets set OPENAI_API_KEY=sk-...
```
Then in `.env` (and in Vercel → Environment Variables):
```
REACT_APP_LLM_PROXY_URL=https://<project-ref>.supabase.co/functions/v1/chat
```
Without that variable the app falls back to the old browser-side key path.

### 4) New page
`/admin` lists reports (product, reporter, reason, details, time) with
**اقفل البلاغ** and **احذف الإعلان**. The header shows an **الإدارة** link only
for admin accounts.
