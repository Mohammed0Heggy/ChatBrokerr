# الدفع من العربة — Paymob (Test)

كل ملف جوه الزيب واقف في نفس مساره في المشروع. انسخهم كلهم فوق نسختك، وبعدين شغّل ملف SQL واحد وانشر دالتين على Supabase. مفيش أي مفتاح سري في الفرونت.

## ١) الملفات ومكانها

| # | الملف | إيه اللي فيه |
| --- | --- | --- |
| ١ | `supabase/payments-stage2-20261219.sql` | **جديد** — جدول `checkouts`، عمود `orders.checkout_id`، الدوال اللي بتفتح الدفع وتقفله، والسماح بحالة `paid` في `transition_order` |
| ٢ | `supabase/functions/paymob-checkout/index.ts` | **جديد** — الدالة اللي بتفتح الدفع (المفتاح السري هنا بس) |
| ٣ | `supabase/functions/paymob-callback/index.ts` | **جديد** — الدالة اللي بتتأكد من الدفع (HMAC) وتكتبه في الداتابيز |
| ٤ | `src/pages/Checkout.jsx` | **جديد** — صفحة الدفع: مراجعة العربة، الانتظار، والنتيجة |
| ٥ | `src/pages/Checkout.module.css` | **جديد** — ستايل الصفحة |
| ٦ | `src/pages/Cart.jsx` | زرار «إتمام الشراء» تحت الإجمالي |
| ٧ | `src/pages/Orders.jsx` | الصفقة المدفوعة بقى ليها نفس أزرار «مستنية تأكيد»، وشيلنا «الدفع قريبًا» |
| ٨ | `src/pages/Orders.module.css` | شكل شيب «مدفوعة» |
| ٩ | `src/supabase/client.js` | `POST /checkout` و `GET /checkout/:id` (بينادوا دالة Supabase) |
| ١٠ | `src/App.js` | راوت `/checkout` + رجوع من Paymob على `/?checkout=<id>` |
| ١١ | `src/i18n/index.js` | كلمات الصفحة بالإنجليزي |
| ١٢ | `src/mock/server.js` | الديمو بيقول إن الدفع مش متاح فيه، مش بيفبرك نجاح |

## ٢) شغّل ملف الـSQL

Supabase → SQL Editor → New query → الصق `payments-stage2-20261219.sql` → Run.

لازم يكون `orders-stage1-20261219.sql` متشغّل قبله. الملف آمن لو شغّلته مرتين.

## ٣) انشر الدالتين

Supabase → Edge Functions → **Deploy a new function** → *Via Editor*:

1. الاسم بالحرف: `paymob-checkout` → الصق كود `supabase/functions/paymob-checkout/index.ts` → Deploy. سيب **Verify JWT** شغال (ده اللي بيمنع حد يفتح دفع باسم حد تاني).
2. الاسم: `paymob-callback` → الصق كود `supabase/functions/paymob-callback/index.ts` → Deploy → بعد النشر، من إعدادات الدالة نفسها اقفل **Verify JWT**. باي موب مش بيبعت توكن بتاع Supabase، والتأمين هنا هو الـHMAC مش الـJWT.
3. كل دالة ملف واحد بس: `index.ts` فيه كل حاجة. مفيش ملف تاني تنسخه ولا فولدر تبعته، لإن الـEditor بيدي الدالة الواحدة ملف واحد.

## ٤) الأسرار (Secrets)

Edge Functions → Secrets (أو Project Settings → Functions → Secrets) وضيف الأربعة دول من داشبورد باي موب، على وضع **Test**:

| الاسم | من فين في داشبورد باي موب |
| --- | --- |
| `PAYMOB_SECRET_KEY` | Settings → API Keys → Secret Key (بيبدأ `sk_test_`) |
| `PAYMOB_PUBLIC_KEY` | Settings → API Keys → Public Key (بيبدأ `pk_test_`) |
| `PAYMOB_INTEGRATION_ID` | Settings → Payment Integrations → رقم الـIntegration ID بتاع الكارت |
| `PAYMOB_HMAC_SECRET` | Settings → API Keys → HMAC Secret |
| `APP_URL` | `https://chat-brokerr.vercel.app` |

