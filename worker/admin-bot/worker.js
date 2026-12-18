/* ============================================================================
   Panda Kids Wear — لوحة التحكم في تليجرام (Cloudflare Worker, free plan)
   ----------------------------------------------------------------------------
   البوت ده بيدير المتجر من تليجرام: طلبات جديدة + تغيير الحالة، منتجات
   (المخزون)، عجلة الحظ، كوبونات، وأرقام النهاردة.

   القفل: رقم تليجرام واحد بس هو اللي يشتغل (OWNER_TELEGRAM_ID). أي حد تاني
   بياخد رفض قصير وبس — مفيش قائمة، مفيش بيانات، مفيش أي تلميح.

   البيانات: نفس Firestore بتاع الموقع (boda-store-44a77) عن طريق
   Google service account (JWT → access token). المفتاح في secret على
   Cloudflare، مش في الريبو ولا في الصفحة.

   Secrets (Cloudflare → Settings → Variables and Secrets):
     BOT_TOKEN               توكن البوت من BotFather
     FIREBASE_SERVICE_ACCOUNT  محتوى ملف JSON للـ service account
     WEBHOOK_SECRET          نص عشوائي بيتحط في setWebhook وبيتأكد منه كل تحديث
     BOT_CLAIM_CODE          كود لمرة واحدة عشان البوت يتعلم رقم المالك أول مرة
   Vars:
     OWNER_TELEGRAM_ID       رقم تليجرام المالك (لو متسجل، مفيش أي حد تاني)
     PROJECT_ID              boda-store-44a77
     WORKER_URL              https://panda-admin-bot.<account>.workers.dev
   ========================================================================== */

const STATUS = {
  new: "جديد",
  preparing: "قيد التجهيز",
  shipped: "تم الشحن",
  delivered: "تم التسليم",
  cancelled: "ملغي",
};
const NEXT = {
  new: ["preparing", "shipped", "cancelled"],
  preparing: ["shipped", "cancelled"],
  shipped: ["delivered", "cancelled"],
  delivered: [],
  cancelled: [],
};

/* ---------- أدوات عامة ---------- */
const esc = (s) =>
  String(s == null ? "" : s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const money = (n) => (Number(n) || 0).toLocaleString("en-US") + " ج.م";
const nowSec = () => Math.floor(Date.now() / 1000);
const b64urlBytes = (bytes) => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const b64url = (str) => b64urlBytes(new TextEncoder().encode(str));

/* ---------- تليجرام ---------- */
async function tg(env, method, payload) {
  const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  let d = {};
  try { d = await r.json(); } catch (e) { d = { ok: false, description: "bad_json" }; }
  if (!d.ok) console.log("tg_error", method, d.error_code, d.description);
  return d;
}
const send = (env, chatId, text, keyboard) =>
  tg(env, "sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(keyboard ? { reply_markup: keyboard } : {}),
  });
const edit = (env, chatId, messageId, text, keyboard) =>
  tg(env, "editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(keyboard ? { reply_markup: keyboard } : {}),
  });
const answer = (env, id, text) => tg(env, "answerCallbackQuery", { callback_query_id: id, ...(text ? { text } : {}) });
const kb = (rows) => ({ inline_keyboard: rows });

/* ---------- Firestore عبر service account ---------- */
let TOK = { v: null, exp: 0 };

function pemToDer(pem) {
  const body = String(pem).replace(/-----BEGIN [^-]+-----/, "").replace(/-----END [^-]+-----/, "").replace(/\s+/g, "");
  const bin = atob(body);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function accessToken(env) {
  const t = nowSec();
  if (TOK.v && TOK.exp > t + 120) return TOK.v;
  const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/datastore",
      aud: "https://oauth2.googleapis.com/token",
      iat: t,
      exp: t + 3600,
    })
  );
  const input = `${header}.${claims}`;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToDer(sa.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(input));
  const jwt = `${input}.${b64urlBytes(new Uint8Array(sig))}`;
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: "grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=" + jwt,
  });
  if (!r.ok) throw new Error("sa_auth_" + r.status);
  const d = await r.json();
  TOK = { v: d.access_token, exp: t + Number(d.expires_in || 3600) };
  return TOK.v;
}

