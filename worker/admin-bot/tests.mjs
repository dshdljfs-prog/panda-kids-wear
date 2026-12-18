/* اختبارات البوت من غير تليجرام ومن غير Firestore حقيقي:
   بنستبدل fetch بـ fake بيعمل دور Telegram API و Firestore REST و OAuth.
   التشغيل: node test/run-tests.mjs  (من داخل worker/admin-bot) */
import crypto from "node:crypto";
import assert from "node:assert/strict";

/* ---------- fake Firestore ---------- */
const store = new Map(); // path -> {fields}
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
const put = (path, obj) => store.set(path, { fields: Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, enc(v)])) });

/* ---------- fake Telegram ---------- */
const tgCalls = [];
let msgId = 100;

const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u === "https://oauth2.googleapis.com/token") {
    return new Response(JSON.stringify({ access_token: "test-token", expires_in: 3600 }), { status: 200 });
  }
  const body = init.body ? JSON.parse(init.body) : null;
  const method = String(init.method || "GET").toUpperCase();

  if (u.startsWith("https://api.telegram.org/")) {
    const method = u.split("/").pop();
    tgCalls.push({ method, body });
    return new Response(JSON.stringify({ ok: true, result: { message_id: ++msgId } }), { status: 200 });
  }
  if (u.startsWith("https://firestore.googleapis.com/")) {
    const prefix = "/v1/projects/boda-store-44a77/databases/(default)/documents";
    const rest = u.slice(u.indexOf(prefix) + prefix.length);
    const [pathPart, query] = rest.split("?");
    if (u.includes(":runQuery")) {
      const q = body.structuredQuery;
      const coll = q.from[0].collectionId;
      let rows = [...store.entries()]
        .filter(([p]) => p.startsWith(coll + "/") && p.split("/").length === 2)
        .map(([p, d]) => ({ name: "projects/x/databases/(default)/documents/" + p, fields: d.fields }));
      const ff = q.where && q.where.fieldFilter;
      if (ff) {
        const f = ff.field.fieldPath, op = ff.op, val = dec(ff.value);
        rows = rows.filter((r) => {
          const v = dec(r.fields[f]);
          if (op === "GREATER_THAN") return v > val;
          if (op === "EQUAL") return v === val;
          return true;
        });
      }
      if (q.orderBy) {
        const f = q.orderBy[0].field.fieldPath, dir = q.orderBy[0].direction;
        rows.sort((a, b) => (dec(a.fields[f]) - dec(b.fields[f])) * (dir === "DESCENDING" ? -1 : 1));
      }
      rows = rows.slice(0, q.limit || 100);
      return new Response(JSON.stringify(rows.map((r) => ({ document: r }))), { status: 200 });
    }
    const path = pathPart.replace(/^\//, "");
    if (method === "GET") {
      const d = store.get(path);
      if (!d) return new Response(JSON.stringify({ error: { code: 404 } }), { status: 404 });
      return new Response(JSON.stringify({ name: "projects/x/databases/(default)/documents/" + path, fields: d.fields }), { status: 200 });
    }
    if (method === "PATCH") {
      const mask = [...(query || "").matchAll(/updateMask\.fieldPaths=([^&]+)/g)].map((m) => decodeURIComponent(m[1]));
      const prev = store.get(path);
      const cur = prev ? { ...prev.fields } : {};
      if (mask.length) {
        for (const k of mask) {
          if (body.fields[k] === undefined) delete cur[k];
          else cur[k] = body.fields[k];
        }
      } else {
        Object.assign(cur, body.fields || {});
      }
      store.set(path, { fields: cur });
      return new Response(JSON.stringify({ name: path, fields: cur }), { status: 200 });
    }
  }
  throw new Error("unexpected fetch " + u);
};

/* ---------- مفتاح تجريبي ---------- */
const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();

const env = {
  BOT_TOKEN: "TESTTOKEN",
  WEBHOOK_SECRET: "HOOKSECRET",
  BOT_CLAIM_CODE: "CLAIM-123",
  PROJECT_ID: "boda-store-44a77",
  WORKER_URL: "https://panda-admin-bot.example.workers.dev",
  OWNER_TELEGRAM_ID: "555",
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ client_email: "bot@panda.iam.gserviceaccount.com", private_key: pem }),
};

const worker = (await import("./worker.js")).default;

const post = (update, secret = "HOOKSECRET") =>
  worker.fetch(
    new Request("https://bot.example/", {
      method: "POST",
      headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": secret },
      body: JSON.stringify(update),
    }),
    env,
    { waitUntil: (p) => p }
  );
const msg = (fromId, text, id = ++msgId) => ({ message: { message_id: id, from: { id: fromId }, chat: { id: fromId }, text } });
const cb = (fromId, data, id = ++msgId) => ({
  callback_query: { id: "cb" + id, from: { id: fromId }, data, message: { message_id: id, chat: { id: fromId } } },
});
const lastTg = (method) => [...tgCalls].reverse().find((c) => c.method === method);
const ok = (name) => console.log("PASS", name);

