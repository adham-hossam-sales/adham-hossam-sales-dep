# Sales Desk (Next.js)

نفس السيستم بتاع adham-hossam-sales.github.io، بس متحول لـ Next.js عشان يترفع على Vercel من غير `vercel.json` ومن غير مشاكل الـ redirect.

## ليه مش هيحصل مشكلة redirect تاني
- السيستم كله صفحة واحدة على `/`، والشاشات بتتنقل بالـ `#` (`#leads` و`#rounds` و`#mentoring` ...). Vercel مبيشوفش الجزء اللي بعد الـ `#`، فالـ refresh على أي شاشة مش هيدي 404.
- لو حد فتح أي لينك غلط (مثلاً `/leads`)، صفحة `app/not-found.js` بترجّعه على `/` تلقائي.
- مفيش `vercel.json` خالص. Vercel بيتعرف على Next لوحده.

## شكل الملفات
| الملف | بيعمل ايه |
|---|---|
| `app/layout.js` | الـ HTML الأساسي، والخطوط، والعنوان، ولون الثيم |
| `app/page.js` | الصفحة الرئيسية |
| `components/SalesDesk.js` | كومبوننت React بيحمّل Supabase وExcel، وبعدين يشغّل السيستم |
| `public/legacy/sales-desk.js` | كود السيستم نفسه، زي ما هو من غير تغيير |
| `app/globals.css` | التصميم كله |
| `lib/config.js` | بيانات الربط بـ Supabase |
| `schema.sql` و`sql/` | قاعدة البيانات (مرجع بس، مش محتاجة تتشغل تاني) |

## الرفع على Vercel
1. اعمل repo جديد على GitHub (مثلاً `sales-desk`) وارفع فيه الملفات دي كلها.
2. ادخل على vercel.com ← **Add New… ← Project** ← اختار الـ repo.
3. الـ Framework هيتحدد لوحده **Next.js**. متغيرش أي حاجة ودوس **Deploy**.
4. (اختياري) من Settings ← Environment Variables تقدر تحط `NEXT_PUBLIC_SUPABASE_URL` و`NEXT_PUBLIC_SUPABASE_ANON_KEY`. من غيرهم هيشتغل بالقيم اللي في `lib/config.js`.

بعد كده أي تعديل يترفع على GitHub، وVercel يعمل deploy لوحده.

## ملاحظات
- كل واحد هيحتاج يعمل login مرة واحدة على اللينك الجديد، لأن الجلسة محفوظة على كل دومين لوحده.
- قاعدة البيانات زي ما هي، فالداتا كلها موجودة.
- التشغيل على الجهاز: `npm install` وبعدين `npm run dev`، وافتح http://localhost:3000
