# لوحة تحكم Panda Kids Wear على تليجرام

بوت تليجرام بيدير المتجر من الموبايل، ومقفول على رقم تليجرام المالك بس.

## القفل

- المالك = `OWNER_TELEGRAM_ID` (variable على Cloudflare)، أو رقم اتسجل أول مرة بكود
  `BOT_CLAIM_CODE` لو المتغير فاضي. لو الاتنين مش موجودين، البوت مبيخدمش حد.
- كل رسالة وكل زر بيتأكد من `from.id` الأول. أي حد تاني بياخد «مش مسموح.» وبس —
  مفيش قائمة، مفيش بيانات، مفيش تلميح.
- تحديثات تليجرام بتيجي على الويب هوك بسر `X-Telegram-Bot-Api-Secret-Token`؛ أي
  طلب من غير السر بيترفض 403.

## بيعمل إيه

| الشاشة | الإجراءات |
| --- | --- |
| 🛒 الطلبات | آخر ١٠ طلبات، تفاصيل الطلب (الأصناف، الإجمالي، التليفون، العنوان)، تغيير الحالة: قيد التجهيز → تم الشحن → تم التسليم، وإلغاء بتأكيد |
| 🏷️ المنتجات | قائمة المخزون، «خلص من المخزون» بتأكيد، تعديل المخزون برقم |
| 🎡 عجلة الحظ | تشغيل/إيقاف، إظهار/إخفاء، تفعيل/إيقاف كل جائزة |
| 🎟️ الكوبونات | القائمة + إنشاء كوبون (كود → نوع → قيمة → تأكيد) |
| 📊 أرقام النهاردة | عدد طلبات النهاردة، المبيعات، الطلبات المستنية، مخزون قارب يخلص/خلص |
| إشعار تلقائي | أول ما يجي طلب جديد بيوصل إشعار فيه الأصناف والإجمالي والتليفون وأزرار الحالة |

كل كتابة بتتسجل سطر في `pkw_logs` بنفس شكل سجل اللوحة (`by: bot:<telegram id>`)،
وكل إجراء بيرجع رسالة بتقول اتغير إيه. مفيش حذف خالص.

## الملفات

- `worker.js` — البوت كله (ملف واحد، من غير build).
- `wrangler.toml` — الاسم والـ vars والـ cron.
- `tests.mjs` — اختبارات محلية بـ Telegram و Firestore وهميين.

## النشر

```bash
cd worker/admin-bot
npx wrangler deploy
npx wrangler secret put BOT_TOKEN
npx wrangler secret put FIREBASE_SERVICE_ACCOUNT   # محتوى ملف JSON كامل
npx wrangler secret put WEBHOOK_SECRET
npx wrangler secret put BOT_CLAIM_CODE
```

أو من لوحة Cloudflare: Workers & Pages → Create → Worker → الصق `worker.js` →
Settings → Variables and Secrets. الـ cron trigger (`* * * * *`) لازم يتضاف من
Settings → Trigger Events.

`WORKER_URL` في `wrangler.toml` لازم يطابق رابط الـ Worker؛ البوت بيستخدمه عشان
يظبط الويب هوك بنفسه أول تشغيل وكل ساعة.

## حساب الخدمة (Firestore)

1. Google Cloud Console → المشروع `boda-store-44a77` → IAM & Admin → Service Accounts.
2. Create service account (اسم مقترح `panda-admin-bot`) → Create key → JSON.
3. اديله دور **Cloud Datastore User** على المشروع.
4. حط محتوى الملف كـ secret `FIREBASE_SERVICE_ACCOUNT`.

حساب الخدمة بيتخطى قواعد Firestore (زي الأدمن)، فمش محتاج تعديل في `firestore.rules`،
ومفتاحه مش في الريبو ولا في الموقع.

## أول تشغيل

1. أنشئ البوت في @BotFather وابعت التوكن (مش في الشات — من صفحة الخزنة).
2. حط الـ secrets.
3. ابعت للبوت: `/start <BOT_CLAIM_CODE>` — كده بيتعلم رقمك ويربط نفسه بيك.
   بعد كده الكود مبقاش له لازمة، و`OWNER_TELEGRAM_ID` لو اتحط بيبقى هو المرجع.

## الاختبارات

```bash
cd worker/admin-bot
node tests.mjs
```

## حدود معروفة

- الإشعارات بتشتغل والـ Worker شغال؛ cron على الخطة المجانية دقيقته دقيقة، فالتأخير
  الأقصى حوالي دقيقة.
- مفيش تعديل أسعار أو صور أو إنشاء منتجات من البوت (ده لسه في اللوحة) — عشان أي
  غلطة في السعر تبقى مقصودة وواضحة.
- مفيش حذف منتج أو كوبون أو طلب من البوت.