/* ---------- بيانات البداية ---------- */
const now = Date.now();
put("pkw_orders/PKW-AAAA1111", {
  code: "PKW-AAAA1111", customer: { name: "منة أحمد", phone: "01012345678", address: "٥ شارع النصر، المنصورة", gov: "الدقهلية", notes: "" },
  items: [{ id: "pk-boys1", name: "بيجامة باندا", size: "4", qty: 2, price: 250 }],
  subtotal: 500, shipping: null, discount: 0, total: 500, coupon: "", payment: "cod", status: "new", createdAt: now - 3600e3,
});
put("pkw_products/pk-boys1", { name_ar: "بيجامة باندا", name_en: "Panda pyjama", cat: "pajamas", price: 250, stock: 7, hidden: false });
put("pkw_products/pk-girls1", { name_ar: "فستان بناتي", name_en: "Girls dress", cat: "girls", price: 400, stock: 0, hidden: false });
put("pkw_wheel_config/main", { enabled: false, hidden: true });
put("pkw_wheel_prizes/pr1", { label_ar: "خصم ١٠٪", type: "discount", percent: 10, weight: 10, active: true });
put("pkw_wheel_prizes/pr2", { label_ar: "شحن مجاني", type: "shipping", weight: 5, active: true });

/* ---------- 1) صحة الخدمة ---------- */
{
  const r = await worker.fetch(new Request("https://bot.example/health"), env, {});
  assert.equal(r.status, 200);
  ok("health");
}

/* ---------- 2) webhook سر غلط ---------- */
{
  const r = await post(msg(555, "/start"), "WRONG");
  assert.equal(r.status, 403);
  ok("webhook secret rejected");
}

/* ---------- 3) مستخدم غريب: رفض واحد بدون أي بيانات ---------- */
{
  const before = tgCalls.length;
  await post(msg(999, "/start"));
  const calls = tgCalls.slice(before);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, "sendMessage");
  assert.equal(calls[0].body.text, "مش مسموح.");
  assert.equal(calls[0].body.reply_markup, undefined);
  ok("stranger refused, no menu");
}

/* ---------- 4) المالك: القائمة ---------- */
{
  await post(msg(555, "/start"));
  const t = lastTg("sendMessage");
  assert.match(t.body.text, /Panda Kids Wear/);
  assert.ok(t.body.reply_markup.inline_keyboard.length >= 3);
  ok("owner menu");
}

/* ---------- 5) الطلبات + تفاصيل الطلب ---------- */
{
  await post(cb(555, "m:orders"));
  const t = lastTg("editMessageText");
  assert.match(t.body.text, /آخر ١٠ طلبات/);
  assert.match(JSON.stringify(t.body.reply_markup), /PKW-AAAA1111/);

  await post(cb(555, "o:PKW-AAAA1111"));
  const d = lastTg("editMessageText");
  assert.match(d.body.text, /منة أحمد/);
  assert.match(d.body.text, /01012345678/);
  assert.match(d.body.text, /بيجامة باندا/);
  assert.match(d.body.text, /500/);
  ok("orders list + detail");
}

/* ---------- 6) تغيير حالة الطلب + سطر سجل ---------- */
{
  const logsBefore = [...store.keys()].filter((k) => k.startsWith("pkw_logs/")).length;
  await post(cb(555, "os:PKW-AAAA1111:shipped"));
  assert.equal(plain(store.get("pkw_orders/PKW-AAAA1111")).status, "shipped");
  const logs = [...store.entries()].filter(([k]) => k.startsWith("pkw_logs/"));
  assert.equal(logs.length, logsBefore + 1);
  const line = plain(logs[logs.length - 1][1]);
  assert.equal(line.by, "bot:555");
  assert.match(line.action, /تغيير حالة طلب/);
  assert.match(line.target, /shipped/);
  ok("order status + audit line");
}

/* ---------- 7) زر من مستخدم غريب: مفيش قراءة ولا تعديل ---------- */
{
  const before = tgCalls.length;
  await post(cb(777, "os:PKW-AAAA1111:cancelled"));
  const calls = tgCalls.slice(before);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, "answerCallbackQuery");
  assert.equal(calls[0].body.text, "غير مسموح");
  assert.equal(plain(store.get("pkw_orders/PKW-AAAA1111")).status, "shipped");
  ok("stranger callback blocked");
}

/* ---------- 8) المنتجات: تصفير المخزون بتأكيد ---------- */
{
  await post(cb(555, "p:pk-boys1"));
  await post(cb(555, "pz:pk-boys1"));
  const askMsg = lastTg("editMessageText");
  assert.match(askMsg.body.text, /تصفير المخزون/);
  await post(cb(555, "pzy:pk-boys1"));
  assert.equal(plain(store.get("pkw_products/pk-boys1")).stock, 0);
  ok("stock zero with confirm");
}