function enc(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
  if (typeof v === "object") return { mapValue: { fields: encFields(v) } };
  return { nullValue: null };
}
const encFields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
function dec(v) {
  if (!v || typeof v !== "object") return null;
  if ("nullValue" in v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("booleanValue" in v) return !!v.booleanValue;
  if ("timestampValue" in v) return Date.parse(v.timestampValue);
  if ("mapValue" in v) return decFields(v.mapValue.fields || {});
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(dec);
  return null;
}
const decFields = (f) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, dec(v)]));
const docOf = (d) => ({ id: String(d.name || "").split("/").pop(), ...decFields(d.fields || {}) });

const base = (env) =>
  `https://firestore.googleapis.com/v1/projects/${env.PROJECT_ID || "boda-store-44a77"}/databases/(default)/documents`;
const auth = async (env) => ({ authorization: "Bearer " + (await accessToken(env)) });

async function fsGet(env, path) {
  const r = await fetch(`${base(env)}/${path}`, { headers: await auth(env) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error("fs_get_" + r.status);
  return docOf(await r.json());
}
async function fsQuery(env, collection, opts = {}) {
  const q = { from: [{ collectionId: collection }], limit: opts.limit || 20 };
  const where = [];
  if (opts.where) where.push(opts.where);
  if (where.length) q.where = where.length === 1 ? where[0] : { compositeFilter: { op: "AND", filters: where } };
  if (opts.orderBy) q.orderBy = [{ field: { fieldPath: opts.orderBy }, direction: opts.dir || "DESCENDING" }];
  const r = await fetch(`${base(env)}:runQuery`, {
    method: "POST",
    headers: { ...(await auth(env)), "content-type": "application/json" },
    body: JSON.stringify({ structuredQuery: q }),
  });
  if (!r.ok) throw new Error("fs_query_" + r.status);
  const rows = await r.json();
  return rows.filter((x) => x.document).map((x) => docOf(x.document));
}
async function fsPatch(env, path, obj) {
  const mask = Object.keys(obj).map((k) => "updateMask.fieldPaths=" + encodeURIComponent(k)).join("&");
  const r = await fetch(`${base(env)}/${path}?${mask}`, {
    method: "PATCH",
    headers: { ...(await auth(env)), "content-type": "application/json" },
    body: JSON.stringify({ fields: encFields(obj) }),
  });
  if (!r.ok) throw new Error("fs_patch_" + r.status);
  return true;
}
async function fsCreate(env, path, obj) {
  const r = await fetch(`${base(env)}/${path}`, {
    method: "PATCH",
    headers: { ...(await auth(env)), "content-type": "application/json" },
    body: JSON.stringify({ fields: encFields(obj) }),
  });
  if (!r.ok) throw new Error("fs_create_" + r.status);
  return true;
}

/* ---------- حالة البوت ---------- */
const STATE = "pkw_bot/state";
async function getState(env) {
  try {
    return (await fsGet(env, STATE)) || {};
  } catch (e) {
    console.log("state_read_fail", e.message);
    return {};
  }
}
async function patchState(env, obj) {
  try { await fsPatch(env, STATE, obj); } catch (e) { console.log("state_write_fail", e.message); }
}

/* ---------- القفل ---------- */
async function ownerId(env, state) {
  if (env.OWNER_TELEGRAM_ID) return String(env.OWNER_TELEGRAM_ID).trim();
  const st = state || (await getState(env));
  return st.ownerTelegramId ? String(st.ownerTelegramId) : "";
}
const same = (a, b) => {
  a = String(a || ""); b = String(b || "");
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};

/* ---------- سجل العمليات (نفس مجموعة اللوحة) ---------- */
async function audit(env, fromId, action, target) {
  const line = { by: "bot:" + fromId, action, target: target || "", at: Date.now(), via: "telegram" };
  try { await fsCreate(env, `pkw_logs/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, line); }
  catch (e) { console.log("audit_fail", e.message); }
}

/* ---------- الشاشات ---------- */
function menuKb() {
  return kb([
    [{ text: "🛒 الطلبات", callback_data: "m:orders" }, { text: "🏷️ المنتجات", callback_data: "m:products" }],
    [{ text: "🎡 عجلة الحظ", callback_data: "m:wheel" }, { text: "🎟️ الكوبونات", callback_data: "m:coupons" }],
    [{ text: "📊 أرقام النهاردة", callback_data: "m:today" }],
  ]);
}
async function showMenu(env, chatId, messageId) {
  const text = "لوحة تحكم <b>Panda Kids Wear</b> 🐼\nاختار من تحت:";
  if (messageId) return edit(env, chatId, messageId, text, menuKb());
  return send(env, chatId, text, menuKb());
}

async function showOrders(env, chatId, messageId) {
  const orders = await fsQuery(env, "pkw_orders", { limit: 10, orderBy: "createdAt", dir: "DESCENDING" });
  if (!orders.length) {
    return edit(env, chatId, messageId, "مفيش طلبات لسه.", kb([[{ text: "رجوع", callback_data: "m:home" }]]));
  }
  const rows = orders.map((o) => {
    const name = (o.customer || {}).name || "";
    const label = `${o.id} · ${name.slice(0, 14)} · ${Number(o.total || 0)}ج · ${STATUS[o.status] || o.status || "جديد"}`;
    return [{ text: label.slice(0, 60), callback_data: "o:" + o.id }];
  });
  rows.push([{ text: "🔄 تحديث", callback_data: "m:orders" }, { text: "رجوع", callback_data: "m:home" }]);
  return edit(env, chatId, messageId, "آخر ١٠ طلبات:", kb(rows));
}

async function showOrder(env, chatId, messageId, code) {
  const o = await fsGet(env, "pkw_orders/" + code);
  if (!o) return edit(env, chatId, messageId, "الطلب مش موجود.", kb([[{ text: "رجوع", callback_data: "m:orders" }]]));
  const c = o.customer || {};
  const items = (o.items || [])
    .map((i) => `• ${esc(i.name || "")}${i.size ? " (" + esc(i.size) + ")" : ""} × ${Number(i.qty || 1)} — ${money(Number(i.price || 0) * Number(i.qty || 1))}`)
    .join("\n");
  const text =
    `<b>${esc(o.id)}</b> · ${STATUS[o.status] || o.status || "جديد"}\n` +
    `${esc(c.name || "")} — ${esc(c.phone || "")}\n` +
    `${esc(c.gov || "")}${c.address ? " · " + esc(c.address) : ""}\n` +
    (c.notes ? `ملاحظات: ${esc(c.notes)}\n` : "") +
    `\n${items || "مفيش أصناف"}\n\n` +
    `المجموع: ${money(o.subtotal)}` +
    (o.shipping != null ? ` + شحن ${money(o.shipping)}` : " + شحن يتحدد") +
    (Number(o.discount || 0) ? ` − خصم ${money(o.discount)}` : "") +
    `\n<b>الإجمالي: ${money(o.total)}</b>` +
    (o.coupon ? `\nكوبون: ${esc(o.coupon)}` : "") +
    `\nالدفع: ${o.payment === "wallet" ? "محفظة" : "عند الاستلام"}`;
  const row = (NEXT[o.status] || []).map((s) => ({
    text: s === "cancelled" ? "❌ إلغاء" : s === "preparing" ? "👨‍🍳 قيد التجهيز" : s === "shipped" ? "🚚 تم الشحن" : "✅ تم التسليم",
    callback_data: s === "cancelled" ? `oc:${o.id}` : `os:${o.id}:${s}`,
  }));
  const rows = [];
  if (row.length) rows.push(row);
  rows.push([{ text: "🔄 تحديث", callback_data: "o:" + o.id }, { text: "رجوع", callback_data: "m:orders" }]);
  return edit(env, chatId, messageId, text, kb(rows));
}

async function setOrderStatus(env, fromId, chatId, messageId, code, status) {
  if (!STATUS[status]) return answer(env, null, "حالة غير معروفة");
  const o = await fsGet(env, "pkw_orders/" + code);
  if (!o) return edit(env, chatId, messageId, "الطلب مش موجود.", kb([[{ text: "رجوع", callback_data: "m:orders" }]]));
  const from = o.status || "new";
  if (from === status) return answer(env, null, "الطلب كده بالفعل");
  const history = Array.isArray(o.history) ? o.history.slice(-20) : [];
  history.push({ status, at: Date.now(), by: "bot:" + fromId });
  await fsPatch(env, "pkw_orders/" + code, { status, updatedAt: Date.now(), history });
  await audit(env, fromId, "تغيير حالة طلب (تليجرام)", `${code}: ${from} → ${status}`);
  await answer(env, null, "اتغير ✓");
  return showOrder(env, chatId, messageId, code);
}

async function showProducts(env, chatId, messageId) {
  const products = await fsQuery(env, "pkw_products", { limit: 100 });
  const list = products.sort((a, b) => String(a.name_ar || "").localeCompare(String(b.name_ar || ""), "ar"));
  if (!list.length) return edit(env, chatId, messageId, "مفيش منتجات.", kb([[{ text: "رجوع", callback_data: "m:home" }]]));
  const rows = list.slice(0, 20).map((p, i) => {
    const stock = Number(p.stock || 0);
    const flag = stock === 0 ? "⛔" : stock <= 5 ? "⚠️" : "✅";
    const id = String(p.id || "");
    const data = id.length <= 58 ? "p:" + id : "pi:" + i;
    return [{ text: `${flag} ${String(p.name_ar || id).slice(0, 26)} · ${stock}`.slice(0, 60), callback_data: data }];
  });
  rows.push([{ text: "رجوع", callback_data: "m:home" }]);
  return edit(env, chatId, messageId, `المنتجات (${list.length}) — ✅ متوفر · ⚠️ قارب يخلص · ⛔ خلص`, kb(rows));
}

async function showProduct(env, chatId, messageId, idOrIndex) {
  let p;
  if (String(idOrIndex).startsWith("i:")) {
    const products = (await fsQuery(env, "pkw_products", { limit: 100 })).sort((a, b) =>
      String(a.name_ar || "").localeCompare(String(b.name_ar || ""), "ar")
    );
    p = products[Number(String(idOrIndex).slice(2))];
  } else {
    p = await fsGet(env, "pkw_products/" + idOrIndex);
  }
  if (!p) return edit(env, chatId, messageId, "المنتج مش موجود.", kb([[{ text: "رجوع", callback_data: "m:products" }]]));
  const stock = Number(p.stock || 0);
  const text =
    `<b>${esc(p.name_ar || p.id)}</b>\n` +
    `${money(p.price)} · المخزون: <b>${stock}</b>${p.hidden ? " · مخفي" : ""}\n` +
    (Array.isArray(p.sizes) && p.sizes.length ? `المقاسات: ${esc(p.sizes.join("، "))}` : "");
  const rows = [
    [
      { text: "⛔ خلص من المخزون", callback_data: `pz:${p.id}` },
      { text: "✏️ تعديل المخزون", callback_data: `pe:${p.id}` },
    ],
    [{ text: "رجوع", callback_data: "m:products" }],
  ];
  return edit(env, chatId, messageId, text, kb(rows));
}

async function setStock(env, fromId, chatId, messageId, id, value) {
  const p = await fsGet(env, "pkw_products/" + id);
  if (!p) return send(env, chatId, "المنتج مش موجود.");
  const n = Math.max(0, Math.floor(Number(value)));
  if (!Number.isFinite(n)) return send(env, chatId, "اكتب رقم صحيح.");
  const before = Number(p.stock || 0);
  await fsPatch(env, "pkw_products/" + id, { stock: n });
  await audit(env, fromId, "تعديل مخزون (تليجرام)", `${p.name_ar || id}: ${before} → ${n}`);
  await send(env, chatId, `تم ✓ <b>${esc(p.name_ar || id)}</b>\nالمخزون: ${before} → <b>${n}</b>`, kb([[{ text: "المنتج", callback_data: "p:" + id }], [{ text: "القائمة", callback_data: "m:products" }]]));
}

async function showWheel(env, chatId, messageId) {
  const cfg = (await fsGet(env, "pkw_wheel_config/main")) || {};
  const prizes = (await fsQuery(env, "pkw_wheel_prizes", { limit: 50 })).sort(
    (a, b) => (Number(a.order) || 0) - (Number(b.order) || 0)
  );
  const on = cfg.enabled === true;
  const hidden = cfg.hidden !== false;
  const stateTxt = on && !hidden ? "ظاهرة للزوار" : on && hidden ? "شغالة بس مخفية" : "مقفولة";
  const rows = [
    [
      { text: on ? "⏹️ إيقاف العجلة" : "▶️ تشغيل العجلة", callback_data: "w:toggle" },
      { text: hidden ? "👁️ إظهار" : "🙈 إخفاء", callback_data: "w:hide" },
    ],
  ];
  for (const p of prizes.slice(0, 10)) {
    const active = p.active !== false;
    rows.push([{ text: `${active ? "✅" : "⬜"} ${String(p.label_ar || p.id).slice(0, 30)}`, callback_data: "w:p:" + p.id }]);
  }
  rows.push([{ text: "رجوع", callback_data: "m:home" }]);
  return edit(env, chatId, messageId, `🎡 <b>عجلة الحظ</b> — ${stateTxt}\nدوس على جائزة عشان تفعّلها أو توقفها.`, kb(rows));
}

async function toggleWheel(env, fromId, chatId, messageId, key) {
  const cfg = (await fsGet(env, "pkw_wheel_config/main")) || {};
  if (key === "toggle") {
    const next = cfg.enabled !== true;
    await fsPatch(env, "pkw_wheel_config/main", { enabled: next, updatedAt: Date.now(), updatedBy: "bot:" + fromId });
    await audit(env, fromId, next ? "تشغيل عجلة الحظ (تليجرام)" : "إيقاف عجلة الحظ (تليجرام)", "pkw_wheel_config/main");
    await answer(env, null, next ? "العجلة اتشغلت" : "العجلة اتقفلت");
  } else if (key === "hide") {
    const next = cfg.hidden === false;
    await fsPatch(env, "pkw_wheel_config/main", { hidden: next, updatedAt: Date.now(), updatedBy: "bot:" + fromId });
    await audit(env, fromId, next ? "إخفاء العجلة (تليجرام)" : "إظهار العجلة (تليجرام)", "pkw_wheel_config/main");
    await answer(env, null, next ? "العجلة اتخفت" : "العجلة بقت ظاهرة");
  } else if (key.startsWith("p:")) {
    const id = key.slice(2);
    const p = await fsGet(env, "pkw_wheel_prizes/" + id);
    if (!p) return answer(env, null, "الجائزة مش موجودة");
    const next = p.active === false;
    await fsPatch(env, "pkw_wheel_prizes/" + id, { active: next });
    await audit(env, fromId, next ? "تفعيل جائزة (تليجرام)" : "إيقاف جائزة (تليجرام)", p.label_ar || id);
    await answer(env, null, next ? "الجائزة اتفعّلت" : "الجائزة اتوقفت");
  }
  return showWheel(env, chatId, messageId);
}

async function showCoupons(env, chatId, messageId) {
  const list = (await fsQuery(env, "pkw_coupons", { limit: 50 })).sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
  const body = list.length
    ? list
        .slice(0, 15)
        .map((c) => `• <b>${esc(c.id)}</b> — ${c.type === "percent" ? Number(c.value) + "%" : money(c.value)}${c.active === false ? " (موقوف)" : ""}`)
        .join("\n")
    : "مفيش كوبونات.";
  return edit(env, chatId, messageId, `🎟️ <b>الكوبونات</b>\n${body}`, kb([
    [{ text: "➕ كوبون جديد", callback_data: "c:new" }],
    [{ text: "رجوع", callback_data: "m:home" }],
  ]));
}

async function showToday(env, chatId, messageId) {
  const orders = await fsQuery(env, "pkw_orders", { limit: 300, orderBy: "createdAt", dir: "DESCENDING" });
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const d0 = start.getTime();
  const today = orders.filter((o) => (Number(o.createdAt) || 0) >= d0);
  const ok = today.filter((o) => o.status !== "cancelled");
  const revenue = ok.reduce((n, o) => n + Number(o.total || 0), 0);
  const pending = orders.filter((o) => (o.status || "new") === "new").length;
  const products = await fsQuery(env, "pkw_products", { limit: 100 });
  const low = products.filter((p) => Number(p.stock) > 0 && Number(p.stock) <= 5);
  const out = products.filter((p) => Number(p.stock || 0) === 0);
  const text =
    `📊 <b>النهاردة</b>\n` +
    `طلبات: <b>${today.length}</b>\n` +
    `مبيعات: <b>${money(revenue)}</b>\n` +
    `طلبات مستنية: <b>${pending}</b>\n` +
    `مخزون قارب يخلص: <b>${low.length}</b>${out.length ? ` · خلص: <b>${out.length}</b>` : ""}`;
  return edit(env, chatId, messageId, text, kb([[{ text: "🔄 تحديث", callback_data: "m:today" }], [{ text: "رجوع", callback_data: "m:home" }]]));
}

/* ---------- خطوات مؤقتة (تعديل مخزون / كوبون جديد) ---------- */
async function setPending(env, pending) {
  await patchState(env, { pending: pending || null });
}
async function takePending(env, kind) {
  const st = await getState(env);
  const p = st.pending;
  if (!p || p.kind !== kind) return null;
  if (Date.now() - Number(p.at || 0) > 10 * 60 * 1000) return null;
  return p;
}
const ask = (env, chatId, text, placeholder) =>
  tg(env, "sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    reply_markup: { force_reply: true, selective: true, input_field_placeholder: placeholder || "" },
  });

async function startCoupon(env, chatId, fromId) {
  await setPending(env, { kind: "coupon_code", at: Date.now() });
  return ask(env, chatId, "اكتب <b>كود الكوبون</b> (حروف وأرقام إنجليزي، مثال PANDA10).", "PANDA10");
}

async function couponValueStep(env, chatId, code, type) {
  await setPending(env, { kind: "coupon_value", code, type, at: Date.now() });
  return ask(env, chatId, type === "percent" ? `الكود <b>${esc(code)}</b> — اكتب نسبة الخصم %` : `الكود <b>${esc(code)}</b> — اكتب مبلغ الخصم بالجنيه`, "10");
}

async function couponConfirm(env, chatId, code, type, value) {
  await setPending(env, { kind: "coupon_confirm", code, type, value, at: Date.now() });
  const desc = type === "percent" ? `${value}%` : money(value);
  return send(
    env,
    chatId,
    `كوبون جديد:\n<b>${esc(code)}</b> — ${desc}\nمتأكد؟`,
    kb([[{ text: "✅ إنشاء الكوبون", callback_data: "c:ok" }, { text: "إلغاء", callback_data: "c:no" }]])
  );
}

async function createCoupon(env, fromId, chatId, messageId, pending) {
  const { code, type, value } = pending;
  await fsCreate(env, "pkw_coupons/" + code, {
    code,
    type,
    value: Number(value),
    minOrder: 0,
    active: true,
    startsAt: null,
    endsAt: null,
    createdAt: Date.now(),
  });
  await audit(env, fromId, "إضافة كوبون (تليجرام)", code);
  await setPending(env, null);
  const desc = type === "percent" ? `${value}%` : money(value);
  return send(env, chatId, `تم إنشاء الكوبون ✅\n<b>${esc(code)}</b> — ${desc}`, kb([[{ text: "الكوبونات", callback_data: "m:coupons" }]]));
}

/* ---------- معالجة الرسائل ---------- */
async function onMessage(env, msg, fromId) {
  const chatId = msg.chat.id;
  const text = String(msg.text || "").trim();
  const isOwner = same(fromId, await ownerId(env));

  if (!isOwner) {
    const st = await getState(env);
    const claimable = !(await ownerId(env, st)) && env.BOT_CLAIM_CODE;
    const m = /^\/start(?:@[A-Za-z0-9_]+)?\s+(\S+)/.exec(text);
    if (claimable && m && same(m[1], env.BOT_CLAIM_CODE)) {
      await patchState(env, { ownerTelegramId: String(fromId), claimedAt: Date.now() });
      await send(env, chatId, "تم ربط البوت بحسابك ✅\nمن دلوقتي إنت الوحيد اللي يقدر يستخدمه.");
      return showMenu(env, chatId);
    }
    return send(env, chatId, "مش مسموح.");
  }

  const cmd = text.split(/\s+/)[0].toLowerCase().replace(/@.*$/, "");
  if (cmd === "/start" || cmd === "/menu") {
    await setPending(env, null);
    return showMenu(env, chatId);
  }
  if (cmd === "/id") return send(env, chatId, `رقم تليجرام بتاعك: <code>${esc(fromId)}</code>`);
  if (cmd === "/help") {
    return send(env, chatId, "/start القائمة\n/id رقمك\n/help المساعدة");
  }

  // خطوات مؤقتة
  const stock = await takePending(env, "stock");
  if (stock) {
    const n = Number(text.replace(/[^\d]/g, ""));
    if (!text || !Number.isFinite(n)) return send(env, chatId, "اكتب رقم صحيح.");
    await setPending(env, null);
    return setStock(env, fromId, chatId, msg.message_id, stock.id, n);
  }
  const ccode = await takePending(env, "coupon_code");
  if (ccode) {
    const code = text.toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 24);
    if (code.length < 2) return send(env, chatId, "الكود قصير — اكتب حروف وأرقام إنجليزي.");
    await setPending(env, { kind: "coupon_type", code, at: Date.now() });
    return send(env, chatId, `الكود <b>${esc(code)}</b> — النوع؟`, kb([[{ text: "نسبة %", callback_data: "c:t:percent" }, { text: "مبلغ ثابت", callback_data: "c:t:fixed" }]]));
  }
  const cval = await takePending(env, "coupon_value");
  if (cval) {
    const v = Number(text.replace(/[^\d.]/g, ""));
    if (!Number.isFinite(v) || v <= 0) return send(env, chatId, "اكتب قيمة أكبر من صفر.");
    await setPending(env, null);
    return couponConfirm(env, chatId, cval.code, cval.type, v);
  }

  return send(env, chatId, "مش فاهم. /start للقائمة");
}

/* ---------- معالجة الأزرار ---------- */
async function onCallback(env, cq, fromId) {
  const chatId = cq.message && cq.message.chat ? cq.message.chat.id : fromId;
  const messageId = cq.message ? cq.message.message_id : null;
  const data = String(cq.data || "");
  if (!same(fromId, await ownerId(env))) {
    await answer(env, cq.id, "غير مسموح");
    return;
  }
  try {
    if (data === "m:home") { await answer(env, cq.id); return showMenu(env, chatId, messageId); }
    if (data === "m:orders") { await answer(env, cq.id); return showOrders(env, chatId, messageId); }
    if (data === "m:products") { await answer(env, cq.id); return showProducts(env, chatId, messageId); }
    if (data === "m:wheel") { await answer(env, cq.id); return showWheel(env, chatId, messageId); }
    if (data === "m:coupons") { await answer(env, cq.id); return showCoupons(env, chatId, messageId); }
    if (data === "m:today") { await answer(env, cq.id); return showToday(env, chatId, messageId); }

    if (data.startsWith("o:")) { await answer(env, cq.id); return showOrder(env, chatId, messageId, data.slice(2)); }
    if (data.startsWith("os:")) {
      const [, code, status] = data.split(":");
      await answer(env, cq.id);
      return setOrderStatus(env, fromId, chatId, messageId, code, status);
    }
    if (data.startsWith("oc:")) {
      const code = data.slice(3);
      await answer(env, cq.id);
      return edit(env, chatId, messageId, `إلغاء الطلب <b>${esc(code)}</b>؟ الإلغاء مش بيتمسح، بس بيقفل الطلب.`, kb([
        [{ text: "❌ أيوه الغيه", callback_data: "ocy:" + code }, { text: "رجوع", callback_data: "o:" + code }],
      ]));
    }
    if (data.startsWith("ocy:")) {
      const code = data.slice(4);
      await answer(env, cq.id);
      return setOrderStatus(env, fromId, chatId, messageId, code, "cancelled");
    }

    if (data.startsWith("p:")) { await answer(env, cq.id); return showProduct(env, chatId, messageId, data.slice(2)); }
    if (data.startsWith("pi:")) { await answer(env, cq.id); return showProduct(env, chatId, messageId, "i:" + data.slice(3)); }
    if (data.startsWith("pz:")) {
      const id = data.slice(3);
      await answer(env, cq.id);
      return edit(env, chatId, messageId, "تصفير المخزون؟ المنتج هيظهر «خلص من المخزون» للزوار.", kb([
        [{ text: "⛔ أيوه صفّره", callback_data: "pzy:" + id }, { text: "رجوع", callback_data: "p:" + id }],
      ]));
    }
    if (data.startsWith("pzy:")) {
      const id = data.slice(4);
      await answer(env, cq.id);
      return setStock(env, fromId, chatId, messageId, id, 0);
    }
    if (data.startsWith("pe:")) {
      const id = data.slice(3);
      await answer(env, cq.id);
      await setPending(env, { kind: "stock", id, at: Date.now() });
      return ask(env, chatId, "اكتب المخزون الجديد (رقم):", "12");
    }

    if (data.startsWith("w:")) { await answer(env, cq.id); return toggleWheel(env, fromId, chatId, messageId, data.slice(2)); }

    if (data === "c:new") { await answer(env, cq.id); return startCoupon(env, chatId, fromId); }
    if (data.startsWith("c:t:")) {
      const type = data.slice(4);
      const p = await takePending(env, "coupon_type");
      await answer(env, cq.id);
      const code = p && p.code;
      if (!code) return send(env, chatId, "ابدأ من الأول: /start");
      return couponValueStep(env, chatId, code, type === "fixed" ? "fixed" : "percent");
    }
    if (data === "c:ok") {
      const p = await takePending(env, "coupon_confirm");
      await answer(env, cq.id);
      if (!p) return send(env, chatId, "الخطوة انتهت — ابدأ من الأول.");
      return createCoupon(env, fromId, chatId, messageId, p);
    }
    if (data === "c:no") {
      await setPending(env, null);
      await answer(env, cq.id, "اتلغى");
      return showCoupons(env, chatId, messageId);
    }
    await answer(env, cq.id);
  } catch (e) {
    console.log("callback_fail", e.message);
    await answer(env, cq.id, "حصل خطأ، جرب تاني");
  }
}

/* ---------- إشعار طلب جديد ---------- */
async function notifyOrder(env, chatId, o) {
  const c = o.customer || {};
  const items = (o.items || [])
    .map((i) => `• ${esc(i.name || "")}${i.size ? " (" + esc(i.size) + ")" : ""} × ${Number(i.qty || 1)}`)
    .join("\n");
  const text =
    `🛒 <b>طلب جديد</b> ${esc(o.id)}\n` +
    `${esc(c.name || "")} — ${esc(c.phone || "")}\n` +
    `${esc(c.gov || "")}${c.address ? "\n" + esc(c.address) : ""}\n\n` +
    `${items}\n\n` +
    `<b>الإجمالي: ${money(o.total)}</b> · ${o.payment === "wallet" ? "محفظة" : "عند الاستلام"}`;
  const rows = [
    [{ text: "👨‍🍳 قيد التجهيز", callback_data: `os:${o.id}:preparing` }, { text: "🚚 تم الشحن", callback_data: `os:${o.id}:shipped` }],
    [{ text: "فتح الطلب", callback_data: "o:" + o.id }],
  ];
  return send(env, chatId, text, kb(rows));
}

/* ---------- المهمة الدورية: webhook + طلبات جديدة ---------- */
async function tick(env) {
  if (!env.BOT_TOKEN) return;
  const st = await getState(env);

  // ضبط الويب هوك مرة كل ساعة (أو أول مرة) — البوت بيظبط نفسه
  if (env.WORKER_URL && env.WEBHOOK_SECRET && (!st.webhookAt || Date.now() - Number(st.webhookAt) > 3600 * 1000)) {
    const r = await tg(env, "setWebhook", {
      url: env.WORKER_URL,
      secret_token: env.WEBHOOK_SECRET,
      allowed_updates: ["message", "callback_query"],
    });
    if (r.ok) await patchState(env, { webhookAt: Date.now() });
  }

  const owner = await ownerId(env, st);
  if (!owner) return;

  const since = Number(st.lastOrderTs || 0);
  if (!since) {
    await patchState(env, { lastOrderTs: Date.now() });
    return;
  }
  let orders = [];
  try {
    orders = await fsQuery(env, "pkw_orders", {
      limit: 20,
      orderBy: "createdAt",
      dir: "ASCENDING",
      where: { fieldFilter: { field: { fieldPath: "createdAt" }, op: "GREATER_THAN", value: { integerValue: String(since) } } },
    });
  } catch (e) {
    console.log("orders_poll_fail", e.message);
    return;
  }
  let maxTs = since;
  for (const o of orders) {
    maxTs = Math.max(maxTs, Number(o.createdAt) || 0);
    if (o.status === "cancelled") continue;
    await notifyOrder(env, owner, o);
  }
  if (maxTs > since) await patchState(env, { lastOrderTs: maxTs });
}

/* ---------- HTTP ---------- */
const jsonRes = (o, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (req.method === "GET") {
      if (url.pathname === "/health") return jsonRes({ ok: true, service: "panda-admin-bot" });
      return new Response("panda admin bot", { status: 200 });
    }
    if (req.method !== "POST") return new Response("method", { status: 405 });
    if (!env.BOT_TOKEN || !env.WEBHOOK_SECRET) return new Response("not configured", { status: 503 });
    const secret = req.headers.get("x-telegram-bot-api-secret-token") || "";
    if (!same(secret, env.WEBHOOK_SECRET)) return new Response("forbidden", { status: 403 });
    let update;
    try { update = await req.json(); } catch (e) { return new Response("bad json", { status: 400 }); }
    try {
      if (update.message && update.message.from) {
        await onMessage(env, update.message, update.message.from.id);
      } else if (update.callback_query && update.callback_query.from) {
        await onCallback(env, update.callback_query, update.callback_query.from.id);
      }
    } catch (e) {
      console.log("update_fail", e && e.message);
    }
    return jsonRes({ ok: true });
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(tick(env));
  },
};
