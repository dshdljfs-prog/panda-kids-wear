# Panda orders Worker — كاتب الطلبات على السيرفر

الغرض: المتجر مايقبلش أي طلب بأسعار أو خصم من عند العميل. الـWorker بيقرا `pkw_products` و`pkw_coupons` و`pkw_public/config` بنفسه، يحسب المجموع والشحن والخصم، ويرفض أي فرق برسالة واضحة.

## الملفات
- `src/index.js` — نقاط النهاية: `POST /order` و`POST /complaint` و`POST /bid` (مزايدة المزادات).
- `tests.mjs` — اختبارات المزايدة: `node worker/orders/tests.mjs` (بتزيّف Firestore والتوكن، مفيش شبكة ومفيش أسرار).
- `wrangler.toml` — اسم الـWorker والمتغيرات.

## اللي محتاجه قبل النشر
1. Service Account: `panda-orders@boda-store-44a77.iam.gserviceaccount.com` بدور **Cloud Datastore User**.
2. مفتاح JSON للـService Account — يتولد في Cloud Shell ويتحط كسر في الـWorker على طول، ومايتكتبش في الريبو ولا في رسالة.
3. توكن Cloudflare (`Cloudflare API token (boda-worker-deploy)` في الڤولت) للنشر.

## حالة النشر (19 ديسمبر، 2:35 صباحًا)
- Service Account موجود: `panda-orders@boda-store-44a77.iam.gserviceaccount.com` بدور Cloud Datastore User. **مفيش أي مفتاح متبقّي** (اتولد واتمسح في نفس الجلسة).
- الـWorker لسه مش منشور. الفلاج في `js/core.js` فاضي، يعني الكاشير بيكتب مباشرة زي قبل كده.
- التوكن المخزّن في الڤولت `Cloudflare API token (boda-worker-deploy)` **مبقى صالح** (كلاودفلير بترفضه: 9109). لازم توكن جديد.
- إنشاء توكن من الداشبورد: API tokens → Create token → **تجاهل قوالب** → Start from scratch → سياسة حساب → في بحث الصلاحيات اكتب `Workers Scripts` وعلّم **Workers Scripts, Account, Edit** → الاسم `panda-orders-deploy` → انتهاء 7 أيام → Continue to summary → Create.
- الـaccount id: `6c9c089f81b3a2211f8d03d228fb05f9`.
- النشر: `CLOUDFLARE_API_TOKEN=$(cat /tmp/cf.token) CLOUDFLARE_ACCOUNT_ID=6c9c089f81b3a2211f8d03d228fb05f9 npx wrangler deploy` من داخل `worker/orders` (التوكن يتقرا من ملف، مايتكتبش في سطر أمر).
- بعد النشر: `npx wrangler secret put FIREBASE_SA_JSON < /tmp/sa.json` ثم `bash cleanup.sh`، وبعدها امسح التوكن من الداشبورد واتأكد إن `/user/tokens/verify` بيرجع 401.

## خطوات النشر (تتنفذ مرة واحدة)
```bash
# في Cloud Shell بعد إنشاء الـService Account
gcloud iam service-accounts keys create /tmp/sa.json --iam-account=panda-orders@boda-store-44a77.iam.gserviceaccount.com
# رفع السر على الـWorker (بعد ما الـWorker يتعمل)
curl -X PUT "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT_ID/workers/scripts/panda-orders/secrets" \
  -H "Authorization: Bearer $CF_TOKEN" -H "Content-Type: application/json" \
  --data "$(jq -n --arg v "$(cat /tmp/sa.json)" '{name:"FIREBASE_SA_JSON", text:$v, type:"secret_text"}')"
rm -f /tmp/sa.json
```

## الاختبارات التسعة (كلها عبر المسار الجديد، والطلب بيتفتح بعده ويتشال)
1. طلب عادي (منتج حقيقي، بدون كوبون).
2. كوبون عجلة (ownerUid = نفس الحساب).
3. كوبون لوحة (PANDA10T).
4. كوبون مستخدم قبل كده.
5. كوبون منتهي.
6. كوبون بتاع حساب تاني.
7. سعر متلاعب فيه من العميل (السعر جوه السلة مختلف عن المستند).
8. منتج خلص من المخزون.
9. عميل محظور (pkw_bans).

بعد نجاح التسعة: قفل `allow create` من العميل على `pkw_orders` في القواعد ونشرها، وإعادة محاولة السعر المتلاعب للتأكد إنها مرفوضة.

## فلاج التحويل في الكاشير
`js/page-checkout.js` بيبعت للـWorker لو `PKW_ORDERS_WORKER` متعرّف في `js/core.js`؛ غير كده بيكتب مباشرة زي دلوقتي. يعني رجوع للمسار القديم = فاضي المتغير.

## حالة التشغيل (19 ديسمبر، 3:25 ص)
العامل منشور وشغال في القراءة: بيرفض المنتج الغلط والسلة الفاضية والرقم الغلط والكوبون المنتهي/المستخدم/بتاع حساب تاني والمخزون الخلص والكمية الزيادة، كلها 400 بالرسالة الصح.
الكتابة لسه واقفة: أي طلب سليم بيرجع 502 لأن `:commit` على Firestore بيفشل. صلاحية الحساب متأكد منها (Cloud Datastore User في IAM).
علشان التشخيص: `console.log("pkw commit failed:", …)` + `diag` في رد الـ502 + `[observability.logs]` في wrangler.toml. الثلاثة دول مؤقتين ويتشالوا (أو يتقفل الـdiag) قبل الإطلاق.
النسخة المنشورة حاليًا أقدم من كوميت البان `3e7e171` — محتاجة نشر جديد.

## إصلاح 3:22 ص
سبب الـ502: نداء `:commit` كان بياخد `name` بالدومين الكامل (`https://firestore.googleapis.com/v1/...`)، وFirestore بيرفضه: «Document name … lacks "projects" at index 0». الاسم لازم يكون مسار نسبي (`projects/<project>/databases/(default)/documents/<collection>/<id>`). اتصلح في `DOCS`، والكتابة على الكوبون سايبينها زي ما هي لأن اسمها جاي من رد الـGET وهو نسبي أصلاً.

## إصلاح 3:27 ص — كوبونات اللوحة
قبل كده الـWorker كان بيعلّم أي كوبون «مستخدم» بعد أول طلب، يعني PANDA10T كان هيموت بعد أول عميل. دلوقتي اللي بيتعلّم مستخدم هو كوبون العجلة بس (اللي عنده ownerUid)؛ كوبونات اللوحة برومو وبتتكرر. اللي لسه ناقص (مقصود، زي مسار العميل القديم): مفيش تحقق سيرفر إن نفس العميل استخدم البرومو قبل كده — العميل بيتحقق محليًا.

## المخزون (19 ديسمبر، 3:12 م)
خصم المخزون بقى في نفس الـcommit بتاع الطلب: كل منتج بيتكتب بـstock الجديد مع `currentDocument.updateTime` اللي اتقرأ قبلها. لو حد سبقنا وعدّل المنتج، الـcommit كله بيفشل (FAILED_PRECONDITION) والعميل بياخد «الكمية اللي في السلة اتغيرت — راجع السلة وجرب تاني» — يعني مفيش طلب بيتكتب بمخزون قديم. وكمان الكمية بتتجمع على نفس المنتج لو اتكرر في أكتر من سطر في السلة.
اتشال حقل `diag` من رد الـ502 (التشخيص خلص)، واللوج لسه بيتكتب.
