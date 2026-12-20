/* اختبارات البوت: Telegram و Firestore وهميين — node tests.mjs */
import crypto from "node:crypto";
import assert from "node:assert/strict";

const store = new Map();
const enc = (v) => {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
};
const dec = (v) => {
  if (!v || typeof v !== "object") return null;
  if ("nullValue" in v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("booleanValue" in v) return !!v.booleanValue;
  if ("timestampValue" in v) return Date.parse(v.timestampValue);
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, dec(x)]));
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(dec);
  return null;
};
const plain = (doc) => Object.fromEntries(Object.entries(doc.fields || {}).map(([k, v]) => [k, dec(v)]));
const put = (path, obj, created) => store.set(path, { fields: Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, enc(v)])), created: created || (store.get(path) || {}).created || Date.now() });

const tgCalls = [];
const pushCalls = [];
let msgId = 100;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u === "https://oauth2.googleapis.com/token") return new Response(JSON.stringify({ access_token: "t", expires_in: 3600 }), { status: 200 });
  if (u.startsWith("https://api.telegram.org/file/")) return new Response(new Uint8Array([1, 2, 3, 4, 5]), { status: 200 });
  const raw = init.body ? String(init.body) : "";
  const body = raw.trim().startsWith("{") ? JSON.parse(raw) : null;
  const method = String(init.method || "GET").toUpperCase();
  if (u.startsWith("https://api.telegram.org/")) {
    const m = u.split("/").pop();
    tgCalls.push({ method: m, body });
    if (m === "getFile") return new Response(JSON.stringify({ ok: true, result: { file_path: "photos/p.jpg" } }), { status: 200 });
    return new Response(JSON.stringify({ ok: true, result: { message_id: ++msgId } }), { status: 200 });
  }
  if (u.startsWith("https://push.example/")) {
    const hdrs = {};
    for (const [k, v] of Object.entries(init.headers || {})) hdrs[k.toLowerCase()] = v;
    pushCalls.push({ url: u, headers: hdrs, body: init.body });
    return new Response("", { status: u.includes("dead") ? 410 : 201 });
  }
  if (u.startsWith("https://firestore.googleapis.com/")) {
    const prefix = "/v1/projects/boda-store-44a77/databases/(default)/documents";
    const rest = u.slice(u.indexOf(prefix) + prefix.length);
    const [pathPart, query] = rest.split("?");
    if (u.includes(":runAggregationQuery")) {
      const coll = (body.structuredAggregationQuery || body).structuredQuery.from[0].collectionId;
      const n = [...store.keys()].filter((p) => p.startsWith(coll + "/") && p.split("/").length === 2).length;
      return new Response(JSON.stringify([{ result: { aggregateFields: { c: { integerValue: String(n) } } } }]), { status: 200 });
    }
    if (u.includes(":runQuery")) {
      const q = body.structuredQuery;
      const coll = q.from[0].collectionId;
      let rows = [...store.entries()].filter(([p]) => p.startsWith(coll + "/") && p.split("/").length === 2)
        .map(([p, d]) => ({ name: "projects/x/databases/(default)/documents/" + p, fields: d.fields, createTime: new Date(d.created || Date.now()).toISOString() }));
      const ff = q.where && q.where.fieldFilter;
      if (ff) rows = rows.filter((r) => dec(r.fields[ff.field.fieldPath]) > dec(ff.value));
      if (q.orderBy) {
        const f = q.orderBy[0].field.fieldPath, dir = q.orderBy[0].direction;
        rows.sort((a, b) => ((dec(a.fields[f]) || 0) - (dec(b.fields[f]) || 0)) * (dir === "DESCENDING" ? -1 : 1));
      }
      return new Response(JSON.stringify(rows.slice(0, q.limit || 100).map((r) => ({ document: r }))), { status: 200 });
    }
    const path = pathPart.replace(/^\//, "");
    if (method === "GET") {
      const d = store.get(path);
      if (!d) return new Response("{}", { status: 404 });
      return new Response(JSON.stringify({ name: path, fields: d.fields }), { status: 200 });
    }
    if (method === "DELETE") { store.delete(path); return new Response("{}", { status: 200 }); }
    if (method === "POST") {
      const did = ((query || "").match(/documentId=([^&]+)/) || [])[1];
      const full = did ? path + "/" + decodeURIComponent(did) : path;
      if (store.has(full)) return new Response(JSON.stringify({ error: { status: "ALREADY_EXISTS", code: 409 } }), { status: 409 });
      store.set(full, { fields: body.fields || {}, created: Date.now() });
      return new Response(JSON.stringify({ name: full, fields: body.fields || {} }), { status: 200 });
    }
    if (method === "PATCH") {
      const mask = [...(query || "").matchAll(/updateMask\.fieldPaths=([^&]+)/g)].map((m) => decodeURIComponent(m[1]));
      const prev = store.get(path);
      const cur = prev ? { ...prev.fields } : {};
      if (mask.length) for (const k of mask) { if (body.fields[k] === undefined) delete cur[k]; else cur[k] = body.fields[k]; }
      else Object.assign(cur, body.fields || {});
      store.set(path, { fields: cur, created: prev && prev.created ? prev.created : Date.now() });
      return new Response(JSON.stringify({ name: path, fields: cur }), { status: 200 });
    }
  }
  throw new Error("unexpected fetch " + u);
};

const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const kv = new Map();
const kvPuts = [];
const kvGets = [];
const STATE = { async get(k) { kvGets.push(k); return kv.has(k) ? kv.get(k) : null; }, async put(k, v) { kvPuts.push(k); kv.set(k, String(v)); }, async delete(k) { kv.delete(k); } };
const env = {
  BOT_TOKEN: "T", WEBHOOK_SECRET: "S", BOT_CLAIM_CODE: "CLAIM", PROJECT_ID: "boda-store-44a77",
  WORKER_URL: "https://bot.example", OWNER_TELEGRAM_ID: "555", STATE,
  VAPID_PRIVATE: JSON.stringify(crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" })),
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ client_email: "b@x.iam", private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString() }),
};
const worker = (await import("./worker.js")).default;
const post = (u) => worker.fetch(new Request("https://bot.example/", { method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "S" }, body: JSON.stringify(u) }), env, {});
const msg = (text, from = 555, extra = {}) => ({ message: { message_id: ++msgId, from: { id: from }, chat: { id: from }, text, ...extra } });
const cb = (data, from = 555) => ({ callback_query: { id: "c" + ++msgId, from: { id: from }, data, message: { message_id: ++msgId, chat: { id: from } } } });
const runCron = async (at) => { let p; await worker.scheduled({ scheduledTime: at || Date.now() }, env, { waitUntil: (x) => { p = x; } }); if (p) await p; };
const lastEdit = () => [...tgCalls].reverse().find((c) => c.method === "editMessageText");
const lastSend = () => [...tgCalls].reverse().find((c) => c.method === "sendMessage");
const ok = (n) => console.log("PASS", n);

const now = Date.now();
put("pkw_orders/PKW-A1", { code: "PKW-A1", userId: "u1", customer: { name: "منة", phone: "01012345678", address: "المنصورة", gov: "الدقهلية" }, items: [{ id: "pk-1", name: "بيجامة", qty: 1, price: 250 }], subtotal: 250, shipping: null, discount: 0, total: 250, status: "new", createdAt: now - 3600e3 });
put("pkw_products/pk-1", { name_ar: "بيجامة باندا", cat: "pajamas", price: 250, stock: 7, hidden: false, sizes: ["2", "4"], images: [] });
put("pkw_products/pk-2", { name_ar: "فستان", cat: "girls", price: 400, stock: 0, hidden: false, images: [] });
put("pkw_categories/pajamas", { name_ar: "بيجامات", name_en: "", order: 0 });
put("pkw_categories/girls", { name_ar: "بناتي", name_en: "", order: 1 });
put("pkw_users/u1", { name: "منة", phone: "01012345678", email: "m@x.com" });
put("pkw_reviews/r1", { productId: "pk-1", name: "سارة", rating: 2, text: "مقاس صغير", createdAt: now });
put("pkw_coupons/OLD10", { code: "OLD10", type: "percent", value: 10, active: true, createdAt: now });
put("pkw_wheel_config/main", { enabled: false, hidden: true });
put("pkw_wheel_prizes/pr1", { label_ar: "خصم ١٠٪", type: "discount", percent: 10, weight: 10, active: true, order: 0 });
put("pkw_public/config", { store_ar: "Panda", shipping: 60, freeOver: 1500, news: [{ id: "n1", text: "شحن مجاني", on: true }], newsOn: true, maintenance: false });