/* ---------- 9) تعديل المخزون برقم ---------- */
{
  await post(cb(555, "pe:pk-girls1"));
  const prompt = lastTg("sendMessage");
  assert.equal(prompt.body.reply_markup.force_reply, true);
  await post(msg(555, "12"));
  assert.equal(plain(store.get("pkw_products/pk-girls1")).stock, 12);
  ok("stock edit by number");
}

/* ---------- 10) العجلة ---------- */
{
  await post(cb(555, "w:toggle"));
  assert.equal(plain(store.get("pkw_wheel_config/main")).enabled, true);
  await post(cb(555, "w:p:pr2"));
  assert.equal(plain(store.get("pkw_wheel_prizes/pr2")).active, false);
  ok("wheel toggle + prize toggle");
}

/* ---------- 11) كوبون جديد ---------- */
{
  await post(cb(555, "c:new"));
  await post(msg(555, "panda15"));
  const t = lastTg("sendMessage");
  assert.match(t.body.text, /PANDA15/);
  await post(cb(555, "c:t:percent"));
  await post(msg(555, "15"));
  const conf = lastTg("sendMessage");
  assert.match(conf.body.text, /15%/);
  await post(cb(555, "c:ok"));
  const c = plain(store.get("pkw_coupons/PANDA15"));
  assert.equal(c.type, "percent");
  assert.equal(c.value, 15);
  assert.equal(c.active, true);
  ok("coupon create");
}

/* ---------- 12) أرقام النهاردة ---------- */
{
  await post(cb(555, "m:today"));
  const t = lastTg("editMessageText");
  assert.match(t.body.text, /النهاردة/);
  assert.match(t.body.text, /طلبات/);
  ok("today numbers");
}

/* ---------- 13) إشعار طلب جديد من الـ cron ---------- */
{
  const runTick = async () => {
    const ps = [];
    await worker.scheduled({}, env, { waitUntil: (p) => ps.push(p) });
    await Promise.all(ps);
  };
  await runTick(); // أول تشغيل: بيتعلم الوقت
  assert.ok(plain(store.get("pkw_bot/state")).lastOrderTs > 0);
  put("pkw_orders/PKW-BBBB2222", {
    code: "PKW-BBBB2222", customer: { name: "سارة", phone: "01198765432", address: "مدينة نصر، القاهرة", gov: "القاهرة" },
    items: [{ name: "تيشيرت باندا", size: "6", qty: 1, price: 300 }],
    subtotal: 300, shipping: 60, discount: 0, total: 360, payment: "cod", status: "new", createdAt: Date.now() + 1000,
  });
  const before = tgCalls.length;
  await runTick();
  const sent = tgCalls.slice(before).filter((c) => c.method === "sendMessage");
  assert.equal(sent.length, 1);
  assert.match(sent[0].body.text, /طلب جديد/);
  assert.match(sent[0].body.text, /PKW-BBBB2222/);
  assert.match(sent[0].body.text, /360/);
  ok("new order notification");
}

/* ---------- 14) من غير OWNER: محدش يشتغل ---------- */
{
  const env2 = { ...env, OWNER_TELEGRAM_ID: "" };
  const before = tgCalls.length;
  await worker.fetch(
    new Request("https://bot.example/", {
      method: "POST",
      headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "HOOKSECRET" },
      body: JSON.stringify(msg(555, "/start")),
    }),
    env2,
    {}
  );
  const calls = tgCalls.slice(before);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.text, "مش مسموح.");
  ok("no owner configured = nobody served");
}

/* ---------- 15) claim code للمالك أول مرة ---------- */
{
  const state = plain(store.get("pkw_bot/state"));
  assert.equal(state.ownerTelegramId, undefined);
  const env3 = { ...env, OWNER_TELEGRAM_ID: "" };
  const send = (u) =>
    worker.fetch(
      new Request("https://bot.example/", {
        method: "POST",
        headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "HOOKSECRET" },
        body: JSON.stringify(u),
      }),
      env3,
      {}
    );
  await send(msg(555, "/start WRONG"));
  assert.equal(lastTg("sendMessage").body.text, "مش مسموح.");
  const before = tgCalls.length;
  await send(msg(555, "/start CLAIM-123"));
  assert.equal(plain(store.get("pkw_bot/state")).ownerTelegramId, "555");
  const texts = tgCalls.slice(before).filter((c) => c.method === "sendMessage").map((c) => c.body.text);
  assert.ok(texts.some((t) => /تم ربط البوت/.test(t)));
  ok("first-time claim with code");
}

console.log("\nALL TESTS PASSED");
await realFetch; // keep import used
