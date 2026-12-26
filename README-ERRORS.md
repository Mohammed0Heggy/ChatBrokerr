# سجل الأخطاء — إيه اللي بيتكسر في المتصفح

تاب جديد في لوحة الإدارة (`/admin?tab=errors`) بيقول: إيه الأخطاء اللي حصلت
للزوار، حصلت كام مرة، على أنهي صفحة، وآخر مرة إمتى. من غير أي خدمة خارجية
ومن غير حساب.

## الترتيب

1. **الـSQL الأول**: Supabase → SQL Editor → New query → الصق
   `supabase/error-monitoring.sql` كله → Run. آمن لو شغّلته أكتر من مرة.
2. انسخ ملفات `src/` على مشروعك بنفس المسارات.
3. `npm run build` وانشر على Vercel.
4. افتح `/admin?tab=errors`.

لو نشرت البيلد قبل الـSQL، التاب هيقول «مش قادر أجيب سجل الأخطاء» لحد ما
تشغّل الملف.

## إيه اللي بيتسجل

كل خطأ في المتصفح بيتسجل تلقائيًا من تلات مصادر:

- **خطأ سكربت** — `window.onerror` (زي أي exception في أي مكان).
- **Promise من غير catch** — `unhandledrejection`.
- **شاشة وقعت** — نفس `ErrorBoundary` اللي بيوري الزائر «حصل خطأ في الصفحة
  دي»، بقى بيبعت الخطأ مع اسم المكوّن اللي رماه.

اللي بيتخزن لكل خطأ: الرسالة (٥٠٠ حرف)، الـstack (٤٠٠٠ حرف)، الصفحة، إصدار
البيلد، معرّف جلسة مجهول، نوع الجهاز، والوقت.

## مين بيشوفها

أي حساب عليه `profiles.is_admin = true` أو `can_view_dashboard = true`، زي
تاب الإحصائيات بالظبط. الجدول نفسه مقفول: مفيش حد يقرا منه مباشرة، لا زائر
ولا حساب مسجل. القراءة من دالة `admin_errors()` بس.

## الخصوصية

مفيش IP، مفيش كوكيز، مفيش حساب، مفيش إيميلات. المتصفح بينضّف النص قبل ما
يبعته: أي إيميل بيتحول لـ`[email]`، وأي `?query` أو `#hash` في أي رابط
بيتشال (عشان كلمة بحث أو توكن ما يتسجلوش)، وتوكنات JWT بتتشال. الجلسة معرّف
مجهول بيتغير مع كل تاب.

## اللي بيمنع الجدول من الامتلاء

- **حلقة خطأ واحدة مش هتملأ الجدول**: المتصفح بيبعت ٨ أخطاء كتير في الصفحة
  الواحدة، ونفس الخطأ مرة كل ٣٠ ثانية. والسيرفر كمان بيرفض: ٢٠ خطأ لكل جلسة
  في ١٠ دقايق، ٢٠٠ خطأ في الدقيقة للموقع كله، ونفس الخطأ من نفس الجلسة مرة في
  الدقيقة.
- **ضجة المتصفح مش بتتسجل**: زي `ResizeObserver loop` و`Script error.`
- **التطوير المحلي مش بيبعت**: `npm start` مش بيرسل حاجة عشان السجل يفضل فيه
  أخطاء الموقع الحقيقي. لو عايز تجرب على جهازك، افتح الـConsole واكتب:

```js
localStorage.setItem("chatBrokerErrorsTest", "1");
```

وبعدها أي خطأ في التاب ده هيتبعت. عشان توقفها:
`localStorage.removeItem("chatBrokerErrorsTest")`.

## إصدار البيلد

التاب بيعرض اسم ملف الـmain اللي الخطأ حصل فيه (`main.9f2c1a.js`)، وده بيتغير
مع كل نشر، فبيه تعرف الخطأ جه من أنهي نسخة. لو عايز رقم نسخة مقروء، حط
`REACT_APP_APP_VERSION` في إعدادات Vercel (Environment Variables).

## التنضيف

الجدول بينضف نفسه: مرة كل ١٠٠ خطأ بيمسح اللي أقدم من ٦٠ يوم. ولو عايز تمسح
بإيدك (من الـSQL Editor، بحساب أدمن):

```sql
select public.error_prune(30);   -- يمسح كل حاجة أقدم من شهر، ويرجّع العدد
```

## لو حبيت تشيله بعدين

```sql
drop function if exists public.error_report(text, text, text, text, uuid, text, text);
drop function if exists public.admin_errors(integer, integer);
drop function if exists public.error_prune(integer);
drop table if exists public.client_errors;
drop table if exists public.client_errors_backup;
```

وبعدها شيل تاب الأخطاء من `src/pages/Admin.jsx` وامسح
`src/components/Admin/ErrorsPanel.jsx` و`src/lib/error-monitor.js`.