/* القفل */
{
  const before = tgCalls.length;
  await post(msg("/start", 999));
  const calls = tgCalls.slice(before);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.text, "مش مسموح.");
  ok("stranger refused");
}
/* القائمة */
await post(msg("/start"));
assert.match(lastSend().body.text, /Panda Kids Wear/);
assert.ok(lastSend().body.reply_markup.inline_keyboard.length >= 4);
ok("menu");

/* الطلبات: فلتر + تفاصيل + بحث */
await post(cb("o:l:new:0"));
assert.match(lastEdit().body.text, /الطلبات/);
await post(cb("o:PKW-A1"));
assert.match(lastEdit().body.text, /منة/);
await post(cb("o:q"));
await post(msg("01012345678"));
assert.match(lastSend().body.text, /نتايج البحث/);
ok("orders filter/detail/search");

/* تغيير حالة + سجل */
await post(cb("os:PKW-A1:shipped"));
assert.equal(plain(store.get("pkw_orders/PKW-A1")).status, "shipped");
const logCount = () => [...store.keys()].filter((k) => k.startsWith("pkw_logs/")).length;
assert.ok(logCount() >= 1);
ok("order status + audit");

/* المنتجات: تعديل سعر (تحقق) */
await post(cb("p:pk-1"));
assert.match(lastEdit().body.text, /بيجامة باندا/);
await post(cb("pf:price:pk-1"));
await post(msg("-5"));
assert.match(lastSend().body.text, /السعر لازم/);
await post(cb("pf:price:pk-1"));
await post(msg("275"));
assert.equal(plain(store.get("pkw_products/pk-1")).price, 275);
ok("product price edit + validation");

/* المنتجات: تعديل مخزون واسم ومقاسات */
await post(cb("pf:stock:pk-1")); await post(msg("12"));
assert.equal(plain(store.get("pkw_products/pk-1")).stock, 12);
await post(cb("pf:sizes:pk-1")); await post(msg("2,4,6"));
assert.deepEqual(plain(store.get("pkw_products/pk-1")).sizes, ["2", "4", "6"]);
ok("stock + sizes");

/* إخفاء منتج */
await post(cb("ph:pk-1"));
assert.equal(plain(store.get("pkw_products/pk-1")).hidden, true);
ok("hide product");

/* حذف منتج موجود في طلب → مرفوض */
await post(cb("pdx:pk-1"));
assert.ok(store.get("pkw_products/pk-1"));
ok("product delete refused when ordered");

/* إضافة منتج بالصورة */
await post(cb("pa:s"));
await post({ message: { message_id: ++msgId, from: { id: 555 }, chat: { id: 555 }, photo: [{ file_id: "f1" }] } });
assert.match(lastSend().body.text, /اسم المنتج/);
await post(msg("تيشيرت باندا"));
await post(msg("300"));
assert.match(lastSend().body.text, /اختار/);
await post(cb("pac:pajamas"));
await post(msg("2,4"));
await post(msg("5"));
assert.match(lastSend().body.text, /منتج جديد/);
const before = [...store.keys()].filter((k) => k.startsWith("pkw_products/")).length;
await post(cb("pa:ok"));
const after = [...store.keys()].filter((k) => k.startsWith("pkw_products/")).length;
assert.equal(after, before + 1);
ok("product create with photo");

/* التصنيفات */
await post(cb("cat:n"));
await post(msg("أحذية"));
assert.ok([...store.keys()].some((k) => k.startsWith("pkw_categories/") && plain(store.get(k)).name_ar === "أحذية"));
await post(cb("cat:girls"));
await post(cb("crn:girls"));
await post(msg("بناتي جديد"));
assert.equal(plain(store.get("pkw_categories/girls")).name_ar, "بناتي جديد");
await post(cb("cdelx:pajamas")); // فيه منتجات
assert.ok(store.get("pkw_categories/pajamas"));
ok("categories add/rename/delete-guard");

/* العملاء */
await post(cb("cu:l:0"));
assert.match(lastEdit().body.text, /الحسابات المسجلة/);
await post(cb("cu:u1"));
assert.match(lastEdit().body.text, /منة/);
ok("customers");

/* حسابات: بحث + كارت + حظر بالإيميل + فك */
const lastOut = () => [...tgCalls].reverse().find((x) => x.method === "sendMessage" || x.method === "editMessageText");
await post(msg("/users منة"));
assert.match(lastOut().body.text, /بحث/);
await post(msg("/users حد مش موجود"));
assert.match(lastOut().body.text, /مفيش حسابات/);
await post(msg("/user m@x.com"));
assert.match(lastOut().body.text, /m@x\.com/);
assert.match(lastOut().body.text, /01012345678/);
await post(msg("/user nobody@x.com"));
assert.match(lastOut().body.text, /مش موجود/);
assert.ok(![...store.keys()].some((k) => k.startsWith("pkw_bans/")));
await post(msg("/ban m@x.com طلب وهمي"));
assert.ok(store.get("pkw_bans/u1"), "uid ban row");
assert.ok(store.get("pkw_bans/01012345678"), "phone ban row");
assert.ok(store.get("pkw_bans/m@x.com"), "email ban row");
assert.equal(plain(store.get("pkw_users/u1")).blocked, true);
assert.ok([...store.keys()].some((k) => k.startsWith("pkw_logs/") && /حظر حساب/.test(plain(store.get(k)).action || "")));
await post(msg("/ban nobody@x.com سبب"));
assert.match(lastSend().body.text, /مش موجود/);
await post(msg("/user m@x.com"));
assert.match(lastOut().body.text, /محظور/);
await post(msg("/unban m@x.com"));
assert.ok(!store.get("pkw_bans/u1"));
assert.ok(!store.get("pkw_bans/m@x.com"));
assert.equal(plain(store.get("pkw_users/u1")).blocked, false);
ok("accounts: search, card, ban by email, unban");

/* إلغاء الطلب بيرجّع المخزون + الحالة الجديدة */
put("pkw_products/pk-1", { name_ar: "بيجامة", price: 250, stock: 2, cat: "c" });
await post(cb("o:PKW-A1"));
await post(cb("os:PKW-A1:confirmed"));
assert.equal(plain(store.get("pkw_orders/PKW-A1")).status, "confirmed");
await post(cb("oc:PKW-A1"));
await post(cb("ocy:PKW-A1"));
await post(msg("العميل غير رأيه"));
assert.equal(plain(store.get("pkw_orders/PKW-A1")).status, "cancelled");
assert.equal(plain(store.get("pkw_orders/PKW-A1")).cancelReason, "العميل غير رأيه");
assert.equal(plain(store.get("pkw_products/pk-1")).stock, 3);
assert.equal(plain(store.get("pkw_orders/PKW-A1")).stockReturned, true);
ok("cancel restores stock");

/* ملخص اليوم */
await post(cb("st:sum"));
assert.match(lastEdit().body.text, /ملخص اليوم/);
ok("daily summary screen");

/* التقييمات */
await post(cb("rv:l"));
await post(cb("rv:r1"));
assert.match(lastEdit().body.text, /مقاس صغير/);
await post(cb("rva:r1"));
assert.equal(plain(store.get("pkw_reviews/r1")).approved, true);
await post(cb("rvr:r1"));
assert.equal(plain(store.get("pkw_reviews/r1")).approved, false);
ok("reviews approve/reject");
await post(cb("rvdx:r1"));
assert.ok(!store.get("pkw_reviews/r1"));
ok("reviews delete");

