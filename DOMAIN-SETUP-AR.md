# ربط دومين قصير بالمتجر — الخطوات الجاهزة

آخر تحديث: 2026-12-23

## الحالة الحالية

- الموقع شغّال على الرابط القصير المجاني: **https://pandakidswear.pages.dev**
- الاستضافة: Cloudflare Pages (حساب bod01276461885@gmail.com، مجاني، بدون كارت).
- الرابط القديم https://panda-kids-wear.pages.dev و https://dshdljfs-prog.github.io/panda-kids-wear/ بيفتحوا ويحوّلوا تلقائيًا للرابط الرسمي.
- كل الروابط الداخلية والـcanonical و Open Graph و sitemap و robots بتشاور على الرابط الرسمي.

## لو جبت دومين حقيقي بعدين (مثال: pandakidswear.com)

### الطريقة المفضّلة (الأسرع): دومين على Cloudflare Pages
1. اشترِ الدومين من أي مسجّل (Namecheap / Name.com / GoDaddy).
2. ضيف الدومين كـ zone في Cloudflare (Free plan) وغيّر الـnameservers عند المسجّل للي Cloudflare يديهولك.
3. Cloudflare Pages → مشروع `pandakidswear` → Custom domains → Add a domain → اكتب الدومين.
4. ضيف كذلك `www` كنفس الدومين. Cloudflare بيعمل الـDNS والـSSL تلقائيًا.
5. بعد ما الشهادة تتفعّل: غيّر الروابط الرسمية في الموقع (سطر واحد لكل ملف — شوف «تغيير الرابط الرسمي» تحت).

### الطريقة البديلة: GitHub Pages (لو حبيت تستخدمه)
- ملف `CNAME` في جذر الفرع `main` فيه سطر واحد: الدومين بدون https وبدون شرطة أخيرة، مثال:
  ```
  pandakidswear.com
  ```
- سجلات DNS عند المسجّل:
  - `A @ 185.199.108.153`
  - `A @ 185.199.109.153`
  - `A @ 185.199.110.153`
  - `A @ 185.199.111.153`
  - `AAAA @ 2606:50c0:8000::153`
  - `AAAA @ 2606:50c0:8001::153`
  - `AAAA @ 2606:50c0:8002::153`
  - `AAAA @ 2606:50c0:8003::153`
  - `CNAME www dshdljfs-prog.github.io`
- في GitHub: Settings → Pages → Custom domain = الدومين، وفعّل «Enforce HTTPS» بعد ما الشهادة تجهز.
- تحويل www للرابط الرئيسي: GitHub بيعملها تلقائيًا لما الدومين يتظبط.

## تغيير الرابط الرسمي (لو الدومين اتغير)

الرابط الرسمي مكتوب صريح في صفحات الموقع (canonical / og / hreflang) وفي sitemap و robots.
من جذر المشروع:

```bash
OLD="https://pandakidswear.pages.dev"
NEW="https://pandakidswear.com"
grep -rl "$OLD" --include=*.html --include=*.xml --include=*.txt . \
  | xargs sed -i "s|$OLD|$NEW|g"
# وفي js/host-redirect.js غيّر PKW_NEW_SITE لنفس الدومين الجديد
```

## إعدادات لازم تتغير مع أي دومين جديد (مرة واحدة لكل دومين)

1. **Firebase → Authentication → Settings → Authorized domains**: ضيف الدومين الجديد (من غير https).
   من غيرها تسجيل الدخول بجوجل واللوحة مش هيشتغلوا.
2. **reCAPTCHA Enterprise → مفتاح الموقع** (اللي في `js/appcheck.js`): ضيف الدومين في قائمة الـdomains،
   وإلا App Check هيرفض الطلبات والموقع هيبان كأنه واقع.
3. **الـWorkers الثلاثة** (`panda-orders`, `panda-wheel-store`, `panda-admin-bot`): قائمة الـorigins المسموحة
   فيها الرابط الجديد. الكود في `worker/` ومحدّث بالفعل؛ محتاج `wrangler deploy` بعد أي تغيير.