ماتحطش أي واحد فيهم في Vercel ولا في `.env`: الدالتين بس اللي بيقروا الأسرار، والفرونت مابيعرفش حاجة غير رابط الدفع اللي بيرجع من الدالة.

## ٥) عناوين باي موب

الكود بيبعت العنوانين مع كل عملية، فمش لازم تظبطهم في الداشبورد، بس أحسن تحطهم كاحتياط:

- Webhook URL: `https://<project-ref>.supabase.co/functions/v1/paymob-callback`
- Redirect URL: `https://chat-brokerr.vercel.app/?checkout=0`

(`<project-ref>` هو `catsaronwjanjgfibdti`.)

## ٦) جرّب بكارت التجربة

1. ضيف إعلانين من حساب تاني (مش حسابك) في العربة.
2. العربة → **إتمام الشراء** → راجع الإجمالي → **ادفع**.
3. هتطلعلك صفحة باي موب. كارت التجربة:
   - رقم الكارت: `5123450000000008`
   - الاسم: `Test Account`
   - الشهر/السنة: `01` / `39`
   - CVV: `123`
   - لو طلب OTP: `123456`
4. بعد الدفع هترجع على الموقع، والصفحة بتسأل السيرفر (مش بتثق في الرجوع لوحده) وتقول «اتدفعت خلاص» لما الـcallback يكون وصل.
5. «الصفقات» → «بشتري»: الصفقة بقت **مدفوعة**، والبايع بيلاقيها في «ببيع» ويأكد التسليم.

## ٧) إيه اللي بيحصل في الداتابيز

- كل إعلان في العربة بيبقى **أوردر لوحده** (`orders`) بحالة `created` = بانتظار الدفع، مربوطين كلهم بـ`checkouts` واحدة فيها الإجمالي.
- البايع مشترك في الدفع؟ مفيش مشكلة: الدفع واحد، وكل أوردر ليه بايعه، والفلوس بتتسجل لكل أوردر في `payments`.
- الـcallback بيمشي: `created → paid`، وبيختم تأكيد المشتري، وبيكتب رقم عملية باي موب على الأوردر.
- البايع بيأكد التسليم: `paid → completed` (زي `agreed → completed` بالظبط)، والإعلان بيتقفل والتقييم بيفتح.
- الدفع فشل: الأوردرات بترجع `cancelled` والإعلانات تبقى متاحة تاني.
- محاولة سايبها من غير دفع: بتتلغي لوحدها بعد ٣٠ دقيقة (`expire_unpaid_orders`).
- إعادة إرسال نفس الـcallback: مابتعملش حاجة (idempotent) — الـtransaction id متسجل مرة واحدة.

## ٨) لو حصلت مشكلة

| اللي بتشوفه | السبب |
| --- | --- |
| «دالة الدفع مش منشورة على Supabase لسه» | `paymob-checkout` مش منشورة، أو اسمها غلط |
| «بوابة الدفع رفضت تفتح العملية» | مفتاح ولا Integration ID غلط، أو واحد Test والتاني Live |
| «مفيش دفعة بالرقم ده» في لوجز الدالة | الـcallback وصل قبل ما الـcheckout تتسجل، أو `merchant_reference` مش متطابق |
| الدفع نجح على صفحة باي موب والأوردر لسه «مفتوحة» | الـcallback مش واصل: بص على Edge Functions → `paymob-callback` → Logs، وتأكد إن `PAYMOB_HMAC_SECRET` صح وإن Verify JWT مقفول |
| «bad signature» في اللوجز | الـHMAC Secret غلط أو مش متسجل |

## ٩) حاجات متعمّد إني ماعملهاش

- مفيش استرجاع فلوس (refund) من الموقع: بيتم من داشبورد باي موب لحد ما نضيفه بمسار مضمون.
- مفيش تحويل للبايع (payout): الفلوس بتقعد مع باي موب، والـ`payouts` فاضية زي ما هي.
- مفيش حفظ كروت ولا دفع بفودافون كاش: الكارت بس دلوقتي، والباقي بيتضاف بنفس الـIntegration ID من الداشبورد.