/* الكوبونات */
await post(cb("c:new"));
await post(msg("panda15"));
await post(cb("c:t:percent"));
await post(msg("150"));
assert.match(lastSend().body.text, /النسبة لازم/);
await post(msg("15"));
await post(msg("5"));
await post(msg("7"));
await post(cb("c:ok"));
assert.equal(plain(store.get("pkw_coupons/PANDA15")).value, 15);
assert.equal(plain(store.get("pkw_coupons/PANDA15")).maxUses, 5);
assert.ok(plain(store.get("pkw_coupons/PANDA15")).endsAt > Date.now());
await post(cb("c:tg:PANDA15"));
assert.equal(plain(store.get("pkw_coupons/PANDA15")).active, false);
await post(cb("c:delx:OLD10"));
assert.ok(!store.get("pkw_coupons/OLD10"));
ok("coupons create/toggle/delete");

/* العجلة */
await post(cb("w:on"));
assert.equal(plain(store.get("pkw_wheel_config/main")).enabled, true);
await post(cb("w:new"));
await post(msg("خصم ٢٠٪"));
await post(cb("w:ptype:discount"));
await post(msg("20"));
await post(msg("15"));
const prizes = [...store.keys()].filter((k) => k.startsWith("pkw_wheel_prizes/"));
assert.equal(prizes.length, 2);
await post(cb("w:wfrom"));
await post(msg("18:30"));
assert.equal(plain(store.get("pkw_wheel_config/main")).window.dailyFrom, 1110);
ok("wheel switches/prize/window");

/* الإعدادات */
await post(cb("s:e:shipping"));
await post(msg("abc"));
assert.match(lastSend().body.text, /لازم رقم/);
await post(cb("s:e:shipping"));
await post(msg("75"));
const cfg = plain(store.get("pkw_public/config"));
assert.equal(cfg.shipping, 75);
assert.equal(cfg.shippingConfirmed, true);
await post(cb("s:maint"));
assert.equal(plain(store.get("pkw_public/config")).maintenance, true);
await post(cb("s:maint"));
assert.equal(plain(store.get("pkw_public/config")).maintenance, false);
ok("settings edit + validation");

/* الأرقام والسجل */
await post(cb("st:h"));
assert.match(lastEdit().body.text, /النهاردة/);
await post(cb("lg:l"));
assert.match(lastEdit().body.text, /السجل/);
ok("stats + log");


/* الإدمنز */
await post(cb("ad:n"));
await post(msg("777"));
await post(msg("محمد"));
await post(cb("ad:np:orders"));
await post(cb("ad:np:products"));
await post(cb("ad:ok"));
const adm = plain(store.get("pkw_bot_admins/777"));
assert.deepEqual(adm.perms.sort(), ["orders", "products"]);
ok("admin add with perms");

/* إدمن بصلاحية واحدة: مسموح للطلبات، مرفوض للكوبونات */
await post(cb("o:l::0", 777));
assert.match(lastEdit().body.text, /الطلبات/);
const beforeDenied = tgCalls.length;
await post(cb("c:l", 777));
const denied = tgCalls.slice(beforeDenied);
assert.ok(denied.some((c) => c.method === "answerCallbackQuery" && /مش مسموح/.test(c.body.text || "")));
ok("scoped admin blocked outside perms");

/* إشعار المالك لما إدمن يعمل حاجة */
{
  const n = tgCalls.length;
  await post(cb("os:PKW-A1:preparing", 777));
  const toOwner = tgCalls.slice(n).filter((c) => c.method === "sendMessage" && String(c.body.chat_id) === "555" && /👤/.test(c.body.text || ""));
  assert.ok(toOwner.length >= 1);
  ok("owner notified of admin action");
}

/* منح محاولات العجلة من قائمة الحسابات */
await post(cb("wg:l:0"));
assert.match(lastEdit().body.text, /حسابات الموقع/);
await post(cb("wg:q"));
await post(msg("منة"));

assert.match(lastSend().body.text, /بحث/);
await post(cb("wg:g:u1"));
assert.match(lastEdit().body.text, /منة/);
await post(cb("wg:gr:u1"));
await post(msg("3"));
await post(cb("wg:c:1"));
await post(msg("2"));
assert.match(lastSend().body.text, /منح/);
await post(cb("wg:ok"));
const g = plain(store.get("pkw_wheel_grants/u1"));
assert.equal(g.extraSpins, 3);
assert.equal(g.noCooldown, true);
assert.ok(g.expiresAt > Date.now());
assert.equal(g.grantedBy, "bot:555");
ok("wheel grant created with the agreed shape");

/* إلغاء المنح */
await post(cb("wg:delx:u1"));
assert.ok(!store.get("pkw_wheel_grants/u1"));
ok("grant revoked");


/* Web Push */
{
  const r = await worker.fetch(new Request("https://bot.example/push/key"), env, {});
  const j = await r.json();
  assert.match(j.key, /^B[A-Za-z0-9_-]{80,}$/);
  ok("push public key endpoint");
}
{
  const b64u = (b) => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const mk = () => {
    const { publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
    const raw = publicKey.export({ format: "jwk" });
    const d64 = (x) => Buffer.from(String(x).replace(/-/g, "+").replace(/_/g, "/"), "base64");
    return { p256dh: b64u(Buffer.concat([Buffer.from([4]), d64(raw.x), d64(raw.y)])), auth: b64u(crypto.randomBytes(16)) };
  };
  put("pkw_push_subs/s1", { endpoint: "https://push.example/good/1", keys: mk(), uid: "u1", createdAt: Date.now() });
  put("pkw_push_subs/s2", { endpoint: "https://push.example/dead/1", keys: mk(), uid: "u2", createdAt: Date.now() });
  await post(cb("n:h"));
  assert.match(lastEdit().body.text, /أجهزة مشتركة/);
  await post(cb("n:new"));
  await post(msg("خصم النهاردة"));
  await post(msg("خصم 20% على كل الملابس"));
  await post(msg("/shop.html"));
  await post(cb("n:aud:all"));
  assert.match(lastSend().body.text, /هيبعت/);
  await post(cb("n:ok"));
  assert.equal(pushCalls.length, 2);
  const c0 = pushCalls[0];
  assert.match(c0.headers.authorization, /^vapid t=.+\..+\..+, k=B/);
  assert.equal(c0.headers["content-encoding"], "aes128gcm");
  const body = new Uint8Array(c0.body);
  assert.equal(body[20], 65); // idlen
  assert.equal(body[21], 4); // uncompressed point
  assert.ok(body.length > 86);
  assert.ok(!store.get("pkw_push_subs/s2"));
  assert.ok(store.get("pkw_push_subs/s1"));
  assert.match(lastEdit().body.text, /وصل: <b>1<\/b>/);
  const logs = [...store.keys()].filter((k) => k.startsWith("pkw_logs/")).map((k) => plain(store.get(k)));
  assert.ok(logs.some((l) => /إرسال إشعارات/.test(l.action) && /وصل 1/.test(l.target)));
  ok("push send, dead prune, audit");
  await post(cb("n:new"));
  await post(msg("تاني"));
  await post(msg("مش هينفع دلوقتي"));
  await post(msg("-"));
  await post(cb("n:aud:all"));
  await post(cb("n:ok"));
  assert.match(lastSend().body.text, /استنى دقيقة/);
  ok("push rate limit");
}


/* فك التشفير والتأكد من توقيع VAPID (تحقق حقيقي، مش شكلي) */
{
  const wc = globalThis.crypto;
  const ua = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const uaJwk = ua.publicKey.export({ format: "jwk" });
  const b64u = (b) => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const d64 = (x) => Buffer.from(String(x).replace(/-/g, "+").replace(/_/g, "/"), "base64");
  const uaRaw = Buffer.concat([Buffer.from([4]), d64(uaJwk.x), d64(uaJwk.y)]);
  const auth = crypto.randomBytes(16);
  put("pkw_push_subs/dec1", { endpoint: "https://push.example/good/dec", keys: { p256dh: b64u(uaRaw), auth: b64u(auth) }, uid: "u1", createdAt: Date.now() });
  pushCalls.length = 0;
  put("pkw_bot/state", { ...plain(store.get("pkw_bot/state") || { fields: {} }), lastPushAt: 0 });
  await post(cb("n:h"));
  await post(cb("n:new"));
  await post(msg("عنوان"));
  await post(msg("نص"));
  await post(msg("-"));
  await post(cb("n:aud:all"));
  await post(cb("n:ok"));
  const call = pushCalls.find((c) => c.url.includes("/dec")) || pushCalls[0];
  const body = new Uint8Array(call.body);
  const salt = body.slice(0, 16);
  const idlen = body[20];
  const asPub = body.slice(21, 21 + idlen);
  const ct = body.slice(21 + idlen);
  const uaPriv = await wc.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: uaJwk.x, y: uaJwk.y, d: ua.privateKey.export({ format: "jwk" }).d }, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
  const asKey = await wc.subtle.importKey("raw", asPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await wc.subtle.deriveBits({ name: "ECDH", public: asKey }, uaPriv, 256));
  const cat = (...a) => { const n = a.reduce((x, y) => x + y.length, 0); const o = new Uint8Array(n); let off = 0; for (const x of a) { o.set(x, off); off += x.length; } return o; };
  const hk = async (ikm, sl, info, len) => {
    const k = await wc.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
    return new Uint8Array(await wc.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: sl, info }, k, len * 8));
  };
  const info = cat(new TextEncoder().encode("WebPush: info\0"), uaRaw, asPub);
  const ikm = await hk(shared, auth, info, 32);
  const cek = await hk(ikm, salt, new TextEncoder().encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hk(ikm, salt, new TextEncoder().encode("Content-Encoding: nonce\0"), 12);
  const aes = await wc.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
  const decoded = new TextDecoder().decode(await wc.subtle.decrypt({ name: "AES-GCM", iv: nonce }, aes, ct));
  assert.ok(decoded.endsWith("\u0002"));
  const msgObj = JSON.parse(decoded.slice(0, -1));
  assert.equal(msgObj.title, "عنوان");
  assert.equal(msgObj.body, "نص");
  assert.equal(msgObj.url, "/");
  ok("push payload decrypts with the subscription key");

  const authz = call.headers.authorization;
  const jwt = /t=([^,]+)/.exec(authz)[1];
  const [h, c, sig] = jwt.split(".");
  const claims = JSON.parse(Buffer.from(c.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString());
  assert.equal(claims.aud, "https://push.example");
  assert.ok(claims.exp > Date.now() / 1000);
  const pubKey = crypto.createPublicKey({ key: { kty: "EC", crv: "P-256", x: JSON.parse(env.VAPID_PRIVATE).x, y: JSON.parse(env.VAPID_PRIVATE).y }, format: "jwk" });
  const okSig = crypto.verify("sha256", Buffer.from(h + "." + c), { key: pubKey, dsaEncoding: "ieee-p1363" }, Buffer.from(sig.replace(/-/g, "+").replace(/_/g, "/"), "base64"));
  assert.ok(okSig);
  ok("VAPID JWT signature verifies");
}


/* صفر مشتركين: رسالة واضحة، مفيش خطوة معلقة، مفيش سجل ولا حد للوقت */
{
  for (const k of [...store.keys()].filter((x) => x.startsWith("pkw_push_subs/"))) store.delete(k);
  put("pkw_bot/state", { ...plain(store.get("pkw_bot/state") || { fields: {} }), lastPushAt: 0 });
  const logsBefore = [...store.keys()].filter((k) => k.startsWith("pkw_logs/")).length;
  const stBefore = plain(store.get("pkw_bot/state") || { fields: {} });
  await post(cb("n:h"));
  assert.match(lastEdit().body.text, /محدش فعّل الإشعارات/);
  await post(cb("n:new"));
  assert.match(lastSend().body.text, /محدش فعّل الإشعارات/);
  assert.equal((plain(store.get("pkw_bot/state") || { fields: {} }).flow || {}).kind, undefined);
  ok("zero subscribers: honest message, no flow");

  /* جهاز واحد → المعاينة بتقول العدد، وبعدها الجهاز يختفي قبل الإرسال */
  const b64u = (b) => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const d64 = (x) => Buffer.from(String(x).replace(/-/g, "+").replace(/_/g, "/"), "base64");
  const kp = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const j = kp.publicKey.export({ format: "jwk" });
  put("pkw_push_subs/only1", { endpoint: "https://push.example/good/only1", keys: { p256dh: b64u(Buffer.concat([Buffer.from([4]), d64(j.x), d64(j.y)])), auth: b64u(crypto.randomBytes(16)) }, uid: "u1", createdAt: Date.now() });
  await post(cb("n:new"));
  await post(msg("عنوان"));
  await post(msg("نص"));
  await post(msg("-"));
  await post(cb("n:aud:all"));
  assert.match(lastSend().body.text, /هيبعت لـ <b>1<\/b> جهاز/);
  store.delete("pkw_push_subs/only1");
  await post(cb("n:ok"));
  assert.match(lastSend().body.text, /محدش فعّل الإشعارات/);
  assert.equal([...store.keys()].filter((k) => k.startsWith("pkw_logs/")).length, logsBefore);
  assert.equal(plain(store.get("pkw_bot/state") || { fields: {} }).lastPushAt, stBefore.lastPushAt);
  ok("zero-target send: no log, no rate-limit stamp");
}


/* الحظر: مستند id = القيمة نفسها */
{
  await post(cb("b:l"));
  assert.match(lastEdit().body.text, /الحظر/);
  await post(cb("b:n"));
  await post(cb("b:t:phone"));
  await post(msg("01099998888"));
  await post(msg("سبام"));
  await post(msg("0"));
  assert.match(lastSend().body.text, /تأكيد الحظر/);
  await post(cb("b:ok"));
  const ban = plain(store.get("pkw_bans/01099998888"));
  assert.equal(ban.type, "phone");
  assert.equal(ban.value, "01099998888");
  assert.equal(ban.reason, "سبام");
  assert.equal(ban.by, "bot:555");
  assert.equal(ban.until, undefined);
  ok("ban by phone -> pkw_bans/<phone>, id is the value");

  await post(cb("b:t:phone"));
  await post(msg("01099998888"));
  assert.match(lastSend().body.text, /محظور بالفعل/);
  ok("double ban refused");

  await post(cb("b:v:01099998888"));
  assert.match(lastEdit().body.text, /سبام/);
  await post(cb("b:u:01099998888"));
  assert.match(lastEdit().body.text, /ترفع الحظر/);
  await post(cb("b:ux:01099998888"));
  assert.equal(store.get("pkw_bans/01099998888"), undefined);
  ok("unban behind a confirm");

  await post(cb("b:t:email"));
  await post(msg("Bad@Mail.com"));
  await post(msg("-"));
  await post(msg("3"));
  await post(cb("b:ok"));
  const be = plain(store.get("pkw_bans/bad@mail.com"));
  assert.equal(be.type, "email");
  assert.ok(be.until > Date.now());
  ok("ban by email lowercased, with duration");

  await post(cb("bu:u1"));
  assert.match(lastSend().body.text, /السبب/);
  await post(msg("طلب وهمي"));
  await post(msg("0"));
  await post(cb("b:ok"));
  assert.equal(plain(store.get("pkw_bans/u1")).type, "uid");
  ok("quick ban from the customer screen");
}

/* الزوار */
{
  put("pkw_visits/d1", { deviceId: "d1", firstSeenAt: Date.now() - 2000, lastSeenAt: Date.now(), visits: 2, ua: "Mozilla/5.0 (iPhone) Safari" });
  put("pkw_visits/d2", { deviceId: "d2", uid: "u1", firstSeenAt: Date.now(), lastSeenAt: Date.now(), visits: 1, ua: "Mozilla/5.0 (Linux; Android) Chrome" });
  await post(cb("v:h"));
  const t = lastEdit().body.text;
  assert.match(t, /الزوار/);
  assert.match(t, /النهاردة: <b>2<\/b>/);
  assert.match(t, /أول مرة يدخلوا النهاردة: <b>2<\/b>/);
  ok("visitors screen: active today, new today, last 20");
}

/* الكرون: طلب جديد + حساب جديد + زائر جديد — مرة واحدة بس */
{
  const t0 = Date.now();
  const stSeed = plain(store.get("pkw_bot/state") || { fields: {} });
  put("pkw_bot/state", { ...stSeed, kv: { ...(stSeed.kv || {}), "mark:orders": String(t0 - 5000) } });
  put("pkw_orders/PKW-B2", { code: "PKW-B2", userId: "u2", customer: { name: "هدى", phone: "01112223334" }, items: [{ name: "جاكيت", qty: 2, price: 300 }], total: 600, status: "new", createdAt: t0 });
  const before = tgCalls.length;
  const base = Math.ceil(t0 / 600000) * 600000;
  await runCron(base);
  const note = tgCalls.slice(before).find((c) => c.method === "sendMessage" && /طلب جديد/.test(c.body.text || ""));
  assert.ok(note, "order notification sent");
  assert.match(note.body.text, /جاكيت/);
  assert.match(note.body.text, /600/);
  assert.match(note.body.text, /01112223334/);
  const btns = note.body.reply_markup.inline_keyboard.flat().map((b) => b.callback_data);
  assert.ok(btns.includes("os:PKW-B2:preparing") && btns.includes("os:PKW-B2:shipped"));
  ok("new order: items, total, phone, status buttons");

  const b2 = tgCalls.length;
  await runCron(base + 60000);
  assert.equal(tgCalls.slice(b2).filter((c) => /طلب جديد/.test(c.body.text || "")).length, 0);
  ok("order notification not repeated");

  /* حساب جديد */
  const u0 = tgCalls.length;
  put("pkw_users/u9", { name: "سلمى", phone: "01055556666", email: "s@x.com", updatedAt: Date.now() }, Date.now() + 5000);
  await runCron(base + 300000);
  const un = tgCalls.slice(u0).find((c) => /حساب جديد/.test(c.body.text || ""));
  assert.ok(un, "new account notification sent");
  assert.match(un.body.text, /سلمى/);
  assert.match(un.body.text, /01055556666/);
  assert.match(un.body.text, /s@x\.com/);
  const ub = un.body.reply_markup.inline_keyboard.flat().map((b) => b.callback_data);
  assert.ok(ub.includes("cu:u9") && ub.includes("bu:u9"));
  ok("new account: name, phone, email, buttons");

  /* تعديل بيانات حساب قديم مايبعتش إشعار تاني */
  const u1b = tgCalls.length;
  put("pkw_users/u9", { name: "سلمى محمد", phone: "01055556666", email: "s@x.com", updatedAt: Date.now() + 1000 });
  await runCron(base + 600000);
  assert.equal(tgCalls.slice(u1b).filter((c) => c.body && /حساب جديد/.test(c.body.text || "")).length, 0);
  ok("profile edit does not re-announce the account");

  /* زائر جديد */
  const v0 = tgCalls.length;
  put("pkw_visits/d3", { deviceId: "d3", firstSeenAt: Date.now() + 2000, lastSeenAt: Date.now() + 2000, visits: 1, ua: "Mozilla/5.0 (Windows) Chrome" });
  await runCron(base + 720000);
  const vn = tgCalls.slice(v0).find((c) => /زائر جديد/.test(c.body.text || ""));
  assert.ok(vn, "new visitor notification sent");
  assert.match(vn.body.text, /ويندوز/);
  const v1b = tgCalls.length;
  put("pkw_visits/d3", { deviceId: "d3", firstSeenAt: Date.now() + 2000, lastSeenAt: Date.now() + 9000, visits: 4, ua: "Mozilla/5.0 (Windows) Chrome" });
  await runCron(base + 840000);
  assert.equal(tgCalls.slice(v1b).filter((c) => /زائر جديد/.test(c.body.text || "")).length, 0);
  ok("visitor notified once, not on every visit");
}


/* أول تشغيل بعد النشر: العلامة تتبني من حالة Firestore من غير ما تعيد إشعار آخر طلب */
{
  kv.delete("mark:orders");
  const t1 = Date.now();
  const st = plain(store.get("pkw_bot/state") || { fields: {} });
  put("pkw_bot/state", { ...st, lastOrderTs: t1 - 60000 });
  put("pkw_orders/PKW-C3", { code: "PKW-C3", userId: "u3", customer: { name: "أمير", phone: "01000001111" }, items: [{ name: "طقم", qty: 1, price: 100 }], total: 100, status: "new", createdAt: t1 - 60000 });
  const base3 = Math.ceil(t1 / 600000) * 600000;
  const b0 = tgCalls.length;
  await runCron(base3 + 60000);
  assert.equal(tgCalls.slice(b0).filter((c) => /طلب جديد/.test(c.body.text || "")).length, 0);
  ok("first run after deploy does not replay the last order");

  put("pkw_orders/PKW-C4", { code: "PKW-C4", userId: "u4", customer: { name: "أمير", phone: "01000001111" }, items: [{ name: "طقم", qty: 1, price: 120 }], total: 120, status: "new", createdAt: t1 });
  const b1 = tgCalls.length;
  await runCron(base3 + 120000);
  const n = tgCalls.slice(b1).find((c) => /طلب جديد/.test(c.body.text || ""));
  assert.ok(n, "the order after the seeded marker is announced");
  assert.match(n.body.text, /PKW-C4/);
  ok("order after the seeded marker is announced");
}

/* لوحة التحكم + منتج: وصف/مميز/تخفيض */
await post(msg("/start"));
assert.match(lastOut().body.text, /مبيعات النهاردة/);
assert.match(lastOut().body.text, /العملاء/);
await post(cb("dash"));
assert.match(lastOut().body.text, /حالة المتجر/);
ok("dashboard screen");

await post(cb("pf:desc:pk-1"));
await post(msg("قطن 100% — مقاس مريح"));
assert.equal(plain(store.get("pkw_products/pk-1")).desc_ar, "قطن 100% — مقاس مريح");
await post(cb("pfeat:pk-1"));
assert.equal(plain(store.get("pkw_products/pk-1")).featured, true);
await post(cb("pfeat:pk-1"));
assert.equal(plain(store.get("pkw_products/pk-1")).featured, false);
await post(cb("pf:oldPrice:pk-1"));
await post(msg("400"));
assert.equal(plain(store.get("pkw_products/pk-1")).oldPrice, 400);
await post(cb("pf:oldPrice:pk-1"));
await post(msg("-"));
assert.equal(plain(store.get("pkw_products/pk-1")).oldPrice, 0);
ok("product desc, featured, discount");

/* المرحلة ٢: نقاط + رسالة لعميل + بث عرض + عجلة (اسم/مدة) */
await post(msg("/points m@x.com +10"));
assert.equal(plain(store.get("pkw_users/u1")).points, 10);
await post(msg("/points 01012345678 -5"));
assert.equal(plain(store.get("pkw_users/u1")).points, 5);
await post(cb("umsg:u1"));
await post(msg("عرض خاص ليك النهاردة"));
assert.match(lastOut().body.text, /مش مفعّل إشعارات|اتبعتت/);
put("pkw_coupons/ZZP", { code: "ZZP", type: "percent", value: 10, active: true, uses: 0, maxUses: 0 });
await post(cb("c:send:ZZP"));
assert.match(lastOut().body.text, /محدش فعّل|اتبعت|العرض/);
put("pkw_wheel_prizes/pr1", { label_ar: "قديمة", type: "discount", percent: 5, weight: 10, active: true, order: 1 });
await post(cb("w:pn:pr1"));
await post(msg("خصم 20%"));
assert.equal(plain(store.get("pkw_wheel_prizes/pr1")).label_ar, "خصم 20%");
await post(cb("w:pi:pr1"));
await post(msg("https://example.com/p.png"));
assert.equal(plain(store.get("pkw_wheel_prizes/pr1")).image, "https://example.com/p.png");
await post(cb("w:wfrom2"));
await post(msg("2026-12-25 21:00"));
const wcfg = plain(store.get("pkw_wheel_config/main")).window || {};
assert.ok(Number(wcfg.fromAt) > 0);
await post(cb("w:wto2"));
await post(msg("2026-12-31 23:00"));
assert.ok(Number((plain(store.get("pkw_wheel_config/main")).window || {}).toAt) > Number(wcfg.fromAt));
await post(cb("w:wclear"));
assert.ok(!plain(store.get("pkw_wheel_config/main")).window.fromAt);
ok("phase 2: points, direct message, offer blast, wheel name/image/dates");

/* المرحلة ٣: المالية + جدولة الإشعار + إدارة الموقع */
await post(msg("/sales"));
assert.match(lastOut().body.text, /المالية/);
await post(msg("/expense 250 بضاعة"));
const expKeys = [...store.keys()].filter((k) => k.startsWith("pkw_expenses/"));
assert.equal(expKeys.length, 1);
assert.equal(plain(store.get(expKeys[0])).amount, 250);
assert.match(lastOut().body.text, /مصروفات الشهر/);
ok("finance: screen + expense");

put("pkw_public/config", { store_ar: "Panda Kids Wear", shipping: 60 });
await post(cb("s:orders"));
assert.equal(plain(store.get("pkw_public/config")).ordersClosed, true);
await post(cb("s:orders"));
assert.equal(plain(store.get("pkw_public/config")).ordersClosed, false);
await post(cb("s:panda"));
assert.equal(plain(store.get("pkw_public/config")).panda.on, true);
await post(cb("s:pmsg"));
await post(msg("أهلاً بيك في باندا 🐼"));
assert.match(plain(store.get("pkw_public/config")).panda.greeting, /باندا/);
ok("site controls: orders open/close + panda character");

/* المرحلة ٣: المساعد الذكي */
await post(cb("ai:h"));
assert.match(lastOut().body.text, /المساعد/);
await post(msg("/ask مبيعات النهاردة"));
assert.match(lastOut().body.text, /مبيعات النهاردة/);
await post(msg("/ask أكثر المشاكل"));
assert.match(lastOut().body.text, /أكثر المشاكل/);
await post(msg("/ask شكوى تأخير"));
assert.match(lastOut().body.text, /تأخير/);
await post(msg("/ask طلب PKW-A1"));
assert.match(lastOut().body.text, /PKW-A1/);
await post(cb("ai:sum"));
assert.match(lastOut().body.text, /ملخص النهاردة/);
await post(cb("ai:rn"));
await post(msg("شكراً لتواصلك — بنتابع طلبك"));
assert.ok([...store.keys()].some((k) => k.startsWith("pkw_replies/")));
ok("assistant: sales, top problems, order lookup, summary, canned replies");

/* المرحلة ٣: شخصية الباندا */
put("pkw_public/config", { store_ar: "Panda Kids Wear", panda: {} });
await post(cb("pnd:h"));
assert.match(lastOut().body.text, /شخصية الباندا/);
await post(cb("pnd:on"));
assert.equal(plain(store.get("pkw_public/config")).panda.on, true);
await post(cb("pnd:pos"));
assert.equal(plain(store.get("pkw_public/config")).panda.position, "left");
await post(cb("pnd:size"));
assert.equal(plain(store.get("pkw_public/config")).panda.size, "small");
await post(cb("pnd:anim"));
assert.equal(plain(store.get("pkw_public/config")).panda.animate, false);
await post(cb("pnd:snd"));
assert.equal(plain(store.get("pkw_public/config")).panda.sound, true);
await post(cb("pnd:snew"));
await post(msg("2026-12-20"));
await post(msg("2026-12-31"));
await post(msg("كل سنة وانتم طيبين 🎉"));
const seas = plain(store.get("pkw_public/config")).panda.seasonal || [];
assert.equal(seas.length, 1);
assert.equal(seas[0].from, "2026-12-20");
ok("panda character: on/off, position, size, motion, sound, seasonal message");

/* المرحلة ٣: إدارة الموقع الكاملة */
await post(cb("site:h"));
assert.match(lastOut().body.text, /إدارة الموقع/);
await post(cb("s:e:site_name_ar"));
await post(msg("باندا كيدز وير"));
assert.equal(plain(store.get("pkw_public/site")).brand.name_ar, "باندا كيدز وير");
await post(cb("s:e:site_hero_title"));
await post(msg("أحلى ملابس أطفال"));
assert.equal(plain(store.get("pkw_public/site")).hero.title, "أحلى ملابس أطفال");
await post(cb("site:theme"));
await post(cb("site:th:green"));
assert.equal(plain(store.get("pkw_public/site")).theme.key, "green");
await post(cb("site:rad"));
assert.equal(plain(store.get("pkw_public/site")).theme.radius, "soft");
await post(cb("site:pages"));
await post(cb("site:pg:about"));
assert.deepEqual(plain(store.get("pkw_public/site")).nav.hide, ["about"]);
await post(cb("site:sections"));
await post(cb("site:sec:offerStrip"));
assert.deepEqual(plain(store.get("pkw_public/site")).home.hide, ["offerStrip"]);
await post(cb("site:news"));
await post(cb("site:nwnew"));
await post(msg("شحن مجاني فوق 1500"));
await post(msg("shop.html"));
await post(msg("-"));
await post(msg("-"));
const nw = plain(store.get("pkw_public/config")).news || [];
assert.ok(nw.length >= 1 && nw.some((x) => /1500/.test(x.text)));
await post(cb("site:bnnew"));
await post({ message: { message_id: ++msgId, from: { id: 555 }, chat: { id: 555 }, photo: [{ file_id: "f1", width: 200 }, { file_id: "f2", width: 800 }] } });
await post(msg("shop.html"));
assert.ok([...store.keys()].some((k) => k.startsWith("pkw_banners/")));
ok("site management: brand, theme, nav, sections, news, image banner");

/* إدارة الموقع: أوامر سريعة + نسخة احتياطية */
await post(msg("/site"));
assert.match(lastSend().body.text, /إدارة الموقع/);
await post(msg("/maintenance"));
assert.match(lastSend().body.text, /وضع الصيانة/);
await post(msg("/admins"));
assert.ok(lastOut().body.text.length > 0);
await post(msg("/backup"));
assert.ok(tgCalls.some((c) => c.method === "sendDocument"));
ok("site commands: /site /maintenance /admins /backup");

/* ميزانية KV: الكرون مالمسش KV خالص (العلامات بقت في مستند الحالة على Firestore) */
put("pkw_products/pk-a", { name_ar: "منتج أ", stock: 10, hidden: false, createdAt: 1 });
put("pkw_products/pk-b", { name_ar: "منتج ب", stock: 2, hidden: false, createdAt: 1 });
await worker.scheduled({ scheduledTime: Date.now() }, env, { waitUntil() {} });
await new Promise((r) => setTimeout(r, 50));
kvPuts.length = 0;
const kvGetsBefore = kvGets.length;
for (let i = 0; i < 5; i++) {
  await worker.scheduled({ scheduledTime: Date.now() + (i + 1) * 60000 }, env, { waitUntil() {} });
  await new Promise((r) => setTimeout(r, 30));
}
assert.equal(kvPuts.length, 0, "الكرون مايكتبش في KV خالص");
assert.equal(kvGets.length - kvGetsBefore, 0, "الكرون مبيقراش من KV خالص (٥ دورات)");
const stKv = (plain(store.get("pkw_bot/state") || { fields: {} }).kv || {});
assert.equal(stKv["mark:stock:pk-b"], "2", "علامة المخزون محفوظة في مستند الحالة");
const alertsBefore = tgCalls.filter((c) => c.method === "sendMessage" && /المخزون قرّب يخلص/.test(c.body.text || "")).length;
put("pkw_products/pk-b", { name_ar: "منتج ب", stock: 1, hidden: false, createdAt: 1 });
await worker.scheduled({ scheduledTime: Date.now() + 10 * 60000 }, env, { waitUntil() {} });
await new Promise((r) => setTimeout(r, 50));
const alertsAfter = tgCalls.filter((c) => c.method === "sendMessage" && /المخزون قرّب يخلص/.test(c.body.text || "")).length;
assert.equal(alertsAfter - alertsBefore, 1, "تنبيه المخزون بيتبعت مرة واحدة عند التغيير");
assert.equal(kvPuts.length, 0, "لسه مفيش أي كتابة KV");
ok("KV budget: the cron touches no KV at all, marks live in the state doc");

/* المرحلة ١ من المزادات: إنشاء مزاد من البوت */
put("pkw_products/pk-auc", { name_ar: "بيجامة مزاد", price: 400, stock: 3, hidden: false, createdAt: 2, images: [] });
await post(cb("auc:h"));
assert.match(lastOut().body.text, /إدارة المزادات/);
await post(cb("auc:new"));
await post(cb("auc:np:pk-auc"));
await post(msg("300"));
await post(msg("50"));
await post(msg("-"));
await post(msg("2026-12-27 21:00"));
assert.match(lastOut().body.text, /مزاد جديد/);
await post(cb("auc:ok"));
const aucKeys = [...store.keys()].filter((k) => k.startsWith("pkw_auctions/"));
assert.equal(aucKeys.length, 1);
const auc = plain(store.get(aucKeys[0]));
assert.equal(auc.title_ar, "بيجامة مزاد");
assert.equal(auc.priceStart, 300);
assert.equal(auc.minIncrement, 50);
assert.equal(auc.productId, "pk-auc");
assert.ok(auc.endAt > auc.startAt);
assert.equal(auc.active, true);
const aucId = aucKeys[0].split("/")[1];
await post(cb("auc:" + aucId));
assert.match(lastOut().body.text, /بيجامة مزاد/);
await post(cb("auc:t:" + aucId));
assert.equal(plain(store.get(aucKeys[0])).active, false);
await post(cb("auc:t:" + aucId));
assert.equal(plain(store.get(aucKeys[0])).active, true);
await post(cb("aucf:priceStart:" + aucId));
await post(msg("250"));
assert.equal(plain(store.get(aucKeys[0])).priceStart, 250);
await post(msg("/auctions"));
assert.match(lastSend().body.text, /إدارة المزادات/);
ok("auctions phase 1: create from a store product, toggle, edit price, /auctions");

/* المرحلة ٣: قفل المزاد وتحديد الفايز وطلب الفايز */
put("pkw_products/pk-auc2", { name_ar: "منتج قفل", price: 500, stock: 4, hidden: false, createdAt: 3, images: [] });
put("pkw_auctions/ACLOSE1", { id: "ACLOSE1", title_ar: "مزاد قفل", productId: "pk-auc2", priceStart: 200, minIncrement: 20, startAt: Date.now() - 3600e3, endAt: Date.now() - 60000, active: true, extendSec: 30, extendWindowSec: 120, payWindowMin: 60, bidderUids: ["u1", "u2"], topBid: 260, topUid: "u2", topName: "***" });
put("pkw_bids/b1", { auctionId: "ACLOSE1", uid: "u1", name: "أحمد", amount: 220, at: Date.now() - 300e3, status: "ok" });
put("pkw_bids/b2", { auctionId: "ACLOSE1", uid: "u2", name: "منى", amount: 260, at: Date.now() - 200e3, status: "ok" });
put("pkw_auctions/ACLOSE2", { id: "ACLOSE2", title_ar: "مزاد فاضي", priceStart: 100, minIncrement: 10, startAt: Date.now() - 3600e3, endAt: Date.now() - 60000, active: true, bidderUids: [] });
await worker.scheduled({ scheduledTime: Date.now() }, env, { waitUntil() {} });
await new Promise((r) => setTimeout(r, 80));
const closed = plain(store.get("pkw_auctions/ACLOSE1"));
assert.ok(closed.closedAt, "المزاد لازم يتقفل");
assert.equal(closed.winnerUid, "u2");
assert.equal(closed.finalAmount, 260);
const orderKey = "pkw_orders/" + closed.orderId;
assert.ok(store.has(orderKey), "لازم يتعمل طلب للفايز");
const ord = plain(store.get(orderKey));
assert.equal(ord.total, 260);
assert.equal(ord.userId, "u2");
assert.equal(ord.source, "auction");
assert.equal(ord.status, "new");
assert.equal(plain(store.get("pkw_products/pk-auc2")).stock, 3, "المخزون ينقص مرة واحدة");
const win = plain(store.get("pkw_auction_winners/ACLOSE1"));
assert.equal(win.status, "pending");
assert.ok(win.dueAt > Date.now());
assert.ok(plain(store.get("pkw_auctions/ACLOSE2")).closedAt, "المزاد الفاضي يتقفل");
assert.equal(plain(store.get("pkw_auctions/ACLOSE2")).winnerUid, "", "مفيش فايز بدون مزايدات");
/* عدم السداد: نعدي المهلة → إلغاء الطلب وارجاع المخزون */
put("pkw_auction_winners/ACLOSE1", { ...win, dueAt: Date.now() - 1000 });
await worker.scheduled({ scheduledTime: Date.now() + 120000 }, env, { waitUntil() {} });
await new Promise((r) => setTimeout(r, 80));
assert.equal(plain(store.get(orderKey)).status, "cancelled");
assert.equal(plain(store.get("pkw_auction_winners/ACLOSE1")).status, "forfeit");
assert.equal(plain(store.get("pkw_products/pk-auc2")).stock, 4, "المخزون رجع بعد عدم السداد");
ok("auctions phase 3: close, winner, winner order, stock, no-bid auction, forfeit");

/* المرحلة ٣ب: التأكيد ≠ التحصيل — confirmed للطلب المتأكد، paid للفلوس اللي اتحصلت بس */
put("pkw_products/pk-auc3", { name_ar: "منتج تحصيل", price: 300, stock: 5, hidden: false, createdAt: 3, images: [] });
put("pkw_auctions/ACLOSE3", { id: "ACLOSE3", title_ar: "مزاد تحصيل", productId: "pk-auc3", priceStart: 200, minIncrement: 20, startAt: Date.now() - 3600e3, endAt: Date.now() - 60000, active: true, extendSec: 30, extendWindowSec: 120, payWindowMin: 60, bidderUids: ["u3"], topBid: 240, topUid: "u3", topName: "***" });
put("pkw_bids/B3", { auctionId: "ACLOSE3", uid: "u3", name: "***", amount: 240, at: Date.now() - 120000, status: "ok" });
await worker.scheduled({ scheduledTime: Date.now() + 180000 }, env, { waitUntil() {} });
await new Promise((r) => setTimeout(r, 80));
const w3 = plain(store.get("pkw_auction_winners/ACLOSE3"));
assert.equal(w3.status, "pending");
const o3key = "pkw_orders/" + w3.orderId;
/* العميل أكد الطلب من صفحة الدفع → الحالة confirmed مش paid */
put(o3key, { ...plain(store.get(o3key)), status: "confirmed", customerConfirmedAt: Date.now() });
put("pkw_auction_winners/ACLOSE3", { ...w3, dueAt: Date.now() - 1000 });
await worker.scheduled({ scheduledTime: Date.now() + 240000 }, env, { waitUntil() {} });
await new Promise((r) => setTimeout(r, 80));
assert.equal(plain(store.get("pkw_auction_winners/ACLOSE3")).status, "confirmed", "المتأكد ميتحولش paid");
assert.notEqual(plain(store.get(o3key)).status, "cancelled", "المتأكد ميتلغيش بعد المهلة");
/* زر التحصيل محتاج تأكيد صريح */
await post(cb("auc:ACLOSE3"));
await post(cb("aucpay:ACLOSE3"));
assert.match(lastEdit().body.text, /تأكيد تحصيل/);
assert.equal(plain(store.get("pkw_auction_winners/ACLOSE3")).status, "confirmed", "مفيش تغيير قبل التأكيد");
await post(cb("aucpay:c:ACLOSE3"));
assert.equal(plain(store.get("pkw_auction_winners/ACLOSE3")).status, "paid");
assert.ok(plain(store.get("pkw_auction_winners/ACLOSE3")).paidAt);
assert.ok([...store.keys()].some((k) => k.startsWith("pkw_logs/") && /تحصيل فلوس مزاد/.test(plain(store.get(k)).action || "")));
/* المالية بتفرّق بين التلات حالات */
put("pkw_auction_winners/APEND", { auctionId: "APEND", uid: "u4", name: "أ", amount: 100, status: "pending", dueAt: Date.now() + 60000, orderId: "X1" });
await post(cb("fin:h"));
const finText = lastEdit().body.text;
assert.match(finText, /فلوس المزادات/);
assert.match(finText, /مستني تأكيد العميل/);
assert.match(finText, /متأكد \(دفع عند الاستلام لسه متحصلش\)/);
assert.match(finText, /اتحصل/);
ok("auctions: confirmed vs paid, explicit collection confirm, money buckets");


/* تنبيه أمني: صف جديد بـkind=security بيتبعت للمالك على تلجرام */
await runCron(Date.now());
const at5 = Math.ceil(Date.now() / 300000) * 300000;
put("pkw_logs/sec1", { kind: "security", action: "panel_login_fail", email: "boss@example.com", fails: 5, at: at5 + 1000, via: "panel" });
put("pkw_logs/sec2", { kind: "other", action: "تعديل سعر", target: "x", at: at5 + 2000, via: "telegram" });
const beforeSec = tgCalls.length;
await runCron(at5);
const secCalls = tgCalls.slice(beforeSec).filter((c) => c.method === "sendMessage" && c.body && /تنبيه أمني/.test(c.body.text || ""));
assert.equal(secCalls.length, 1, "تنبيه أمني واحد بالظبط");
assert.match(secCalls[0].body.text, /panel_login_fail/);
assert.match(secCalls[0].body.text, /boss@example\.com/);
ok("security log: one telegram alert for a new security row, nothing for other kinds");
/* الأمان: منع افتراضي للأزرار الجديدة + تسجيل المحاولات المرفوضة + شاشة المراقبة */
put("pkw_bot_admins/777", { name: "موظف", active: true, perms: ["reviews"] });
await post(cb("cmp:l", 777));
assert.ok([...store.keys()].some((k) => k.startsWith("pkw_logs/") && /محاولة وصول مرفوضة/.test(String(plain(store.get(k)).action || ""))), "الموظف اتمنع واتسجلت المحاولة");
assert.ok([...store.keys()].some((k) => k.startsWith("pkw_logs/") && String(plain(store.get(k)).kind || "") === "security"), "المحاولة المرفوضة تتسجل");
await post(msg("/sales", 777));
assert.match(lastSend().body.text, /مش مسموح|ده للمالك/, "الموظف مش مسموح له بالمالية");
await post(cb("sec:h"));
assert.match(lastEdit().body.text, /المراقبة الأمنية/);
assert.match(lastEdit().body.text, /محاولات وصول مرفوضة/);
ok("security: default deny, denied attempts logged, monitoring screen");

/* قبل/بعد في سجل التدقيق + تأكيد صريح للإلغاء */
put("pkw_products/pk-aud", { name_ar: "منتج تدقيق", price: 100, stock: 5, hidden: false });
await post(msg("/price pk-aud 150"));
const chgRow = [...store.keys()].filter((k) => k.startsWith("pkw_logs/")).map((k) => plain(store.get(k))).reverse()
  .find((l) => /تعديل منتج/.test(String(l.action || "")));
assert.ok(chgRow && chgRow.chg, "صف التدقيق لازم يكون فيه قبل/بعد");
assert.equal(chgRow.chg.before, "price=100");
assert.equal(chgRow.chg.after, "price=150");
put("pkw_orders/PKW-CAN1", { id: "PKW-CAN1", code: "PKW-CAN1", status: "new", total: 100, items: [{ id: "pk-aud", name: "منتج تدقيق", qty: 1, price: 100 }], createdAt: Date.now() });
await post(cb("os:PKW-CAN1:cancelled"));
assert.equal(plain(store.get("pkw_orders/PKW-CAN1")).status, "new", "الإلغاء مش بيتنفذ من غير تأكيد");
assert.match(lastEdit().body.text, /هيرجّع الكميات/);
await post(cb("ocy:PKW-CAN1"));
await post(msg("-"));
assert.equal(plain(store.get("pkw_orders/PKW-CAN1")).status, "cancelled", "بعد التأكيد والسبب بيتنفذ");
assert.equal(plain(store.get("pkw_products/pk-aud")).stock, 6, "الإلغاء بيرجّع المخزون");
const cancelRow = [...store.keys()].filter((k) => k.startsWith("pkw_logs/")).map((k) => plain(store.get(k))).reverse()
  .find((l) => /تغيير حالة طلب/.test(String(l.action || "")));
assert.ok(cancelRow && cancelRow.chg && cancelRow.chg.after.indexOf("cancelled") === 0, "تغيير الحالة متسجل بقبل/بعد");
await post(cb("lg:l"));
assert.match(lastEdit().body.text, /آخر التغييرات \(قبل\/بعد\)/, "شاشة السجل بتعرض قبل/بعد");
assert.match(lastEdit().body.text, /price=100/);
ok("audit before/after + explicit cancel confirmation + log screen shows it");

/* أوامر السلاش */
await post(msg("/help"));
assert.match(lastSend().body.text, /الأوامر/);
await post(msg("/orders"));
assert.match(lastSend().body.text, /الطلبات/);
await post(msg("/stats"));
assert.match(lastSend().body.text, /النهاردة/);
await post(msg("/summary"));
assert.match(lastSend().body.text, /ملخص اليوم/);
await post(msg("/lowstock"));
assert.match(lastSend().body.text, /المنتجات/);
await post(msg("/coupon ZZ9 10% 2 3"));
assert.equal(plain(store.get("pkw_coupons/ZZ9")).maxUses, 2);
assert.equal(plain(store.get("pkw_coupons/ZZ9")).type, "percent");
await post(msg("/stock pk-1 7"));
assert.equal(plain(store.get("pkw_products/pk-1")).stock, 7);
await post(msg("/price pk-1 260"));
assert.equal(plain(store.get("pkw_products/pk-1")).price, 260);
await post(msg("/hide pk-1"));
assert.equal(plain(store.get("pkw_products/pk-1")).hidden, true);
await post(msg("/show pk-1"));
assert.equal(plain(store.get("pkw_products/pk-1")).hidden, false);
await post(msg("/ban 01012345678 سبب تجريبي"));
assert.ok(store.get("pkw_bans/01012345678"));
assert.ok(store.get("pkw_bans/u1"));
await post(msg("/unban 01012345678"));
assert.ok(!store.get("pkw_bans/01012345678"));
await post(msg("/ban 01011112222"));
assert.ok(!store.get("pkw_bans/01011112222"));
await post(msg("/order PKW-A1"));
assert.match(lastSend().body.text, /PKW-A1/);
ok("slash commands");

console.log("KV_OPS reads=" + kvGets.length + " writes=" + kvPuts.length);
console.log("\nALL TESTS PASSED");
await realFetch;
