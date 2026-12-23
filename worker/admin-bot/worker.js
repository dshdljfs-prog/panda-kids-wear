/* ============================================================================
   Panda Kids Wear — لوحة التحكم الكاملة في تليجرام (Cloudflare Worker)
   ----------------------------------------------------------------------------
   البوت بيدير المتجر من الموبايل: طلبات، منتجات (إضافة بصورة)، تصنيفات،
   عملاء، تقييمات، كوبونات، عجلة الحظ، إعدادات، أرقام، وسجل.

   القفل: رقم تليجرام واحد بس (OWNER_TELEGRAM_ID). كل رسالة وكل زر بيتأكد من
   from.id قبل أي حاجة. أي حد تاني بياخد «مش مسموح.» وبس.

   Secrets: BOT_TOKEN, FIREBASE_SERVICE_ACCOUNT, WEBHOOK_SECRET, BOT_CLAIM_CODE
   Vars: OWNER_TELEGRAM_ID, PROJECT_ID, WORKER_URL
   KV (اختياري لكن مستحسن): STATE — حالة الخطوات الجارية، تنتهي بعد ١٥ دقيقة.
   ========================================================================== */

const STATUS = { new: "جديد", confirmed: "تم التأكيد", preparing: "قيد التجهيز", shipped: "تم الشحن", delivered: "تم التسليم", cancelled: "ملغي" };
const NEXT = { new: ["confirmed", "shipped", "cancelled"], confirmed: ["shipped", "cancelled"], preparing: ["confirmed", "shipped", "cancelled"], shipped: ["delivered", "cancelled"], delivered: [], cancelled: [] };
const PERM = 8; // عدد الصفوف في الصفحة

/* ---------- أدوات ---------- */
const esc = (s) => String(s == null ? "" : s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const money = (n) => (Number(n) || 0).toLocaleString("en-US") + " ج.م";
const nowSec = () => Math.floor(Date.now() / 1000);
const b64urlBytes = (bytes) => { let s = ""; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const b64url = (str) => b64urlBytes(new TextEncoder().encode(str));
const clip = (s, n) => (String(s || "").length > n ? String(s).slice(0, n - 1) + "…" : String(s || ""));
const same = (a, b) => { a = String(a || ""); b = String(b || ""); if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

/* ---------- تليجرام ---------- */
async function tg(env, method, payload) {
  const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
  });
  let d = {};
  try { d = await r.json(); } catch (e) { d = { ok: false, description: "bad_json" }; }
  if (!d.ok) console.log("tg_error", method, d.error_code, d.description);
  return d;
}
const send = (env, chatId, text, keyboard) => tg(env, "sendMessage", { chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true, ...(keyboard ? { reply_markup: keyboard } : {}) });
const edit = (env, chatId, messageId, text, keyboard) => messageId
  ? tg(env, "editMessageText", { chat_id: chatId, message_id: messageId, text, parse_mode: "HTML", disable_web_page_preview: true, ...(keyboard ? { reply_markup: keyboard } : {}) })
  : tg(env, "sendMessage", { chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true, ...(keyboard ? { reply_markup: keyboard } : {}) });
const answer = (env, id, text) => tg(env, "answerCallbackQuery", { callback_query_id: id, ...(text ? { text } : {}) });
const kb = (rows) => ({ inline_keyboard: rows });
const ask = (env, chatId, text, placeholder) => tg(env, "sendMessage", { chat_id: chatId, text, parse_mode: "HTML", reply_markup: { force_reply: true, selective: true, input_field_placeholder: placeholder || "" } });
const back = (to, label) => ({ text: label || "⬅️ رجوع", callback_data: to });

/* ---------- Firestore ---------- */
let TOK = { v: null, exp: 0 };
function pemToDer(pem) {
  const body = String(pem).replace(/-----BEGIN [^-]+-----/, "").replace(/-----END [^-]+-----/, "").replace(/\s+/g, "");
  const bin = atob(body); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function accessToken(env) {
  const t = nowSec();
  if (TOK.v && TOK.exp > t + 120) return TOK.v;
  const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/datastore", aud: "https://oauth2.googleapis.com/token", iat: t, exp: t + 3600 }));
  const input = `${header}.${claims}`;
  const key = await crypto.subtle.importKey("pkcs8", pemToDer(sa.private_key), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(input));
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: "grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=" + `${input}.${b64urlBytes(new Uint8Array(sig))}`,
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
const base = (env) => `https://firestore.googleapis.com/v1/projects/${env.PROJECT_ID || "boda-store-44a77"}/databases/(default)/documents`;
const auth = async (env) => ({ authorization: "Bearer " + (await accessToken(env)) });

async function fsGet(env, path) {
  const r = await fetch(`${base(env)}/${path}`, { headers: await auth(env) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error("fs_get_" + r.status);
  return docOf(await r.json());
}
async function fsQuery(env, collection, opts = {}) {
  const q = { from: [{ collectionId: collection }], limit: opts.limit || 20 };
  if (opts.where) q.where = opts.where;
  if (opts.orderBy) q.orderBy = [{ field: { fieldPath: opts.orderBy }, direction: opts.dir || "DESCENDING" }];
  const r = await fetch(`${base(env)}:runQuery`, { method: "POST", headers: { ...(await auth(env)), "content-type": "application/json" }, body: JSON.stringify({ structuredQuery: q }) });
  if (!r.ok) throw new Error("fs_query_" + r.status);
  const rows = await r.json();
  return rows.filter((x) => x.document).map((x) => { const d = docOf(x.document); d._created = Date.parse(x.document.createTime || "") || 0; return d; });
}
async function fsCount(env, collection) {
  try {
    const r = await fetch(`${base(env)}:runAggregationQuery`, { method: "POST", headers: { ...(await auth(env)), "content-type": "application/json" }, body: JSON.stringify({ structuredAggregationQuery: { structuredQuery: { from: [{ collectionId: collection }] }, aggregations: [{ alias: "c", count: {} }] } }) });
    if (!r.ok) throw new Error("fs_count_" + r.status);
    const rows = await r.json();
    const hit = rows.find((x) => x && x.result) || {};
    return Number(((((hit.result || {}).aggregateFields || {}).c || {}).integerValue) || 0);
  } catch (e) { console.log("count_fail", collection, e.message); return null; }
}
async function fsPatch(env, path, obj) {
  const mask = Object.keys(obj).map((k) => "updateMask.fieldPaths=" + encodeURIComponent(k)).join("&");
  const r = await fetch(`${base(env)}/${path}?${mask}`, { method: "PATCH", headers: { ...(await auth(env)), "content-type": "application/json" }, body: JSON.stringify({ fields: encFields(obj) }) });
  if (!r.ok) throw new Error("fs_patch_" + r.status);
  return true;
}
async function fsCreate(env, path, obj) {
  /* إنشاء صريح (createDocument): لو المستند موجود بيرجع 409 بدل ما يستبدله */
  const i = path.lastIndexOf("/");
  const coll = i > 0 ? path.slice(0, i) : path;
  const id = i > 0 ? path.slice(i + 1) : "";
  const url = `${base(env)}/${coll}${id ? "?documentId=" + encodeURIComponent(id) : ""}`;
  const r = await fetch(url, { method: "POST", headers: { ...(await auth(env)), "content-type": "application/json" }, body: JSON.stringify({ fields: encFields(obj) }) });
  if (!r.ok) throw new Error("fs_create_" + r.status);
  return true;
}
/* كتابة "أنشئ أو استبدل" — للحالات اللي بتعيد كتابة نفس المستند بنفس الـid (حظر متكرر، منح عجلة) */
async function fsUpsert(env, path, obj) {
  const r = await fetch(`${base(env)}/${path}`, { method: "PATCH", headers: { ...(await auth(env)), "content-type": "application/json" }, body: JSON.stringify({ fields: encFields(obj) }) });
  if (!r.ok) throw new Error("fs_upsert_" + r.status);
  return true;
}
async function fsDelete(env, path) {
  const r = await fetch(`${base(env)}/${path}`, { method: "DELETE", headers: await auth(env) });
  if (!r.ok) throw new Error("fs_delete_" + r.status);
  return true;
}

/* ---------- حالة ---------- */
const STATE = "pkw_bot/state";
async function getState(env) { try { return (await fsGet(env, STATE)) || {}; } catch (e) { console.log("state_read_fail", e.message); return {}; } }
async function patchState(env, obj) { try { await fsPatch(env, STATE, obj); } catch (e) { console.log("state_write_fail", e.message); } }

/* ---------- خطوات جارية (KV، وبديل Firestore) ---------- */
const FLOW_TTL = 15 * 60 * 1000;
async function flowGet(env, chatId) {
  try {
    if (env.STATE) {
      let v = null;
      try { v = await env.STATE.get("flow:" + chatId); } catch (e) { v = null; }
      if (v) return JSON.parse(v);
    }
    const st = await getState(env);
    return st.flow && String(st.flow.chat) === String(chatId) ? st.flow : null;
  } catch (e) { return null; }
}
async function flowSet(env, chatId, flow) {
  const body = { ...flow, chat: String(chatId), at: Date.now() };
  if (env.STATE) {
    try { await env.STATE.put("flow:" + chatId, JSON.stringify(body), { expirationTtl: 900 }); return; } catch (e) { console.log("flow_kv_fail", e.message); }
  }
  return patchState(env, { flow: body });
}
async function flowClear(env, chatId) {
  if (env.STATE) { try { await env.STATE.delete("flow:" + chatId); } catch (e) {} }
  return patchState(env, { flow: null });
}
async function flowTake(env, chatId, kind) {
  const f = await flowGet(env, chatId);
  if (!f || (kind && f.kind !== kind)) return null;
  if (Date.now() - Number(f.at || 0) > FLOW_TTL) { await flowClear(env, chatId); return null; }
  return f;
}

/* ---------- علامات القراءة وذاكرة منع التكرار (KV) ---------- */
/* العلامات والمؤشرات (mark:/seen:/cnt:/cmds:) كانت في KV. حد KV المجاني على الحساب ١٠ آلاف عملية
   في اليوم، والكرون لوحده كان بيعمل ~١٠ قراءات في الدقيقة (≈١٤ ألف في اليوم) فالحد كان بيضرب كل يوم.
   دلوقتي بتتخزن في مستند الحالة على Firestore: قراءة واحدة في أول الدورة وبعدها من كاش في الذاكرة،
   والكتابة بس لما القيمة تتغير. */
const KV_TTL = 60000;
let KVC = { map: null, at: 0 };
/* كل دورة كرون وكل طلب تيليجرام بيبدأوا من قراءة جديدة للحالة (قراءة Firestore واحدة) */
function kvReset() { KVC = { map: null, at: 0 }; }
async function kvMap(env) {
  if (KVC.map && Date.now() - KVC.at < KV_TTL) return KVC.map;
  const st = await getState(env);
  KVC = { map: st && st.kv && typeof st.kv === "object" ? st.kv : {}, at: Date.now() };
  return KVC.map;
}
async function kvGet(env, k) { try { const m = await kvMap(env); const v = m[k]; return v === undefined || v === null ? null : String(v); } catch (e) { return null; } }
async function kvPut(env, k, v) {
  try {
    const m = await kvMap(env);
    if (String(m[k]) === String(v)) return true;   // نفس القيمة → مفيش كتابة
    m[k] = String(v);
    await fsPatch(env, STATE, { kv: m });
    KVC.at = Date.now();
    return true;
  } catch (e) { console.log("state_put_fail", k, e.message); return false; }
}
async function markOf(env, k, fallback) { const v = await kvGet(env, "mark:" + k); if (v) return Number(v) || 0; return Number(fallback) || 0; }
const seenOf = async (env, k) => { try { const v = await kvGet(env, "seen:" + k); return new Set(v ? JSON.parse(v) : []); } catch (e) { return new Set(); } };
async function seenAdd(env, k, set, id) { set.add(String(id)); await kvPut(env, "seen:" + k, JSON.stringify([...set].slice(-150))); }
/* يوم القاهرة (UTC+2 شتاءً و+3 صيفًا) */
function cairoOffset(ms) {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Cairo", hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, Number(p.hour) % 24, +p.minute, +p.second) - ms;
  } catch (e) { return 2 * 3600e3; }
}
function dayStart(ms) { const off = cairoOffset(ms); const s = ms + off; return s - (((s % 864e5) + 864e5) % 864e5) - off; }
const clock = (ms) => new Date(Number(ms) || 0).toLocaleString("en-GB", { timeZone: "Africa/Cairo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/* ---------- المالك ---------- */
async function ownerId(env, state) {
  if (env.OWNER_TELEGRAM_ID) return String(env.OWNER_TELEGRAM_ID).trim();
  const st = state || (await getState(env));
  return st.ownerTelegramId ? String(st.ownerTelegramId) : "";
}

/* ---------- صلاحيات ---------- */
const PERMS = { orders: "الطلبات", products: "المنتجات", coupons: "الكوبونات", wheel: "العجلة", reviews: "التقييمات", settings: "الإعدادات" };
async function adminDoc(env, id) {
  try { return await fsGet(env, "pkw_bot_admins/" + id); } catch (e) { return null; }
}
async function permsOf(env, fromId) {
  if (same(fromId, await ownerId(env))) return { owner: true, perms: Object.keys(PERMS) };
  const a = await adminDoc(env, fromId);
  if (!a || a.active === false) return { owner: false, perms: [] };
  return { owner: false, perms: Array.isArray(a.perms) ? a.perms.filter((x) => PERMS[x]) : [] };
}
async function allowed(env, fromId, perm) {
  const p = await permsOf(env, fromId);
  if (p.owner) return true;
  if (!perm) return true;
  return p.perms.includes(perm);
}
function permFor(data) {
  if (data.startsWith("ad:") || data.startsWith("n:")) return "owner";
  if (data.startsWith("lg:")) return "owner";
  if (data.startsWith("b:") || data.startsWith("bu:")) return "owner";
  if (data.startsWith("v:")) return "orders";
  if (data.startsWith("o:") || data.startsWith("os:") || data.startsWith("oc:") || data.startsWith("cu:") || data.startsWith("cuo:") || data.startsWith("st:")) return "orders";
  if (data.startsWith("p:") || data.startsWith("pf:") || data.startsWith("pc:") || data.startsWith("pcat:") || data.startsWith("ph:") || data.startsWith("pd:") || data.startsWith("pa:") || data.startsWith("px:") || data.startsWith("cat:")) return "products";
  if (data.startsWith("rv:")) return "reviews";
  if (data.startsWith("c:")) return "coupons";
  if (data.startsWith("w:") || data.startsWith("wg:")) return "wheel";
  if (data.startsWith("auc")) return "settings";
  if (data.startsWith("site:")) return "settings";
  if (data.startsWith("s:")) return "settings";
  if (data.startsWith("pnd:")) return "settings";
  if (data.startsWith("cmp:")) return "orders";
  if (data.startsWith("fin:")) return "owner";
  if (data.startsWith("ai:") || data.startsWith("ask:")) return "settings";
  if (data === "m:home" || data === "m:h") return null;
  if (data.startsWith("lg:x")) return null;
  /* أي زرار جديد مش متعرّف هنا = للمالك بس (منع افتراضي، مش سماح افتراضي) */
  return "owner";
}

/* ---------- سجل ---------- */
/* محاولة مرفوضة: صف واحد لكل مستخدم كل ١٠ دقايق (مش سيل) — pollSecurity بيبلّغ المالك */
async function denyLog(env, fromId, what) {
  try {
    const key = "deny:" + fromId;
    const last = Number(await kvGet(env, key)) || 0;
    if (Date.now() - last < 10 * 60 * 1000) return;
    await kvPut(env, key, String(Date.now()));
  } catch (e) { /* KV مش متاح — نسجل برضه */ }
  try {
    await fsCreate(env, `pkw_logs/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, {
      kind: "security", action: "محاولة وصول مرفوضة", target: String(what || "").slice(0, 80),
      by: "tg:" + fromId, at: Date.now(), via: "bot",
    });
  } catch (e) { console.log("deny_log_fail", e.message); }
}

async function audit(env, fromId, action, target, chg) {
  const line = { by: "bot:" + fromId, action, target: target || "", at: Date.now(), via: "telegram" };
  if (chg && (chg.before !== undefined || chg.after !== undefined)) {
    const pick = (v) => {
      if (v === null || v === undefined) return "";
      if (typeof v === "object") return JSON.stringify(v).slice(0, 300);
      return String(v).slice(0, 300);
    };
    line.chg = { before: pick(chg.before), after: pick(chg.after) };
  }
  try { await fsCreate(env, `pkw_logs/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, line); } catch (e) { console.log("audit_fail", e.message); }
  const owner = await ownerId(env);
  if (owner && !same(fromId, owner)) {
    const a = await adminDoc(env, fromId);
    try { await send(env, owner, `👤 <b>${esc((a && a.name) || fromId)}</b> · ${esc(action)}${target ? " · " + esc(clip(target, 60)) : ""}`); } catch (e) {}
  }
}
const done = async (env, fromId, chatId, text, keyboard) => send(env, chatId, "✅ " + text, keyboard);

/* ---------- تحقق ---------- */
function snum(v, min, max) {
  const raw = String(v == null ? "" : v).trim().replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const m = /^([+-]?)(\d{1,9})$/.exec(raw.replace(/[\s,]/g, ""));
  if (!m) return null;
  const n = (m[1] === "-" ? -1 : 1) * Number(m[2]);
  if (n < min || n > max) return null;
  return n;
}
function num(v, min, max) {
  const raw = String(v == null ? "" : v).trim();
  if (/^-/.test(raw) || /[٠-٩]*-/.test(raw)) return null;
  const s = String(v == null ? "" : v).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[,٬\s]/g, "").replace(/[^\d.]/g, "");
  const n = Number(s);
  if (!s || !Number.isFinite(n)) return null;
  if (n < min || n > max) return null;
  return n;
}
const text1 = (v, max) => { const s = String(v || "").trim(); return s.length >= 1 && s.length <= max ? s : null; };

/* ============================ القائمة ============================ */
function menuKb(p) {
  const has = (k) => p.owner || p.perms.includes(k);
  const rows = [];
  const line = [];
  if (has("orders")) line.push({ text: "🛒 الطلبات", callback_data: "o:l::0" });
  if (has("products")) line.push({ text: "🏷️ المنتجات", callback_data: "p:l:all:0" });
  if (line.length) rows.push(line);
  const line2 = [];
  if (has("products")) line2.push({ text: "🗂️ التصنيفات", callback_data: "cat:l" });
  if (has("orders")) line2.push({ text: "👥 العملاء", callback_data: "cu:l:0" });
  if (line2.length) rows.push(line2);
  const line3 = [];
  if (has("reviews")) line3.push({ text: "⭐ التقييمات", callback_data: "rv:l" });
  if (has("coupons")) line3.push({ text: "🎟️ الكوبونات", callback_data: "c:l" });
  if (line3.length) rows.push(line3);
  const line4 = [];
  if (has("wheel")) line4.push({ text: "🎡 عجلة الحظ", callback_data: "w:h" });
  if (has("settings")) line4.push({ text: "⚙️ الإعدادات", callback_data: "s:h" });
  if (has("settings")) line4.push({ text: "🌐 إدارة الموقع", callback_data: "site:h" });
  if (has("settings")) line4.push({ text: "🔨 المزادات", callback_data: "auc:h" });
  if (line4.length) rows.push(line4);
  const line5 = [];
  if (has("orders")) line5.push({ text: "📊 الأرقام", callback_data: "st:h" });
  if (has("orders")) line5.push({ text: "👀 الزوار", callback_data: "v:h" });
  line5.push({ text: "🤖 المساعد", callback_data: "ai:h" });
  if (line5.length) rows.push(line5);
  const line6 = [];
  if (p.owner) line6.push({ text: "📋 السجل", callback_data: "lg:l" });
  if (p.owner) line6.push({ text: "🚫 الحظر", callback_data: "b:l" });
  if (line6.length) rows.push(line6);
  if (p.owner) rows.push([{ text: "👤 الإدمنز", callback_data: "ad:l" }, { text: "🔔 إشعارات", callback_data: "n:h" }]);
  if (!rows.length) rows.push([{ text: "مفيش صلاحيات لسه", callback_data: "m:home" }]);
  return kb(rows);
}
async function showMenu(env, chatId, messageId, fromId) {
  const p = await permsOf(env, fromId || "");
  const text = "لوحة تحكم <b>Panda Kids Wear</b> 🐼\nاختار القسم:" + (p.owner ? "" : "\n" + esc(p.perms.map((k) => PERMS[k]).join(" · ") || "بدون صلاحيات"));
  if (messageId) { await edit(env, chatId, messageId, text, menuKb(p)); return; }
  await send(env, chatId, text, menuKb(p));
}

/* ---------- رسالة لعميل واحد + نقاط ---------- */
async function pushToUser(env, uid, title, body, url) {
  const subs = (await pushSubs(env)).filter((x) => x.uid === uid);
  if (!subs.length) return 0;
  const payload = { title, body, url: url || "/account.html", tag: "msg-" + Date.now() };
  let ok = 0;
  for (const sub of subs.slice(0, 20)) { try { await sendPush(env, sub, payload); ok++; } catch (e) { console.log("push_user_fail", e.message); } }
  return ok;
}
async function addPoints(env, fromId, u, delta) {
  const now = Number(u.points || 0);
  const next = Math.max(0, now + delta);
  await fsPatch(env, "pkw_users/" + u.id, { points: next, pointsUpdatedAt: Date.now() });
  await audit(env, fromId, delta >= 0 ? "إضافة نقاط" : "خصم نقاط", `${u.name || u.id} · ${now} → ${next}`);
  return next;
}

/* ============================ إدارة الموقع ============================ */
const SITE_PATH = "pkw_public/site";
const THEME_LIST = [
  ["gold", "ذهبي كلاسيك", "🥇"], ["black", "أسود وأبيض", "⚫"], ["green", "أخضر باندا", "🟢"],
  ["blue", "أزرق", "🔵"], ["rose", "وردي", "🌸"], ["brown", "بني دافئ", "🟤"],
];
const SECTIONS = [
  ["bannerStrip", "بنرات الصور"], ["cats", "الأقسام"], ["offerStrip", "العروض"],
  ["new", "وصل حديثًا"], ["best", "الأكثر مبيعًا"], ["styleCta", "نسّقلي لبس طفلي"],
  ["mascotBand", "شريط اسم المتجر"], ["feats", "المميزات"],
];
const PAGES = [
  ["home", "الرئيسية"], ["shop", "المتجر"], ["wardrobe", "دولاب باندا"], ["wheel", "عجلة الحظ"],
  ["cats", "الأقسام"], ["about", "من نحن"], ["contact", "تواصل معنا"],
];
async function siteDoc(env) { try { return (await fsGet(env, SITE_PATH)) || {}; } catch (e) { return {}; } }
async function siteMapPatch(env, key, obj) {
  const cur = await siteDoc(env);
  await fsPatch(env, SITE_PATH, { [key]: { ...(cur[key] || {}), ...obj } });
}
async function siteHome(env, chatId, messageId) {
  const st = await siteDoc(env);
  const b = st.brand || {}, th = st.theme || {}, hero = st.hero || {};
  const cfg = (await fsGet(env, "pkw_public/config")) || {};
  const news = Array.isArray(cfg.news) ? cfg.news : [];
  let bns = [];
  try { bns = await fsQuery(env, "pkw_banners", { limit: 30 }); } catch (e) {}
  const hideNav = (st.nav || {}).hide || [];
  const hideSec = (st.home || {}).hide || [];
  const thName = (THEME_LIST.find((t) => t[0] === th.key) || THEME_LIST[0])[1];
  const text = `🌐 <b>إدارة الموقع</b>\n` +
    `الاسم: ${esc(b.name_ar || cfg.store_ar || "—")}${b.name_en ? " · " + esc(b.name_en) : ""}\n` +
    `الشعار: ${b.logo ? "مخصص ✅" : "الافتراضي"}\n` +
    `الألوان: ${esc(thName)}${th.radius ? " · " + (th.radius === "sharp" ? "زوايا حادة" : "زوايا مدورة") : ""}\n` +
    `شريط الأخبار: ${cfg.newsOn === false ? "⏸️ مقفول" : "✅ شغال"} (${news.length})\n` +
    `بنرات صور: ${bns.length}\n` +
    `عنوان الرئيسية: ${esc(clip(hero.title || "—", 40))}\n` +
    `صفحات مخفية: ${hideNav.length} · أقسام مخفية: ${hideSec.length}`;
  return edit(env, chatId, messageId, text, kb([
    [{ text: "🏷️ الاسم والشعار", callback_data: "site:brand" }, { text: "🎨 الألوان والتصميم", callback_data: "site:theme" }],
    [{ text: `📢 شريط الأخبار (${news.length})`, callback_data: "site:news" }, { text: `🖼️ بنرات الصور (${bns.length})`, callback_data: "site:bn" }],
    [{ text: "🏠 الصفحة الرئيسية", callback_data: "site:home" }, { text: "🗂️ الأقسام والصفحات", callback_data: "site:pages" }],
    [back("s:h", "⚙️ الإعدادات")],
  ]));
}
async function siteBrand(env, chatId, messageId) {
  const st = await siteDoc(env); const b = st.brand || {};
  const cfg = (await fsGet(env, "pkw_public/config")) || {};
  const text = `🏷️ <b>اسم المتجر والشعار</b>\n` +
    `عربي: ${esc(b.name_ar || cfg.store_ar || "—")}\n` +
    `إنجليزي: ${esc(b.name_en || cfg.store_en || "—")}\n` +
    `وصف قصير: ${esc(b.tagline || cfg.desc_ar || "—")}\n` +
    `الشعار: ${b.logo ? "صورة مخصصة ✅" : "الافتراضي (باندا)"}`;
  return edit(env, chatId, messageId, text, kb([
    [{ text: "✏️ الاسم بالعربي", callback_data: "s:e:site_name_ar" }, { text: "✏️ الاسم بالإنجليزي", callback_data: "s:e:site_name_en" }],
    [{ text: "📝 وصف قصير", callback_data: "s:e:site_tagline" }],
    [{ text: "🖼️ ارفع الشعار", callback_data: "site:logo" }, { text: "♻️ الشعار الافتراضي", callback_data: "site:logox" }],
    [back("site:h", "🌐 إدارة الموقع")],
  ]));
}
async function siteTheme(env, chatId, messageId) {
  const st = await siteDoc(env); const th = st.theme || {};
  const rows = THEME_LIST.map(([k, label, ico]) => [{ text: (th.key === k || (!th.key && k === "gold") ? "• " : "") + ico + " " + label, callback_data: "site:th:" + k }]);
  rows.push([{ text: "زوايا: " + (th.radius === "sharp" ? "حادة" : th.radius === "soft" ? "مدورة" : "عادية") + " ↔️", callback_data: "site:rad" }]);
  rows.push([{ text: "♻️ رجّع الألوان الافتراضية", callback_data: "site:thx" }]);
  rows.push([back("site:h", "🌐 إدارة الموقع")]);
  return edit(env, chatId, messageId, "🎨 <b>الألوان والتصميم</b>\nاختار شكل المتجر. التغيير بيظهر على الموقع كله فورًا (الأزرار، العناوين، الخلفية).", kb(rows));
}
async function siteNews(env, chatId, messageId) {
  const cfg = (await fsGet(env, "pkw_public/config")) || {};
  const news = Array.isArray(cfg.news) ? cfg.news : [];
  const rows = news.slice(0, 10).map((n, i) => [{ text: (n.on === false ? "⏸️ " : "✅ ") + clip(n.text || "", 45), callback_data: "site:nw:" + i }]);
  rows.push([{ text: "➕ خبر جديد", callback_data: "site:nwnew" }]);
  rows.push([{ text: cfg.newsOn === false ? "▶️ شغّل الشريط" : "⏸️ وقّف الشريط", callback_data: "site:nwon" }]);
  rows.push([back("site:h", "🌐 إدارة الموقع")]);
  return edit(env, chatId, messageId,
    `📢 <b>شريط الأخبار (البنرات النصية)</b>\n${news.length ? "دوس على خبر تعدله أو توقفّه." : "مفيش أخبار. ضيف أول خبر يظهر أعلى الموقع."}` +
    (cfg.newsOn === false ? "\n⚠️ الشريط مقفول — مش هيظهر أي خبر." : ""), kb(rows));
}
async function siteNewsItem(env, chatId, messageId, i) {
  const cfg = (await fsGet(env, "pkw_public/config")) || {};
  const news = Array.isArray(cfg.news) ? cfg.news : [];
  const n = news[i];
  if (!n) return siteNews(env, chatId, messageId);
  const text = `📢 <b>خبر</b>\n${esc(n.text || "")}\n` +
    `لينك: ${n.link ? esc(n.link) : "—"}\n` +
    `من: ${n.from || "—"} · لحد: ${n.to || "—"}\nالحالة: ${n.on === false ? "⏸️ مقفول" : "✅ شغال"}`;
  return edit(env, chatId, messageId, text, kb([
    [{ text: "✏️ عدّل النص", callback_data: "site:nwe:" + i }, { text: n.on === false ? "▶️ شغّله" : "⏸️ وقّفه", callback_data: "site:nwt:" + i }],
    [{ text: "🗑️ امسحه", callback_data: "site:nwd:" + i }],
    [back("site:news", "📢 الأخبار")],
  ]));
}
async function siteBanners(env, chatId, messageId) {
  let list = [];
  try { list = await fsQuery(env, "pkw_banners", { limit: 30 }); } catch (e) {}
  list.sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
  const rows = list.slice(0, 10).map((b) => [{ text: (b.active === false ? "⏸️ " : "✅ ") + clip(b.title || b.link || "بانر", 45), callback_data: "site:bd:" + b.id }]);
  rows.push([{ text: "➕ بانر جديد", callback_data: "site:bnnew" }]);
  rows.push([back("site:h", "🌐 إدارة الموقع")]);
  return edit(env, chatId, messageId,
    `🖼️ <b>بنرات الصور</b>\n${list.length ? "بتظهر في شريط تحت الهيرو في الرئيسية بالترتيب." : "مفيش بنرات. ارفع صورة بانر وأنا أحطها في الرئيسية."}`, kb(rows));
}
async function siteBannerItem(env, chatId, messageId, id) {
  const b = await fsGet(env, "pkw_banners/" + id);
  if (!b) return siteBanners(env, chatId, messageId);
  const text = `🖼️ <b>${esc(b.title || "بانر")}</b>\nلينك: ${b.link ? esc(b.link) : "—"}\nالحالة: ${b.active === false ? "⏸️ مقفول" : "✅ شغال"}`;
  return edit(env, chatId, messageId, text, kb([
    [{ text: b.active === false ? "▶️ شغّله" : "⏸️ وقّفه", callback_data: "site:bdt:" + id }],
    [{ text: "🗑️ امسحه", callback_data: "site:bdd:" + id }],
    [back("site:bn", "🖼️ البنرات")],
  ]));
}
async function siteHomeScreen(env, chatId, messageId) {
  const st = await siteDoc(env); const h = st.hero || {};
  const text = `🏠 <b>الصفحة الرئيسية</b>\n` +
    `العنوان: ${esc(h.title || "—")}\n` +
    `السطر تحته: ${esc(h.sub || "—")}\n` +
    `الزرار: ${esc(h.btn || "تسوق الآن")}${h.link ? " → " + esc(h.link) : ""}\n` +
    `صورة الواجهة: ${h.image ? "مخصصة ✅" : "الأصلية"}`;
  return edit(env, chatId, messageId, text, kb([
    [{ text: "✏️ العنوان", callback_data: "s:e:site_hero_title" }, { text: "✏️ السطر تحته", callback_data: "s:e:site_hero_sub" }],
    [{ text: "🔘 نص الزرار", callback_data: "s:e:site_hero_btn" }, { text: "🔗 لينك الزرار", callback_data: "s:e:site_hero_link" }],
    [{ text: "🖼️ صورة الواجهة", callback_data: "site:heroimg" }, { text: "♻️ الصورة الأصلية", callback_data: "site:heroimgx" }],
    [back("site:h", "🌐 إدارة الموقع")],
  ]));
}
async function siteSections(env, chatId, messageId) {
  const st = await siteDoc(env);
  const hide = (st.home || {}).hide || [];
  const rows = SECTIONS.map(([k, label]) => [{ text: (hide.indexOf(k) >= 0 ? "🚫 " : "✅ ") + label, callback_data: "site:sec:" + k }]);
  rows.push([back("site:pages", "🗂️ الأقسام والصفحات")]);
  return edit(env, chatId, messageId, "👁️ <b>أقسام الصفحة الرئيسية</b>\nدوس على القسم تخفيه أو تظهره.", kb(rows));
}
async function sitePages(env, chatId, messageId) {
  const st = await siteDoc(env);
  const hide = (st.nav || {}).hide || [];
  const rows = PAGES.map(([k, label]) => [{ text: (hide.indexOf(k) >= 0 ? "🚫 " : "✅ ") + label, callback_data: "site:pg:" + k }]);
  rows.push([{ text: "👁️ أقسام الرئيسية", callback_data: "site:sections" }]);
  rows.push([back("site:h", "🌐 إدارة الموقع")]);
  return edit(env, chatId, messageId, "🗂️ <b>الأقسام والصفحات</b>\nدوس على أي صفحة تخفيها أو تظهرها في قائمة الموقع.", kb(rows));
}
async function siteImgAsk(env, chatId, target) {
  await flowSet(env, chatId, { kind: "site_img", step: "photo", target });
  const what = target === "logo" ? "شعار المتجر (يفضل مربع أو دائري)" : target === "hero" ? "صورة واجهة الصفحة الرئيسية" : "صورة البانر (عرضية)";
  return ask(env, chatId, `ابعت ${what} كصورة دلوقتي.`, "صورة");
}

/* ============================ مزادات PANDA ============================ */
const AUC_PATH = "pkw_auctions";
const AUC_STATES = { scheduled: "لم يبدأ ⏳", live: "مباشر 🔥", ended: "منتهي ⏹️", paused: "متوقف ⏸️", cancelled: "ملغي ✖️" };
function aucState(a, now) {
  const t = Number(now || Date.now());
  if (!a) return "ended";
  if (a.cancelled === true) return "cancelled";
  if (a.active === false) return "paused";
  if (t < Number(a.startAt || 0)) return "scheduled";
  if (t >= Number(a.endAt || 0)) return "ended";
  return "live";
}
function aucPrice(a) { return Number(a.topBid) || Number(a.priceStart) || 0; }
function aucNext(a) { return aucPrice(a) + (Number(a.minIncrement) || 0); }
function aucWhen(ms) { return ms ? clock(ms) : "—"; }
function cairoToMs(raw) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?$/.exec(String(raw || "").trim());
  if (!m) return null;
  const y = +m[1], mo = +m[2] - 1, d = +m[3], h = +(m[4] || 21), mi = +(m[5] || 0);
  const base = Date.UTC(y, mo, d, h, mi, 0);
  let t = base - cairoOffset(base);
  const off2 = cairoOffset(t);
  if (base - off2 !== t) t = base - off2;
  return Number.isFinite(t) ? t : null;
}
function aucPriceLabel(a) {
  const st = aucState(a);
  if (st === "live") return `أعلى مزايدة: ${a.topBid ? money(a.topBid) : "لسه مفيش"}`;
  if (st === "scheduled") return `سعر البداية: ${money(a.priceStart)}`;
  return a.winnerUid ? `اتبيع بـ ${money(a.topBid)}` : "انتهى بدون مزايدة";
}
async function auctionsScreen(env, chatId, messageId) {
  const all = await fsQuery(env, AUC_PATH, { limit: 100 });
  const now = Date.now();
  const by = { live: [], scheduled: [], ended: [], paused: [], cancelled: [] };
  for (const a of all) by[aucState(a, now)].push(a);
  for (const k of Object.keys(by)) by[k].sort((x, y) => Number(y.endAt || 0) - Number(x.endAt || 0));
  const rows = [];
  for (const a of by.live.slice(0, 6)) rows.push([{ text: `🔥 ${clip(a.title_ar || a.id, 32)} · ${money(aucPrice(a))} · ${Number(a.bidders) || 0} مشارك`, callback_data: "auc:" + a.id }]);
  for (const a of by.scheduled.slice(0, 4)) rows.push([{ text: `⏳ ${clip(a.title_ar || a.id, 32)} · يبدأ ${aucWhen(a.startAt)}`, callback_data: "auc:" + a.id }]);
  for (const a of by.ended.slice(0, 4)) rows.push([{ text: `⏹️ ${clip(a.title_ar || a.id, 32)} · ${a.winnerUid ? "فايز: " + clip(a.winnerName || a.winnerUid, 16) : "بدون فايز"}`, callback_data: "auc:" + a.id }]);
  rows.push([{ text: "➕ مزاد جديد", callback_data: "auc:new" }]);
  rows.push([{ text: "📊 إحصائيات", callback_data: "auc:stats" }]);
  rows.push([back("m:home", "🏠 القائمة")]);
  const text = `🔨 <b>إدارة المزادات</b>\n` +
    `مباشر: ${by.live.length} · لم يبدأ: ${by.scheduled.length} · منتهي: ${by.ended.length}` +
    (by.paused.length ? ` · متوقف: ${by.paused.length}` : "") +
    `\nإجمالي المزادات: ${all.length}`;
  return edit(env, chatId, messageId, text, kb(rows));
}
async function auctionDetail(env, chatId, messageId, id) {
  const a = await fsGet(env, AUC_PATH + "/" + id);
  if (!a) return edit(env, chatId, messageId, "المزاد مش موجود.", kb([[back("auc:h", "🔨 المزادات")]]));
  const st = aucState(a);
  const winDoc = a.winnerUid ? await fsGet(env, "pkw_auction_winners/" + id).catch(() => null) : null;
  const bids = await fsQuery(env, "pkw_bids", { limit: 100 });
  const mine = bids.filter((b) => b.auctionId === id && b.status !== "void");
  const text = `🔨 <b>${esc(a.title_ar || id)}</b>\n` +
    `الحالة: <b>${AUC_STATES[st]}</b>\n` +
    `المنتج: ${a.productId ? "<code>" + esc(a.productId) + "</code>" : "مخصص"}\n` +
    `يبدأ: ${aucWhen(a.startAt)}\nينتهي: ${aucWhen(a.endAt)}\n` +
    `سعر البداية: ${money(a.priceStart)} · أقل زيادة: ${money(a.minIncrement)}\n` +
    `أعلى مزايدة: <b>${a.topBid ? money(a.topBid) : "—"}</b>${a.topName ? " · " + esc(a.topName) : ""}\n` +
    `المشاركون: ${Number(a.bidders) || 0} · المزايدات: ${mine.length}\n` +
    `شراء فوري: ${Number(a.buyNow) ? money(a.buyNow) : "—"} · الحد الأعلى: ${Number(a.maxBid) ? money(a.maxBid) : "—"}\n` +
    `تمديد تلقائي: ${Number(a.extendSec) || 0}ث لو مزايدة في آخر ${Number(a.extendWindowSec) || 0}ث\n` +
    `مهلة دفع الفايز: ${Number(a.payWindowMin) || 0} دقيقة` +
    (a.winnerUid ? `\n🏆 الفايز: ${esc(a.winnerName || a.winnerUid)} — ${money(a.finalAmount || a.topBid)}${a.orderId ? " · الطلب <code>" + esc(a.orderId) + "</code>" : ""}` : "") +
    (winDoc ? `\n💳 حالة الدفع: ${winDoc.status === "paid" ? "اتحصل ✅" : winDoc.status === "confirmed" ? "متأكد — دفع عند الاستلام لسه متحصلش" : winDoc.status === "forfeit" ? "مادفعش في المهلة ⏳" : "مستني تأكيد العميل — لحد " + clock(winDoc.dueAt)}` : "") +
    (Number(a.closedAt) && !a.winnerUid ? "\n⏹️ اتقفل بدون فايز" : "") +
    (a.forfeited ? "\n⏳ الفايز القديم مادفعش في المهلة" : "");
  const rows = [
    [{ text: a.active === false ? "▶️ تشغيل" : "⏸️ إيقاف", callback_data: "auc:t:" + id }, { text: "✏️ العنوان", callback_data: "aucf:title:" + id }],
    [{ text: "💵 سعر البداية", callback_data: "aucf:priceStart:" + id }, { text: "➕ أقل زيادة", callback_data: "aucf:minIncrement:" + id }],
    [{ text: "⏰ البداية", callback_data: "aucf:startAt:" + id }, { text: "🏁 النهاية", callback_data: "aucf:endAt:" + id }],
    [{ text: "🔁 التمديد", callback_data: "aucf:extendSec:" + id }, { text: "⏳ مهلة الدفع", callback_data: "aucf:payWindowMin:" + id }],
    [{ text: "🛒 شراء فوري", callback_data: "aucf:buyNow:" + id }, { text: "🚧 حد أعلى", callback_data: "aucf:maxBid:" + id }],
    [{ text: "👥 المشاركون", callback_data: "aucp:l:" + id }, { text: "🧾 آخر المزايدات", callback_data: "aucb:" + id }],
    ...(winDoc && winDoc.status === "confirmed" ? [[{ text: "💰 استلمت الفلوس", callback_data: "aucpay:" + id }]] : []),
    [{ text: "🗑️ حذف المزاد", callback_data: "auc:d:" + id }],
    [back("auc:h", "🔨 المزادات")],
  ];
  return edit(env, chatId, messageId, text, kb(rows));
}
async function auctionPickProduct(env, chatId, page) {
  const all = await allProducts(env);
  const list = all.filter((p) => p.hidden !== true).slice(0, 30);
  const pages = Math.max(1, Math.ceil(list.length / 8));
  const p = Math.min(Math.max(0, Number(page) || 0), pages - 1);
  const rows = list.slice(p * 8, p * 8 + 8).map((x) => [{ text: clip(`${x.name_ar || x.id} · ${money(x.price)} · مخزون ${Number(x.stock) || 0}`, 50), callback_data: "auc:np:" + x.id }]);
  rows.push([{ text: "✍️ مزاد بمنتج مخصص (صورة ووصف)", callback_data: "auc:npc" }]);
  if (pages > 1) rows.push([{ text: "⬅️", callback_data: "auc:pp:" + Math.max(0, p - 1) }, { text: `${p + 1}/${pages}`, callback_data: "auc:pp:" + p }, { text: "➡️", callback_data: "auc:pp:" + Math.min(pages - 1, p + 1) }]);
  return send(env, chatId, "اختار <b>المنتج</b> اللي هيتحط في المزاد:", kb(rows));
}
async function auctionStats(env, chatId, messageId) {
  const all = await fsQuery(env, AUC_PATH, { limit: 200 });
  const now = Date.now();
  const st = { live: 0, scheduled: 0, ended: 0 };
  for (const a of all) { const k = aucState(a, now); if (st[k] != null) st[k]++; }
  const bids = await fsQuery(env, "pkw_bids", { limit: 2000 });
  const ok = bids.filter((b) => b.status !== "void");
  const people = new Set(ok.map((b) => b.uid));
  const total = ok.reduce((n, b) => n + Number(b.amount || 0), 0);
  const sold = all.filter((a) => a.winnerUid && a.soldAt).length;
  const text = `📊 <b>إحصائيات المزادات</b>\n` +
    `إجمالي المزادات: ${all.length}\n` +
    `مباشر: ${st.live} · لم يبدأ: ${st.scheduled} · منتهي: ${st.ended}\n` +
    `إجمالي المزايدات: ${ok.length}\n` +
    `مشاركين مختلفين: ${people.size}\n` +
    `إجمالي قيمة المزايدات: ${money(total)}\n` +
    `منتجات اتباعت بالمزاد: ${sold}`;
  return edit(env, chatId, messageId, text, kb([[{ text: "🏆 الفائزون", callback_data: "auc:win" }], [back("auc:h", "🔨 المزادات")]]));
}
async function auctionWinners(env, chatId, messageId) {
  const all = await fsQuery(env, AUC_PATH, { limit: 200 });
  const won = all.filter((a) => a.winnerUid).sort((x, y) => Number(y.endAt || 0) - Number(x.endAt || 0)).slice(0, 15);
  const rows = won.map((a) => [{ text: clip(`🏆 ${a.winnerName || a.winnerUid} · ${a.title_ar} · ${money(a.topBid)}`, 55), callback_data: "auc:" + a.id }]);
  rows.push([back("auc:h", "🔨 المزادات")]);
  return edit(env, chatId, messageId, won.length ? `🏆 <b>الفائزون</b> (${won.length})` : "مفيش فائزين لسه.", kb(rows));
}

/* ============================ قفل المزاد وتحديد الفايز ============================ */
function auctionOrderCode() {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const r = crypto.getRandomValues(new Uint8Array(8));
  let s = "";
  for (let i = 0; i < 8; i++) s += A[r[i] % A.length];
  return "PKW-" + s;
}
async function auctionBids(env, auctionId) {
  const all = await fsQuery(env, "pkw_bids", { limit: 1000 });
  return all.filter((b) => b.auctionId === auctionId && b.status !== "void").sort((x, y) => Number(y.amount) - Number(x.amount));
}
async function closeAuction(env, owner, a) {
  const id = a.id;
  const now = Date.now();
  const bids = await auctionBids(env, id);
  if (!bids.length) {
    await fsPatch(env, AUC_PATH + "/" + id, { closedAt: now, winnerUid: "", winnerName: "", soldAt: 0 });
    await audit(env, owner, "قفل مزاد بدون فايز", a.title_ar || id);
    await send(env, owner, `⏹️ <b>${esc(a.title_ar || id)}</b> انتهى بدون أي مزايدة صحيحة — مفيش فايز.`, kb([[{ text: "🔨 المزاد", callback_data: "auc:" + id }]]));
    return;
  }
  const top = bids[0];
  const winnerUid = String(top.uid || "");
  const amount = Number(top.amount) || 0;
  const winnerName = String(top.name || "");
  const user = await fsGet(env, "pkw_users/" + winnerUid).catch(() => null);
  const code = auctionOrderCode();
  const payWin = Number(a.payWindowMin || 120) * 60000;
  const dueAt = now + payWin;
  const item = {
    id: String(a.productId || "auction-" + id),
    name: String(a.title_ar || "منتج مزاد"),
    size: "", color: "", qty: 1, price: amount,
  };
  const order = {
    code, userId: winnerUid, customer: { name: (user && user.name) || winnerName || "عميل", phone: (user && user.phone) || "", address: "", gov: "", notes: "طلب مزاد " + id },
    items: [item], itemIds: [item.id], subtotal: amount, shipping: 0, discount: 0, total: amount,
    coupon: "", payment: "cod", status: "new", createdAt: now, lang: "ar", server: true,
    source: "auction", auctionId: id,
  };
  await fsCreate(env, "pkw_orders/" + code, order);
  await fsCreate(env, "pkw_auction_winners/" + id, {
    auctionId: id, uid: winnerUid, name: winnerName, amount, orderId: code,
    dueAt, status: "pending", at: now,
  });
  await fsPatch(env, AUC_PATH + "/" + id, { closedAt: now, winnerUid, winnerName, soldAt: now, orderId: code, finalAmount: amount });
  /* المخزون: المنتج بيتخصم مرة واحدة عند القفل */
  if (a.productId) {
    const pr = await fsGet(env, "pkw_products/" + a.productId).catch(() => null);
    if (pr) {
      const left = Math.max(0, Number(pr.stock || 0) - 1);
      await fsPatch(env, "pkw_products/" + a.productId, { stock: left, stockUpdatedAt: now });
    }
  }
  /* إشعارات: الفايز + باقي المشاركين */
  try {
    const subs = await pushSubs(env);
    const winSubs = subs.filter((x) => x.uid === winnerUid);
    for (const sub of winSubs.slice(0, 20)) {
      try { await sendPush(env, sub, { title: "🏆 كسبت المزاد!", body: `${a.title_ar || id} — ${amount} جنيه. كمّل الدفع خلال ${Number(a.payWindowMin) || 120} دقيقة`, url: "/my-auctions.html", tag: "auc-win-" + id }); } catch (e) {}
    }
    const others = [...new Set((a.bidderUids || []).filter((u) => String(u) !== winnerUid))];
    for (const uid of others.slice(0, 50)) {
      const s2 = subs.filter((x) => x.uid === uid);
      for (const sub of s2.slice(0, 5)) {
        try { await sendPush(env, sub, { title: "انتهى المزاد", body: `${a.title_ar || id} — كسبها حد تاني بـ ${amount} جنيه`, url: "/auctions.html", tag: "auc-lose-" + id }); } catch (e) {}
      }
    }
  } catch (e) { console.log("auc_push_fail", e.message); }
  await audit(env, owner, "قفل مزاد", `${a.title_ar || id} · الفايز ${winnerName} · ${amount}`);
  await send(env, owner, `🏆 <b>${esc(a.title_ar || id)}</b> انتهى\nالفايز: ${esc(winnerName)} · ${money(amount)}\nالطلب: <code>${code}</code> · مهلة الدفع ${Number(a.payWindowMin) || 120} دقيقة`,
    kb([[{ text: "📄 الطلب", callback_data: "o:" + code }], [{ text: "🔨 المزاد", callback_data: "auc:" + id }]]));
}
/* مزاد بدأ: إشعار اللي سجلوا قبل ما يبدأ */
async function notifyAuctionStart(env, a) {
  let uids = [];
  try {
    const regs = await fsQuery(env, "pkw_auction_regs", { limit: 300, where: { fieldFilter: { field: { fieldPath: "auctionId" }, op: "EQUAL", value: { stringValue: String(a.id) } } } });
    uids = [...new Set(regs.map((r) => String(r.uid || "")).filter(Boolean))];
  } catch (e) { console.log("auc_regs_fail", a.id, e.message); }
  let sent = 0;
  try {
    const subs = await pushSubs(env);
    for (const uid of uids.slice(0, 200)) {
      for (const sub of subs.filter((x) => x.uid === uid).slice(0, 5)) {
        try {
          await sendPush(env, sub, { title: "المزاد بدأ", body: (a.title_ar || a.id) + " — ابدأ زايد دلوقتي", url: "/auction.html?id=" + a.id, tag: "auc-start-" + a.id });
          sent++;
        } catch (e) {}
      }
    }
  } catch (e) { console.log("auc_start_push_fail", a.id, e.message); }
  await fsPatch(env, AUC_PATH + "/" + a.id, { notifiedStart: Date.now() }).catch(() => {});
  console.log("auction_started", a.id, uids.length, sent);
}

async function pollAuctions(env, owner) {
  const now = Date.now();
  const list = await fsQuery(env, AUC_PATH, { limit: 100 });
  /* مزاد بدأ دلوقتي: بلّغ المسجلين قبل ما نكمل */
  for (const a of list) {
    if (a.deleted === true || a.cancelled === true || a.active === false) continue;
    if (Number(a.notifiedStart || 0)) continue;
    if (!Number(a.startAt || 0) || Number(a.startAt) > now) continue;
    if (Number(a.endAt || 0) <= now) continue;
    try { await notifyAuctionStart(env, a); } catch (e) { console.log("auc_start_fail", a.id, e.message); }
  }
  for (const a of list) {
    if (a.deleted === true || a.cancelled === true) continue;
    if (Number(a.closedAt || 0)) continue;
    if (Number(a.endAt || 0) > now) continue;
    if (a.active === false) continue;                 /* الموقوف مش بيتقفل لوحده */
    try { await closeAuction(env, owner, a); } catch (e) { console.log("close_auction_fail", a.id, e.message); }
  }
  /* مهلة الدفع: اللي ما دفعش خلال المهلة → إلغاء الطلب وارجاع المخزون */
  const winners = await fsQuery(env, "pkw_auction_winners", { limit: 100 });
  for (const w of winners) {
    if (w.status !== "pending") continue;
    if (Number(w.dueAt || 0) > now) continue;
    const order = await fsGet(env, "pkw_orders/" + w.orderId).catch(() => null);
    if (order && order.status === "cancelled") {
      await fsPatch(env, "pkw_auction_winners/" + w.auctionId, { status: "forfeit", forfeitedAt: now });
      continue;
    }
    /* الفلوس بتتحصل عند التسليم بس — الشحن/التأكيد = confirmed مش paid */
    if (order && order.status === "delivered") {
      await fsPatch(env, "pkw_auction_winners/" + w.auctionId, { status: "paid", paidAt: now });
      continue;
    }
    if (order && (order.status === "shipped" || order.status === "confirmed")) {
      await fsPatch(env, "pkw_auction_winners/" + w.auctionId, { status: "confirmed", confirmedAt: now });
      continue;
    }
    if (order) await fsPatch(env, "pkw_orders/" + w.orderId, { status: "cancelled", cancelReason: "عدم الدفع في مهلة المزاد", cancelledAt: now });
    await fsPatch(env, "pkw_auction_winners/" + w.auctionId, { status: "forfeit", forfeitedAt: now });
    const auc = await fsGet(env, AUC_PATH + "/" + w.auctionId).catch(() => null);
    if (auc && auc.productId) {
      const pr = await fsGet(env, "pkw_products/" + auc.productId).catch(() => null);
      if (pr) await fsPatch(env, "pkw_products/" + auc.productId, { stock: Math.max(0, Number(pr.stock || 0) + 1), stockUpdatedAt: now });
    }
    if (auc) await fsPatch(env, AUC_PATH + "/" + w.auctionId, { winnerUid: "", winnerName: "", forfeited: true, soldAt: 0 });
    await audit(env, owner, "عدم سداد مزاد", `${w.auctionId} · ${w.name || w.uid}`);
    await send(env, owner, `⏳ <b>مهلة الدفع خلصت</b>\n${esc((auc && auc.title_ar) || w.auctionId)} — ${esc(w.name || w.uid)} مادفعش.\nالطلب <code>${esc(w.orderId)}</code> اتلغى والمنتج رجع للمخزون.`,
      kb([[{ text: "🔨 المزاد", callback_data: "auc:" + w.auctionId }]]));
  }
}

/* ---------- شخصية الباندا ---------- */
async function pandaScreen(env, chatId, messageId) {
  const cfg = (await fsGet(env, "pkw_public/config")) || {};
  const p = cfg.panda || {};
  const seas = Array.isArray(p.seasonal) ? p.seasonal : [];
  const text = `🐼 <b>شخصية الباندا</b>\n` +
    `الحالة: ${p.on === true ? "ظاهرة ✅" : "مقفولة ⏸️"}\n` +
    `المكان: ${p.position === "left" ? "شمال" : "يمين"} · الحجم: ${p.size === "small" ? "صغير" : p.size === "large" ? "كبير" : "عادي"}\n` +
    `حركة: ${p.animate === false ? "مقفولة" : "شغالة"} · صوت: ${p.sound === true ? "شغال" : "مقفول"}\n` +
    `الكلام: ${esc(clip(p.greeting || "أهلاً بيك في باندا 🐼", 60))}\n` +
    `رسائل موسمية: ${seas.length}`;
  const rows = [
    [{ text: p.on === true ? "⏸️ وقّفها" : "▶️ شغّلها", callback_data: "pnd:on" }, { text: "↔️ المكان", callback_data: "pnd:pos" }],
    [{ text: "🔠 الحجم", callback_data: "pnd:size" }, { text: p.animate === false ? "🎞️ شغّل الحركة" : "⏹️ وقّف الحركة", callback_data: "pnd:anim" }],
    [{ text: p.sound === true ? "🔇 وقّف الصوت" : "🔊 شغّل الصوت", callback_data: "pnd:snd" }, { text: "💬 الكلام", callback_data: "pnd:g" }],
    [{ text: `🎉 رسائل المناسبات (${seas.length})`, callback_data: "pnd:seas" }],
    [back("s:h", "⚙️ الإعدادات")],
  ];
  return edit(env, chatId, messageId, text, kb(rows));
}
async function pandaSeasonal(env, chatId, messageId) {
  const cfg = (await fsGet(env, "pkw_public/config")) || {};
  const seas = Array.isArray((cfg.panda || {}).seasonal) ? cfg.panda.seasonal : [];
  const rows = seas.slice(0, 10).map((it, i) => [{ text: clip(`${it.from || "?"} → ${it.to || "?"} · ${it.text}`, 55), callback_data: "pnd:sdel:" + i }]);
  rows.push([{ text: "➕ رسالة موسمية", callback_data: "pnd:snew" }]);
  rows.push([back("pnd:h", "🐼 الباندا")]);
  return edit(env, chatId, messageId, seas.length ? `🎉 <b>رسائل المناسبات</b>\nدوس على رسالة تمسحها.` : "🎉 مفيش رسائل موسمية — ضيف واحدة (مثلاً رمضان أو العيد).", kb(rows));
}

/* ---------- المساعد الذكي (من بيانات المتجر نفسها، من غير أي API خارجي) ---------- */
const PROBLEM_TAGS = [
  { k: "تأخير", re: /متأخر|تأخير|لسه مجاش|مش وصل|بطء|شحن/, fix: "اتأكد من حالة الشحنة وبلّغ العميل بميعاد جديد، ولو التأخير من شركة الشحن اعمله متابعة." },
  { k: "منتج تالف", re: /تالف|مقطوع|مخروق|عيب|مقاس غلط|مش زي/, fix: "اطلب صورة للمنتج واعمل استبدال أو استرجاع بعد ما تشوف الصورة." },
  { k: "مبلغ/دفع", re: /فلوس|مبلغ|دفع|دفعت|مرتجع|استرجاع|خصم/, fix: "راجع إجمالي الطلب والخصم، وأي استرجاع محتاج تأكيدك انت قبل التنفيذ." },
  { k: "طلب ناقص", re: /ناقص|نسيت|مش كامل|قطعة/, fix: "قارن الأصناف بالطلب الأصلي وابعت الناقص أو اعمله خصم." },
  { k: "كوبون", re: /كوبون|كود|خصم مش شغال/, fix: "اتأكد إن الكود شغال ومش مستنفد ومش منتهي." },
];
function tagOf(text) { const t = String(text || ""); for (const p of PROBLEM_TAGS) if (p.re.test(t)) return p; return null; }
async function assistantScreen(env, chatId, messageId) {
  return edit(env, chatId, messageId,
    "🤖 <b>المساعد</b>\nبيساعدك من بيانات المتجر نفسها: يبحث عن طلب، يحلل الشكاوى، يقترح رد، ويلخّص.\n" +
    "اكتب سؤالك في رسالة، أو استخدم الأزرار.\n<i>مش بينفذ استرجاع ولا حذف حساب — ده محتاج تأكيدك انت.</i>",
    kb([
      [{ text: "📦 ابحث عن طلب", callback_data: "ai:order" }, { text: "🧠 أكثر المشاكل", callback_data: "ai:top" }],
      [{ text: "📨 شكاوى مفتوحة", callback_data: "ai:cmp" }, { text: "📝 ملخص النهاردة", callback_data: "ai:sum" }],
      [{ text: "💬 ردود جاهزة", callback_data: "ai:rep" }],
      [back("m:home", "🏠 القائمة")],
    ]));
}
async function aiAnswer(env, chatId, text) {
  const q = String(text || "").trim();
  if (!q) return;
  /* بحث عن طلب بالكود أو رقم الموبايل */
  if (/PKW-|طلب|أوردر|اوردر/i.test(q)) {
    const m = /PKW-[A-Z0-9]{2,}/i.exec(q);
    const phone = (q.match(/01\d{9}/) || [])[0];
    const orders = await fsQuery(env, "pkw_orders", { limit: 300, orderBy: "createdAt", dir: "DESCENDING" });
    let hit = null;
    if (m) hit = orders.find((o) => String(o.id).toUpperCase() === m[0].toUpperCase());
    else if (phone) hit = orders.find((o) => String((o.customer || {}).phone || "") === phone);
    if (hit) {
      const c = hit.customer || {};
      return send(env, chatId, `📦 <b>${esc(hit.id)}</b> · ${STATUS[hit.status] || hit.status}\n${esc(c.name || "")} · ${esc(c.phone || "")}\nالإجمالي: ${money(hit.total)}\nالدفع: ${hit.payment === "wallet" ? "محفظة" : "عند الاستلام"}`,
        kb([[{ text: "📄 تفاصيل الطلب", callback_data: "o:" + hit.id }], [back("ai:h", "🤖 المساعد")]]));
    }
    if (m || phone) return send(env, chatId, "مفيش طلب بالكود أو الرقم ده.", kb([[back("ai:h", "🤖 المساعد")]]));
  }
  /* أكثر المشاكل تكرارًا */
  if (/أكتر|اكتر|مشاكل|متكرر|تكرار/.test(q)) return aiTopProblems(env, chatId);
  /* سؤال عن مبيعات/مخزون */
  if (/مبيعات|دخل|فلوس|إيراد|ايراد/.test(q)) {
    const orders = await fsQuery(env, "pkw_orders", { limit: 300, orderBy: "createdAt", dir: "DESCENDING" });
    const d0 = dayStart(Date.now());
    const today = orders.filter((o) => Number(o.createdAt) >= d0 && o.status !== "cancelled");
    return send(env, chatId, `مبيعات النهاردة: <b>${money(today.reduce((n, o) => n + Number(o.total || 0), 0))}</b> من ${today.length} طلب.`, kb([[{ text: "💰 المالية", callback_data: "fin:h" }], [back("ai:h", "🤖 المساعد")]]));
  }
  /* ملخص */
  if (/ملخص|تلخيص|النهاردة|اليوم/.test(q)) return aiSummary(env, chatId);
  /* رد مقترح لشكوى */
  const tag = tagOf(q);
  if (tag) return send(env, chatId, `🧠 <b>${esc(tag.k)}</b>\nمقترح: ${esc(tag.fix)}`, kb([[back("ai:h", "🤖 المساعد")]]));
  return send(env, chatId, "مش فاهم السؤال ده. جرب: «طلب PKW-XXXX»، «أكثر المشاكل»، «ملخص النهاردة»، «مبيعات النهاردة»، أو «شكوى تأخير».", kb([[back("ai:h", "🤖 المساعد")]]));
}
async function aiTopProblems(env, chatId) {
  const cmps = await fsQuery(env, "pkw_complaints", { limit: 200 });
  const counts = {};
  for (const c of cmps) { const t = tagOf(c.text); const k = t ? t.k : "أخرى"; counts[k] = (counts[k] || 0) + 1; }
  const list = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const lines = list.map(([k, n]) => `• ${esc(k)}: ${n}`).join("\n");
  return send(env, chatId, cmps.length ? `🧠 <b>أكثر المشاكل تكرارًا</b> (${cmps.length} شكوى)\n${lines}` : "🧠 <b>أكثر المشاكل تكرارًا</b>\nمفيش شكاوى متسجلة لسه.", kb([[{ text: "📨 الشكاوى", callback_data: "cmp:l:0" }], [back("ai:h", "🤖 المساعد")]]));
}
async function aiSummary(env, chatId) {
  const orders = await fsQuery(env, "pkw_orders", { limit: 300, orderBy: "createdAt", dir: "DESCENDING" });
  const cmps = await fsQuery(env, "pkw_complaints", { limit: 200 });
  const d0 = dayStart(Date.now());
  const today = orders.filter((o) => Number(o.createdAt) >= d0);
  const live = today.filter((o) => o.status !== "cancelled");
  const openC = cmps.filter((c) => (c.status || "new") !== "done");
  const top = {};
  live.forEach((o) => (o.items || []).forEach((i) => { const k = String(i.name || i.id || ""); if (k) top[k] = (top[k] || 0) + Number(i.qty || 1); }));
  const best = Object.entries(top).sort((a, b) => b[1] - a[1])[0];
  return send(env, chatId, `📝 <b>ملخص النهاردة</b>\n` +
    `طلبات: ${today.length} (مقبول ${live.length} · ملغي ${today.length - live.length})\n` +
    `مبيعات: ${money(live.reduce((n, o) => n + Number(o.total || 0), 0))}\n` +
    `أكتر حاجة اتباعت: ${best ? esc(best[0]) + " — " + best[1] : "—"}\n` +
    `شكاوى مفتوحة: ${openC.length}`,
    kb([[{ text: "📊 إحصائيات", callback_data: "st:h" }, { text: "📨 الشكاوى", callback_data: "cmp:l:0" }], [back("ai:h", "🤖 المساعد")]]));
}
async function repliesScreen(env, chatId, messageId) {
  const list = await fsQuery(env, "pkw_replies", { limit: 50 });
  const rows = list.slice(0, 12).map((r) => [{ text: clip(`💬 ${r.text || ""}`, 55), callback_data: "ai:rc:" + r.id }]);
  rows.push([{ text: "➕ رد جديد", callback_data: "ai:rn" }]);
  rows.push([back("ai:h", "🤖 المساعد")]);
  return edit(env, chatId, messageId, list.length ? `💬 <b>ردود جاهزة</b> (${list.length})\nدوس على رد يتبعت لعميل.` : "💬 مفيش ردود جاهزة — ضيف واحد.", kb(rows));
}

/* ---------- المالية والتقارير ---------- */
async function monthStartOf(ms) { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); }
async function financeScreen(env, chatId, messageId) {
  const orders = await fsQuery(env, "pkw_orders", { limit: 300, orderBy: "createdAt", dir: "DESCENDING" });
  const expenses = await fsQuery(env, "pkw_expenses", { limit: 200, orderBy: "at", dir: "DESCENDING" });
  const prods = await allProducts(env);
  const live = orders.filter((o) => o.status !== "cancelled");
  const now = Date.now();
  const mStart = await monthStartOf(now);
  const d0 = dayStart(now);
  const sum = (a) => a.reduce((n, o) => n + Number(o.total || 0), 0);
  const today = live.filter((o) => Number(o.createdAt) >= d0);
  const month = live.filter((o) => Number(o.createdAt) >= mStart);
  const monthExp = expenses.filter((e) => Number(e.at) >= mStart).reduce((n, e) => n + Number(e.amount || 0), 0);
  const paid = live.filter((o) => o.status === "delivered");
  const pending = live.filter((o) => o.status !== "delivered");
  const byItem = {};
  month.forEach((o) => (o.items || []).forEach((i) => { const k = String(i.id || ""); if (k) byItem[k] = (byItem[k] || 0) + Math.max(1, Number(i.qty) || 1); }));
  const top = Object.entries(byItem).sort((a, b) => b[1] - a[1]).slice(0, 5)
    .map(([id, q], i) => `${i + 1}. ${esc((prods.find((p) => p.id === id) || {}).name_ar || id)} — ${q}`).join("\n");
  const lastExp = expenses.slice(0, 5).map((e) => `• ${clock(Number(e.at) || 0)} · ${money(e.amount)} · ${esc(clip(e.note || "", 30))}`).join("\n");
  /* فلوس المزادات: مستني تأكيد / متأكد (COD لسه متحصلش) / اتحصل — مش كلها دخل */
  let wins = [];
  try { wins = await fsQuery(env, "pkw_auction_winners", { limit: 300 }); } catch (e) { wins = []; }
  const wsum = (a) => a.reduce((n, w) => n + Number(w.amount || 0), 0);
  const wPend = wins.filter((w) => String(w.status || "") === "pending");
  const wConf = wins.filter((w) => String(w.status || "") === "confirmed");
  const wPaid = wins.filter((w) => String(w.status || "") === "paid");
  const aucLine = wins.length
    ? `\n<b>فلوس المزادات</b>\nمستني تأكيد العميل: ${wPend.length} · ${money(wsum(wPend))}\nمتأكد (دفع عند الاستلام لسه متحصلش): ${wConf.length} · ${money(wsum(wConf))}\nاتحصل: ${wPaid.length} · ${money(wsum(wPaid))}\n`
    : "";
  const text = `💰 <b>المالية</b>\n` +
    `مبيعات النهاردة: <b>${money(sum(today))}</b> (${today.length} طلب)\n` +
    `مبيعات الشهر: <b>${money(sum(month))}</b> (${month.length} طلب)\n` +
    `مصروفات الشهر: <b>${money(monthExp)}</b>\n` +
    `صافي الشهر: <b>${money(sum(month) - monthExp)}</b>\n\n` +
    `اتحصل (اتسلّم): ${paid.length} · ${money(sum(paid))}\n` +
    `معلّق: ${pending.length} · ${money(sum(pending))}\n` +
    aucLine + `\n` +
    (top ? `<b>الأكثر مبيعًا (الشهر)</b>\n${top}\n` : "") +
    (lastExp ? `\n<b>آخر المصروفات</b>\n${lastExp}` : "\nمفيش مصروفات متسجلة.");
  return edit(env, chatId, messageId, text, kb([
    [{ text: "➕ مصروف", callback_data: "fin:add" }, { text: "📄 تصدير CSV", callback_data: "fin:csv" }],
    [{ text: "📊 إحصائيات", callback_data: "st:h" }, back("m:home", "🏠 القائمة")],
  ]));
}
async function addExpense(env, fromId, chatId, amount, note) {
  const at = Date.now();
  await fsCreate(env, "pkw_expenses/" + at.toString(36) + Math.random().toString(36).slice(2, 5), { amount, note: note || "", at, by: "bot:" + fromId });
  await audit(env, fromId, "مصروف", `${amount}ج · ${note || ""}`);
  return financeScreen(env, chatId, null);
}
function csvCell(v) { const t = String(v == null ? "" : v).replace(/"/g, '""'); return `"${t}"`; }
async function ordersCsv(env) {
  const orders = await fsQuery(env, "pkw_orders", { limit: 300, orderBy: "createdAt", dir: "DESCENDING" });
  const head = ["رقم الطلب", "التاريخ", "العميل", "الموبايل", "المحافظة", "العنوان", "الأصناف", "المجموع", "الشحن", "الخصم", "الإجمالي", "الدفع", "الحالة"];
  const rows = orders.map((o) => {
    const c = o.customer || {};
    const items = (o.items || []).map((i) => `${i.name || i.id}×${Number(i.qty || 1)}`).join(" | ");
    return [o.id, o.createdAt ? new Date(Number(o.createdAt)).toLocaleString("en-GB") : "", c.name || "", c.phone || "", c.gov || "", c.address || "", items,
      Number(o.subtotal || 0), Number(o.shipping || 0), Number(o.discount || 0), Number(o.total || 0),
      o.payment === "wallet" ? "محفظة" : "عند الاستلام", STATUS[o.status] || o.status || "جديد"];
  });
  const csv = "\uFEFF" + [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
  return { csv, count: orders.length };
}
async function tgDocument(env, chatId, filename, content, caption) {
  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append("caption", caption || "");
  form.append("document", new Blob([content], { type: "text/csv" }), filename);
  const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendDocument`, { method: "POST", body: form });
  let d = {};
  try { d = await r.json(); } catch (e) { d = { ok: false }; }
  if (!d.ok) console.log("tg_doc_fail", d.error_code, d.description);
  return d;
}

/* ---------- شكاوى العملاء ---------- */
const CMP_ST = { new: "🆕 جديدة", open: "👀 شغال عليها", done: "✅ اتحلت" };
async function complaintsScreen(env, chatId, messageId, page) {
  const all = await fsQuery(env, "pkw_complaints", { limit: 100, orderBy: "at", dir: "DESCENDING" });
  const pages = Math.max(1, Math.ceil(all.length / PERM));
  const p = Math.min(Math.max(0, Number(page) || 0), pages - 1);
  const rows = all.slice(p * PERM, p * PERM + PERM).map((c) => [{ text: clip(`${CMP_ST[c.status] || "🆕"} ${c.name || ""} · ${clip(c.text || "", 40)}`, 60), callback_data: "cmp:" + c.id }]);
  const nav = [];
  if (p > 0) nav.push({ text: "⬅️", callback_data: `cmp:l:${p - 1}` });
  if (p < pages - 1) nav.push({ text: "➡️", callback_data: `cmp:l:${p + 1}` });
  nav.push(back("m:home", "🏠 القائمة"));
  rows.push(nav);
  const fresh = all.filter((c) => (c.status || "new") === "new").length;
  return edit(env, chatId, messageId, all.length ? `📨 <b>شكاوى العملاء</b> (${all.length}) · جديدة: <b>${fresh}</b>${pages > 1 ? ` · صفحة ${p + 1}/${pages}` : ""}` : "📨 <b>شكاوى العملاء</b>\nمفيش شكاوى لسه.", kb(rows));
}
async function complaintDetail(env, chatId, messageId, id) {
  const c = await fsGet(env, "pkw_complaints/" + id);
  if (!c) return edit(env, chatId, messageId, "الشكوى مش موجودة.", kb([[back("cmp:l:0")]]));
  const text = `📨 <b>${esc(id)}</b> · ${CMP_ST[c.status] || "🆕"}\n` +
    `${esc(c.name || "بدون اسم")}${c.phone ? " · " + esc(c.phone) : ""}\n` +
    (c.uid ? `🆔 <code>${esc(c.uid)}</code>\n` : "") + `🕐 ${clock(Number(c.at) || 0)}\n\n${esc(c.text || "")}` +
    (c.reply ? `\n\n<b>ردّك:</b> ${esc(c.reply)}` : "");
  const rows = [
    [{ text: "✉️ رد", callback_data: "cmp:r:" + id }, { text: (c.status === "done" ? "🔄 رجّعها جديدة" : "✅ اتحلت"), callback_data: "cmp:s:" + id }],
  ];
  if (c.uid) rows.push([{ text: "👤 الحساب", callback_data: "cu:" + c.uid }]);
  rows.push([{ text: "🗑️ حذف", callback_data: "cmp:d:" + id }, back("cmp:l:0", "⬅️ الشكاوى")]);
  return edit(env, chatId, messageId, text, kb(rows));
}

/* ============================ لوحة التحكم ============================ */
async function notifyCustomer(env, o, status, reason) {
  try {
    const uid = o && o.userId;
    if (!uid) return;
    const subs = (await pushSubs(env)).filter((s) => s.uid === uid);
    if (!subs.length) return;
    const label = STATUS[status] || status;
    const body = status === "cancelled"
      ? `طلبك ${o.id} اتلغى` + (reason ? ` — ${reason}` : "") + " · كلّمنا لو محتاج حاجة"
      : `طلبك ${o.id}: ${label}`;
    const payload = { title: "🐼 Panda Kids Wear", body, url: "/orders.html", tag: "order-" + o.id };
    for (const sub of subs.slice(0, 20)) { try { await sendPush(env, sub, payload); } catch (e) { console.log("cust_push_fail", e.message); } }
  } catch (e) { console.log("notify_customer_fail", e.message); }
}
/* لوحة المراقبة الأمنية — من غير أي كلمات سر أو مفاتيح */
async function secScreen(env, chatId, messageId) {
  const now = Date.now();
  const d0 = now - 86400e3;
  let logs = [];
  try { logs = await fsQuery(env, "pkw_logs", { limit: 300, orderBy: "at", dir: "DESCENDING" }); } catch (e) { logs = []; }
  const recent = logs.filter((l) => Number(l.at || 0) >= d0);
  const sec = recent.filter((l) => String(l.kind || "") === "security");
  const panelFails = sec.filter((l) => String(l.action || "") === "panel_login_fail");
  const denied = sec.filter((l) => String(l.action || "") === "محاولة وصول مرفوضة");
  const actions = recent.filter((l) => String(l.by || "").startsWith("bot:"));
  const lastBackup = logs.find((l) => String(l.action || "") === "نسخة احتياطية");
  /* طلبات غير طبيعية: قيمة عالية أو كمية كبيرة في طلب واحد */
  let orders = [];
  try { orders = await fsQuery(env, "pkw_orders", { limit: 200, orderBy: "createdAt", dir: "DESCENDING" }); } catch (e) { orders = []; }
  const odd = orders.filter((o) => Number(o.total || 0) >= 5000 || (o.items || []).some((i) => Number(i.qty || 0) >= 5));
  const suspects = {};
  denied.forEach((l) => { const k = String(l.by || "?"); suspects[k] = (suspects[k] || 0) + 1; });
  const suspectTop = Object.entries(suspects).sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([k, n]) => `• <code>${esc(k)}</code> — ${n} محاولة`).join("\n");
  const lastActs = actions.slice(0, 5).map((l) => `• ${clock(Number(l.at) || 0)} · ${esc(clip(l.action || "", 28))}${l.target ? " · " + esc(clip(l.target, 28)) : ""}`).join("\n");
  const text = `🛡️ <b>المراقبة الأمنية</b> — آخر ٢٤ ساعة\n` +
    `محاولات دخول اللوحة الفاشلة: <b>${panelFails.length}</b>\n` +
    `محاولات وصول مرفوضة للبوت: <b>${denied.length}</b>\n` +
    `عمليات إدارية: <b>${actions.length}</b>\n` +
    `طلبات غير طبيعية: <b>${odd.length}</b>${odd.length ? " · أعلى قيمة " + money(Math.max(...odd.map((o) => Number(o.total || 0)))) : ""}\n` +
    `آخر نسخة احتياطية: ${lastBackup ? clock(Number(lastBackup.at) || 0) : "مفيش نسخة متسجلة"}\n` +
    (suspectTop ? `\n👤 <b>أكثر محاولات مرفوضة</b>\n${suspectTop}\n` : "") +
    (lastActs ? `\n🧾 <b>آخر العمليات الإدارية</b>\n${lastActs}\n` : "") +
    `\n<i>أخطاء السيرفر مش بتتقرا من هنا — بتتشوف في Cloudflare. الرسالة دي مفيهاش أي كلمات سر أو مفاتيح.</i>`;
  return edit(env, chatId, messageId, text, kb([
    [{ text: "🔄 تحديث", callback_data: "sec:h" }, { text: "🧾 السجل", callback_data: "lg:l" }],
    [back("m:home", "🏠 القائمة")],
  ]));
}

async function dashboardScreen(env, chatId, messageId, fromId) {
  const me = await permsOf(env, fromId || "");
  const admin = fromId ? await adminDoc(env, fromId) : null;
  const who = (admin && admin.name) || (me.owner ? "بوی" : "فريق بندا");
  const cfg = (await fsGet(env, "pkw_public/config")) || {};
  const usersCount = await fsCount(env, "pkw_users");
  const orders = await fsQuery(env, "pkw_orders", { limit: 300, orderBy: "createdAt", dir: "DESCENDING" });
  const products = await fsQuery(env, "pkw_products", { limit: 300 });
  const reviews = await fsQuery(env, "pkw_reviews", { limit: 60 });
  const t0 = dayStart(Date.now());
  const live = orders.filter((o) => o.status !== "cancelled");
  const today = live.filter((o) => Number(o.createdAt) >= t0);
  const todaySales = today.reduce((n, o) => n + Number(o.total || 0), 0);
  const totalSales = live.reduce((n, o) => n + Number(o.total || 0), 0);
  const newOrders = orders.filter((o) => (o.status || "new") === "new");
  const avail = products.filter((p) => !p.hidden && Number(p.stock || 0) > 0);
  const low = products.filter((p) => !p.hidden && Number(p.stock || 0) <= 3);
  const waiting = reviews.filter((r) => r.approved === undefined || r.approved === null);
  const complaints = await fsQuery(env, "pkw_complaints", { limit: 100 });
  const newComplaints = complaints.filter((c) => (c.status || "new") === "new");
  const state = cfg.maintenance === true ? "🔒 صيانة" : "✅ يعمل";
  const alerts = [];
  if (newOrders.length) alerts.push(`🛒 ${newOrders.length} طلب جديد مستني`);
  if (low.length) alerts.push(`⚠️ ${low.length} منتج مخزونه خلص أو قرّب`);
  if (waiting.length) alerts.push(`⭐ ${waiting.length} تقييم مستني موافقة`);
  if (newComplaints.length) alerts.push(`📨 ${newComplaints.length} شكوى جديدة`);
  const text = `🐼 <b>Panda Kids Wear</b> — أهلاً ${esc(who)}\n` +
    `حالة المتجر: <b>${state}</b>\n\n` +
    `👥 العملاء: <b>${usersCount}</b>\n` +
    `🛒 طلبات جديدة: <b>${newOrders.length}</b> · كل الطلبات: <b>${orders.length}</b>\n` +
    `💵 مبيعات النهاردة: <b>${money(todaySales)}</b> (${today.length} طلب)\n` +
    `📈 إجمالي المبيعات: <b>${money(totalSales)}</b>\n` +
    `📦 منتجات متوفرة: <b>${avail.length}</b> من ${products.length}\n\n` +
    (alerts.length ? `🔔 <b>تنبيهات</b>\n${alerts.join("\n")}` : "🔔 مفيش تنبيهات جديدة");
  const rows = [
    [{ text: "🔄 تحديث", callback_data: "dash" }, { text: "🛒 الجديدة", callback_data: "o:l:new:0" }],
    [{ text: "📊 إحصائيات", callback_data: "st:h" }, { text: "📦 المنتجات", callback_data: "p:l:all:0" }],
    ...(me.owner ? [[{ text: "🛡️ المراقبة الأمنية", callback_data: "sec:h" }]] : []),
  ];
  const menu = menuKb(me).inline_keyboard || [];
  const all = rows.concat(menu);
  if (messageId) return edit(env, chatId, messageId, text, kb(all));
  return send(env, chatId, text, kb(all));
}

/* ============================ الطلبات ============================ */
async function ordersScreen(env, chatId, messageId, status, page) {
  const orders = await fsQuery(env, "pkw_orders", { limit: 300, orderBy: "createdAt", dir: "DESCENDING" });
  const list = status ? orders.filter((o) => (o.status || "new") === status) : orders;
  const pages = Math.max(1, Math.ceil(list.length / PERM));
  const p = Math.min(Math.max(0, Number(page) || 0), pages - 1);
  const slice = list.slice(p * PERM, p * PERM + PERM);
  const rows = slice.map((o) => {
    const c = o.customer || {};
    return [{ text: clip(`${o.id} · ${c.name || ""} · ${Number(o.total || 0)}ج · ${STATUS[o.status] || o.status || "جديد"}`, 60), callback_data: "o:" + o.id }];
  });
  const filters = [["", "الكل"], ["new", "جديد"], ["confirmed", "تأكيد"], ["shipped", "شحن"], ["delivered", "تسليم"], ["cancelled", "ملغي"]];
  const frow = filters.map(([k, l]) => ({ text: (k === status ? "• " : "") + l, callback_data: `o:l:${k}:0` }));
  rows.push(frow.slice(0, 3));
  rows.push(frow.slice(3));
  const nav = [];
  if (p > 0) nav.push({ text: "⬅️", callback_data: `o:l:${status}:${p - 1}` });
  if (p < pages - 1) nav.push({ text: "➡️", callback_data: `o:l:${status}:${p + 1}` });
  nav.push({ text: "🔍 بحث", callback_data: "o:q" }, back("m:home", "🏠 القائمة"));
  rows.push(nav);
  const head = `🛒 <b>الطلبات</b> (${list.length})${status ? " — " + STATUS[status] : ""}${pages > 1 ? ` · صفحة ${p + 1}/${pages}` : ""}`;
  return edit(env, chatId, messageId, head, kb(rows));
}

async function orderDetail(env, chatId, messageId, code) {
  const o = await fsGet(env, "pkw_orders/" + code);
  if (!o) return edit(env, chatId, messageId, "الطلب مش موجود.", kb([[back("o:l::0")]]));
  const c = o.customer || {};
  const items = (o.items || []).map((i) => `• ${esc(i.name || "")}${i.size ? " (" + esc(i.size) + ")" : ""} × ${Number(i.qty || 1)} — ${money(Number(i.price || 0) * Number(i.qty || 1))}`).join("\n");
  const text = `<b>${esc(o.id)}</b> · ${STATUS[o.status] || o.status || "جديد"}\n` +
    `${esc(c.name || "")} — ${esc(c.phone || "")}\n${esc(c.gov || "")}${c.address ? " · " + esc(c.address) : ""}\n` +
    (c.notes ? `ملاحظات: ${esc(c.notes)}\n` : "") + `\n${items || "مفيش أصناف"}\n\n` +
    `المجموع: ${money(o.subtotal)}` + (o.shipping != null ? ` + شحن ${money(o.shipping)}` : " + شحن يتحدد") +
    (Number(o.discount || 0) ? ` − خصم ${money(o.discount)}` : "") + `\n<b>الإجمالي: ${money(o.total)}</b>` +
    (o.coupon ? `\nكوبون: ${esc(o.coupon)}` : "") + `\nالدفع: ${o.payment === "wallet" ? "محفظة" : "عند الاستلام"}` +
    (o.cancelReason ? `\nسبب الإلغاء: ${esc(o.cancelReason)}` : "");
  const row = (NEXT[o.status] || []).map((s) => ({
    text: s === "cancelled" ? "❌ إلغاء" : s === "confirmed" ? "✅ تأكيد" : s === "preparing" ? "👨‍🍳 تجهيز" : s === "shipped" ? "🚚 شحن" : "✅ تسليم",
    callback_data: s === "cancelled" ? `oc:${o.id}` : `os:${o.id}:${s}`,
  }));
  const rows = [];
  if (row.length) rows.push(row);
  rows.push([{ text: "🔄 تحديث", callback_data: "o:" + o.id }, back("o:l::0", "⬅️ الطلبات")]);
  return edit(env, chatId, messageId, text, kb(rows));
}

async function setOrderStatus(env, fromId, chatId, messageId, code, status, reason) {
  if (!STATUS[status]) return;
  const o = await fsGet(env, "pkw_orders/" + code);
  if (!o) return edit(env, chatId, messageId, "الطلب مش موجود.", kb([[back("o:l::0")]]));
  const from = o.status || "new";
  if (from === status) return answer(env, null, "الطلب كده بالفعل");
  /* الإلغاء بيرجّع الكميات للمخزون — مرة واحدة بس للطلب الواحد */
  let restored = "";
  if (status === "cancelled" && o.stockReturned !== true) {
    const parts = [];
    for (const it of (o.items || [])) {
      const pid = String(it.id || "");
      if (!pid) continue;
      const p = await fsGet(env, "pkw_products/" + pid);
      if (!p) continue;
      const qty = Math.max(1, Number(it.qty) || 1);
      await fsPatch(env, "pkw_products/" + pid, { stock: Number(p.stock || 0) + qty });
      parts.push(`${it.name || pid} +${qty}`);
    }
    restored = parts.join(" · ");
  }
  const history = Array.isArray(o.history) ? o.history.slice(-20) : [];
  history.push({ status, at: Date.now(), by: "bot:" + fromId });
  const patch = { status, updatedAt: Date.now(), history };
  if (status === "cancelled") { patch.stockReturned = true; if (reason) { patch.cancelReason = reason; history[history.length - 1].reason = reason; } }
  await fsPatch(env, "pkw_orders/" + code, patch);
  await audit(env, fromId, "تغيير حالة طلب", `${code}: ${from} → ${status}` + (reason ? ` · السبب: ${reason}` : "") + (restored ? ` · رجّع مخزون (${restored})` : ""), { before: from, after: status + (restored ? " · رجّع مخزون" : "") });
  await notifyCustomer(env, o, status, reason);
  return orderDetail(env, chatId, messageId, code);
}

async function orderSearch(env, chatId, q) {
  const orders = await fsQuery(env, "pkw_orders", { limit: 300, orderBy: "createdAt", dir: "DESCENDING" });
  const s = String(q || "").trim().toLowerCase();
  const hits = orders.filter((o) => (o.id || "").toLowerCase().includes(s) || String((o.customer || {}).phone || "").includes(s) || String((o.customer || {}).name || "").toLowerCase().includes(s));
  const rows = hits.slice(0, PERM).map((o) => [{ text: clip(`${o.id} · ${(o.customer || {}).name || ""} · ${Number(o.total || 0)}ج`, 60), callback_data: "o:" + o.id }]);
  rows.push([{ text: "🔍 بحث تاني", callback_data: "o:q" }, back("o:l::0", "⬅️ الطلبات")]);
  return send(env, chatId, hits.length ? `نتايج البحث عن «${esc(q)}»: ${hits.length}` : "مفيش نتايج.", kb(rows));
}

/* ============================ المنتجات ============================ */
async function allProducts(env) {
  return (await fsQuery(env, "pkw_products", { limit: 200 })).sort((a, b) => String(a.name_ar || "").localeCompare(String(b.name_ar || ""), "ar"));
}
function prodFlag(p) { const s = Number(p.stock || 0); return s === 0 ? "⛔" : s <= 5 ? "⚠️" : "✅"; }

async function productsScreen(env, chatId, messageId, filter, page) {
  const all = await allProducts(env);
  const list = filter === "low" ? all.filter((p) => Number(p.stock) > 0 && Number(p.stock) <= 5)
    : filter === "out" ? all.filter((p) => Number(p.stock || 0) === 0)
    : filter === "hidden" ? all.filter((p) => p.hidden === true) : all;
  const pages = Math.max(1, Math.ceil(list.length / PERM));
  const p = Math.min(Math.max(0, Number(page) || 0), pages - 1);
  const rows = list.slice(p * PERM, p * PERM + PERM).map((x, i) => {
    const idx = p * PERM + i;
    return [{ text: clip(`${prodFlag(x)} ${x.name_ar || x.id} · ${Number(x.stock || 0)}`, 60), callback_data: String(x.id).length <= 52 ? "p:" + x.id : "px:" + idx }];
  });
  rows.push([
    { text: (filter === "all" ? "• " : "") + `الكل ${all.length}`, callback_data: "p:l:all:0" },
    { text: (filter === "low" ? "• " : "") + `قارب يخلص`, callback_data: "p:l:low:0" },
    { text: (filter === "out" ? "• " : "") + `خلص`, callback_data: "p:l:out:0" },
  ]);
  rows.push([{ text: (filter === "hidden" ? "• " : "") + "مخفي", callback_data: "p:l:hidden:0" }, { text: "➕ منتج جديد", callback_data: "pa:s" }]);
  const nav = [];
  if (p > 0) nav.push({ text: "⬅️", callback_data: `p:l:${filter}:${p - 1}` });
  if (p < pages - 1) nav.push({ text: "➡️", callback_data: `p:l:${filter}:${p + 1}` });
  nav.push(back("m:home", "🏠 القائمة"));
  rows.push(nav);
  return edit(env, chatId, messageId, `🏷️ <b>المنتجات</b> (${list.length})${pages > 1 ? ` · صفحة ${p + 1}/${pages}` : ""}\n✅ متوفر · ⚠️ قارب يخلص · ⛔ خلص`, kb(rows));
}

async function productDetail(env, chatId, messageId, id) {
  const p = await fsGet(env, "pkw_products/" + id);
  if (!p) return edit(env, chatId, messageId, "المنتج مش موجود.", kb([[back("p:l:all:0", "⬅️ المنتجات")]]));
  const img = Array.isArray(p.images) && p.images.length ? (String(p.images[0]).startsWith("data:") ? "🖼️ صورة محفوظة" : esc(p.images[0])) : "بدون صورة";
  const text = `<b>${esc(p.name_ar || p.id)}</b>${p.name_en ? "\n" + esc(p.name_en) : ""}\n` +
    `السعر: <b>${money(p.price)}</b> · المخزون: <b>${Number(p.stock || 0)}</b>\n` +
    `القسم: ${esc(p.cat || "—")}${p.hidden ? " · مخفي" : ""}\n` +
    (Array.isArray(p.sizes) && p.sizes.length ? `المقاسات: ${esc(p.sizes.join("، "))}\n` : "") + img;
  return edit(env, chatId, messageId, text, kb([
    [{ text: "💵 السعر", callback_data: `pf:price:${p.id}` }, { text: "📦 المخزون", callback_data: `pf:stock:${p.id}` }],
    [{ text: "✏️ الاسم", callback_data: `pf:name:${p.id}` }, { text: "📐 المقاسات", callback_data: `pf:sizes:${p.id}` }],
    [{ text: "🗂️ القسم", callback_data: `pc:${p.id}` }, { text: p.hidden ? "👁️ إظهار" : "🙈 إخفاء", callback_data: `ph:${p.id}` }],
    [{ text: "📝 الوصف", callback_data: `pf:desc:${p.id}` }, { text: "🏷️ تخفيض", callback_data: `pf:oldPrice:${p.id}` }],
    [{ text: p.featured ? "⭐ مميز (شيل)" : "⭐ خلّيه مميز", callback_data: `pfeat:${p.id}` }],
    [{ text: "🗑️ حذف", callback_data: `pd:${p.id}` }, back("p:l:all:0", "⬅️ المنتجات")],
  ]));
}

const PROMPT = {
  price: { label: "السعر الجديد بالجنيه", ph: "250" },
  desc: { label: "وصف المنتج (أو «-» لمسحه)", ph: "قطن 100% — مقاس مريح للأطفال" },
  oldPrice: { label: "السعر قبل التخفيض بالجنيه (أو «-» لإلغاء التخفيض)", ph: "300" },
  stock: { label: "المخزون الجديد", ph: "12" },
  name: { label: "الاسم الجديد", ph: "بيجامة باندا" },
  sizes: { label: "المقاسات مفصولة بفاصلة (أو «-» لمسحها)", ph: "1,2,3,4" },
};

async function productPrompt(env, chatId, field, id) {
  const meta = PROMPT[field];
  if (!meta) return;
  await flowSet(env, chatId, { kind: "product_field", step: field, id });
  return ask(env, chatId, `<b>${esc(meta.label)}</b> للمنتج <code>${esc(id)}</code>:`, meta.ph);
}

async function saveProductField(env, fromId, chatId, id, field, value) {
  const p = await fsGet(env, "pkw_products/" + id);
  if (!p) return send(env, chatId, "المنتج مش موجود.");
  let patch = null, label = "";
  if (field === "price") { const n = num(value, 1, 100000); if (n == null) return send(env, chatId, "السعر لازم رقم أكبر من صفر (وأقل من 100,000)."); patch = { price: n }; label = `السعر ${money(p.price)} → ${money(n)}`; }
  if (field === "stock") { const n = num(value, 0, 100000); if (n == null) return send(env, chatId, "المخزون لازم رقم من صفر لفوق."); patch = { stock: Math.floor(n) }; label = `المخزون ${Number(p.stock || 0)} → ${Math.floor(n)}`; }
  if (field === "name") { const t = text1(value, 120); if (!t) return send(env, chatId, "الاسم لازم من 1 لـ 120 حرف."); patch = { name_ar: t }; label = `الاسم: ${p.name_ar} → ${t}`; }
  if (field === "desc") {
    const raw = String(value || "").trim();
    if (raw !== "-" && (raw.length < 2 || raw.length > 1200)) return send(env, chatId, "الوصف من 2 لـ 1200 حرف، أو «-» لمسحه.");
    patch = { desc_ar: raw === "-" ? "" : raw }; label = raw === "-" ? "الوصف اتمسح" : "الوصف اتحدث";
  }
  if (field === "oldPrice") {
    const raw = String(value || "").trim();
    if (raw === "-") { patch = { oldPrice: 0 }; label = "التخفيض اتلغى"; }
    else {
      const n = num(raw, 1, 100000);
      if (n == null) return send(env, chatId, "السعر قبل التخفيض لازم رقم أكبر من صفر، أو «-» لإلغاء التخفيض.");
      if (n <= Number(p.price || 0)) return send(env, chatId, `السعر قبل التخفيض لازم يكون أكبر من السعر الحالي (${money(p.price)}).`);
      patch = { oldPrice: n }; label = `تخفيض: ${money(n)} → ${money(p.price)}`;
    }
  }
  if (field === "sizes") {
    const raw = String(value || "").trim();
    const sizes = raw === "-" ? [] : raw.split(/[,،]/).map((x) => x.trim()).filter(Boolean).slice(0, 12);
    if (raw !== "-" && !sizes.length) return send(env, chatId, "اكتب المقاسات مفصولة بفاصلة، أو «-» لمسحها.");
    patch = { sizes }; label = `المقاسات: ${sizes.join("، ") || "اتمسحت"}`;
  }
  if (!patch) return;
  const fmt = (o) => Object.keys(patch).map((k) => k + "=" + (o[k] === undefined || o[k] === null ? "" : o[k])).join(", ");
  await fsPatch(env, "pkw_products/" + id, patch);
  await audit(env, fromId, "تعديل منتج", `${p.name_ar || id} · ${label}`, { before: fmt(p), after: fmt(patch) });
  return done(env, fromId, chatId, `${esc(p.name_ar || id)}\n${esc(label)}`, kb([[{ text: "المنتج", callback_data: "p:" + id }], [back("p:l:all:0", "⬅️ المنتجات")]]));
}

/* --- إضافة منتج بالصورة --- */
async function photoFlowStart(env, chatId) {
  await flowSet(env, chatId, { kind: "product_new", step: "photo" });
  return ask(env, chatId, "ابعت <b>صورة المنتج</b> دلوقتي (صورة واحدة، وأوضح صورة).", "صورة");
}

async function photoDataUrl(env, msg, maxKB) {
  const sizes = msg.photo || [];
  if (!sizes.length) return { err: "none" };
  const pick = sizes.filter((x) => Number(x.width) >= 300).sort((a, b) => Number(a.width) - Number(b.width))[0] || sizes[sizes.length - 1];
  const g = await tg(env, "getFile", { file_id: pick.file_id });
  if (!g.ok) return { err: "file" };
  const url = `https://api.telegram.org/file/bot${env.BOT_TOKEN}/${g.result.file_path}`;
  const r = await fetch(url);
  if (!r.ok) return { err: "download" };
  const buf = new Uint8Array(await r.arrayBuffer());
  if (buf.length > maxKB * 1024) return { err: "big" };
  let bin = "";
  for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 8192));
  return { dataUrl: "data:image/jpeg;base64," + btoa(bin) };
}

async function handlePhoto(env, msg, chatId) {
  /* صور إدارة الموقع: الشعار، صورة الواجهة، البانرات */
  const sf = await flowTake(env, chatId, "site_img");
  if (sf && sf.step === "photo") {
    const res = await photoDataUrl(env, msg, sf.target === "hero" ? 500 : 220);
    if (!res || res.err === "none" || res.err === "file" || res.err === "download") return send(env, chatId, "مش قادر أجيب الصورة، ابعت تاني.");
    if (res.err === "big") return send(env, chatId, "الصورة كبيرة. ابعت صورة أصغر (مش ملف) وجرب تاني.");
    await flowClear(env, chatId);
    if (sf.target === "logo") {
      await siteMapPatch(env, "brand", { logo: res.dataUrl });
      await audit(env, (msg.from || {}).id, "شعار المتجر", "صورة جديدة");
      return siteBrand(env, chatId, null);
    }
    await siteMapPatch(env, "hero", { image: res.dataUrl });
    await audit(env, (msg.from || {}).id, "صورة الواجهة", "صورة جديدة");
    return siteHomeScreen(env, chatId, null);
  }
  const af = await flowTake(env, chatId, "auction_new");
  if (af && af.step === "photo") {
    if (String(msg.text || "").trim() === "-") {
      await flowSet(env, chatId, { kind: "auction_new", step: "price", data: { ...(af.data || {}), images: [] } });
      return ask(env, chatId, "سعر بداية المزاد؟", "500");
    }
    const res = await photoDataUrl(env, msg, 220);
    if (!res || res.err === "none" || res.err === "file" || res.err === "download") return send(env, chatId, "مش قادر أجيب الصورة، ابعت تاني أو اكتب «-».");
    if (res.err === "big") return send(env, chatId, "الصورة كبيرة. ابعت صورة أصغر أو اكتب «-».");
    await flowSet(env, chatId, { kind: "auction_new", step: "price", data: { ...(af.data || {}), images: [res.dataUrl] } });
    return ask(env, chatId, "سعر بداية المزاد؟", "500");
  }
  const bf = await flowTake(env, chatId, "site_banner");
  if (bf && bf.step === "photo") {
    const res = await photoDataUrl(env, msg, 700);
    if (!res || res.err === "none" || res.err === "file" || res.err === "download") return send(env, chatId, "مش قادر أجيب الصورة، ابعت تاني.");
    if (res.err === "big") return send(env, chatId, "الصورة كبيرة. ابعت صورة أصغر (مش ملف) وجرب تاني.");
    await flowSet(env, chatId, { kind: "site_banner", step: "link", data: { image: res.dataUrl } });
    return ask(env, chatId, "لينك البانر (يفتح لما العميل يدوس عليه)؟ اكتب «-» لو بدون لينك.", "shop.html");
  }
  const f = await flowTake(env, chatId, "product_new");
  if (!f || f.step !== "photo") return;
  const sizes = msg.photo || [];
  const best = sizes[sizes.length - 1];
  if (!best) return;
  const g = await tg(env, "getFile", { file_id: best.file_id });
  if (!g.ok) return send(env, chatId, "مش قادر أجيب الصورة، ابعت تاني.");
  const url = `https://api.telegram.org/file/bot${env.BOT_TOKEN}/${g.result.file_path}`;
  const r = await fetch(url);
  if (!r.ok) return send(env, chatId, "مش قادر أنزّل الصورة، ابعت تاني.");
  const buf = new Uint8Array(await r.arrayBuffer());
  if (buf.length > 700 * 1024) return send(env, chatId, "الصورة كبيرة. ابعت صورة أصغر (مش ملف) وجرب تاني.");
  let bin = "";
  for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 8192));
  const dataUrl = "data:image/jpeg;base64," + btoa(bin);
  await flowSet(env, chatId, { kind: "product_new", step: "name", data: { image: dataUrl } });
  return ask(env, chatId, "تمام ✅\nاكتب <b>اسم المنتج</b> بالعربي.", "بيجامة باندا");
}

async function productNewStep(env, msg, chatId, f) {
  const d = f.data || {};
  if (f.step === "name") {
    const t = text1(msg.text, 120);
    if (!t) return send(env, chatId, "الاسم لازم من 1 لـ 120 حرف.");
    await flowSet(env, chatId, { kind: "product_new", step: "price", data: { ...d, name_ar: t } });
    return ask(env, chatId, `السعر بالجنيه لـ «${esc(t)}»؟`, "250");
  }
  if (f.step === "price") {
    const n = num(msg.text, 1, 100000);
    if (n == null) return send(env, chatId, "السعر لازم رقم أكبر من صفر.");
    const cats = await fsQuery(env, "pkw_categories", { limit: 40 });
    if (!cats.length) { await flowClear(env, chatId); return send(env, chatId, "مفيش تصنيفات. اعمل تصنيف الأول من 🗂️ التصنيفات."); }
    await flowSet(env, chatId, { kind: "product_new", step: "cat", data: { ...d, price: n } });
    const rows = cats.slice(0, 12).map((c) => [{ text: clip(c.name_ar || c.id, 40), callback_data: "pac:" + c.id }]);
    return send(env, chatId, "اختار <b>القسم</b>:", kb(rows));
  }
  if (f.step === "sizes") {
    const raw = String(msg.text || "").trim();
    const sizes = raw === "-" ? [] : raw.split(/[,،]/).map((x) => x.trim()).filter(Boolean).slice(0, 12);
    if (raw !== "-" && !sizes.length) return send(env, chatId, "اكتب المقاسات مفصولة بفاصلة، أو «-» لو مفيش.");
    await flowSet(env, chatId, { kind: "product_new", step: "stock", data: { ...d, sizes } });
    return ask(env, chatId, "المخزون كام؟", "12");
  }
  if (f.step === "stock") {
    const n = num(msg.text, 0, 100000);
    if (n == null) return send(env, chatId, "المخزون لازم رقم من صفر لفوق.");
    const full = { ...d, stock: Math.floor(n) };
    await flowSet(env, chatId, { kind: "product_new", step: "confirm", data: full });
    return send(env, chatId,
      `منتج جديد:\n<b>${esc(full.name_ar)}</b>\n${money(full.price)} · مخزون ${full.stock}\nقسم: ${esc(full.cat)}` +
      (full.sizes && full.sizes.length ? `\nمقاسات: ${esc(full.sizes.join("، "))}` : ""),
      kb([[{ text: "✅ انشره", callback_data: "pa:ok" }, { text: "إلغاء", callback_data: "pa:no" }]]));
  }
}

async function createProduct(env, fromId, chatId, messageId, d) {
  const id = "pk-" + Date.now().toString(36);
  const doc = {
    name_ar: d.name_ar, name_en: "", cat: d.cat, badge: "", price: Number(d.price), stock: Number(d.stock), cost: 0,
    hidden: false, sizes: d.sizes || [], colors: [], images: d.image ? [d.image] : [], desc_ar: "", desc_en: "", createdAt: Date.now(),
  };
  await fsCreate(env, "pkw_products/" + id, doc);
  await audit(env, fromId, "إضافة منتج", `${d.name_ar} (${money(d.price)})`);
  await flowClear(env, chatId);
  return edit(env, chatId, messageId, `✅ اتنشر <b>${esc(d.name_ar)}</b>\n${money(d.price)} · مخزون ${d.stock}`,
    kb([[{ text: "📣 بلّغ العملاء بالجديد", callback_data: "pa:bl:" + id }], [{ text: "المنتج", callback_data: "p:" + id }], [back("p:l:all:0", "⬅️ المنتجات")]]));
}

/* ============================ التصنيفات ============================ */
async function catsScreen(env, chatId, messageId) {
  const cats = (await fsQuery(env, "pkw_categories", { limit: 60 })).sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
  const prods = await allProducts(env);
  const count = (id) => prods.filter((p) => p.cat === id).length;
  const rows = cats.map((c) => [{ text: clip(`${c.name_ar || c.id} · ${count(c.id)} منتج`, 55), callback_data: "cat:" + c.id }]);
  rows.push([{ text: "➕ تصنيف جديد", callback_data: "cat:n" }]);
  rows.push([back("m:home", "🏠 القائمة")]);
  return edit(env, chatId, messageId, `🗂️ <b>التصنيفات</b> (${cats.length})`, kb(rows));
}
async function catDetail(env, chatId, messageId, id) {
  const c = await fsGet(env, "pkw_categories/" + id);
  if (!c) return edit(env, chatId, messageId, "التصنيف مش موجود.", kb([[back("cat:l")]]));
  const n = (await allProducts(env)).filter((p) => p.cat === id).length;
  return edit(env, chatId, messageId, `<b>${esc(c.name_ar || id)}</b>\n${n} منتج · ترتيب ${Number(c.order) || 0}`, kb([
    [{ text: "✏️ تغيير الاسم", callback_data: "crn:" + id }, { text: "🗑️ حذف", callback_data: "cdel:" + id }],
    [back("cat:l", "⬅️ التصنيفات")],
  ]));
}
async function catDelete(env, fromId, chatId, messageId, id) {
  const n = (await allProducts(env)).filter((p) => p.cat === id).length;
  if (n > 0) {
    await answer(env, null, "فيه منتجات في التصنيف");
    return edit(env, chatId, messageId, `مش هينفع أمسح التصنيف — فيه <b>${n}</b> منتج جواه.\nانقلهم لتصنيف تاني الأول.`, kb([[back("cat:" + id)]]));
  }
  await fsDelete(env, "pkw_categories/" + id);
  await audit(env, fromId, "حذف تصنيف", id);
  return catsScreen(env, chatId, messageId);
}

/* ============================ العملاء ============================ */
function dayLabel(ms) {
  const n = Number(ms) || 0;
  if (!n) return "—";
  return new Date(n).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit" });
}
/* مجموعة مفاتيح الحظر الشغالة دلوقتي — عشان نعرف مين محظور من غير ما نسأل لكل حساب */
async function activeBanKeys(env) {
  const all = await fsQuery(env, "pkw_bans", { limit: 200 });
  const set = new Set();
  for (const b of all) if (banActive(b)) set.add(String(b.id || ""));
  return set;
}
function isBannedUser(u, banKeys) {
  if (!u) return false;
  if (u.blocked) return true;
  const keys = [u.id, normPhone(u.phone), normEmail(u.email)].filter(Boolean);
  return keys.some((k) => banKeys.has(String(k)));
}
async function customersScreen(env, chatId, messageId, page, q) {
  const users = await fsQuery(env, "pkw_users", { limit: 300 });
  const orders = await fsQuery(env, "pkw_orders", { limit: 300, orderBy: "createdAt", dir: "DESCENDING" });
  const banKeys = await activeBanKeys(env);
  const needle = String(q || "").trim().toLowerCase();
  let rowsData = users.map((u) => {
    const mine = orders.filter((o) => o.userId === u.id && o.status !== "cancelled");
    return { ...u, orders: mine.length, spent: mine.reduce((n, o) => n + Number(o.total || 0), 0), banned: isBannedUser(u, banKeys) };
  });
  if (needle) rowsData = rowsData.filter((u) => `${u.name || ""} ${u.email || ""} ${u.phone || ""}`.toLowerCase().includes(needle));
  rowsData.sort((a, b) => (Number(b.createdAt) || b._created || 0) - (Number(a.createdAt) || a._created || 0));
  const pages = Math.max(1, Math.ceil(rowsData.length / PERM));
  const p = Math.min(Math.max(0, Number(page) || 0), pages - 1);
  const rows = rowsData.slice(p * PERM, p * PERM + PERM).map((u) => [{
    text: clip(`${u.name || u.email || u.phone || u.id} · ${u.email || u.phone || "—"} · ${dayLabel(Number(u.createdAt) || u._created)} · ${u.orders} طلب${u.banned ? " · 🚫" : ""}`, 60),
    callback_data: "cu:" + u.id,
  }]);
  const nav = [];
  if (p > 0) nav.push({ text: "⬅️", callback_data: `cu:l:${p - 1}` });
  if (p < pages - 1) nav.push({ text: "➡️", callback_data: `cu:l:${p + 1}` });
  nav.push(back("m:home", "🏠 القائمة"));
  rows.push([{ text: "📨 شكاوى العملاء", callback_data: "cmp:l:0" }]);
  rows.push(nav);
  const head = needle
    ? `👥 <b>بحث:</b> ${esc(needle)} — لقيت <b>${rowsData.length}</b>${pages > 1 ? ` · صفحة ${p + 1}/${pages}` : ""}`
    : `👥 <b>الحسابات المسجلة</b> (${rowsData.length})${pages > 1 ? ` · صفحة ${p + 1}/${pages}` : ""}`;
  const empty = rowsData.length ? "" : "\nمفيش حسابات بالاسم ده.";
  return edit(env, chatId, messageId, head + empty, kb(rows));
}
async function customerDetail(env, chatId, messageId, uid) {
  const u = await fsGet(env, "pkw_users/" + uid);
  if (!u) return edit(env, chatId, messageId, "العميل مش موجود.", kb([[back("cu:l:0")]]));
  const orders = (await fsQuery(env, "pkw_orders", { limit: 300, orderBy: "createdAt", dir: "DESCENDING" })).filter((o) => o.userId === uid);
  const ok = orders.filter((o) => o.status !== "cancelled");
  const spent = ok.reduce((n, o) => n + Number(o.total || 0), 0);
  const last = orders[0];
  const text = `<b>${esc(u.name || "بدون اسم")}</b>${u.blocked ? " · 🚫 محظور" : ""}\n` +
    (u.phone ? `📱 ${esc(u.phone)}\n` : "") + (u.email ? `✉️ ${esc(u.email)}\n` : "") +
    `طلبات: <b>${orders.length}</b> · مدفوع: <b>${money(spent)}</b>\n` +
    `🎁 نقاط المكافآت: <b>${Number(u.points || 0)}</b>` + (last ? `\nآخر طلب: ${esc(last.id)} · ${STATUS[last.status] || last.status}` : "");
  return edit(env, chatId, messageId, text, kb([
    [{ text: "📦 طلباته", callback_data: "cuo:" + uid }],
    [{ text: "🚫 حظر", callback_data: "bu:" + uid }],
    [back("cu:l:0", "⬅️ العملاء")],
  ]));
}
async function customerOrders(env, chatId, messageId, uid) {
  const orders = (await fsQuery(env, "pkw_orders", { limit: 300, orderBy: "createdAt", dir: "DESCENDING" })).filter((o) => o.userId === uid);
  const rows = orders.slice(0, PERM).map((o) => [{ text: clip(`${o.id} · ${Number(o.total || 0)}ج · ${STATUS[o.status] || o.status}`, 58), callback_data: "o:" + o.id }]);
  rows.push([back("cu:" + uid, "⬅️ العميل")]);
  return edit(env, chatId, messageId, orders.length ? `طلبات العميل (${orders.length}):` : "مفيش طلبات.", kb(rows));
}

/* ============================ التقييمات ============================ */
async function reviewsScreen(env, chatId, messageId) {
  const revs = await fsQuery(env, "pkw_reviews", { limit: 40, orderBy: "createdAt", dir: "DESCENDING" });
  /* اللي مستني مراجعة الأول */
  const rank = (r) => (r.approved === true ? 2 : r.approved === false ? 1 : 0);
  const sorted = revs.slice().sort((a, b) => rank(a) - rank(b) || (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
  const mark = (r) => (r.approved === true ? "✅" : r.approved === false ? "🚫" : "⏳");
  const rows = sorted.slice(0, PERM).map((r) => [{ text: clip(`${mark(r)} ${"★".repeat(Math.max(0, Math.min(5, Number(r.rating) || 0)))} ${r.name || ""} — ${r.text || ""}`, 58), callback_data: "rv:" + r.id }]);
  const waiting = revs.filter((r) => r.approved !== true && r.approved !== false).length;
  rows.push([back("m:home", "🏠 القائمة")]);
  return edit(env, chatId, messageId, `⭐ <b>التقييمات</b> (${revs.length}) · مستني مراجعة: ${waiting}\n✅ معتمد · 🚫 مرفوض · ⏳ جديد`, kb(rows));
}
async function reviewDetail(env, chatId, messageId, id) {
  const r = await fsGet(env, "pkw_reviews/" + id);
  if (!r) return edit(env, chatId, messageId, "التقييم مش موجود.", kb([[back("rv:l")]]));
  const p = r.productId ? await fsGet(env, "pkw_products/" + r.productId) : null;
  const state = r.approved === true ? "✅ معتمد" : r.approved === false ? "🚫 مرفوض" : "⏳ مستني مراجعة";
  const text = `${state}\n${"★".repeat(Math.max(0, Math.min(5, Number(r.rating) || 0)))}\n<b>${esc(r.name || "")}</b>${r.verified ? " · شراء موثق" : ""}\n` +
    (p ? `المنتج: ${esc(p.name_ar || p.id)}\n` : "") + `\n${esc(r.text || "")}`;
  return edit(env, chatId, messageId, text, kb([
    [{ text: "✅ اعتماد", callback_data: "rva:" + id }, { text: "🚫 رفض", callback_data: "rvr:" + id }],
    [{ text: "🗑️ حذف التقييم", callback_data: "rvd:" + id }],
    [back("rv:l", "⬅️ التقييمات")],
  ]));
}
async function reviewSetApproved(env, fromId, chatId, messageId, id, approved) {
  const r = await fsGet(env, "pkw_reviews/" + id);
  if (!r) return edit(env, chatId, messageId, "التقييم مش موجود.", kb([[back("rv:l")]]));
  await fsPatch(env, "pkw_reviews/" + id, { approved, approvedAt: Date.now(), approvedBy: "bot:" + fromId });
  await audit(env, fromId, approved ? "اعتماد تقييم" : "رفض تقييم", `${id} · ${r.name || ""}`);
  return reviewDetail(env, chatId, messageId, id);
}
async function reviewDelete(env, fromId, chatId, messageId, id) {
  const r = await fsGet(env, "pkw_reviews/" + id);
  await fsDelete(env, "pkw_reviews/" + id);
  await audit(env, fromId, "حذف تقييم", `${id} · ${(r && r.name) || ""}`);
  return reviewsScreen(env, chatId, messageId);
}

/* ============================ الكوبونات ============================ */
async function couponsScreen(env, chatId, messageId) {
  const list = (await fsQuery(env, "pkw_coupons", { limit: 60 })).sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
  const rows = list.slice(0, PERM).map((c) => [{
    text: clip(`${c.active === false ? "⏸️" : "✅"} ${c.id} · ${c.type === "percent" ? Number(c.value) + "%" : money(c.value)}`, 55),
    callback_data: "c:" + c.id,
  }]);
  rows.push([{ text: "➕ كوبون جديد", callback_data: "c:new" }, back("m:home", "🏠 القائمة")]);
  return edit(env, chatId, messageId, `🎟️ <b>الكوبونات</b> (${list.length})`, kb(rows));
}
async function couponDetail(env, chatId, messageId, code) {
  const c = await fsGet(env, "pkw_coupons/" + code);
  if (!c) return edit(env, chatId, messageId, "الكوبون مش موجود.", kb([[back("c:l")]]));
  const text = `<b>${esc(c.id)}</b> — ${c.type === "percent" ? Number(c.value) + "%" : money(c.value)}\n` +
    `${c.active === false ? "موقوف" : "شغال"}${Number(c.minOrder) ? ` · أقل طلب ${money(c.minOrder)}` : ""}` +
    (Number(c.maxUses) ? `\nالاستخدام: ${Number(c.uses || 0)}/${Number(c.maxUses)}` : "") +
    (Number(c.endsAt) ? `\nينتهي: ${clock(Number(c.endsAt))}` : "") +
    (c.used ? "\nمتستخدم" : "") + (c.source === "wheel" ? "\nمن عجلة الحظ" : "") +
    ((Array.isArray(c.forUids) && c.forUids.length) ? `\n👥 مخصوص لـ ${c.forUids.length} عميل` : "");
  return edit(env, chatId, messageId, text, kb([
    [{ text: c.active === false ? "▶️ تشغيل" : "⏸️ إيقاف", callback_data: "c:tg:" + code }, { text: "🗑️ حذف", callback_data: "c:del:" + code }],
    [{ text: "📣 أرسل العرض للعملاء", callback_data: "c:send:" + code }],
    [{ text: "👥 حدد عملاء", callback_data: "c:who:" + code }, { text: "🧹 شيل التخصيص", callback_data: "c:who0:" + code }],
    [back("c:l", "⬅️ الكوبونات")],
  ]));
}

/* ============================ عجلة الحظ ============================ */
async function wheelScreen(env, chatId, messageId) {
  const cfg = (await fsGet(env, "pkw_wheel_config/main")) || {};
  const prizes = (await fsQuery(env, "pkw_wheel_prizes", { limit: 50 })).sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
  const on = cfg.enabled === true, hidden = cfg.hidden !== false;
  const st = on && !hidden ? "ظاهرة للزوار" : on && hidden ? "شغالة بس مخفية" : "مقفولة";
  const rows = [
    [{ text: on ? "⏹️ إيقاف" : "▶️ تشغيل", callback_data: "w:on" }, { text: hidden ? "👁️ إظهار" : "🙈 إخفاء", callback_data: "w:hide" }],
  ];
  for (const p of prizes.slice(0, 8)) rows.push([{ text: clip(`${p.active !== false ? "✅" : "⬜"} ${p.label_ar || p.id} · ${p.type} · وزن ${Number(p.weight) || 0}`, 55), callback_data: "w:p:" + p.id }]);
  rows.push([{ text: "➕ جائزة", callback_data: "w:new" }, { text: "⏰ وقت العجلة", callback_data: "w:win" }]);
  rows.push([{ text: "🗓️ مدة المسابقة", callback_data: "w:dates" }, { text: "🏆 الفائزون", callback_data: "w:winners" }]);
  rows.push([{ text: `🎯 محاولات العميل (${Number((cfg.play || {}).spinsPerPeriod) || 1})`, callback_data: "w:spins" }, { text: "🎁 جائزة مضمونة", callback_data: "w:guar" }]);
  rows.push([{ text: "🎁 منح محاولات", callback_data: "wg:l" }]);
  rows.push([back("m:home", "🏠 القائمة")]);
  return edit(env, chatId, messageId, `🎡 <b>عجلة الحظ</b> — ${st}\n${prizes.length} جائزة`, kb(rows));
}
async function wheelPrize(env, chatId, messageId, id) {
  const p = await fsGet(env, "pkw_wheel_prizes/" + id);
  if (!p) return edit(env, chatId, messageId, "الجائزة مش موجودة.", kb([[back("w:h")]]));
  const text = `<b>${esc(p.label_ar || id)}</b>\nالنوع: ${esc(p.type || "none")}` +
    (p.type === "discount" ? ` · ${Number(p.percent) || 0}%` : "") +
    `\nالوزن: ${Number(p.weight) || 0}` + (p.stock != null ? ` · مخزون ${p.stock}` : "") +
    `\n${p.active !== false ? "مفعّلة ✅" : "موقوفة ⬜"}`;
  return edit(env, chatId, messageId, text, kb([
    [{ text: p.active !== false ? "⏸️ إيقاف" : "▶️ تفعيل", callback_data: "w:pt:" + id }],
    [{ text: "✏️ الاسم", callback_data: "w:pn:" + id }, { text: "🖼️ الصورة", callback_data: "w:pi:" + id }],
    [{ text: "✏️ النسبة", callback_data: "w:pp:" + id }, { text: "⚖️ الوزن", callback_data: "w:pw:" + id }],
    [{ text: "🗑️ حذف", callback_data: "w:pd:" + id }, back("w:h", "⬅️ العجلة")],
  ]));
}
async function wheelWindow(env, chatId, messageId) {
  const cfg = (await fsGet(env, "pkw_wheel_config/main")) || {};
  const w = cfg.window || {};
  const fmt = (m) => `${String(Math.floor((Number(m) || 0) / 60)).padStart(2, "0")}:${String((Number(m) || 0) % 60).padStart(2, "0")}`;
  const text = `⏰ <b>وقت العجلة</b>\n${w.on === true ? "محدد ✅" : "شغالة على طول"}` + (w.on ? `\nكل يوم من ${fmt(w.dailyFrom ?? 1080)} لحد ${fmt(w.dailyTo ?? 1380)}` : "");
  return edit(env, chatId, messageId, text, kb([
    [{ text: w.on === true ? "⏹️ خليها على طول" : "⏰ حدد وقت", callback_data: "w:wont" }],
    [{ text: "🕕 من", callback_data: "w:wfrom" }, { text: "🕚 لحد", callback_data: "w:wto" }],
    [back("w:h", "⬅️ العجلة")],
  ]));
}

/* ============================ الإعدادات ============================ */
const SETTINGS = {
  store_ar: { label: "اسم المتجر بالعربي", ph: "Panda Kids Wear" },
  store_en: { label: "اسم المتجر بالإنجليزي", ph: "Panda Kids Wear" },
  desc_ar: { label: "وصف المتجر", ph: "ملابس أطفال" },
  whatsapp: { label: "رقم واتساب المتجر (بكود الدولة، أرقام بس)", ph: "201207419368" },
  shipping: { label: "قيمة الشحن بالجنيه (0 = يتحدد مع العميل)", ph: "60" },
  freeOver: { label: "شحن مجاني فوق (0 = مفيش)", ph: "1500" },
  minOrder: { label: "أقل قيمة للطلب (0 = بدون)", ph: "0" },
  newsText: { label: "نص شريط الأخبار", ph: "شحن مجاني فوق 1500" },
  returnsDays: { label: "مدة الاستبدال والاسترجاع بالأيام", ph: "14" },
  site_name_ar: { label: "اسم المتجر بالعربي (يظهر في الهيدر)", ph: "باندا كيدز وير" },
  site_name_en: { label: "اسم المتجر بالإنجليزي (تحت الاسم)", ph: "KIDS WEAR" },
  site_tagline: { label: "وصف قصير للمتجر", ph: "ملابس أطفال مريحة وأنيقة" },
  site_hero_title: { label: "عنوان الصفحة الرئيسية", ph: "ملابس أطفال بخامات مريحة وتصميم أنيق" },
  site_hero_sub: { label: "سطر تحت العنوان (فاضي = يتشال)", ph: "توصيل لكل المحافظات" },
  site_hero_btn: { label: "نص زرار الهيرو", ph: "تسوق الآن" },
  site_hero_link: { label: "لينك زرار الهيرو", ph: "shop.html" },
};
async function settingsScreen(env, chatId, messageId) {
  const s = (await fsGet(env, "pkw_public/config")) || {};
  const news = Array.isArray(s.news) ? s.news : [];
  const onOff = (v) => (v ? "✅" : "⏸️");
  const text = `⚙️ <b>إعدادات المتجر</b>\n` +
    `الاسم: ${esc(s.store_ar || "—")}\n` +
    `واتساب: ${esc(s.whatsapp || "—")}\n` +
    `الشحن: ${s.shipping != null && s.shipping !== "" ? money(s.shipping) : "يتحدد"} · مجاني فوق ${money(s.freeOver)}\n` +
    `أقل طلب: ${Number(s.minOrder) ? money(s.minOrder) : "بدون"}\n` +
    `شريط الأخبار: ${onOff(s.newsOn !== false && news.length)} ${news.length ? "— " + esc(clip(news[0].text, 40)) : ""}\n` +
    `وضع الصيانة: ${onOff(s.maintenance === true)}` + (s.maintenance === true && s.maintenanceMsg ? ` — ${esc(clip(s.maintenanceMsg, 40))}` : "") +
    `\nاستقبال الطلبات: ${s.ordersClosed === true ? "⏸️ مقفول" : "✅ مفتوح"}\n` +
    `شخصية الباندا: ${onOff((s.panda || {}).on === true)}${(s.panda || {}).greeting ? ` — ${esc(clip(s.panda.greeting, 30))}` : ""}`;
  return edit(env, chatId, messageId, text, kb([
    [{ text: "🏷️ الاسم", callback_data: "s:e:store_ar" }, { text: "📝 الوصف", callback_data: "s:e:desc_ar" }],
    [{ text: "📱 واتساب", callback_data: "s:e:whatsapp" }, { text: "🚚 الشحن", callback_data: "s:e:shipping" }],
    [{ text: "🎁 شحن مجاني فوق", callback_data: "s:e:freeOver" }, { text: "💰 أقل طلب", callback_data: "s:e:minOrder" }],
    [{ text: (s.newsOn !== false ? "⏸️ وقّف الشريط" : "▶️ شغّل الشريط"), callback_data: "s:news" }, { text: "✏️ نص الشريط", callback_data: "s:e:newsText" }],
    [{ text: s.maintenance === true ? "🔓 افتح المتجر" : "🔒 وضع الصيانة", callback_data: "s:maint" }],
    [{ text: "✏️ رسالة الصيانة", callback_data: "s:emaint" }, { text: s.ordersClosed === true ? "🛒 افتح الطلبات" : "🛒 اقفل الطلبات", callback_data: "s:orders" }],
    [{ text: "🐼 شخصية الباندا", callback_data: "pnd:h" }, { text: "💬 كلام الباندا", callback_data: "s:pmsg" }],
    [back("m:home", "🏠 القائمة")],
  ]));
}
async function saveSetting(env, fromId, chatId, field, value) {
  const cfgPath = "pkw_public/config";
  const cfg = (await fsGet(env, cfgPath)) || {};
  let patch = null, label = "";
  if (field.indexOf("site_") === 0) {
    const map = {
      site_name_ar: ["brand", "name_ar", 60], site_name_en: ["brand", "name_en", 40], site_tagline: ["brand", "tagline", 200],
      site_hero_title: ["hero", "title", 120], site_hero_sub: ["hero", "sub", 200], site_hero_btn: ["hero", "btn", 40], site_hero_link: ["hero", "link", 300],
    };
    const m = map[field];
    if (!m) return settingsScreen(env, chatId, null);
    const t = String(value == null ? "" : value).trim().slice(0, m[2]);
    if (!t && field !== "site_hero_sub") return send(env, chatId, "النص مينفعش يكون فاضي.");
    await siteMapPatch(env, m[0], { [m[1]]: t });
    await audit(env, fromId, "تعديل الموقع", `${SETTINGS[field].label}: ${t.slice(0, 40)}`);
    return m[0] === "brand" ? siteBrand(env, chatId, null) : siteHomeScreen(env, chatId, null);
  }
  if (field === "panda_greeting") {
    const t = text1(value, 160);
    if (!t) return send(env, chatId, "النص لازم من 1 لـ 160 حرف.");
    const cfg2 = (await fsGet(env, cfgPath)) || {};
    await fsPatch(env, cfgPath, { panda: { ...(cfg2.panda || {}), greeting: t } });
    await audit(env, fromId, "كلام الباندا", t.slice(0, 40));
    return settingsScreen(env, chatId, null);
  }
  if (field === "maintenanceMsg") {
    const t = text1(value, 200);
    if (!t) return send(env, chatId, "الرسالة لازم من 1 لـ 200 حرف.");
    await fsPatch(env, cfgPath, { maintenanceMsg: t });
    await audit(env, fromId, "رسالة الصيانة", t.slice(0, 40));
    return settingsScreen(env, chatId, null);
  }
  if (field === "store_ar" || field === "store_en" || field === "desc_ar") {
    const t = text1(value, 160); if (!t) return send(env, chatId, "النص لازم من 1 لـ 160 حرف.");
    patch = { [field]: t }; label = `${SETTINGS[field].label}: ${t}`;
  } else if (field === "whatsapp") {
    const t = String(value || "").replace(/[^0-9]/g, ""); if (t.length < 10 || t.length > 15) return send(env, chatId, "رقم الواتساب لازم 10-15 رقم بكود الدولة.");
    patch = { whatsapp: t }; label = `واتساب: ${t}`;
  } else if (field === "shipping" || field === "freeOver" || field === "minOrder") {
    const n = num(value, 0, 100000); if (n == null) return send(env, chatId, "لازم رقم من صفر لفوق.");
    patch = { [field]: n }; if (field === "shipping" && n > 0) patch.shippingConfirmed = true;
    label = `${SETTINGS[field].label}: ${n}`;
  } else if (field === "returnsDays") {
    const n = num(value, 0, 60); if (n == null) return send(env, chatId, "لازم رقم من 0 لـ 60.");
    patch = { returnsDays: Math.floor(n) }; label = `الاستبدال: ${Math.floor(n)} يوم`;
  } else if (field === "newsText") {
    const t = text1(value, 200); if (!t) return send(env, chatId, "النص لازم من 1 لـ 200 حرف.");
    const list = Array.isArray(cfg.news) ? cfg.news.slice() : [];
    if (list.length) list[0] = { ...list[0], text: t, on: list[0].on !== false };
    else list.push({ id: "n" + Date.now().toString(36), text: t, link: "", on: true });
    patch = { news: list, newsOn: true }; label = `نص الشريط: ${t}`;
  }
  if (!patch) return;
  const fmtSet = (o) => Object.keys(patch).map((k) => k + "=" + (typeof o[k] === "object" ? JSON.stringify(o[k]).slice(0, 80) : (o[k] === undefined || o[k] === null ? "" : o[k]))).join(", ");
  const beforeSet = fmtSet(cfg);
  await fsPatch(env, cfgPath, patch);
  await audit(env, fromId, "تعديل إعدادات", label, { before: beforeSet, after: fmtSet(patch) });
  return done(env, fromId, chatId, esc(label), kb([[{ text: "⚙️ الإعدادات", callback_data: "s:h" }]]));
}

/* ============================ الأرقام ============================ */
async function dailySummary(env, chatId, messageId) {
  const orders = await fsQuery(env, "pkw_orders", { limit: 300, orderBy: "createdAt", dir: "DESCENDING" });
  const prods = await allProducts(env);
  const d0 = dayStart(Date.now());
  const today = orders.filter((o) => (Number(o.createdAt) || 0) >= d0 && o.status !== "cancelled");
  const revenue = today.reduce((n, o) => n + Number(o.total || 0), 0);
  const live = prods.filter((p) => p.demo !== true);
  const low = live.filter((p) => Number(p.stock) > 0 && Number(p.stock) <= 3);
  const out = live.filter((p) => Number(p.stock || 0) === 0);
  const revs = await fsQuery(env, "pkw_reviews", { limit: 40, orderBy: "createdAt", dir: "DESCENDING" });
  const waiting = revs.filter((r) => r.approved !== true && r.approved !== false).length;
  const rows = (arr) => arr.slice(0, 5).map((p) => `• ${esc(p.name_ar || p.id)} (${Number(p.stock || 0)})`).join("\n");
  const text = `🌙 <b>ملخص اليوم</b>\n` +
    `طلبات النهاردة: <b>${today.length}</b> · الإيراد: <b>${money(revenue)}</b>\n` +
    `مستنية تأكيد: <b>${orders.filter((o) => (o.status || "new") === "new").length}</b>\n\n` +
    `مخزون ٣ أو أقل: <b>${low.length}</b>${low.length ? "\n" + rows(low) : ""}\n` +
    `خلص من المخزون: <b>${out.length}</b>${out.length ? "\n" + rows(out) : ""}\n\n` +
    `تقييمات مستنية مراجعة: <b>${waiting}</b>`;
  const opts = kb([[{ text: "📊 الإحصائيات", callback_data: "st:h" }]]);
  return messageId ? edit(env, chatId, messageId, text, opts) : send(env, chatId, text, opts);
}

async function statsScreen(env, chatId, messageId) {
  const orders = await fsQuery(env, "pkw_orders", { limit: 300, orderBy: "createdAt", dir: "DESCENDING" });
  const prods = await allProducts(env);
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const today = orders.filter((o) => (Number(o.createdAt) || 0) >= d0.getTime() && o.status !== "cancelled");
  const week = orders.filter((o) => (Number(o.createdAt) || 0) >= Date.now() - 7 * 864e5 && o.status !== "cancelled");
  const sum = (a) => a.reduce((n, o) => n + Number(o.total || 0), 0);
  const pending = orders.filter((o) => (o.status || "new") === "new").length;
  const low = prods.filter((p) => Number(p.stock) > 0 && Number(p.stock) <= 5);
  const out = prods.filter((p) => Number(p.stock || 0) === 0);
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const s = new Date(); s.setHours(0, 0, 0, 0); s.setDate(s.getDate() - i);
    const e = s.getTime() + 864e5;
    const inDay = orders.filter((o) => (Number(o.createdAt) || 0) >= s.getTime() && (Number(o.createdAt) || 0) < e && o.status !== "cancelled");
    days.push(`${s.getDate()}/${s.getMonth() + 1}: ${inDay.length} طلب · ${sum(inDay)}ج`);
  }
  /* أكتر منتج بيتباع وأعداد الطلبات لكل حالة */
  const month = orders.filter((o) => (Number(o.createdAt) || 0) >= Date.now() - 30 * 864e5 && o.status !== "cancelled");
  const byItem = {};
  month.forEach((o) => (o.items || []).forEach((i) => { const k = String(i.id || ""); if (k) byItem[k] = (byItem[k] || 0) + Math.max(1, Number(i.qty) || 1); }));
  const top = Object.entries(byItem).sort((a, b) => b[1] - a[1])[0];
  const topName = top ? `${(prods.find((p) => p.id === top[0]) || {}).name_ar || top[0]} — ${top[1]} قطعة` : "—";
  const stCounts = ["new", "confirmed", "shipped", "delivered", "cancelled"].map((k) => `${STATUS[k]} ${orders.filter((o) => (o.status || "new") === k).length}`).join(" · ");
  const text = `📊 <b>النهاردة</b>\nطلبات: <b>${today.length}</b> · مبيعات: <b>${money(sum(today))}</b>\n` +
    `مستنية متابعة: <b>${pending}</b>\n\n<b>آخر ٧ أيام</b>: ${week.length} طلب · ${money(sum(week))}\n` +
    days.join("\n") + `\n\nأكتر منتج مبيعًا (٣٠ يوم): <b>${esc(topName)}</b>\n` +
    `حالات الطلبات: ${stCounts}\n` +
    `مخزون قارب يخلص: <b>${low.length}</b> · خلص: <b>${out.length}</b>`;
  return edit(env, chatId, messageId, text, kb([
    [{ text: "📨 ملخص النهاردة", callback_data: "st:sum" }, { text: "🔄 تحديث", callback_data: "st:h" }],
    [back("m:home", "🏠 القائمة")],
  ]));
}

/* ============================ الحظر ============================ */
const BAN_TYPE = { phone: "📱 موبايل", uid: "🆔 uid", email: "✉️ إيميل" };
function banKey(type, value) {
  const v = String(value || "").trim();
  if (type === "phone") { const d = v.replace(/[^0-9]/g, "").replace(/^0020/, "").replace(/^20/, "0"); return /^01[0-9]{9}$/.test(d) ? d : null; }
  if (type === "email") { const e = v.toLowerCase(); return /^[^\s@/]{1,100}@[^\s@/]+\.[^\s@/]{2,20}$/.test(e) ? e : null; }
  if (type === "uid") return /^[A-Za-z0-9_-]{2,128}$/.test(v) ? v : null;
  return null;
}
const banActive = (b) => !Number(b.until || 0) || Number(b.until) > Date.now();

/* ---------- حسابات المتجر: بحث بالاسم/الإيميل/الموبايل وحظر بيغطي التلاتة ---------- */
function normPhone(v) {
  const d = String(v || "").replace(/[^0-9]/g, "").replace(/^0020/, "").replace(/^20/, "0");
  return /^01[0-9]{9}$/.test(d) ? d : null;
}
function normEmail(v) {
  const e = String(v || "").trim().toLowerCase();
  return /^[^\s@/]{1,100}@[^\s@/]+\.[^\s@/]{2,20}$/.test(e) ? e : null;
}
async function resolveAccount(env, raw) {
  const v = String(raw || "").trim();
  if (!v) return null;
  const users = await fsQuery(env, "pkw_users", { limit: 300 });
  const byId = users.find((u) => u.id === v);
  if (byId) return byId;
  const ph = normPhone(v);
  if (ph) { const u = users.find((x) => normPhone(x.phone) === ph); if (u) return u; }
  const em = normEmail(v);
  if (em) { const u = users.find((x) => normEmail(x.email) === em); if (u) return u; }
  return null;
}
function banKeysFor(u) {
  const keys = [];
  if (u.id) keys.push(String(u.id));
  const ph = normPhone(u.phone); if (ph) keys.push(ph);
  const em = normEmail(u.email); if (em) keys.push(em);
  return Array.from(new Set(keys));
}
/* الحظر بيكتب صف لكل مفتاح (uid + موبايل + إيميل) — نفس اللي لوحة الموقع بتعمله،
   عشان الحظر يمسك من أي باب: القواعد، ووركر الطلبات، وعجلة الحظ. */
async function banAccount(env, fromId, u, reason) {
  const at = Date.now();
  const keys = banKeysFor(u);
  for (const k of keys) {
    await fsUpsert(env, "pkw_bans/" + k, {
      type: k === String(u.id) ? "uid" : normPhone(k) ? "phone" : "email",
      value: k, uid: u.id, name: u.name || "", phone: u.phone || "", email: String(u.email || "").toLowerCase(),
      reason: reason || "من البوت", by: "bot:" + fromId, at,
    });
  }
  try { await fsPatch(env, "pkw_users/" + u.id, { blocked: true, blockedReason: reason || "", blockedAt: at }); } catch (e) { console.log("user_flag_fail", e.message); }
  await audit(env, fromId, "حظر حساب", `${u.name || u.id}${u.email ? " · " + u.email : ""}${u.phone ? " · " + u.phone : ""}${reason ? " · " + reason : ""}`, { before: u.blocked === true, after: true });
  return keys;
}
async function unbanAccount(env, fromId, u) {
  const keys = banKeysFor(u);
  for (const k of keys) { try { await fsDelete(env, "pkw_bans/" + k); } catch (e) {} }
  try { await fsPatch(env, "pkw_users/" + u.id, { blocked: false, blockedAt: 0 }); } catch (e) {}
  await audit(env, fromId, "فك حظر حساب", `${u.name || u.id}${u.email ? " · " + u.email : ""}`);
  return keys;
}
async function userCard(env, chatId, messageId, raw) {
  const u = await resolveAccount(env, raw);
  if (!u) return edit(env, chatId, messageId, `مش موجود: <b>${esc(raw)}</b>\nمفيش حساب بالإيميل أو الرقم ده — ماعملتش حاجة.`, kb([[back("cu:l:0", "⬅️ الحسابات")]]));
  const orders = (await fsQuery(env, "pkw_orders", { limit: 300, orderBy: "createdAt", dir: "DESCENDING" })).filter((o) => o.userId === u.id);
  const ok = orders.filter((o) => o.status !== "cancelled");
  const spent = ok.reduce((n, o) => n + Number(o.total || 0), 0);
  const banKeys = await activeBanKeys(env);
  const banned = isBannedUser(u, banKeys);
  const b = banned ? (await fsGet(env, "pkw_bans/" + u.id)) || (normPhone(u.phone) ? await fsGet(env, "pkw_bans/" + normPhone(u.phone)) : null) : null;
  const text = `<b>${esc(u.name || "بدون اسم")}</b>${banned ? " · 🚫 محظور" : " · ✅ عادي"}\n` +
    `✉️ ${esc(u.email || "—")}\n📱 ${esc(u.phone || "—")}\n` +
    `🆔 <code>${esc(u.id)}</code>\n` +
    `📅 اتسجل: ${u.createdAt ? clock(Number(u.createdAt)) : (u._created ? clock(u._created) : "—")}\n` +
    `طلبات: <b>${orders.length}</b> · مدفوع: <b>${money(spent)}</b>` +
    (orders[0] ? `\nآخر طلب: ${esc(orders[0].id)} · ${STATUS[orders[0].status] || orders[0].status}` : "") +
    (banned && b && b.reason ? `\nسبب الحظر: ${esc(b.reason)}` : "");
  return edit(env, chatId, messageId, text, kb([
    [{ text: "📦 طلباته", callback_data: "cuo:" + u.id }],
    banned
      ? [{ text: "✅ فك الحظر", callback_data: "ub:" + u.id }]
      : [{ text: "🚫 حظر الحساب", callback_data: "bu:" + u.id }],
    [{ text: "✉️ رسالة", callback_data: "umsg:" + u.id }, { text: "🎁 نقاط", callback_data: "pnt:" + u.id }],
    [{ text: "🔄 اصرف نقاط", callback_data: "rdm:" + u.id }],
    [back("cu:l:0", "⬅️ الحسابات")],
  ]));
}
async function bansScreen(env, chatId, messageId) {
  const all = await fsQuery(env, "pkw_bans", { limit: 100 });
  const list = all.filter(banActive).sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0));
  const rows = list.slice(0, 12).map((b) => [{ text: clip(`🚫 ${BAN_TYPE[b.type] || b.type || ""} ${b.id}${b.reason ? " · " + b.reason : ""}`, 58), callback_data: "b:v:" + b.id }]);
  rows.push([{ text: "➕ حظر جديد", callback_data: "b:n" }, back("m:home", "🏠 القائمة")]);
  const head = `🚫 <b>الحظر</b> — شغال دلوقتي: <b>${list.length}</b>` + (all.length > list.length ? `\n(وفيه ${all.length - list.length} حظر قديم انتهى)` : "");
  return edit(env, chatId, messageId, head, kb(rows));
}
async function banDetail(env, chatId, messageId, key) {
  const b = await fsGet(env, "pkw_bans/" + key);
  if (!b) return edit(env, chatId, messageId, "الحظر مش موجود (يمكن اترفع).", kb([[back("b:l")]]));
  const text = `🚫 <b>${esc(b.id || key)}</b>\nالنوع: ${BAN_TYPE[b.type] || b.type || "—"}` +
    `\nالسبب: ${esc(b.reason || "بدون سبب مسجل")}` +
    `\nمن: ${clock(b.at)}` +
    (Number(b.until || 0) ? `\nلحد: ${clock(b.until)}` : "\nالمدة: دائم") +
    (b.by ? `\nبواسطة: ${esc(b.by)}` : "") + (banActive(b) ? "" : "\n\n⚠️ الحظر ده انتهى وقته");
  return edit(env, chatId, messageId, text, kb([
    [{ text: "🗑️ رفع الحظر", callback_data: "b:u:" + (b.id || key) }],
    [back("b:l", "⬅️ الحظر")],
  ]));
}
async function banAskValue(env, chatId, type) {
  await flowSet(env, chatId, { kind: "ban_new", step: "value", data: { type } });
  const ph = type === "phone" ? "01012345678" : type === "email" ? "name@mail.com" : "uid الحساب";
  return ask(env, chatId, `اكتب ${BAN_TYPE[type]} اللي عايز تحظره:`, ph);
}
async function banConfirm(env, chatId, f) {
  const d0 = f.data || {};
  const text = `تأكيد الحظر\n\n<b>${esc(d0.value)}</b> (${BAN_TYPE[d0.type] || d0.type})\n` +
    `السبب: ${esc(d0.reason || "بدون")}\n` +
    (Number(d0.until || 0) ? `لحد: ${clock(d0.until)}` : "المدة: دائم");
  return send(env, chatId, text, kb([[{ text: "🚫 أيوه احظره", callback_data: "b:ok" }, { text: "إلغاء", callback_data: "b:no" }]]));
}

/* ============================ الزوار ============================ */
function visitLabel(v) {
  const ua = String(v.ua || "");
  const dev = /iphone|ipad|ios/i.test(ua) ? "آيفون" : /android/i.test(ua) ? "أندرويد" : /windows/i.test(ua) ? "ويندوز" : /mac/i.test(ua) ? "ماك" : "جهاز";
  const app = /chrome|crios/i.test(ua) ? "كروم" : /safari/i.test(ua) ? "سفاري" : /firefox/i.test(ua) ? "فايرفوكس" : "";
  const n = Number(v.visits || 0);
  return `${dev}${app ? " · " + app : ""} · ${clock(v.lastSeenAt)}${n > 1 ? ` · ${n} زيارة` : ""}${v.uid ? " · مسجل" : ""}`;
}
async function visitsScreen(env, chatId, messageId) {
  const all = await fsQuery(env, "pkw_visits", { limit: 150, orderBy: "lastSeenAt", dir: "DESCENDING" });
  const d0 = dayStart(Date.now());
  const activeToday = all.filter((v) => (Number(v.lastSeenAt) || 0) >= d0);
  const newToday = all.filter((v) => (Number(v.firstSeenAt) || 0) >= d0);
  const rows = all.slice(0, 20).map((v) => [{ text: clip(visitLabel(v), 58), callback_data: "v:x" }]);
  rows.push([{ text: "🔄 تحديث", callback_data: "v:h" }, back("m:home", "🏠 القائمة")]);
  const text = `👀 <b>الزوار</b>\nالنهاردة: <b>${activeToday.length}</b> جهاز فتح المتجر\n` +
    `أول مرة يدخلوا النهاردة: <b>${newToday.length}</b>\n` +
    (all.length ? `\nآخر 20 جهاز (بآخر زيارة):` : "\nلسه مفيش زوار متسجلين — أول ما حد يفتح المتجر هيظهر هنا.");
  return edit(env, chatId, messageId, text, kb(rows));
}

/* ============================ السجل ============================ */
async function logScreen(env, chatId, messageId) {
  const logs = await fsQuery(env, "pkw_logs", { limit: 40, orderBy: "at", dir: "DESCENDING" });
  const rows = logs.slice(0, 15).map((l) => [{ text: clip(`${new Date(Number(l.at) || 0).toLocaleString("en-GB", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · ${l.action || ""} · ${l.target || ""}`, 58), callback_data: "lg:x" }]);
  rows.push([back("m:home", "🏠 القائمة")]);
  /* آخر التغييرات اللي فيها قبل/بعد — عشان المالك يشوف إيه اللي اتغير فعلًا */
  const changes = logs.filter((l) => l.chg && (l.chg.before || l.chg.after)).slice(0, 4)
    .map((l) => `• ${clock(Number(l.at) || 0)} · ${esc(clip(l.action || "", 24))}\n  من: ${esc(clip(String(l.chg.before || "—"), 40))}\n  لـ: ${esc(clip(String(l.chg.after || "—"), 40))}`).join("\n");
  const text = `📋 <b>السجل</b> (آخر ${Math.min(15, logs.length)})` + (changes ? `\n\n🔄 <b>آخر التغييرات (قبل/بعد)</b>\n${changes}` : "");
  return edit(env, chatId, messageId, text, kb(rows));
}


/* ============================ الإدمنز ============================ */
async function adminsScreen(env, chatId, messageId) {
  const list = await fsQuery(env, "pkw_bot_admins", { limit: 50 });
  const rows = list.map((a) => [{ text: clip(`${a.name || a.id} · ${(a.perms || []).map((k) => PERMS[k] || k).join("، ") || "بدون"}`, 58), callback_data: "ad:" + a.id }]);
  rows.push([{ text: "➕ إضافة إدمن", callback_data: "ad:n" }]);
  rows.push([back("m:home", "🏠 القائمة")]);
  return edit(env, chatId, messageId, `👤 <b>الإدمنز</b> (${list.length})\nإنت المالك — مفيش حد يقدر يشيلك.`, kb(rows));
}
async function adminDetail(env, chatId, messageId, id) {
  const a = await adminDoc(env, id);
  if (!a) return edit(env, chatId, messageId, "الإدمن مش موجود.", kb([[back("ad:l")]]));
  const rows = Object.entries(PERMS).map(([k, label]) => [{ text: `${(a.perms || []).includes(k) ? "✅" : "⬜"} ${label}`, callback_data: `ad:t:${id}:${k}` }]);
  rows.push([{ text: "🗑️ إزالة الإدمن", callback_data: "ad:del:" + id }, back("ad:l", "⬅️ الإدمنز")]);
  return edit(env, chatId, messageId, `<b>${esc(a.name || id)}</b>\n<code>${esc(id)}</code>\nدوس على الصلاحية عشان تشغّلها أو تقفلها.`, kb(rows));
}
async function adminAddPerms(env, chatId, f) {
  const d = f.data || {};
  const rows = Object.entries(PERMS).map(([k, label]) => [{ text: `${(d.perms || []).includes(k) ? "✅" : "⬜"} ${label}`, callback_data: "ad:np:" + k }]);
  rows.push([{ text: "✅ خلص", callback_data: "ad:ok" }, { text: "إلغاء", callback_data: "ad:no" }]);
  return send(env, chatId, `إدمن جديد: <b>${esc(d.name)}</b>\n<code>${esc(d.id)}</code>\nاختار صلاحياته:`, kb(rows));
}

/* ============================ منح محاولات العجلة ============================ */
async function resolveUid(env, q) {
  const s = String(q || "").trim();
  if (!s) return null;
  const o = await fsGet(env, "pkw_orders/" + s.toUpperCase());
  if (o && o.userId) return { uid: o.userId, name: (o.customer || {}).name || o.userId };
  const orders = await fsQuery(env, "pkw_orders", { limit: 300, orderBy: "createdAt", dir: "DESCENDING" });
  const ph = s.replace(/[^0-9]/g, "");
  const byPhone = orders.find((x) => String((x.customer || {}).phone || "") === ph);
  if (byPhone && byPhone.userId) return { uid: byPhone.userId, name: (byPhone.customer || {}).name || byPhone.userId };
  const u = await fsGet(env, "pkw_users/" + s);
  if (u) return { uid: s, name: u.name || u.phone || s };
  return null;
}
async function grantsScreen(env, chatId, messageId, page, query) {
  const users = await fsQuery(env, "pkw_users", { limit: 300 });
  const grants = await fsQuery(env, "pkw_wheel_grants", { limit: 200 });
  const q = String(query || "").trim().toLowerCase();
  const list = (q ? users.filter((u) => String(u.name || "").toLowerCase().includes(q) || String(u.phone || "").includes(q)) : users)
    .sort((a, b) => String(a.name || a.phone || "").localeCompare(String(b.name || b.phone || ""), "ar"));
  const gmap = Object.fromEntries(grants.map((g) => [g.id, g]));
  const pages = Math.max(1, Math.ceil(list.length / PERM));
  const p = Math.min(Math.max(0, Number(page) || 0), pages - 1);
  const rows = list.slice(p * PERM, p * PERM + PERM).map((u) => {
    const g = gmap[u.id];
    const live = g && (!g.expiresAt || Number(g.expiresAt) > Date.now());
    return [{ text: clip(`${live ? "🎁" : "👤"} ${u.name || u.phone || u.id}${live ? ` · +${Number(g.extraSpins) || 0}` : ""}`, 58), callback_data: "wg:g:" + u.id }];
  });
  const nav = [];
  if (p > 0) nav.push({ text: "⬅️", callback_data: `wg:l:${p - 1}` });
  if (p < pages - 1) nav.push({ text: "➡️", callback_data: `wg:l:${p + 1}` });
  nav.push({ text: "🔍 بحث", callback_data: "wg:q" }, back("w:h", "⬅️ العجلة"));
  rows.push(nav);
  const txt = `🎁 <b>حسابات الموقع</b> (${list.length})${q ? " — بحث: " + esc(q) : ""}${pages > 1 ? ` · صفحة ${p + 1}/${pages}` : ""}\n🎁 = عنده محاولات ممنوحة`;
  return messageId ? edit(env, chatId, messageId, txt, kb(rows)) : send(env, chatId, txt, kb(rows));
}
async function grantDetail(env, chatId, messageId, uid) {
  const u = await fsGet(env, "pkw_users/" + uid);
  const g = await fsGet(env, "pkw_wheel_grants/" + uid);
  const spins = await fsQuery(env, "pkw_wheel_spins", { limit: 200 });
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const today = spins.filter((x) => (x.uid === uid || x.key === uid) && (Number(x.at) || 0) >= d0.getTime()).length;
  const text = `<b>${esc((u && (u.name || u.phone)) || uid)}</b>\n` +
    (u && u.phone ? `📱 ${esc(u.phone)}\n` : "") + `<code>${esc(uid)}</code>\n` +
    `لفّات النهاردة: ${today}` +
    (g ? `\n\n🎁 محاولات إضافية: <b>${Number(g.extraSpins) || 0}</b>\nبدون تبريد: ${g.noCooldown ? "أيوه" : "لأ"}` +
      `\n${g.expiresAt ? "تنتهي: " + new Date(Number(g.expiresAt)).toLocaleDateString("en-GB") : "بدون انتهاء"}` : "\n\nمفيش محاولات ممنوحة");
  const rows = [[{ text: g ? "✏️ تعديل المنح" : "🎁 امنح محاولات", callback_data: "wg:gr:" + uid }]];
  if (g) rows.push([{ text: "🗑️ إلغاء المنح", callback_data: "wg:del:" + uid }]);
  rows.push([back("wg:l:0", "⬅️ الحسابات")]);
  return edit(env, chatId, messageId, text, kb(rows));
}


/* ============================ Web Push ============================ */
const PUSH_PUBLIC = "BBiSxm4GX-B6T2wCcGIi4iIxKICw1hp-4m2EURcUHzIH-L1_SLgK1YnyWSJEyuzHvJwtqQRbFvt5AzzE1Ns8084";
const b64uToBytes = (s) => {
  s = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
const concatBytes = (...arrs) => {
  const len = arrs.reduce((n, a) => n + a.length, 0);
  const out = new Uint8Array(len);
  let off = 0;
  for (const a of arrs) { out.set(a, off); off += a.length; }
  return out;
};
async function hkdf(ikm, salt, info, len) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8));
}
async function vapidHeader(env, endpoint) {
  const priv = JSON.parse(env.VAPID_PRIVATE);
  const aud = new URL(endpoint).origin;
  const header = b64url(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const claims = b64url(JSON.stringify({ aud, exp: nowSec() + 12 * 3600, sub: env.VAPID_SUBJECT || "mailto:admin@panda-kids-wear" }));
  const key = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: priv.x, y: priv.y, d: priv.d }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(`${header}.${claims}`));
  return `vapid t=${header}.${claims}.${b64urlBytes(new Uint8Array(sig))}, k=${PUSH_PUBLIC}`;
}
async function encryptPush(sub, plaintext) {
  const uaPub = b64uToBytes(sub.keys.p256dh);
  const auth = b64uToBytes(sub.keys.auth);
  const eph = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
  const ephPub = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, eph.privateKey, 256));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyInfo = concatBytes(new TextEncoder().encode("WebPush: info\0"), uaPub, ephPub);
  const ikm = await hkdf(shared, auth, keyInfo, 32);
  const cek = await hkdf(ikm, salt, new TextEncoder().encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(ikm, salt, new TextEncoder().encode("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const padded = concatBytes(new TextEncoder().encode(plaintext), new Uint8Array([2]));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, padded));
  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096);
  return concatBytes(salt, rs, new Uint8Array([ephPub.length]), ephPub, ct);
}
async function sendPush(env, sub, payload) {
  const body = await encryptPush(sub, JSON.stringify(payload));
  const authz = await vapidHeader(env, sub.endpoint);
  const r = await fetch(sub.endpoint, {
    method: "POST",
    headers: {
      authorization: authz, "content-encoding": "aes128gcm", "content-type": "application/octet-stream",
      ttl: "86400", urgency: "normal", topic: payload.tag || "panda",
    },
    body,
  });
  return r.status;
}
async function pushSubs(env) {
  const out = [];
  let page = await fsQuery(env, "pkw_push_subs", { limit: 300 });
  out.push(...page);
  return out;
}
const NO_SUBS = "محدش فعّل الإشعارات لسه.\nعشان الإشعارات توصل، العميل لازم يفتح المتجر ← حسابي ← «فعّل الإشعارات» ويوافق. بعد ما أول جهاز يشترك، ارجع هنا وابعت.";
async function notifyScreen(env, chatId, messageId) {
  const subs = await pushSubs(env);
  const last = await getState(env);
  if (!subs.length) {
    return edit(env, chatId, messageId, `🔔 <b>إشعارات الموقع</b>\nأجهزة مشتركة: <b>0</b>\n\n${NO_SUBS}`,
      kb([[{ text: "🔄 تحديث", callback_data: "n:h" }], [back("m:home", "🏠 القائمة")]]));
  }
  return edit(env, chatId, messageId,
    `🔔 <b>إشعارات الموقع</b>\nأجهزة مشتركة: <b>${subs.length}</b>` +
    (last.lastPushAt ? `\nآخر إرسال: ${new Date(Number(last.lastPushAt)).toLocaleString("en-GB")} — ${Number(last.lastPushOk) || 0} وصل` : ""),
    kb([[{ text: "✏️ رسالة جديدة", callback_data: "n:new" }], [back("m:home", "🏠 القائمة")]]));
}
async function pushAudienceCount(env, audience, uid) {
  const subs = await pushSubs(env);
  return audience === "one" ? subs.filter((s) => s.uid === uid).length : subs.length;
}
async function pushPreview(env, chatId, f) {
  const d = f.data || {};
  const n = await pushAudienceCount(env, d.audience, d.uid);
  if (!n) {
    return send(env, chatId, NO_SUBS, kb([[{ text: "🔔 الإشعارات", callback_data: "n:h" }], [back("m:home", "🏠 القائمة")]]));
  }
  return send(env, chatId,
    `هيبعت لـ <b>${n}</b> جهاز — ${d.audience === "one" ? "حساب واحد" : "كل المسجلين"}:\n\n<b>${esc(d.title)}</b>\n${esc(d.body)}` +
    (d.url ? `\n🔗 ${esc(d.url)}` : ""),
    kb([[{ text: "✅ ابعت", callback_data: "n:ok" }, { text: "⏰ جدولة", callback_data: "n:sch" }], [{ text: "إلغاء", callback_data: "n:no" }]]));
}
async function pushSend(env, fromId, chatId, messageId, d) {
  const st = await getState(env);
  const lastAt = Number(st.lastPushAt || 0);
  if (Date.now() - lastAt < 60 * 1000) return send(env, chatId, "استنى دقيقة بين كل إرسال والتاني.");
  let subs = await pushSubs(env);
  if (d.audience === "one" && d.uid) subs = subs.filter((s) => s.uid === d.uid);
  if (!subs.length) {
    await flowClear(env, chatId);
    return send(env, chatId, NO_SUBS, kb([[{ text: "🔔 الإشعارات", callback_data: "n:h" }], [back("m:home", "🏠 القائمة")]]));
  }
  const payload = { title: d.title, body: d.body, url: d.url || "/", tag: "panda-" + Date.now(), at: Date.now() };
  let ok = 0, dead = 0, fail = 0;
  for (const s of subs) {
    try {
      const code = await sendPush(env, s, payload);
      if (code >= 200 && code < 300) ok++;
      else if (code === 404 || code === 410) { dead++; await fsDelete(env, "pkw_push_subs/" + s.id); }
      else fail++;
    } catch (e) { fail++; }
  }
  await patchState(env, { lastPushAt: Date.now(), lastPushOk: ok });
  await audit(env, fromId, "إرسال إشعارات", `وصل ${ok} · فشل ${fail} · اتمسح ${dead}`);
  return edit(env, chatId, messageId,
    `📨 خلص الإرسال\nوصل: <b>${ok}</b>\nفشل: ${fail}\nأجهزة ميتة اتمسحت: ${dead}`,
    kb([[{ text: "🔔 الإشعارات", callback_data: "n:h" }], [back("m:home", "🏠 القائمة")]]));
}

/* ============================ الرسائل ============================ */
/* ============================ أوامر السلاش ============================ */
const COMMANDS = [
  ["start", "لوحة التحكم الرئيسية"],
  ["dashboard", "لوحة التحكم: نظرة سريعة على المتجر"],
  ["orders", "آخر الطلبات"],
  ["order", "تفاصيل طلب: /order PKW-XXXX"],
  ["stats", "إحصائيات النهاردة"],
  ["summary", "ملخص اليوم"],
  ["products", "المنتجات"],
  ["lowstock", "مخزون ٣ أو أقل"],
  ["stock", "تعديل المخزون: /stock كود الكمية"],
  ["price", "تعديل السعر: /price كود السعر"],
  ["hide", "إخفاء منتج: /hide كود"],
  ["show", "إظهار منتج: /show كود"],
  ["coupon", "كوبون جديد: /coupon كود 10% [حد] [أيام]"],
  ["reviews", "التقييمات المستنية"],
  ["approve", "اعتماد تقييم: /approve id"],
  ["reject", "رفض تقييم: /reject id"],
  ["wheel", "عجلة الحظ"],
  ["users", "الحسابات المسجلة: /users [بحث بالاسم]"],
  ["user", "بيانات حساب: /user إيميل أو رقم"],
  ["points", "نقاط حساب: /points إيميل أو رقم +10"],
  ["ask", "المساعد: /ask ابحث عن طلب PKW-XXXX"],
  ["sales", "المالية: مبيعات الشهر والصافي والمصروفات"],
  ["expense", "تسجيل مصروف: /expense 250 بضاعة"],
  ["csv", "تصدير الطلبات ملف إكسل (CSV)"],
  ["ban", "حظر حساب: /ban إيميل أو رقم [السبب]"],
  ["unban", "فك الحظر: /unban إيميل أو رقم"],
  ["settings", "إعدادات المتجر"],
  ["customers", "العملاء: /customers [بحث]"],
  ["broadcast", "بث إشعار لكل العملاء"],
  ["maintenance", "فتح/قفل المتجر للصيانة"],
  ["admins", "المشرفين والصلاحيات"],
  ["backup", "نسخة احتياطية من بيانات المتجر (ملف)"],
  ["site", "إدارة الموقع: الاسم والألوان والبنرات والرئيسية"],
  ["auctions", "إدارة المزادات: إنشاء وتعديل ومتابعة"],
  ["help", "قائمة الأوامر"],
];
const CMD_PERM = { orders: "orders", order: "orders", stats: "orders", summary: "orders", users: "orders", products: "products", lowstock: "products", stock: "products", price: "products", hide: "products", show: "products", coupon: "coupons", reviews: "reviews", approve: "reviews", reject: "reviews", wheel: "wheel", settings: "settings", ban: "owner", unban: "owner", customers: "orders", site: "settings", auctions: "settings", admins: "owner", broadcast: "owner", maintenance: "settings", backup: "owner" };
/* نسخة احتياطية: ملف JSON فيه كل بيانات المتجر، يتبعت في الشات للمالك */
const BACKUP_COLLECTIONS = ["pkw_products", "pkw_categories", "pkw_orders", "pkw_users", "pkw_coupons", "pkw_reviews", "pkw_complaints", "pkw_expenses", "pkw_banners", "pkw_wheel_prizes", "pkw_replies"];
async function backupNow(env, fromId, chatId, quiet) {
  if (!(await permsOf(env, fromId)).owner) return send(env, chatId, "ده للمالك بس.");
  if (!quiet) await send(env, chatId, "⏳ بجهّز النسخة الاحتياطية…");
  const out = { at: Date.now(), collections: {} };
  for (const c of BACKUP_COLLECTIONS) {
    try { out.collections[c] = await fsQuery(env, c, { limit: 2000 }); } catch (e) { out.collections[c] = []; }
  }
  try {
    out.collections.pkw_public = [
      { id: "config", ...((await fsGet(env, "pkw_public/config")) || {}) },
      { id: "site", ...((await fsGet(env, "pkw_public/site")) || {}) },
    ];
  } catch (e) { out.collections.pkw_public = []; }
  const json = JSON.stringify(out);
  const stamp = new Date().toISOString().slice(0, 10);
  const r = await tgDocument(env, chatId, `panda-backup-${stamp}.json`, json, "🐼 نسخة احتياطية من بيانات المتجر");
  if (!r.ok) return send(env, chatId, "مقدرتش أبعت الملف (ممكن يكون كبير). جرب تاني.", kb([[back("m:home", "🏠 القائمة")]]));
  const counts = Object.entries(out.collections).map(([k, v]) => `${k.replace("pkw_", "")}: ${v.length}`).join(" · ");
  await audit(env, fromId, "نسخة احتياطية", `${(json.length / 1024).toFixed(0)}KB`);
  return send(env, chatId, `✅ <b>النسخة الاحتياطية جاهزة</b>\n${esc(counts)}\n\nالملف اللي فوق فيه بيانات المتجر كاملة — خزّنه في مكان آمن.`, kb([[back("m:home", "🏠 القائمة")]]));
}

/* نسخة احتياطية تلقائية كل أسبوع (الأحد ٣ الفجر بتوقيت القاهرة) */
async function weeklyBackup(env, owner, at) {
  const local = new Date(Number(at || Date.now()) + cairoOffset(Number(at || Date.now())));
  if (local.getUTCDay() !== 0 || local.getUTCHours() !== 3) return;
  const key = "bk:" + local.toISOString().slice(0, 10);
  if (await kvGet(env, key)) return;
  await kvPut(env, key, "1");
  await backupNow(env, owner, owner, true);
}

function helpText() {
  return "⌨️ <b>الأوامر</b>\n" + COMMANDS.map(([c, d]) => `/${c} — ${esc(d)}`).join("\n");
}
async function cmdCoupon(env, fromId, chatId, a) {
  const code = String(a[0] || "").toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  const raw = String(a[1] || "");
  if (code.length < 2 || !raw) return send(env, chatId, "الصيغة: <code>/coupon كود القيمة [حد الاستخدام] [أيام]</code>\nمثال: <code>/coupon PANDA10 10% 20 7</code>");
  const isPct = raw.includes("%");
  const val = num(raw.replace("%", ""), 1, isPct ? 100 : 100000);
  if (val == null) return send(env, chatId, isPct ? "النسبة لازم من 1 لـ 100." : "المبلغ لازم رقم أكبر من صفر.");
  const maxUses = num(a[2], 0, 100000) || 0;
  const days = num(a[3], 0, 365) || 0;
  if (await fsGet(env, "pkw_coupons/" + code)) return send(env, chatId, "الكود ده موجود بالفعل.");
  await fsCreate(env, "pkw_coupons/" + code, {
    code, type: isPct ? "percent" : "fixed", value: val, minOrder: 0, active: true, startsAt: null,
    endsAt: days ? Date.now() + days * 864e5 : null, maxUses, uses: 0, createdAt: Date.now(),
  });
  await audit(env, fromId, "إضافة كوبون", `${code} ${isPct ? val + "%" : val + "ج"}` + (maxUses ? ` · ${maxUses} استخدام` : "") + (days ? ` · ${days} يوم` : ""));
  return couponDetail(env, chatId, null, code);
}
async function runCommand(env, fromId, chatId, cmd, args) {
  const name = cmd.replace(/^\//, "");
  /* أي أمر مش متعرّف في CMD_PERM = للمالك بس (منع افتراضي) */
  const need = Object.prototype.hasOwnProperty.call(CMD_PERM, name) ? CMD_PERM[name] : "owner";
  if (need && need !== "owner" && !(await allowed(env, fromId, need))) { await denyLog(env, fromId, "cmd: /" + name); return send(env, chatId, "مش مسموح لك بالأمر ده."); }
  if (need === "owner" && !(await permsOf(env, fromId)).owner) { await denyLog(env, fromId, "cmd: /" + name); return send(env, chatId, "ده للمالك بس."); }
  const needArg = (t) => send(env, chatId, `الصيغة: <code>${t}</code>`);
  switch (name) {
    case "help": return send(env, chatId, helpText(), kb([[back("m:home", "🏠 القائمة")]]));
    case "orders": return ordersScreen(env, chatId, null, "", 0);
    case "order": if (!args[0]) return needArg("/order PKW-XXXX"); return orderDetail(env, chatId, null, args[0].toUpperCase());
    case "stats": return statsScreen(env, chatId, null);
    case "summary": return dailySummary(env, chatId, null);
    case "products": return productsScreen(env, chatId, null, "all", 0);
    case "lowstock": return productsScreen(env, chatId, null, "low", 0);
    case "stock": if (!args[0] || !args[1]) return needArg("/stock كود المنتج الكمية"); return saveProductField(env, fromId, chatId, args[0], "stock", args[1]);
    case "price": if (!args[0] || !args[1]) return needArg("/price كود المنتج السعر"); return saveProductField(env, fromId, chatId, args[0], "price", args[1]);
    case "hide": case "show": {
      if (!args[0]) return needArg(`/${name} كود المنتج`);
      const p = await fsGet(env, "pkw_products/" + args[0]);
      if (!p) return send(env, chatId, "المنتج مش موجود.");
      await fsPatch(env, "pkw_products/" + args[0], { hidden: name === "hide" });
      await audit(env, fromId, name === "hide" ? "إخفاء منتج" : "إظهار منتج", p.name_ar || args[0], { before: p.hidden === true, after: name === "hide" });
      return productDetail(env, chatId, null, args[0]);
    }
    case "coupon": return cmdCoupon(env, fromId, chatId, args);
    case "reviews": return reviewsScreen(env, chatId, null);
    case "approve": case "reject":
      if (!args[0]) return needArg(`/${name} id`);
      return reviewSetApproved(env, fromId, chatId, null, args[0], name === "approve");
    case "wheel": return wheelScreen(env, chatId, null);
    case "dashboard": case "dash": return dashboardScreen(env, chatId, null, fromId);
    case "ask": return args.length ? aiAnswer(env, chatId, args.join(" ")) : assistantScreen(env, chatId, null);
    case "assistant": case "ai": return assistantScreen(env, chatId, null);
    case "sales": return financeScreen(env, chatId, null);
    case "expense": {
      if (!args[0]) return needArg("/expense 250 بضاعة");
      const n = num(args[0], 1, 1000000);
      if (n == null) return needArg("/expense 250 بضاعة");
      return addExpense(env, fromId, chatId, n, args.slice(1).join(" ").slice(0, 80));
    }
    case "csv": {
      const { csv, count } = await ordersCsv(env);
      if (!count) return send(env, chatId, "مفيش طلبات تتصدّر.");
      const stamp = new Date().toISOString().slice(0, 10);
      const r = await tgDocument(env, chatId, `panda-orders-${stamp}.csv`, csv, `طلبات المتجر — ${count} طلب`);
      if (!r.ok) return send(env, chatId, "مقدرتش أبعت الملف، جرب تاني.");
      await audit(env, fromId, "تصدير CSV", `${count} طلب`);
      return;
    }
    case "points": {
      if (!args[0] || !args[1]) return needArg("/points إيميل أو رقم +10");
      const u = await resolveAccount(env, args[0]);
      if (!u) return send(env, chatId, `مش موجود: <b>${esc(args[0])}</b>`, kb([[back("m:home", "🏠 القائمة")]]));
      const d = snum(args[1], -100000, 100000);
      if (d == null || !d) return needArg("/points إيميل أو رقم +10");
      const next = await addPoints(env, fromId, u, Math.trunc(d));
      return send(env, chatId, `🎁 <b>${esc(u.name || u.id)}</b>\nالنقاط: <b>${next}</b>`, kb([[{ text: "👤 الحساب", callback_data: "cu:" + u.id }], [back("m:home", "🏠 القائمة")]]));
    }
    case "users": return customersScreen(env, chatId, null, 0, args.join(" "));
    case "user": {
      if (!args[0]) return needArg("/user إيميل أو رقم أو uid");
      return userCard(env, chatId, null, args[0]);
    }
    case "ban": case "unban": {
      const raw = String(args[0] || "").trim();
      if (!raw) return needArg(`/${name} إيميل أو رقم [السبب]`);
      const u = await resolveAccount(env, raw);
      if (!u) return send(env, chatId, `مش موجود: <b>${esc(raw)}</b>\nمفيش حساب بالبيانات دي — ماعملتش حاجة.`, kb([[back("m:home", "🏠 القائمة")]]));
      if (name === "ban") {
        const reason = args.slice(1).join(" ") || "من البوت";
        const keys = await banAccount(env, fromId, u, reason);
        return send(env, chatId, `اتحظر: <b>${esc(u.name || u.id)}</b>${u.email ? `\n✉️ ${esc(u.email)}` : ""}${u.phone ? `\n📱 ${esc(u.phone)}` : ""}\nالسبب: ${esc(reason)}\nاتقفل بكذا مفتاح: ${keys.length}`, kb([[{ text: "👤 الحساب", callback_data: "cu:" + u.id }], [back("m:home", "🏠 القائمة")]]));
      }
      const keys = await unbanAccount(env, fromId, u);
      return send(env, chatId, `اتفك الحظر: <b>${esc(u.name || u.id)}</b>\nاتشال من ${keys.length} مفتاح`, kb([[{ text: "👤 الحساب", callback_data: "cu:" + u.id }], [back("m:home", "🏠 القائمة")]]));
    }
    case "settings": return settingsScreen(env, chatId, null);
    case "site": return siteHome(env, chatId, null);
    case "auctions": case "auction": return auctionsScreen(env, chatId, null);
    case "customers": return customersScreen(env, chatId, null, 0, args.join(" "));
    case "broadcast": return notifyScreen(env, chatId, null);
    case "admins": return adminsScreen(env, chatId, null);
    case "maintenance": {
      const cfg2 = (await fsGet(env, "pkw_public/config")) || {};
      const on = cfg2.maintenance === true;
      return send(env, chatId, `وضع الصيانة دلوقتي: <b>${on ? "مقفول 🔒" : "مفتوح ✅"}</b>\nمتأكد تغيّره؟`,
        kb([[{ text: on ? "🔓 افتح المتجر" : "🔒 اقفل المتجر (صيانة)", callback_data: "s:maint" }], [back("s:h", "⚙️ الإعدادات")]]));
    }
    case "backup": return backupNow(env, fromId, chatId);
    default: return null;
  }
}

async function onMessage(env, msg, fromId) {
  const chatId = msg.chat.id;
  const text = String(msg.text || "").trim();
  const me = await permsOf(env, fromId);
  const isOwner = me.owner;

  if (!isOwner && !me.perms.length) {
    const st = await getState(env);
    const claimable = !(await ownerId(env, st)) && env.BOT_CLAIM_CODE;
    const m = /^\/start(?:@[A-Za-z0-9_]+)?\s+(\S+)/.exec(text);
    if (claimable && m && same(m[1], env.BOT_CLAIM_CODE)) {
      await patchState(env, { ownerTelegramId: String(fromId), claimedAt: Date.now() });
      await send(env, chatId, "تم ربط البوت بحسابك ✅");
      return showMenu(env, chatId, null, fromId);
    }
    await denyLog(env, fromId, "message: " + String(text || "").slice(0, 40));
    return send(env, chatId, "مش مسموح.");
  }

  const cmd = text.split(/\s+/)[0].toLowerCase().replace(/@.*$/, "");
  if (cmd === "/start" || cmd === "/menu") { await flowClear(env, chatId); return dashboardScreen(env, chatId, null, fromId); }
  if (cmd === "/id") return send(env, chatId, `رقم تليجرام بتاعك: <code>${esc(fromId)}</code>`);
  if (cmd === "/help") return send(env, chatId, helpText(), kb([[back("m:home", "🏠 القائمة")]]));
  if (cmd.startsWith("/")) {
    const args = text.split(/\s+/).slice(1);
    const r = await runCommand(env, fromId, chatId, cmd, args);
    if (r !== null && r !== undefined) return r;
  }

  if (Array.isArray(msg.photo) && msg.photo.length) return handlePhoto(env, msg, chatId);

  const f = await flowGet(env, chatId);
  const FLOW_PERM = { product_new: "products", product_field: "products", cat_new: "products", cat_rename: "products", order_search: "orders", coupon_new: "coupons", setting: "settings", wheel_prize: "wheel", wheel_time: "wheel", prize_field: "wheel", grant: "wheel", grant_search: "wheel", admin_add: "owner", notif: "owner", ban_new: "owner" };
  if (f && Date.now() - Number(f.at || 0) <= FLOW_TTL) {
    const fp = FLOW_PERM[f.kind];
    if (fp === "owner" && !(await permsOf(env, fromId)).owner) { await flowClear(env, chatId); return send(env, chatId, "ده للمالك بس."); }
    if (fp && fp !== "owner" && !(await allowed(env, fromId, fp))) { await flowClear(env, chatId); return send(env, chatId, "مش مسموح لك بالإجراء ده."); }
    try {
      if (f.kind === "product_new") return productNewStep(env, msg, chatId, f);
      if (f.kind === "product_field") { await flowClear(env, chatId); return saveProductField(env, fromId, chatId, f.id, f.step, msg.text); }
      if (f.kind === "points") {
        await flowClear(env, chatId);
        const u = await fsGet(env, "pkw_users/" + f.uid);
        if (!u) return send(env, chatId, "الحساب مش موجود.");
        const d = snum(msg.text, -100000, 100000);
        if (d == null || !d) return send(env, chatId, "اكتب رقم، مثال +10 أو -5.");
        const next = await addPoints(env, fromId, u, Math.trunc(d));
        return userCard(env, chatId, null, u.id);
      }
      if (f.kind === "umsg") {
        await flowClear(env, chatId);
        const u = await fsGet(env, "pkw_users/" + f.uid);
        if (!u) return send(env, chatId, "الحساب مش موجود.");
        const t = text1(msg.text, 400);
        if (!t) return send(env, chatId, "الرسالة لازم من 1 لـ 400 حرف.");
        const sent = await pushToUser(env, u.id, "🐼 Panda Kids Wear", t, "/account.html");
        await audit(env, fromId, "رسالة لعميل", `${u.name || u.id} · ${t.slice(0, 40)}`);
        return send(env, chatId, sent ? `✅ اتبعتت لـ ${sent} جهاز` : "العميل مش مفعّل إشعارات، فمفيش جهاز يوصله عليه.", kb([[{ text: "👤 الحساب", callback_data: "cu:" + u.id }]]));
      }
      if (f.kind === "wheel_spins") {
        await flowClear(env, chatId);
        const n = num(msg.text, 0, 100);
        if (n == null) return send(env, chatId, "اكتب رقم من 0 لـ 100.");
        const cfg = (await fsGet(env, "pkw_wheel_config/main")) || {};
        await fsPatch(env, "pkw_wheel_config/main", { play: { ...(cfg.play || {}), spinsPerPeriod: Math.floor(n) } });
        await audit(env, fromId, "محاولات العجلة", String(Math.floor(n)));
        return wheelScreen(env, chatId, null);
      }
      if (f.kind === "wheel_name") {
        await flowClear(env, chatId);
        const t = text1(msg.text, 60);
        if (!t) return send(env, chatId, "الاسم لازم من 1 لـ 60 حرف.");
        await fsPatch(env, "pkw_wheel_prizes/" + f.id, { label_ar: t });
        await audit(env, fromId, "تعديل اسم جائزة", `${f.id} → ${t}`);
        return wheelPrize(env, chatId, null, f.id);
      }
      if (f.kind === "wheel_img") {
        await flowClear(env, chatId);
        const raw = String(msg.text || "").trim();
        const url = raw === "-" ? "" : raw;
        if (url && !/^https?:\/\//i.test(url)) return send(env, chatId, "لازم رابط يبدأ بـ http أو https، أو «-» لمسحه.");
        await fsPatch(env, "pkw_wheel_prizes/" + f.id, { image: url });
        await audit(env, fromId, "تعديل صورة جائزة", f.id);
        return wheelPrize(env, chatId, null, f.id);
      }
      if (f.kind === "wheel_dates") {
        const raw = String(msg.text || "").trim();
        const cfg = (await fsGet(env, "pkw_wheel_config/main")) || {};
        const w = { ...(cfg.window || {}) };
        if (raw !== "-") {
          const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?$/.exec(raw);
          if (!m) return send(env, chatId, "الصيغة: <code>2026-12-25 21:00</code> أو «-».");
          const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] || 21), Number(m[5] || 0), 0);
          const ms = dt.getTime();
          if (!Number.isFinite(ms)) return send(env, chatId, "التاريخ مش صحيح.");
          if (f.step === "from") w.fromAt = ms; else w.toAt = ms;
        } else {
          if (f.step === "from") delete w.fromAt; else delete w.toAt;
        }
        if (Number(w.fromAt) && Number(w.toAt) && Number(w.toAt) <= Number(w.fromAt)) { await flowClear(env, chatId); return send(env, chatId, "النهاية لازم تكون بعد البداية."); }
        w.on = true;
        await fsPatch(env, "pkw_wheel_config/main", { window: w });
        await flowClear(env, chatId);
        await audit(env, fromId, "مدة المسابقة", f.step === "from" ? `من ${w.fromAt || "مفتوح"}` : `لحد ${w.toAt || "مفتوح"}`);
        return wheelScreen(env, chatId, null);
      }
      if (f.kind === "redeem") {
        await flowClear(env, chatId);
        const u = await fsGet(env, "pkw_users/" + f.uid);
        if (!u) return send(env, chatId, "الحساب مش موجود.");
        const pts = num(msg.text, 1, 1000000);
        if (pts == null) return send(env, chatId, "اكتب عدد النقاط.");
        const have = Number(u.points || 0);
        if (pts > have) return send(env, chatId, `عنده ${have} نقطة بس.`);
        const pct = Math.min(50, Math.floor(pts / 20));
        if (pct < 1) return send(env, chatId, "أقل حاجة ٢٠ نقطة (١٪).");
        const code = "PTS" + Math.random().toString(36).slice(2, 7).toUpperCase();
        await fsCreate(env, "pkw_coupons/" + code, {
          code, type: "percent", value: pct, minOrder: 0, active: true, startsAt: null,
          endsAt: Date.now() + 30 * 864e5, maxUses: 1, uses: 0, ownerUid: u.id, forUids: [u.id],
          source: "points", createdAt: Date.now(),
        });
        const next = Math.max(0, have - pts);
        await fsPatch(env, "pkw_users/" + u.id, { points: next, pointsUpdatedAt: Date.now() });
        await audit(env, fromId, "صرف نقاط", `${u.name || u.id} · ${pts} نقطة → كوبون ${code} ${pct}%`);
        const sent = await pushToUser(env, u.id, "🐼 كوبون النقاط", `كوبونك ${code} — خصم ${pct}% · صالح ٣٠ يوم`, "/account.html");
        return send(env, chatId, `🎁 <b>${esc(u.name || u.id)}</b>\nاتصرف ${pts} نقطة → كوبون <code>${code}</code> خصم ${pct}%\nالباقي: ${next} نقطة` + (sent ? "\nاتبعت للعميل على موبايله" : ""), kb([[{ text: "🎟️ الكوبون", callback_data: "c:" + code }], [{ text: "👤 الحساب", callback_data: "cu:" + u.id }]]));
      }
      if (f.kind === "ai_order") { await flowClear(env, chatId); return aiAnswer(env, chatId, "طلب " + String(msg.text || "").trim()); }
      if (f.kind === "ai_reply_new") {
        await flowClear(env, chatId);
        const t = text1(msg.text, 300);
        if (!t) return send(env, chatId, "الرد لازم من 1 لـ 300 حرف.");
        const id = "R" + Date.now().toString(36).toUpperCase();
        await fsCreate(env, "pkw_replies/" + id, { text: t, at: Date.now(), by: "bot:" + fromId });
        await audit(env, fromId, "رد جاهز جديد", t.slice(0, 40));
        return repliesScreen(env, chatId, null);
      }
      if (f.kind === "ai_send_reply") {
        await flowClear(env, chatId);
        const u = await resolveAccount(env, msg.text);
        if (!u) return send(env, chatId, "مش لاقي الحساب ده.");
        const sent = await pushToUser(env, u.id, "🐼 Panda Kids Wear", String(f.text || ""), "/account.html");
        await audit(env, fromId, "رد جاهز اتبعت", `${u.name || u.id} · ${String(f.text || "").slice(0, 30)}`);
        return send(env, chatId, sent ? `✅ الرد اتبعت لـ ${sent} جهاز` : "العميل مش مفعّل إشعارات.", kb([[back("ai:h", "🤖 المساعد")]]));
      }
      if (f.kind === "pnd_seasonal") {
        const raw = String(msg.text || "").trim();
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
        if (f.step === "from" || f.step === "to") {
          if (!m) return send(env, chatId, "الصيغة: <code>2026-12-20</code>");
          const key = f.step === "from" ? "from" : "to";
          await flowSet(env, chatId, { kind: "pnd_seasonal", step: f.step === "from" ? "to" : "text", data: { ...(f.data || {}), [key]: raw } });
          return ask(env, chatId, f.step === "from" ? "لحد تاريخ؟ <code>2026-12-31</code>" : "نص الرسالة اللي الباندا تقولها في الفترة دي:", "كل سنة وانتم طيبين! 🎉");
        }
        if (f.step === "text") {
          await flowClear(env, chatId);
          const t = text1(msg.text, 160);
          if (!t) return send(env, chatId, "النص لازم من 1 لـ 160 حرف.");
          const cfg = (await fsGet(env, "pkw_public/config")) || {};
          const p = { ...(cfg.panda || {}) };
          const list = Array.isArray(p.seasonal) ? p.seasonal.slice(0, 19) : [];
          list.push({ from: (f.data || {}).from || "", to: (f.data || {}).to || "", text: t });
          p.seasonal = list;
          await fsPatch(env, "pkw_public/config", { panda: p });
          await audit(env, fromId, "رسالة موسمية", `${(f.data || {}).from} → ${(f.data || {}).to} · ${t.slice(0, 30)}`);
          return pandaSeasonal(env, chatId, null);
        }
      }
      if (f.kind === "expense" && f.step === "amount") {
        await flowClear(env, chatId);
        const n = num(msg.text, 1, 1000000);
        if (n == null) return send(env, chatId, "اكتب قيمة المصروف بالأرقام.");
        await flowSet(env, chatId, { kind: "expense", step: "note", amount: n });
        return ask(env, chatId, "المصروف ده على إيه؟ (أو «-» لو بدون وصف)", "بضاعة جديدة");
      }
      if (f.kind === "expense" && f.step === "note") {
        await flowClear(env, chatId);
        const raw = String(msg.text || "").trim();
        return addExpense(env, fromId, chatId, Number(f.amount) || 0, raw === "-" ? "" : raw.slice(0, 80));
      }
      if (f.kind === "notif_sch") {
        await flowClear(env, chatId);
        const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?$/.exec(String(msg.text || "").trim());
        if (!m) return send(env, chatId, "الصيغة: <code>2026-12-25 21:00</code>");
        const at = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] || 21), Number(m[5] || 0), 0).getTime() - cairoOffset(new Date().getTime());
        if (!Number.isFinite(at)) return send(env, chatId, "التاريخ مش صحيح.");
        if (at <= Date.now()) return send(env, chatId, "الوقت لازم يكون في المستقبل.");
        const d0 = f.data || {};
        const id = "SCH" + Date.now().toString(36).toUpperCase();
        await fsCreate(env, "pkw_push_queue/" + id, { title: d0.title || "", body: d0.body || "", url: d0.url || "", uid: d0.audience === "one" ? (d0.uid || "") : "", at, sent: 0, createdAt: Date.now() });
        await audit(env, fromId, "جدولة إشعار", `${id} · ${clock(at)} · ${d0.title || ""}`);
        return send(env, chatId, `⏰ اتجدول: <b>${esc(d0.title || "")}</b>\nهيتبعت ${clock(at)}`, kb([[{ text: "🔔 الإشعارات", callback_data: "n:h" }], [back("m:home", "🏠 القائمة")]]));
      }
      if (f.kind === "cmp_reply") {
        await flowClear(env, chatId);
        const c = await fsGet(env, "pkw_complaints/" + f.id);
        if (!c) return send(env, chatId, "الشكوى مش موجودة.");
        const t = text1(msg.text, 400);
        if (!t) return send(env, chatId, "الرد لازم من 1 لـ 400 حرف.");
        await fsPatch(env, "pkw_complaints/" + f.id, { reply: t, repliedAt: Date.now(), status: "done" });
        let sent = 0;
        if (c.uid) sent = await pushToUser(env, c.uid, "🐼 رد على شكوتك", t, "/account.html");
        await audit(env, fromId, "رد على شكوى", `${f.id}${sent ? " · اتبعت" : ""}`);
        return send(env, chatId, `✅ الرد اتسجل${sent ? " واتبعت للعميل" : " (العميل مش مفعّل إشعارات)"}`, kb([[{ text: "📨 الشكوى", callback_data: "cmp:" + f.id }]]));
      }
      if (f.kind === "cancel_reason") {
        await flowClear(env, chatId);
        const reason = String(msg.text || "").trim() === "-" ? "" : String(msg.text || "").trim().slice(0, 200);
        return setOrderStatus(env, fromId, chatId, null, f.code, "cancelled", reason);
      }
      if (f.kind === "order_search") { await flowClear(env, chatId); return orderSearch(env, chatId, msg.text); }
      if (f.kind === "setting") { await flowClear(env, chatId); return saveSetting(env, fromId, chatId, f.field, msg.text); }
      if (f.kind === "auction_new") {
        const d0 = f.data || {};
        const raw = String(msg.text || "").trim();
        if (f.step === "title") {
          const t = text1(raw, 80);
          if (!t) return send(env, chatId, "الاسم لازم من 1 لـ 80 حرف.");
          await flowSet(env, chatId, { kind: "auction_new", step: "photo", data: { ...d0, title_ar: t } });
          return ask(env, chatId, "ابعت صورة المنتج للمزاد (أو اكتب «-» لو من غير صورة).", "صورة");
        }
        if (f.step === "price") {
          const n = num(raw, 1, 10000000);
          if (n == null) return send(env, chatId, "السعر لازم رقم أكبر من صفر.");
          await flowSet(env, chatId, { kind: "auction_new", step: "inc", data: { ...d0, priceStart: n } });
          return ask(env, chatId, "أقل قيمة زيادة بين المزايدات؟", "50");
        }
        if (f.step === "inc") {
          const n = num(raw, 1, 100000);
          if (n == null) return send(env, chatId, "قيمة الزيادة لازم رقم أكبر من صفر.");
          await flowSet(env, chatId, { kind: "auction_new", step: "start", data: { ...d0, minIncrement: n } });
          return ask(env, chatId, "وقت بداية المزاد — <code>2026-12-25 21:00</code> (اكتب «-» لو يبدأ حالًا).", "2026-12-25 21:00");
        }
        if (f.step === "start") {
          let st = Date.now();
          if (raw !== "-") {
            const ms = cairoToMs(raw);
            if (ms == null) return send(env, chatId, "الصيغة: <code>2026-12-25 21:00</code> أو «-»");
            st = ms;
          }
          await flowSet(env, chatId, { kind: "auction_new", step: "end", data: { ...d0, startAt: st } });
          return ask(env, chatId, "وقت نهاية المزاد — <code>2026-12-27 21:00</code>", "2026-12-27 21:00");
        }
        if (f.step === "end") {
          const ms = cairoToMs(raw);
          if (ms == null) return send(env, chatId, "الصيغة: <code>2026-12-27 21:00</code>");
          if (ms <= Number(d0.startAt || 0)) return send(env, chatId, "النهاية لازم تكون بعد البداية.");
          const full = { ...d0, endAt: ms };
          await flowSet(env, chatId, { kind: "auction_new", step: "confirm", data: full });
          return send(env, chatId,
            `🔨 <b>مزاد جديد</b>\n${esc(full.title_ar)}\n` +
            `المنتج: ${full.productId ? "<code>" + esc(full.productId) + "</code>" : "مخصص"}\n` +
            `سعر البداية: ${money(full.priceStart)} · أقل زيادة: ${money(full.minIncrement)}\n` +
            `من ${aucWhen(full.startAt)} إلى ${aucWhen(full.endAt)}\n` +
            `تمديد تلقائي ${Number(full.extendSec) || 30}ث · مهلة دفع ${Number(full.payWindowMin) || 120} دقيقة`,
            kb([[{ text: "✅ انشر المزاد", callback_data: "auc:ok" }, { text: "إلغاء", callback_data: "auc:no" }]]));
        }
      }
      if (f.kind === "bid_void") {
        await flowClear(env, chatId);
        const reason = text1(msg.text, 120) || "إلغاء من الإدارة";
        await fsPatch(env, "pkw_bids/" + f.bidId, { status: "void", voidReason: reason, voidAt: Date.now(), voidBy: "bot:" + fromId });
        await audit(env, fromId, "إلغاء مزايدة", `${f.auctionId} · ${money(f.amount)} · ${reason}`);
        return send(env, chatId, `✖️ المزايدة اتلغت: ${money(f.amount)}\nالسبب: ${esc(reason)}\n<i>لو كانت أعلى مزايدة، المزاد هيعيد حساب الفايز عند القفل.</i>`,
          kb([[back("aucb:" + f.auctionId, "⬅️ المزايدات")]]));
      }
      if (f.kind === "auction_field") {
        await flowClear(env, chatId);
        const raw = String(msg.text || "").trim();
        const id = f.id;
        const a = await fsGet(env, AUC_PATH + "/" + id);
        if (!a) return send(env, chatId, "المزاد مش موجود.");
        let patch = null, label = "";
        if (f.step === "title") { const t = text1(raw, 80); if (!t) return send(env, chatId, "الاسم من 1 لـ 80 حرف."); patch = { title_ar: t }; label = t; }
        else if (f.step === "priceStart" || f.step === "minIncrement") { const n = num(raw, 1, 10000000); if (n == null) return send(env, chatId, "لازم رقم أكبر من صفر."); patch = { [f.step]: n }; label = money(n); }
        else if (f.step === "buyNow" || f.step === "maxBid") { const n = num(raw, 0, 10000000); if (n == null) return send(env, chatId, "لازم رقم من صفر لفوق."); patch = { [f.step]: n }; label = n ? money(n) : "مفيش"; }
        else if (f.step === "extendSec" || f.step === "payWindowMin") { const n = num(raw, 0, 10080); if (n == null) return send(env, chatId, "لازم رقم من صفر لفوق."); patch = { [f.step]: Math.floor(n) }; label = String(Math.floor(n)); }
        else if (f.step === "startAt" || f.step === "endAt") {
          const ms = cairoToMs(raw);
          if (ms == null) return send(env, chatId, "الصيغة: <code>2026-12-25 21:00</code>");
          const other = f.step === "startAt" ? Number(a.endAt || 0) : Number(a.startAt || 0);
          if (f.step === "startAt" && other && ms >= other) return send(env, chatId, "البداية لازم تكون قبل النهاية.");
          if (f.step === "endAt" && other && ms <= other) return send(env, chatId, "النهاية لازم تكون بعد البداية.");
          patch = { [f.step]: ms }; label = aucWhen(ms);
        }
        if (!patch) return send(env, chatId, "مش عارف أعدل الحقل ده.");
        await fsPatch(env, AUC_PATH + "/" + id, patch);
        await audit(env, fromId, "تعديل مزاد", `${a.title_ar || id} · ${f.step} → ${label}`, { before: a[f.step], after: label });
        return auctionDetail(env, chatId, null, id);
      }
      if (f.kind === "site_news") {
        const raw = String(msg.text || "").trim();
        const cfg2 = (await fsGet(env, "pkw_public/config")) || {};
        const list = Array.isArray(cfg2.news) ? cfg2.news.slice() : [];
        if (f.step === "text") {
          const t = text1(raw, 200);
          if (!t) return send(env, chatId, "نص الخبر لازم من 1 لـ 200 حرف.");
          if (f.idx != null && list[f.idx]) {
            list[f.idx] = { ...list[f.idx], text: t };
            await flowClear(env, chatId);
            await fsPatch(env, "pkw_public/config", { news: list });
            await audit(env, fromId, "تعديل خبر", t.slice(0, 40));
            return siteNewsItem(env, chatId, null, Number(f.idx));
          }
          await flowSet(env, chatId, { kind: "site_news", step: "link", data: { text: t } });
          return ask(env, chatId, "لينك الخبر (يفتح عند الضغط)؟ اكتب «-» لو بدون لينك.", "shop.html");
        }
        if (f.step === "link") {
          const link = raw === "-" ? "" : raw.slice(0, 300);
          await flowSet(env, chatId, { kind: "site_news", step: "from", data: { ...(f.data || {}), link } });
          return ask(env, chatId, "يبدأ امتى؟ اكتب التاريخ <code>2026-12-20</code> أو «-» من غير تاريخ بداية.", "-");
        }
        if (f.step === "from" || f.step === "to") {
          let v = "";
          if (raw !== "-") {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return send(env, chatId, "الصيغة: <code>2026-12-20</code> أو «-»");
            v = raw;
          }
          const d0 = { ...(f.data || {}) };
          if (f.step === "from") {
            await flowSet(env, chatId, { kind: "site_news", step: "to", data: { ...d0, from: v } });
            return ask(env, chatId, "ينتهي امتى؟ <code>2026-12-31</code> أو «-» بدون نهاية.", "-");
          }
          await flowClear(env, chatId);
          list.push({ id: "n" + Date.now().toString(36), text: d0.text || "", link: d0.link || "", from: d0.from || "", to: v, on: true });
          await fsPatch(env, "pkw_public/config", { news: list.slice(0, 20), newsOn: true });
          await audit(env, fromId, "خبر جديد", (d0.text || "").slice(0, 40));
          return siteNews(env, chatId, null);
        }
      }
      if (f.kind === "site_banner" && f.step === "link") {
        await flowClear(env, chatId);
        const raw = String(msg.text || "").trim();
        const link = raw === "-" ? "" : raw.slice(0, 300);
        let list = [];
        try { list = await fsQuery(env, "pkw_banners", { limit: 30 }); } catch (e) {}
        const id = "b" + Date.now().toString(36);
        await fsCreate(env, "pkw_banners/" + id, { title: "", image: (f.data || {}).image, link, order: list.length, active: true, createdAt: Date.now(), by: "bot:" + fromId });
        await audit(env, fromId, "بانر جديد", link || "بدون لينك");
        return siteBanners(env, chatId, null);
      }
      if (f.kind === "cat_new") {
        const t = text1(msg.text, 80);
        if (!t) return send(env, chatId, "اسم التصنيف لازم من 1 لـ 80 حرف.");
        const cats = await fsQuery(env, "pkw_categories", { limit: 60 });
        const id = "c-" + Date.now().toString(36);
        await fsCreate(env, "pkw_categories/" + id, { name_ar: t, name_en: "", order: cats.length, image: null });
        await audit(env, fromId, "إضافة تصنيف", t);
        await flowClear(env, chatId);
        return done(env, fromId, chatId, `اتضاف تصنيف <b>${esc(t)}</b>`, kb([[{ text: "التصنيفات", callback_data: "cat:l" }]]));
      }
      if (f.kind === "cat_rename") {
        const t = text1(msg.text, 80);
        if (!t) return send(env, chatId, "الاسم لازم من 1 لـ 80 حرف.");
        await fsPatch(env, "pkw_categories/" + f.id, { name_ar: t });
        await audit(env, fromId, "تعديل تصنيف", `${f.id} → ${t}`, { before: f.id, after: t });
        await flowClear(env, chatId);
        return done(env, fromId, chatId, `التصنيف بقى <b>${esc(t)}</b>`, kb([[{ text: "التصنيف", callback_data: "cat:" + f.id }]]));
      }
      if (f.kind === "coupon_new") {
        if (f.step === "code") {
          const code = String(msg.text || "").toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 24);
          if (code.length < 2) return send(env, chatId, "الكود لازم حرفين على الأقل (حروف وأرقام إنجليزي).");
          const exists = await fsGet(env, "pkw_coupons/" + code);
          if (exists) return send(env, chatId, "الكود ده موجود بالفعل.");
          await flowSet(env, chatId, { kind: "coupon_new", step: "value", data: { code } });
          return send(env, chatId, `الكود <b>${esc(code)}</b> — النوع؟`, kb([[{ text: "نسبة %", callback_data: "c:t:percent" }, { text: "مبلغ ثابت", callback_data: "c:t:fixed" }]]));
        }
        if (f.step === "value") {
          const max = f.data.type === "percent" ? 100 : 100000;
          const n = num(msg.text, 1, max);
          if (n == null) return send(env, chatId, f.data.type === "percent" ? "النسبة لازم من 1 لـ 100." : "المبلغ لازم رقم أكبر من صفر.");
          await flowSet(env, chatId, { kind: "coupon_new", step: "limit", data: { ...f.data, value: n } });
          return ask(env, chatId, "حد الاستخدام كام مرة؟ (اكتب 0 لمن غير حد)", "5");
        }
        if (f.step === "limit") {
          const n = num(msg.text, 0, 100000);
          if (n == null) return send(env, chatId, "اكتب عدد المرات (0 = من غير حد).");
          await flowSet(env, chatId, { kind: "coupon_new", step: "days", data: { ...f.data, maxUses: Math.floor(n) } });
          return ask(env, chatId, "ينتهي بعد كام يوم؟ (0 = من غير تاريخ انتهاء)", "7");
        }
        if (f.step === "days") {
          const n = num(msg.text, 0, 365);
          if (n == null) return send(env, chatId, "اكتب عدد الأيام (0 = من غير تاريخ).");
          const data = { ...f.data, days: Math.floor(n) };
          await flowSet(env, chatId, { kind: "coupon_new", step: "confirm", data });
          const d = data.type === "percent" ? `${data.value}%` : money(data.value);
          const lim = data.maxUses ? `${data.maxUses} استخدام` : "من غير حد";
          const exp = data.days ? `بعد ${data.days} يوم` : "من غير تاريخ";
          return send(env, chatId, `كوبون <b>${esc(data.code)}</b> — ${d}\n${lim} · ${exp}\nمتأكد؟`, kb([[{ text: "✅ إنشاء", callback_data: "c:ok" }, { text: "إلغاء", callback_data: "c:no" }]]));
        }
      }
      if (f.kind === "wheel_prize") {
        if (f.step === "label") {
          const t = text1(msg.text, 60);
          if (!t) return send(env, chatId, "اسم الجائزة لازم من 1 لـ 60 حرف.");
          await flowSet(env, chatId, { kind: "wheel_prize", step: "type", data: { label_ar: t } });
          return send(env, chatId, "نوع الجائزة؟", kb([
            [{ text: "خصم %", callback_data: "w:ptype:discount" }, { text: "شحن مجاني", callback_data: "w:ptype:shipping" }],
            [{ text: "هدية", callback_data: "w:ptype:gift" }, { text: "لا شيء", callback_data: "w:ptype:none" }],
          ]));
        }
        if (f.step === "percent") {
          const n = num(msg.text, 1, 100);
          if (n == null) return send(env, chatId, "النسبة لازم من 1 لـ 100.");
          await flowSet(env, chatId, { kind: "wheel_prize", step: "weight", data: { ...f.data, percent: n } });
          return ask(env, chatId, "الوزن (نسبة بين الجوايز، مثال 10):", "10");
        }
        if (f.step === "weight") {
          const n = num(msg.text, 1, 1000);
          if (n == null) return send(env, chatId, "الوزن لازم من 1 لـ 1000.");
          const d = { ...f.data, weight: Math.floor(n) };
          const id = "pr" + Date.now().toString(36);
          const count = (await fsQuery(env, "pkw_wheel_prizes", { limit: 50 })).length;
          await fsCreate(env, "pkw_wheel_prizes/" + id, {
            label_ar: d.label_ar, label_en: "", type: d.type || "none", percent: Number(d.percent) || 0, amount: 0, points: 0,
            weight: d.weight, winLimit: 0, perUserLimit: 0, stock: null, startsAt: null, endsAt: null, image: "", color: "#c9a227", active: true, order: count, createdAt: Date.now(),
          });
          await audit(env, fromId, "إضافة جائزة", d.label_ar);
          await flowClear(env, chatId);
          return done(env, fromId, chatId, `اتضافت جائزة <b>${esc(d.label_ar)}</b> (وزن ${d.weight})`, kb([[{ text: "العجلة", callback_data: "w:h" }]]));
        }
      }
      if (f.kind === "admin_add") {
        if (f.step === "id") {
          const id = String(msg.text || "").replace(/[^0-9]/g, "");
          if (id.length < 3) return send(env, chatId, "رقم تليجرام لازم أرقام بس.");
          if (same(id, await ownerId(env))) return send(env, chatId, "ده رقمك إنت — إنت المالك.");
          await flowSet(env, chatId, { kind: "admin_add", step: "name", data: { ...f.data, id } });
          return ask(env, chatId, "اسمه إيه؟ (زي ما تحب تناديه)", "محمد");
        }
        if (f.step === "name") {
          const name = text1(msg.text, 40);
          if (!name) return send(env, chatId, "الاسم لازم من 1 لـ 40 حرف.");
          const nf = { kind: "admin_add", step: "perms", data: { ...f.data, name } };
          await flowSet(env, chatId, nf);
          return adminAddPerms(env, chatId, nf);
        }
      }
      if (f.kind === "notif") {
        const d0 = f.data || {};
        if (f.step === "title") {
          const t = text1(msg.text, 60);
          if (!t) return send(env, chatId, "العنوان لازم من 1 لـ 60 حرف.");
          await flowSet(env, chatId, { kind: "notif", step: "body", data: { ...d0, title: t } });
          return ask(env, chatId, "نص الإشعار:", "خصم 20% على كل الملابس لحد بكرة");
        }
        if (f.step === "body") {
          const t = text1(msg.text, 200);
          if (!t) return send(env, chatId, "النص لازم من 1 لـ 200 حرف.");
          await flowSet(env, chatId, { kind: "notif", step: "link", data: { ...d0, body: t } });
          return ask(env, chatId, "لينك يفتح لما يدوس (أو «-» لو مفيش):", "/shop.html");
        }
        if (f.step === "link") {
          const raw = String(msg.text || "").trim();
          const url = raw === "-" ? "" : raw;
          if (url && !/^\/(?!\/)|^https?:\/\//.test(url)) return send(env, chatId, "اللينك لازم يبدأ بـ / أو https://");
          await flowSet(env, chatId, { kind: "notif", step: "aud", data: { ...d0, url } });
          return send(env, chatId, "هيبعت لمين؟", kb([[{ text: "👥 كل المسجلين", callback_data: "n:aud:all" }, { text: "👤 حساب واحد", callback_data: "n:aud:one" }]]));
        }
        if (f.step === "who") {
          const who = await resolveUid(env, msg.text);
          if (!who) return send(env, chatId, "مش لاقي الحساب ده.");
          const full = { ...d0, uid: who.uid, name: who.name };
          await flowSet(env, chatId, { kind: "notif", step: "confirm", data: full });
          return pushPreview(env, chatId, { data: full });
        }
      }
      if (f.kind === "ban_new") {
        const d0 = f.data || {};
        if (f.step === "value") {
          const key = banKey(d0.type, msg.text);
          if (!key) return send(env, chatId, d0.type === "phone" ? "رقم الموبايل لازم 11 رقم ويبدأ بـ 01." : d0.type === "email" ? "الإيميل مش صحيح." : "الـ uid لازم حروف وأرقام إنجليزي (4 على الأقل).");
          const exists = await fsGet(env, "pkw_bans/" + key);
          if (exists && banActive(exists)) {
            await flowClear(env, chatId);
            return send(env, chatId, `ده محظور بالفعل: <b>${esc(key)}</b>` + (exists.reason ? `\nالسبب: ${esc(exists.reason)}` : ""), kb([[{ text: "الحظر", callback_data: "b:l" }]]));
          }
          await flowSet(env, chatId, { kind: "ban_new", step: "reason", data: { ...d0, value: key } });
          return ask(env, chatId, "السبب (هيتسجل مع الحظر، أو «-» لو مش عايز):", "سبام في التقييمات");
        }
        if (f.step === "reason") {
          const r = String(msg.text || "").trim();
          const reason = r === "-" ? "" : text1(r, 100);
          if (r !== "-" && !reason) return send(env, chatId, "السبب لازم من 1 لـ 100 حرف، أو «-».");
          await flowSet(env, chatId, { kind: "ban_new", step: "days", data: { ...d0, reason } });
          return ask(env, chatId, "يحظر لمدة كام يوم؟ (0 = دائم)", "0");
        }
        if (f.step === "days") {
          const n = num(msg.text, 0, 3650);
          if (n == null) return send(env, chatId, "لازم رقم من 0 لـ 3650 (0 = دائم).");
          const until = n > 0 ? Date.now() + Math.floor(n) * 864e5 : 0;
          const nf = { kind: "ban_new", step: "confirm", data: { ...d0, until } };
          await flowSet(env, chatId, nf);
          return banConfirm(env, chatId, nf);
        }
      }
      if (f.kind === "grant_search") {
        await flowClear(env, chatId);
        return grantsScreen(env, chatId, null, 0, msg.text);
      }
      if (f.kind === "grant") {
        const d0 = f.data || {};
        if (f.step === "user") {
          const who = await resolveUid(env, msg.text);
          if (!who) return send(env, chatId, "مش لاقي العميل ده. جرّب رقم طلب أو موبايل أو uid.");
          await flowSet(env, chatId, { kind: "grant", step: "spins", data: { ...d0, uid: who.uid, name: who.name } });
          return ask(env, chatId, `تمام: <b>${esc(who.name)}</b>
كام محاولة إضافية؟`, "3");
        }
        if (f.step === "spins") {
          const n = num(msg.text, 1, 100);
          if (n == null) return send(env, chatId, "لازم رقم من 1 لـ 100.");
          await flowSet(env, chatId, { kind: "grant", step: "cool", data: { ...d0, extraSpins: Math.floor(n) } });
          return send(env, chatId, "يلغي التبريد بين المحاولات؟", kb([[{ text: "أيوه", callback_data: "wg:c:1" }, { text: "لأ", callback_data: "wg:c:0" }]]));
        }
        if (f.step === "days") {
          const n = num(msg.text, 0, 365);
          if (n == null) return send(env, chatId, "لازم رقم من 0 لـ 365 (0 = بدون انتهاء).");
          const expiresAt = n > 0 ? Date.now() + Math.floor(n) * 864e5 : 0;
          const full = { ...d0, expiresAt };
          await flowSet(env, chatId, { kind: "grant", step: "confirm", data: full });
          return send(env, chatId, `منح لـ <b>${esc(full.name || full.uid)}</b>
+${full.extraSpins} محاولة${full.noCooldown ? " · بدون تبريد" : ""}
${expiresAt ? "تنتهي " + new Date(expiresAt).toLocaleDateString("en-GB") : "بدون انتهاء"}`, kb([[{ text: "✅ امنح", callback_data: "wg:ok" }, { text: "إلغاء", callback_data: "wg:no" }]]));
        }
      }
      if (f.kind === "prize_field") {
        const max = f.field === "percent" ? 100 : 1000;
        const n = num(msg.text, 1, max);
        if (n == null) return send(env, chatId, f.field === "percent" ? "النسبة لازم من 1 لـ 100." : "الوزن لازم من 1 لـ 1000.");
        const pr = await fsGet(env, "pkw_wheel_prizes/" + f.id);
        if (!pr) { await flowClear(env, chatId); return send(env, chatId, "الجائزة مش موجودة."); }
        await fsPatch(env, "pkw_wheel_prizes/" + f.id, { [f.field]: Math.floor(n) });
        await audit(env, fromId, f.field === "percent" ? "تعديل نسبة جائزة" : "تعديل وزن جائزة", `${pr.label_ar || f.id}: ${n}`);
        await flowClear(env, chatId);
        return done(env, fromId, chatId, `${esc(pr.label_ar || f.id)} — ${f.field === "percent" ? "النسبة" : "الوزن"} ${Math.floor(n)}`, kb([[{ text: "الجائزة", callback_data: "w:p:" + f.id }]]));
      }
      if (f.kind === "wheel_time") {
        const m = /^(\d{1,2}):(\d{2})$/.exec(String(msg.text || "").trim());
        if (!m) return send(env, chatId, "اكتب الوقت بصيغة 18:30.");
        const mins = Number(m[1]) * 60 + Number(m[2]);
        if (mins > 1439) return send(env, chatId, "وقت غير صحيح.");
        const cfg = (await fsGet(env, "pkw_wheel_config/main")) || {};
        const win = { ...(cfg.window || {}), on: true, daily: true, dailyFrom: f.step === "from" ? mins : Number((cfg.window || {}).dailyFrom ?? 1080), dailyTo: f.step === "to" ? mins : Number((cfg.window || {}).dailyTo ?? 1380), tzOffsetMinutes: 120 };
        await fsPatch(env, "pkw_wheel_config/main", { window: win, updatedAt: Date.now(), updatedBy: "bot:" + fromId });
        await audit(env, fromId, "تعديل وقت العجلة", `${f.step}=${mins}`);
        await flowClear(env, chatId);
        return done(env, fromId, chatId, "اتحفظ وقت العجلة", kb([[{ text: "العجلة", callback_data: "w:h" }]]));
      }
    } catch (e) {
      console.log("flow_fail", e.message);
      await flowClear(env, chatId);
      return send(env, chatId, "حصل خطأ في الخطوة دي. ابدأ من الأول.");
    }
  }
  return send(env, chatId, "مش فاهم. /start للقائمة");
}

/* ============================ الأزرار ============================ */
async function onCallback(env, cq, fromId) {
  const chatId = cq.message && cq.message.chat ? cq.message.chat.id : fromId;
  const messageId = cq.message ? cq.message.message_id : null;
  const d = String(cq.data || "");
  const who = await permsOf(env, fromId);
  if (!who.owner && !who.perms.length) { await denyLog(env, fromId, "callback: " + d.slice(0, 40)); await answer(env, cq.id, "غير مسموح"); return; }
  try {
    const need = permFor(d);
    if (need && !(await allowed(env, fromId, need === "owner" ? null : need))) {
      await denyLog(env, fromId, "callback: " + d.slice(0, 40));
      await answer(env, cq.id, "مش مسموح لك بالإجراء ده");
      return;
    }
    if (need === "owner" && !(await permsOf(env, fromId)).owner) { await denyLog(env, fromId, "callback: " + d.slice(0, 40)); await answer(env, cq.id, "ده للمالك بس"); return; }
    await answer(env, cq.id);

    if (d === "m:home") return dashboardScreen(env, chatId, messageId, fromId);
    if (d === "lg:l") return logScreen(env, chatId, messageId);
    if (d === "lg:x") return;
    if (d === "fin:h") return financeScreen(env, chatId, messageId);
    if (d === "sec:h") { if (!(await permsOf(env, fromId)).owner) { await denyLog(env, fromId, "callback: sec:h"); return answer(env, cq.id, "ده للمالك بس"); } return secScreen(env, chatId, messageId); }
    if (d === "st:h") return statsScreen(env, chatId, messageId);
    if (d === "st:sum") return dailySummary(env, chatId, messageId);

    /* الزوار */
    if (d === "v:h") return visitsScreen(env, chatId, messageId);
    if (d === "v:x") return;

    /* الحظر */
    if (d === "b:l") return bansScreen(env, chatId, messageId);
    if (d === "b:n") return send(env, chatId, "تحظر بإيه؟", kb([
      [{ text: "📱 رقم موبايل", callback_data: "b:t:phone" }, { text: "🆔 uid", callback_data: "b:t:uid" }],
      [{ text: "✉️ إيميل", callback_data: "b:t:email" }],
    ]));
    if (d.startsWith("b:t:")) return banAskValue(env, chatId, d.slice(4));
    if (d === "b:no") { await flowClear(env, chatId); return bansScreen(env, chatId, messageId); }
    if (d === "b:ok") {
      const f = await flowTake(env, chatId, "ban_new");
      if (!f || f.step !== "confirm") return send(env, chatId, "الخطوة انتهت — ابدأ من الأول.");
      const d0 = f.data || {};
      const key = banKey(d0.type, d0.value);
      if (!key) { await flowClear(env, chatId); return send(env, chatId, "القيمة مش صحيحة، ابدأ من الأول."); }
      const exists = await fsGet(env, "pkw_bans/" + key);
      if (exists && banActive(exists)) { await flowClear(env, chatId); return send(env, chatId, `ده محظور بالفعل: <b>${esc(key)}</b>`, kb([[{ text: "الحظر", callback_data: "b:l" }]])); }
      /* لو القيمة بتاعة حساب مسجل، الحظر يتكتب على كل مفاتيحه (uid + موبايل + إيميل) */
      const acct = await resolveAccount(env, key);
      if (acct) {
        await banAccount(env, fromId, acct, d0.reason || "من البوت");
      } else {
        const doc = { type: d0.type, value: key, reason: d0.reason || "", by: "bot:" + fromId, at: Date.now() };
        if (Number(d0.until || 0)) doc.until = Number(d0.until);
        await fsUpsert(env, "pkw_bans/" + key, doc);
        await audit(env, fromId, "حظر عميل", `${key}${d0.reason ? " · " + d0.reason : ""}`);
      }
      await flowClear(env, chatId);
      await done(env, fromId, chatId, `اتحظر <b>${esc(key)}</b>` + (Number(d0.until || 0) ? `\nلحد ${clock(d0.until)}` : "\nدائم"), kb([[{ text: "الحظر", callback_data: "b:l" }]]));
      return bansScreen(env, chatId, messageId);
    }
    if (d.startsWith("b:ux:")) {
      const key = d.slice(5);
      const b = await fsGet(env, "pkw_bans/" + key);
      await fsDelete(env, "pkw_bans/" + key);
      await audit(env, fromId, "رفع حظر", key);
      await done(env, fromId, chatId, `اترفع الحظر عن <b>${esc(key)}</b>` + (b && b.reason ? `\nكان السبب: ${esc(b.reason)}` : ""));
      return bansScreen(env, chatId, messageId);
    }
    if (d.startsWith("b:u:")) {
      const key = d.slice(4);
      return edit(env, chatId, messageId, `ترفع الحظر عن <b>${esc(key)}</b>؟`, kb([[{ text: "🗑️ أيوه", callback_data: "b:ux:" + key }, { text: "رجوع", callback_data: "b:v:" + key }]]));
    }
    if (d.startsWith("b:v:")) return banDetail(env, chatId, messageId, d.slice(4));
    if (d.startsWith("bu:")) {
      const uid = d.slice(3);
      const exists = await fsGet(env, "pkw_bans/" + uid);
      if (exists && banActive(exists)) return send(env, chatId, `ده محظور بالفعل: <b>${esc(uid)}</b>`, kb([[{ text: "الحظر", callback_data: "b:l" }]]));
      await flowSet(env, chatId, { kind: "ban_new", step: "reason", data: { type: "uid", value: uid } });
      return ask(env, chatId, `حظر الحساب <code>${esc(uid)}</code> — السبب؟ (أو «-»)` , "طلب وهمي");
    }
    if (d.startsWith("ub:")) {
      const u = await resolveAccount(env, d.slice(3));
      if (!u) return send(env, chatId, "الحساب مش موجود.");
      await unbanAccount(env, fromId, u);
      return userCard(env, chatId, messageId, u.id);
    }

    /* الإشعارات */
    if (d === "n:h") return notifyScreen(env, chatId, messageId);
    if (d === "n:new") {
      const subs = await pushSubs(env);
      if (!subs.length) return send(env, chatId, NO_SUBS, kb([[{ text: "🔔 الإشعارات", callback_data: "n:h" }], [back("m:home", "🏠 القائمة")]]));
      await flowSet(env, chatId, { kind: "notif", step: "title", data: {} });
      return ask(env, chatId, `عنوان الإشعار (هيبعت لـ ${subs.length} جهاز):`, "خصم النهاردة");
    }
    if (d === "n:no") { await flowClear(env, chatId); return notifyScreen(env, chatId, messageId); }
    if (d === "n:aud:all") {
      const f = await flowTake(env, chatId, "notif");
      if (!f || f.step !== "aud") return send(env, chatId, "الخطوة انتهت — ابدأ من الأول.");
      await flowSet(env, chatId, { kind: "notif", step: "confirm", data: { ...f.data, audience: "all" } });
      return pushPreview(env, chatId, { data: { ...f.data, audience: "all" } });
    }
    if (d === "n:aud:one") {
      const f = await flowTake(env, chatId, "notif");
      if (!f || f.step !== "aud") return send(env, chatId, "الخطوة انتهت — ابدأ من الأول.");
      await flowSet(env, chatId, { kind: "notif", step: "who", data: { ...f.data, audience: "one" } });
      return ask(env, chatId, "مين الحساب؟ اكتب رقم الموبايل أو uid:", "01012345678");
    }
    if (d === "n:ok") {
      const f = await flowTake(env, chatId, "notif");
      if (!f || f.step !== "confirm") return send(env, chatId, "الخطوة انتهت — ابدأ من الأول.");
      await flowClear(env, chatId);
      return pushSend(env, fromId, chatId, messageId, f.data);
    }

    /* الإدمنز */
    if (d === "ad:l") return adminsScreen(env, chatId, messageId);
    if (d === "ad:n") { await flowSet(env, chatId, { kind: "admin_add", step: "id", data: { perms: [] } }); return ask(env, chatId, "رقم تليجرام للإدمن الجديد (أرقام بس):", "123456789"); }
    if (d === "ad:no") { await flowClear(env, chatId); return adminsScreen(env, chatId, messageId); }
    if (d === "ad:np:") return;
    if (d.startsWith("ad:np:")) {
      const perm = d.slice(6);
      if (!PERMS[perm]) return;
      const f = await flowTake(env, chatId, "admin_add");
      if (!f || f.step !== "perms") return send(env, chatId, "الخطوة انتهت — ابدأ من الأول.");
      const cur = Array.isArray(f.data.perms) ? f.data.perms.slice() : [];
      const next = cur.includes(perm) ? cur.filter((x) => x !== perm) : cur.concat(perm);
      await flowSet(env, chatId, { kind: "admin_add", step: "perms", data: { ...f.data, perms: next } });
      return adminAddPerms(env, chatId, { data: { ...f.data, perms: next } });
    }
    if (d === "ad:ok") {
      const f = await flowTake(env, chatId, "admin_add");
      if (!f || f.step !== "perms") return send(env, chatId, "الخطوة انتهت — ابدأ من الأول.");
      const perms = (f.data.perms || []).filter((x) => PERMS[x]);
      if (!perms.length) return send(env, chatId, "اختار صلاحية واحدة على الأقل.");
      await fsCreate(env, "pkw_bot_admins/" + f.data.id, { name: f.data.name, perms, active: true, addedBy: "bot:" + fromId, addedAt: Date.now() });
      await audit(env, fromId, "إضافة إدمن", `${f.data.name} (${f.data.id}): ${perms.join(",")}`);
      await flowClear(env, chatId);
      return done(env, fromId, chatId, `بقى إدمن: <b>${esc(f.data.name)}</b> — ${esc(perms.map((k) => PERMS[k]).join("، "))}`, kb([[{ text: "الإدمنز", callback_data: "ad:l" }]]));
    }
    if (d.startsWith("ad:t:")) {
      const [, , id, perm] = d.split(":");
      if (!PERMS[perm]) return;
      const a = await adminDoc(env, id);
      if (!a) return send(env, chatId, "الإدمن مش موجود.");
      const cur = Array.isArray(a.perms) ? a.perms.slice() : [];
      const next = cur.includes(perm) ? cur.filter((x) => x !== perm) : cur.concat(perm);
      await fsPatch(env, "pkw_bot_admins/" + id, { perms: next });
      await audit(env, fromId, "تعديل صلاحيات إدمن", `${a.name || id}: ${next.join(",") || "بدون"}`, { before: (Array.isArray(a.perms) ? a.perms.join(",") : ""), after: next.join(",") });
      return adminDetail(env, chatId, messageId, id);
    }
    if (d.startsWith("ad:delx:")) {
      const id = d.slice(8);
      const a = await adminDoc(env, id);
      await fsDelete(env, "pkw_bot_admins/" + id);
      await audit(env, fromId, "إزالة إدمن", (a && a.name) || id);
      return adminsScreen(env, chatId, messageId);
    }
    if (d.startsWith("ad:del:")) {
      const id = d.slice(7);
      const a = await adminDoc(env, id);
      return edit(env, chatId, messageId, `إزالة <b>${esc((a && a.name) || id)}</b> من الإدمنز؟`, kb([[{ text: "🗑️ أيوه", callback_data: "ad:delx:" + id }, { text: "رجوع", callback_data: "ad:" + id }]]));
    }
    if (d.startsWith("ad:")) return adminDetail(env, chatId, messageId, d.slice(3));

    /* منح العجلة */
    if (d === "wg:c:1" || d === "wg:c:0") {
      const f = await flowTake(env, chatId, "grant");
      if (!f || f.step !== "cool") return send(env, chatId, "الخطوة انتهت — ابدأ من الأول.");
      const nf = { kind: "grant", step: "days", data: { ...f.data, noCooldown: d.endsWith("1") } };
      await flowSet(env, chatId, nf);
      return ask(env, chatId, "تنتهي بعد كام يوم؟ (0 = بدون انتهاء)", "0");
    }
    if (d === "wg:l") return grantsScreen(env, chatId, messageId, 0, "");
    if (d.startsWith("wg:l:")) return grantsScreen(env, chatId, messageId, d.slice(5), "");
    if (d === "wg:q") { await flowSet(env, chatId, { kind: "grant_search" }); return ask(env, chatId, "اكتب اسم العميل أو رقم الموبايل:", "منة"); }
    if (d.startsWith("wg:gr:")) {
      const uid = d.slice(6);
      const u = await fsGet(env, "pkw_users/" + uid);
      await flowSet(env, chatId, { kind: "grant", step: "spins", data: { uid, name: (u && (u.name || u.phone)) || uid } });
      return ask(env, chatId, `كام محاولة إضافية لـ <b>${esc((u && (u.name || u.phone)) || uid)}</b>؟`, "3");
    }
    if (d === "wg:n") { await flowSet(env, chatId, { kind: "grant", step: "user", data: {} }); return ask(env, chatId, "مين العميل؟ اكتب رقم الطلب (PKW-…) أو رقم الموبايل أو uid:", "PKW-XXXX"); }
    if (d === "wg:no") { await flowClear(env, chatId); return grantsScreen(env, chatId, messageId); }
    if (d === "wg:ok") {
      const f = await flowTake(env, chatId, "grant");
      if (!f || f.step !== "confirm") return send(env, chatId, "الخطوة انتهت — ابدأ من الأول.");
      const d0 = f.data;
      await fsUpsert(env, "pkw_wheel_grants/" + d0.uid, {
        extraSpins: Number(d0.extraSpins) || 0, noCooldown: !!d0.noCooldown,
        expiresAt: Number(d0.expiresAt) || 0, grantedBy: "bot:" + fromId, createdAt: Date.now(),
      });
      await audit(env, fromId, "منح محاولات عجلة", `${d0.uid}: +${d0.extraSpins}${d0.noCooldown ? " بدون تبريد" : ""}`);
      await flowClear(env, chatId);
      return done(env, fromId, chatId, `اتمنح <b>${d0.extraSpins}</b> محاولة${d0.noCooldown ? " وبدون تبريد" : ""} لـ <code>${esc(d0.uid)}</code>` + (d0.expiresAt ? `
تنتهي ${new Date(d0.expiresAt).toLocaleDateString("en-GB")}` : ""), kb([[{ text: "المنح", callback_data: "wg:l" }]]));
    }
    if (d.startsWith("wg:delx:")) {
      const uid = d.slice(8);
      await fsDelete(env, "pkw_wheel_grants/" + uid);
      await audit(env, fromId, "إلغاء منح محاولات", uid);
      return grantsScreen(env, chatId, messageId);
    }
    if (d.startsWith("wg:del:")) {
      const uid = d.slice(7);
      return edit(env, chatId, messageId, `إلغاء منح <code>${esc(uid)}</code>؟`, kb([[{ text: "🗑️ أيوه", callback_data: "wg:delx:" + uid }, { text: "رجوع", callback_data: "wg:g:" + uid }]]));
    }
    if (d.startsWith("wg:g:")) return grantDetail(env, chatId, messageId, d.slice(5));

    /* الطلبات */
    if (d.startsWith("o:l:")) { const [, , status, page] = d.split(":"); return ordersScreen(env, chatId, messageId, status || "", page); }
    if (d === "o:q") { await flowSet(env, chatId, { kind: "order_search" }); return ask(env, chatId, "اكتب رقم الطلب أو رقم الموبايل أو اسم العميل:", "PKW-XXXX"); }
    if (d.startsWith("os:")) { const [, code, status] = d.split(":"); if (status === "cancelled") return edit(env, chatId, messageId, `إلغاء الطلب <b>${esc(code)}</b>؟ هيرجّع الكميات للمخزون.`, kb([[{ text: "❌ أيوه الغيه", callback_data: "ocy:" + code }, { text: "رجوع", callback_data: "o:" + code }]])); return setOrderStatus(env, fromId, chatId, messageId, code, status); }
    if (d.startsWith("ocy:")) {
      const code = d.slice(4);
      await flowSet(env, chatId, { kind: "cancel_reason", step: "reason", code });
      return ask(env, chatId, `سبب إلغاء الطلب <code>${esc(code)}</code>؟ (اكتب «-» لو بدون سبب)`, "العميل طلب الإلغاء");
    }
    if (d.startsWith("ocr:")) { const c0 = d.slice(4); return edit(env, chatId, messageId, `إلغاء الطلب <b>${esc(c0)}</b>؟ هيرجّع الكميات للمخزون.`, kb([[{ text: "❌ أيوه الغيه", callback_data: "ocy:" + c0 }, { text: "رجوع", callback_data: "o:" + c0 }]])); }
    if (d.startsWith("oc:")) {
      const code = d.slice(3);
      return edit(env, chatId, messageId, `إلغاء الطلب <b>${esc(code)}</b>؟`, kb([[{ text: "❌ أيوه الغيه", callback_data: "ocy:" + code }, { text: "رجوع", callback_data: "o:" + code }]]));
    }
    if (d.startsWith("o:")) return orderDetail(env, chatId, messageId, d.slice(2));

    /* المنتجات */
    if (d === "dash") return dashboardScreen(env, chatId, messageId, fromId);
    if (d === "pnd:h") return pandaScreen(env, chatId, messageId);
    if (d === "pnd:on" || d === "pnd:pos" || d === "pnd:size" || d === "pnd:anim" || d === "pnd:snd") {
      const cfg = (await fsGet(env, "pkw_public/config")) || {};
      const p = { ...(cfg.panda || {}) };
      if (d === "pnd:on") p.on = !(p.on === true);
      if (d === "pnd:pos") p.position = p.position === "left" ? "right" : "left";
      if (d === "pnd:size") p.size = p.size === "small" ? "large" : p.size === "large" ? "" : "small";
      if (d === "pnd:anim") p.animate = p.animate === false;
      if (d === "pnd:snd") p.sound = !(p.sound === true);
      await fsPatch(env, "pkw_public/config", { panda: p });
      await audit(env, fromId, "إعداد الباندا", d.slice(4) + " → " + JSON.stringify({ on: p.on, pos: p.position, size: p.size, anim: p.animate, snd: p.sound }));
      return pandaScreen(env, chatId, messageId);
    }
    if (d === "pnd:g") {
      await flowSet(env, chatId, { kind: "setting", step: "panda_greeting", field: "panda_greeting" });
      return ask(env, chatId, "الباندا تقول إيه للزائر أول ما يدخل؟", "أهلاً بيك في باندا 🐼 عندنا أحلى ملابس أطفال");
    }
    if (d === "pnd:seas") return pandaSeasonal(env, chatId, messageId);
    if (d === "pnd:snew") {
      await flowSet(env, chatId, { kind: "pnd_seasonal", step: "from" });
      return ask(env, chatId, "الرسالة الموسمية تبدأ من تاريخ؟ <code>2026-12-20</code>", "2026-12-20");
    }
    if (d.startsWith("pnd:sdel:")) {
      const i = Number(d.slice(9));
      const cfg = (await fsGet(env, "pkw_public/config")) || {};
      const p = { ...(cfg.panda || {}) };
      const list = Array.isArray(p.seasonal) ? p.seasonal.slice() : [];
      list.splice(i, 1);
      p.seasonal = list;
      await fsPatch(env, "pkw_public/config", { panda: p });
      await audit(env, fromId, "حذف رسالة موسمية", String(i));
      return pandaSeasonal(env, chatId, messageId);
    }
    if (d === "ai:h") return assistantScreen(env, chatId, messageId);
    if (d === "ai:top") return aiTopProblems(env, chatId);
    if (d === "ai:sum") return aiSummary(env, chatId);
    if (d === "ai:cmp") return complaintsScreen(env, chatId, messageId, 0);
    if (d === "ai:order") {
      await flowSet(env, chatId, { kind: "ai_order", step: "q" });
      return ask(env, chatId, "ابعت كود الطلب (PKW-XXXX) أو رقم موبايل العميل:", "PKW-1234AB");
    }
    if (d === "ai:rep") return repliesScreen(env, chatId, messageId);
    if (d === "ai:rn") {
      await flowSet(env, chatId, { kind: "ai_reply_new", step: "text" });
      return ask(env, chatId, "نص الرد الجاهز:", "شكراً لتواصلك — بنتابع طلبك وهرجعلك بالتفاصيل.");
    }
    if (d.startsWith("ai:rc:")) {
      const r = await fsGet(env, "pkw_replies/" + d.slice(6));
      if (!r) return send(env, chatId, "الرد مش موجود.");
      await flowSet(env, chatId, { kind: "ai_send_reply", step: "who", text: r.text });
      return ask(env, chatId, "تبعت الرد ده لمين؟ اكتب إيميل أو رقم العميل:", "01xxxxxxxxx");
    }
    if (d === "s:orders") {
      const cfg = (await fsGet(env, "pkw_public/config")) || {};
      const next = !(cfg.ordersClosed === true);
      await fsPatch(env, "pkw_public/config", { ordersClosed: next });
      await audit(env, fromId, next ? "قفل استقبال الطلبات" : "فتح استقبال الطلبات", "");
      return settingsScreen(env, chatId, messageId);
    }
    if (d === "s:panda") {
      const cfg = (await fsGet(env, "pkw_public/config")) || {};
      const panda = { ...(cfg.panda || {}) };
      panda.on = !(panda.on === true);
      await fsPatch(env, "pkw_public/config", { panda });
      await audit(env, fromId, panda.on ? "تشغيل شخصية الباندا" : "إيقاف شخصية الباندا", "");
      return settingsScreen(env, chatId, messageId);
    }
    if (d === "s:pmsg") {
      await flowSet(env, chatId, { kind: "setting", step: "panda_greeting", field: "panda_greeting" });
      return ask(env, chatId, "الباندا تقول إيه للزائر أول ما يدخل؟", "أهلاً بيك في باندا 🐼 عندنا أحلى ملابس أطفال");
    }
    if (d === "s:emaint") {
      await flowSet(env, chatId, { kind: "setting", step: "maint", field: "maintenanceMsg" });
      return ask(env, chatId, "رسالة الصيانة اللي الزائر يشوفها:", "بنظبط المتجر — راجعين بعد شوية 🐼");
    }
    if (d === "fin:add") {
      await flowSet(env, chatId, { kind: "expense", step: "amount" });
      return ask(env, chatId, "قيمة المصروف بالجنيه؟", "250");
    }
    if (d === "fin:csv") {
      const { csv, count } = await ordersCsv(env);
      if (!count) return send(env, chatId, "مفيش طلبات تتصدّر.");
      const stamp = new Date().toISOString().slice(0, 10);
      const r = await tgDocument(env, chatId, `panda-orders-${stamp}.csv`, csv, `طلبات المتجر — ${count} طلب`);
      if (!r.ok) return send(env, chatId, "مقدرتش أبعت الملف، جرب تاني.");
      await audit(env, fromId, "تصدير CSV", `${count} طلب`);
      return;
    }
    if (d === "n:sch") {
      const f = await flowTake(env, chatId, "notif");
      if (!f || !f.data) return send(env, chatId, "الإشعار ضاع، ابدأ من الأول.");
      await flowSet(env, chatId, { kind: "notif_sch", step: "when", data: f.data });
      return ask(env, chatId, "امتى يتبعت؟ اكتب <code>2026-12-25 21:00</code> (وقت القاهرة):", "2026-12-25 21:00");
    }
    if (d === "cmp:l:0") return complaintsScreen(env, chatId, messageId, 0);
    if (d.startsWith("cmp:l:")) return complaintsScreen(env, chatId, messageId, d.slice(6));
    if (d.startsWith("cmp:r:")) {
      await flowSet(env, chatId, { kind: "cmp_reply", step: "text", id: d.slice(6) });
      return ask(env, chatId, "اكتب الرد اللي يتبعت للعميل:", "شكراً لتواصلك — بنحل المشكلة دلوقتي");
    }
    if (d.startsWith("cmp:s:")) {
      const id = d.slice(6);
      const c = await fsGet(env, "pkw_complaints/" + id);
      if (!c) return send(env, chatId, "الشكوى مش موجودة.");
      const next = (c.status === "done") ? "new" : "done";
      await fsPatch(env, "pkw_complaints/" + id, { status: next, statusAt: Date.now() });
      await audit(env, fromId, next === "done" ? "شكوى اتحلت" : "شكوى رجعت جديدة", id);
      return complaintDetail(env, chatId, messageId, id);
    }
    if (d.startsWith("cmp:d:")) {
      const id = d.slice(6);
      await fsDelete(env, "pkw_complaints/" + id);
      await audit(env, fromId, "حذف شكوى", id);
      return complaintsScreen(env, chatId, messageId, 0);
    }
    if (d.startsWith("cmp:")) return complaintDetail(env, chatId, messageId, d.slice(4));
    if (d === "w:spins") {
      await flowSet(env, chatId, { kind: "wheel_spins", step: "spins" });
      return ask(env, chatId, "كام محاولة لكل عميل في الفترة؟ (0 = مقفولة)", "1");
    }
    if (d === "w:guar") {
      const cfg = (await fsGet(env, "pkw_wheel_config/main")) || {};
      const g = cfg.guaranteed || {};
      const prizes = (await fsQuery(env, "pkw_wheel_prizes", { limit: 50 })).sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
      const rows = prizes.slice(0, 10).map((p) => [{ text: clip(`${g.prizeId === p.id ? "🎯 " : ""}${p.label_ar || p.id}`, 50), callback_data: "w:gset:" + p.id }]);
      rows.push([{ text: "🧹 شيل الجائزة المضمونة", callback_data: "w:gclr" }]);
      rows.push([back("w:h", "⬅️ العجلة")]);
      return edit(env, chatId, messageId, `🎁 <b>الجائزة المضمونة</b>\n${g.prizeId ? `دلوقتي: ${esc(g.prizeId)} (لكل عميل مرة)` : "مفيش"}\nاختار جائزة تتضمن لكل عميل مرة واحدة:`, kb(rows));
    }
    if (d.startsWith("w:gset:")) {
      const pid = d.slice(7);
      const cfg = (await fsGet(env, "pkw_wheel_config/main")) || {};
      await fsPatch(env, "pkw_wheel_config/main", { guaranteed: { ...(cfg.guaranteed || {}), prizeId: pid, at: Date.now() } });
      await audit(env, fromId, "جائزة مضمونة", pid);
      return send(env, chatId, `🎁 الجائزة المضمونة بقت: <b>${esc(pid)}</b> — كل عميل بياخدها مرة واحدة.`, kb([[back("w:h", "⬅️ العجلة")]]));
    }
    if (d === "w:gclr") {
      await fsPatch(env, "pkw_wheel_config/main", { guaranteed: {} });
      await audit(env, fromId, "إلغاء الجائزة المضمونة", "");
      return wheelScreen(env, chatId, messageId);
    }
    if (d === "w:winners") {
      const spins = await fsQuery(env, "pkw_wheel_spins", { limit: 40, orderBy: "at", dir: "DESCENDING" });
      const won = spins.filter((x) => x && x.prizeId && x.prizeId !== "none" && Number(x.points || 0) >= 0);
      const rows = won.slice(0, 12).map((x) => [{ text: clip(`${clock(Number(x.at) || 0)} · ${x.prizeLabel || x.prizeId} · ${x.uid || ""}`, 58), callback_data: "w:winners" }]);
      rows.push([back("w:h", "⬅️ العجلة")]);
      return edit(env, chatId, messageId, won.length ? `🏆 <b>آخر الفائزين</b> (${won.length})` : "🏆 لسه مفيش فائزين.", kb(rows));
    }
    if (d === "w:dates") {
      const cfg = (await fsGet(env, "pkw_wheel_config/main")) || {};
      const w = cfg.window || {};
      const fmt = (ms) => (Number(ms) ? clock(Number(ms)) : "مفتوح");
      return edit(env, chatId, messageId,
        `🗓️ <b>مدة المسابقة</b>\nمن: ${fmt(w.fromAt)}\nلحد: ${fmt(w.toAt)}`,
        kb([[{ text: "🗓️ تحديد البداية", callback_data: "w:wfrom2" }], [{ text: "🏁 تحديد النهاية", callback_data: "w:wto2" }],
            [{ text: "♾️ إلغاء المدة (مفتوح)", callback_data: "w:wclear" }], [back("w:h", "⬅️ العجلة")]]));
    }
    if (d === "w:wfrom2" || d === "w:wto2") {
      await flowSet(env, chatId, { kind: "wheel_dates", step: d === "w:wfrom2" ? "from" : "to" });
      return ask(env, chatId, `اكتب التاريخ والوقت بصيغة <code>2026-12-25 21:00</code> (أو «-» للمسح):`, "2026-12-25 21:00");
    }
    if (d === "w:wclear") {
      const cfg = (await fsGet(env, "pkw_wheel_config/main")) || {};
      const w = { ...(cfg.window || {}) };
      delete w.fromAt; delete w.toAt;
      await fsPatch(env, "pkw_wheel_config/main", { window: w });
      await audit(env, fromId, "إلغاء مدة المسابقة", "مفتوح");
      return wheelScreen(env, chatId, messageId);
    }
    if (d.startsWith("w:pn:")) {
      await flowSet(env, chatId, { kind: "wheel_name", step: "name", id: d.slice(5) });
      return ask(env, chatId, "الاسم الجديد للجائزة:", "خصم 10%");
    }
    if (d.startsWith("w:pi:")) {
      await flowSet(env, chatId, { kind: "wheel_img", step: "img", id: d.slice(5) });
      return ask(env, chatId, "رابط صورة الجائزة (أو «-» لمسحها):", "https://…");
    }
    if (d.startsWith("pnt:")) {
      const u = await fsGet(env, "pkw_users/" + d.slice(4));
      if (!u) return send(env, chatId, "الحساب مش موجود.");
      await flowSet(env, chatId, { kind: "points", step: "amount", uid: u.id });
      return ask(env, chatId, `كام نقطة لـ <b>${esc(u.name || u.id)}</b>؟ (مثال: +10 أو -5)`, "+10");
    }
    if (d.startsWith("umsg:")) {
      const u = await fsGet(env, "pkw_users/" + d.slice(5));
      if (!u) return send(env, chatId, "الحساب مش موجود.");
      await flowSet(env, chatId, { kind: "umsg", step: "text", uid: u.id });
      return ask(env, chatId, `اكتب الرسالة اللي تتبعت لـ <b>${esc(u.name || u.id)}</b> على موبايله:`, "عرض خاص ليك النهاردة 🐼");
    }
    if (d.startsWith("c:who0:")) {
      const code = d.slice(7);
      await fsPatch(env, "pkw_coupons/" + code, { forUids: [], forPhones: [] });
      await audit(env, fromId, "إلغاء تخصيص كوبون", code);
      return couponDetail(env, chatId, messageId, code);
    }
    if (d.startsWith("c:who:")) {
      const code = d.slice(6);
      const users = (await fsQuery(env, "pkw_users", { limit: 300 })).slice(0, 40);
      const rows = users.map((u) => [{ text: clip(`${u.name || u.email || u.id}${u.phone ? " · " + u.phone : ""}`, 55), callback_data: `c:wa:${code}:${u.id}` }]);
      rows.push([back("c:" + code, "⬅️ الكوبون")]);
      return edit(env, chatId, messageId, `👥 <b>مين يستخدم ${esc(code)}؟</b>\nاختار عميل يتضاف للقائمة:`, kb(rows));
    }
    if (d.startsWith("c:wa:")) {
      const [, , code, uid] = d.split(":");
      const c = await fsGet(env, "pkw_coupons/" + code);
      const u = await fsGet(env, "pkw_users/" + uid);
      if (!c || !u) return send(env, chatId, "مش موجود.");
      const list = Array.isArray(c.forUids) ? c.forUids.slice(0, 200) : [];
      if (!list.includes(uid)) list.push(uid);
      await fsPatch(env, "pkw_coupons/" + code, { forUids: list });
      await audit(env, fromId, "تخصيص كوبون", `${code} → ${u.name || uid}`);
      return couponDetail(env, chatId, messageId, code);
    }
    if (d.startsWith("rdm:")) {
      const u = await fsGet(env, "pkw_users/" + d.slice(4));
      if (!u) return send(env, chatId, "الحساب مش موجود.");
      await flowSet(env, chatId, { kind: "redeem", step: "points", uid: u.id });
      return ask(env, chatId, `كام نقطة تصرفها لـ <b>${esc(u.name || u.id)}</b>؟ (عنده ${Number(u.points || 0)} نقطة · كل ١٠٠ نقطة = ٥٪)`, "100");
    }
    if (d.startsWith("c:send:")) {
      const code = d.slice(7);
      const subs = await pushSubs(env);
      if (!subs.length) return send(env, chatId, NO_SUBS, kb([[back("c:l")]]));
      let ok = 0;
      for (const sub of subs.slice(0, 200)) { try { await sendPush(env, sub, { title: "🐼 عرض من Panda Kids Wear", body: `استخدم كود ${code} واستفيد بالخصم`, url: "/shop.html", tag: "offer-" + code }); ok++; } catch (e) {} }
      await audit(env, fromId, "بث عرض", `${code} · ${ok} جهاز`);
      return send(env, chatId, `📣 العرض ${esc(code)} اتبعت لـ ${ok} جهاز`, kb([[{ text: "🎟️ الكوبون", callback_data: "c:" + code }], [back("m:home", "🏠 القائمة")]]));
    }
    if (d.startsWith("pfeat:")) {
      const pid = d.slice(6);
      const pr = await fsGet(env, "pkw_products/" + pid);
      if (!pr) return send(env, chatId, "المنتج مش موجود.");
      const next = !pr.featured;
      await fsPatch(env, "pkw_products/" + pid, { featured: next });
      await audit(env, fromId, next ? "منتج مميز" : "شيل التمييز", pr.name_ar || pid);
      return productDetail(env, chatId, messageId, pid);
    }
    if (d.startsWith("p:l:")) { const [, , filter, page] = d.split(":"); return productsScreen(env, chatId, messageId, filter || "all", page); }
    if (d === "pa:s") return photoFlowStart(env, chatId);
    if (d === "pa:no") { await flowClear(env, chatId); return productsScreen(env, chatId, messageId, "all", 0); }
    if (d === "pa:ok") {
      const f = await flowTake(env, chatId, "product_new");
      if (!f || f.step !== "confirm") return send(env, chatId, "الخطوة انتهت — ابدأ من الأول.");
      return createProduct(env, fromId, chatId, messageId, f.data);
    }
    if (d.startsWith("pa:bl:")) {
      const pid = d.slice(6);
      const pr = await fsGet(env, "pkw_products/" + pid);
      if (!pr) return send(env, chatId, "المنتج مش موجود.");
      const sent = await pushAll(env, "🐼 جديد في باندا", `${pr.name_ar} — ${money(pr.price)}`, "product.html?id=" + pid);
      await audit(env, fromId, "إشعار منتج جديد", `${pr.name_ar} · ${sent} جهاز`);
      return edit(env, chatId, messageId, sent ? `📣 اتبعت لـ <b>${sent}</b> جهاز` : "مفيش عملاء مفعّلين إشعارات.", kb([[{ text: "المنتج", callback_data: "p:" + pid }]]));
    }
    if (d.startsWith("pac:")) {
      const catId = d.slice(4);
      const f = await flowTake(env, chatId, "product_new");
      if (!f || f.step !== "cat") return send(env, chatId, "الخطوة انتهت — ابدأ من الأول.");
      const cat = await fsGet(env, "pkw_categories/" + catId);
      if (!cat) return send(env, chatId, "التصنيف مش موجود.");
      await flowSet(env, chatId, { kind: "product_new", step: "sizes", data: { ...f.data, cat: catId } });
      return ask(env, chatId, "المقاسات مفصولة بفاصلة (مثال: 1,2,3,4) أو «-» لو مفيش:", "1,2,3,4");
    }
    if (d.startsWith("px:")) {
      const idx = Number(d.slice(3));
      const p = (await allProducts(env))[idx];
      if (!p) return send(env, chatId, "المنتج مش موجود.");
      return productDetail(env, chatId, messageId, p.id);
    }
    if (d.startsWith("pf:")) { const [, field, id] = d.split(":"); return productPrompt(env, chatId, field, id); }
    if (d.startsWith("pc:")) {
      const id = d.slice(3);
      const cats = await fsQuery(env, "pkw_categories", { limit: 40 });
      const rows = cats.slice(0, 10).map((c) => [{ text: clip(c.name_ar || c.id, 40), callback_data: `pcat:${id}:${c.id}` }]);
      rows.push([back("p:" + id)]);
      return edit(env, chatId, messageId, "اختار القسم الجديد:", kb(rows));
    }
    if (d.startsWith("pcat:")) {
      const [, id, catId] = d.split(":");
      const cat = await fsGet(env, "pkw_categories/" + catId);
      if (!cat) return send(env, chatId, "التصنيف مش موجود.");
      await fsPatch(env, "pkw_products/" + id, { cat: catId });
      await audit(env, fromId, "تغيير قسم منتج", `${id} → ${cat.name_ar || catId}`);
      return productDetail(env, chatId, messageId, id);
    }
    if (d.startsWith("ph:")) {
      const id = d.slice(3);
      const p = await fsGet(env, "pkw_products/" + id);
      if (!p) return send(env, chatId, "المنتج مش موجود.");
      await fsPatch(env, "pkw_products/" + id, { hidden: !p.hidden });
      await audit(env, fromId, p.hidden ? "إظهار منتج" : "إخفاء منتج", p.name_ar || id);
      return productDetail(env, chatId, messageId, id);
    }
    if (d.startsWith("pdx:")) {
      const id = d.slice(4);
      const orders = await fsQuery(env, "pkw_orders", { limit: 300, orderBy: "createdAt", dir: "DESCENDING" });
      const used = orders.some((o) => (o.items || []).some((i) => i.id === id));
      if (used) { await answer(env, null, "المنتج في طلبات"); return edit(env, chatId, messageId, "مش هينفع أمسح المنتج — هو موجود في طلبات قديمة.\nاستخدم «إخفاء» بدل الحذف.", kb([[back("p:" + id)]])); }
      const p = await fsGet(env, "pkw_products/" + id);
      await fsDelete(env, "pkw_products/" + id);
      await audit(env, fromId, "حذف منتج", (p && p.name_ar) || id, { before: p ? { name: p.name_ar || "", price: p.price, stock: p.stock, hidden: p.hidden === true } : "", after: "اتمسح" });
      return productsScreen(env, chatId, messageId, "all", 0);
    }
    if (d.startsWith("pd:")) {
      const id = d.slice(3);
      const p = await fsGet(env, "pkw_products/" + id);
      return edit(env, chatId, messageId, `حذف <b>${esc((p && p.name_ar) || id)}</b> نهائي؟`, kb([[{ text: "🗑️ أيوه امسح", callback_data: "pdx:" + id }, { text: "رجوع", callback_data: "p:" + id }]]));
    }
    if (d.startsWith("p:")) return productDetail(env, chatId, messageId, d.slice(2));

    /* التصنيفات */
    if (d === "cat:l") return catsScreen(env, chatId, messageId);
    if (d === "cat:n") { await flowSet(env, chatId, { kind: "cat_new" }); return ask(env, chatId, "اسم التصنيف الجديد:", "بناطيل"); }
    if (d.startsWith("crn:")) { const id = d.slice(4); await flowSet(env, chatId, { kind: "cat_rename", id }); return ask(env, chatId, "الاسم الجديد للتصنيف:", "بناطيل"); }
    if (d.startsWith("cdelx:")) return catDelete(env, fromId, chatId, messageId, d.slice(6));
    if (d.startsWith("cdel:")) {
      const id = d.slice(5);
      const c = await fsGet(env, "pkw_categories/" + id);
      return edit(env, chatId, messageId, `حذف تصنيف <b>${esc((c && c.name_ar) || id)}</b>؟`, kb([[{ text: "🗑️ امسح", callback_data: "cdelx:" + id }, { text: "رجوع", callback_data: "cat:" + id }]]));
    }
    if (d.startsWith("cat:")) return catDetail(env, chatId, messageId, d.slice(4));

    /* العملاء */
    if (d.startsWith("cu:l:")) return customersScreen(env, chatId, messageId, d.slice(5));
    if (d.startsWith("cuo:")) return customerOrders(env, chatId, messageId, d.slice(4));
    if (d.startsWith("cu:")) return customerDetail(env, chatId, messageId, d.slice(3));

    /* التقييمات */
    if (d === "rv:l") return reviewsScreen(env, chatId, messageId);
    if (d.startsWith("rva:")) return reviewSetApproved(env, fromId, chatId, messageId, d.slice(4), true);
    if (d.startsWith("rvr:")) return reviewSetApproved(env, fromId, chatId, messageId, d.slice(4), false);
    if (d.startsWith("rvdx:")) return reviewDelete(env, fromId, chatId, messageId, d.slice(5));
    if (d.startsWith("rvd:")) {
      const id = d.slice(4);
      return edit(env, chatId, messageId, "حذف التقييم نهائي؟", kb([[{ text: "🗑️ امسح", callback_data: "rvdx:" + id }, { text: "رجوع", callback_data: "rv:" + id }]]));
    }
    if (d.startsWith("rv:")) return reviewDetail(env, chatId, messageId, d.slice(3));

    /* الكوبونات */
    if (d === "c:l") return couponsScreen(env, chatId, messageId);
    if (d === "c:new") { await flowSet(env, chatId, { kind: "coupon_new", step: "code", data: {} }); return ask(env, chatId, "كود الكوبون (حروف وأرقام إنجليزي):", "PANDA10"); }
    if (d.startsWith("c:t:")) {
      const type = d.slice(4) === "fixed" ? "fixed" : "percent";
      const f = await flowTake(env, chatId, "coupon_new");
      if (!f || !f.data || !f.data.code) return send(env, chatId, "الخطوة انتهت — ابدأ من الأول.");
      await flowSet(env, chatId, { kind: "coupon_new", step: "value", data: { code: f.data.code, type } });
      return ask(env, chatId, type === "percent" ? "نسبة الخصم % (1-100):" : "مبلغ الخصم بالجنيه:", type === "percent" ? "10" : "50");
    }
    if (d === "c:ok") {
      const f = await flowTake(env, chatId, "coupon_new");
      if (!f || f.step !== "confirm") return send(env, chatId, "الخطوة انتهت — ابدأ من الأول.");
      const { code, type, value, maxUses, days } = f.data;
      const nowMs = Date.now();
      await fsCreate(env, "pkw_coupons/" + code, {
        code, type, value: Number(value), minOrder: 0, active: true, startsAt: null,
        endsAt: days ? nowMs + days * 864e5 : null,
        maxUses: Number(maxUses || 0), uses: 0, createdAt: nowMs,
      });
      await audit(env, fromId, "إضافة كوبون", `${code} ${type === "percent" ? value + "%" : value + "ج"}` + (maxUses ? ` · ${maxUses} استخدام` : "") + (days ? ` · ${days} يوم` : ""));
      await flowClear(env, chatId);
      return couponsScreen(env, chatId, messageId);
    }
    if (d === "c:no") { await flowClear(env, chatId); return couponsScreen(env, chatId, messageId); }
    if (d.startsWith("c:tg:")) {
      const code = d.slice(5);
      const c = await fsGet(env, "pkw_coupons/" + code);
      if (!c) return send(env, chatId, "الكوبون مش موجود.");
      await fsPatch(env, "pkw_coupons/" + code, { active: c.active === false });
      await audit(env, fromId, c.active === false ? "تشغيل كوبون" : "إيقاف كوبون", code);
      return couponDetail(env, chatId, messageId, code);
    }
    if (d.startsWith("c:delx:")) {
      const code = d.slice(7);
      await fsDelete(env, "pkw_coupons/" + code);
      await audit(env, fromId, "حذف كوبون", code);
      return couponsScreen(env, chatId, messageId);
    }
    if (d.startsWith("c:del:")) {
      const code = d.slice(6);
      return edit(env, chatId, messageId, `حذف الكوبون <b>${esc(code)}</b>؟`, kb([[{ text: "🗑️ امسح", callback_data: "c:delx:" + code }, { text: "رجوع", callback_data: "c:" + code }]]));
    }
    if (d.startsWith("c:")) return couponDetail(env, chatId, messageId, d.slice(2));

    /* العجلة */
    if (d === "w:h") return wheelScreen(env, chatId, messageId);
    if (d === "w:on" || d === "w:hide") {
      const cfg = (await fsGet(env, "pkw_wheel_config/main")) || {};
      const patch = d === "w:on" ? { enabled: cfg.enabled !== true } : { hidden: cfg.hidden === false };
      await fsPatch(env, "pkw_wheel_config/main", { ...patch, updatedAt: Date.now(), updatedBy: "bot:" + fromId });
      await audit(env, fromId, d === "w:on" ? (patch.enabled ? "تشغيل العجلة" : "إيقاف العجلة") : (patch.hidden ? "إخفاء العجلة" : "إظهار العجلة"), "pkw_wheel_config/main");
      return wheelScreen(env, chatId, messageId);
    }
    if (d === "w:new") { await flowSet(env, chatId, { kind: "wheel_prize", step: "label", data: {} }); return ask(env, chatId, "اسم الجائزة:", "خصم ١٠٪"); }
    if (d.startsWith("w:ptype:")) {
      const type = d.slice(8);
      const f = await flowTake(env, chatId, "wheel_prize");
      if (!f || f.step !== "type") return send(env, chatId, "الخطوة انتهت — ابدأ من الأول.");
      if (type === "discount") { await flowSet(env, chatId, { kind: "wheel_prize", step: "percent", data: { ...f.data, type } }); return ask(env, chatId, "نسبة الخصم % (1-100):", "10"); }
      await flowSet(env, chatId, { kind: "wheel_prize", step: "weight", data: { ...f.data, type } });
      return ask(env, chatId, "الوزن (مثال 10):", "10");
    }
    if (d === "w:win") return wheelWindow(env, chatId, messageId);
    if (d === "w:wont") {
      const cfg = (await fsGet(env, "pkw_wheel_config/main")) || {};
      const win = { ...(cfg.window || {}), on: !((cfg.window || {}).on === true) };
      await fsPatch(env, "pkw_wheel_config/main", { window: win, updatedAt: Date.now(), updatedBy: "bot:" + fromId });
      await audit(env, fromId, win.on ? "تحديد وقت للعجلة" : "العجلة على طول", "pkw_wheel_config/main");
      return wheelWindow(env, chatId, messageId);
    }
    if (d === "w:wfrom" || d === "w:wto") { await flowSet(env, chatId, { kind: "wheel_time", step: d === "w:wfrom" ? "from" : "to" }); return ask(env, chatId, "اكتب الوقت بصيغة 18:30:", "18:30"); }
    if (d.startsWith("w:pt:")) {
      const id = d.slice(5);
      const p = await fsGet(env, "pkw_wheel_prizes/" + id);
      if (!p) return send(env, chatId, "الجائزة مش موجودة.");
      await fsPatch(env, "pkw_wheel_prizes/" + id, { active: p.active === false });
      await audit(env, fromId, p.active === false ? "تفعيل جائزة" : "إيقاف جائزة", p.label_ar || id);
      return wheelPrize(env, chatId, messageId, id);
    }
    if (d.startsWith("w:pp:")) { const id = d.slice(5); await flowSet(env, chatId, { kind: "prize_field", field: "percent", id }); return ask(env, chatId, "نسبة الخصم % (1-100):", "10"); }
    if (d.startsWith("w:pw:")) { const id = d.slice(5); await flowSet(env, chatId, { kind: "prize_field", field: "weight", id }); return ask(env, chatId, "الوزن (1-1000):", "10"); }
    if (d.startsWith("w:pdx:")) {
      const id = d.slice(6);
      await fsDelete(env, "pkw_wheel_prizes/" + id);
      await audit(env, fromId, "حذف جائزة", id);
      return wheelScreen(env, chatId, messageId);
    }
    if (d.startsWith("w:pd:")) {
      const id = d.slice(5);
      return edit(env, chatId, messageId, "حذف الجائزة نهائي؟", kb([[{ text: "🗑️ امسح", callback_data: "w:pdx:" + id }, { text: "رجوع", callback_data: "w:p:" + id }]]));
    }
    if (d.startsWith("w:p:")) return wheelPrize(env, chatId, messageId, d.slice(4));

    /* إدارة الموقع */
    if (d === "site:h") return siteHome(env, chatId, messageId);
    if (d === "site:brand") return siteBrand(env, chatId, messageId);
    if (d === "site:theme") return siteTheme(env, chatId, messageId);
    if (d.startsWith("site:th:")) {
      const k = d.slice(8);
      if (!THEME_LIST.some((t) => t[0] === k)) return;
      await siteMapPatch(env, "theme", { key: k });
      await audit(env, fromId, "ألوان الموقع", k);
      return siteTheme(env, chatId, messageId);
    }
    if (d === "site:thx") {
      await fsPatch(env, SITE_PATH, { theme: {} });
      await audit(env, fromId, "ألوان الموقع", "رجوع للافتراضي");
      return siteTheme(env, chatId, messageId);
    }
    if (d === "site:rad") {
      const st0 = await siteDoc(env);
      const cur = (st0.theme || {}).radius || "";
      const next = cur === "" ? "soft" : cur === "soft" ? "sharp" : "";
      await siteMapPatch(env, "theme", { radius: next });
      await audit(env, fromId, "شكل الزوايا", next || "عادي");
      return siteTheme(env, chatId, messageId);
    }
    if (d === "site:logo") return siteImgAsk(env, chatId, "logo");
    if (d === "site:logox") {
      await siteMapPatch(env, "brand", { logo: "" });
      await audit(env, fromId, "شعار المتجر", "رجوع للافتراضي");
      return siteBrand(env, chatId, messageId);
    }
    if (d === "site:heroimg") return siteImgAsk(env, chatId, "hero");
    if (d === "site:heroimgx") {
      await siteMapPatch(env, "hero", { image: "" });
      await audit(env, fromId, "صورة الواجهة", "رجوع للأصلية");
      return siteHomeScreen(env, chatId, messageId);
    }
    if (d === "site:news") return siteNews(env, chatId, messageId);
    if (d === "site:nwnew") {
      await flowSet(env, chatId, { kind: "site_news", step: "text", data: {} });
      return ask(env, chatId, "نص الخبر اللي يتحرك أعلى الموقع:", "شحن مجاني فوق 1500 جنيه");
    }
    if (d.startsWith("site:nwe:")) {
      const i = Number(d.slice(9));
      await flowSet(env, chatId, { kind: "site_news", step: "text", idx: i, data: {} });
      return ask(env, chatId, "النص الجديد للخبر:", "شحن مجاني فوق 1500");
    }
    if (d.startsWith("site:nwt:")) {
      const i = Number(d.slice(9));
      const cfg2 = (await fsGet(env, "pkw_public/config")) || {};
      const list = Array.isArray(cfg2.news) ? cfg2.news.slice() : [];
      if (list[i]) { list[i] = { ...list[i], on: list[i].on === false }; await fsPatch(env, "pkw_public/config", { news: list }); }
      return siteNewsItem(env, chatId, messageId, i);
    }
    if (d.startsWith("site:nwd:")) {
      const i = Number(d.slice(9));
      const cfg2 = (await fsGet(env, "pkw_public/config")) || {};
      const list = Array.isArray(cfg2.news) ? cfg2.news.slice() : [];
      list.splice(i, 1);
      await fsPatch(env, "pkw_public/config", { news: list });
      await audit(env, fromId, "مسح خبر", String(i));
      return siteNews(env, chatId, messageId);
    }
    if (d.startsWith("site:nw:")) return siteNewsItem(env, chatId, messageId, Number(d.slice(8)));
    if (d === "site:nwon") {
      const cfg2 = (await fsGet(env, "pkw_public/config")) || {};
      await fsPatch(env, "pkw_public/config", { newsOn: cfg2.newsOn === false });
      await audit(env, fromId, "شريط الأخبار", cfg2.newsOn === false ? "تشغيل" : "إيقاف");
      return siteNews(env, chatId, messageId);
    }
    if (d === "site:bn") return siteBanners(env, chatId, messageId);
    if (d === "site:bnnew") {
      await flowSet(env, chatId, { kind: "site_banner", step: "photo", data: {} });
      return ask(env, chatId, "ابعت صورة البانر (صورة عرضية واضحة).", "صورة");
    }
    if (d.startsWith("site:bdt:")) {
      const id = d.slice(9);
      const b = await fsGet(env, "pkw_banners/" + id);
      if (b) await fsPatch(env, "pkw_banners/" + id, { active: b.active === false });
      return siteBannerItem(env, chatId, messageId, id);
    }
    if (d.startsWith("site:bdd:")) {
      const id = d.slice(9);
      await fsDelete(env, "pkw_banners/" + id);
      await audit(env, fromId, "مسح بانر", id);
      return siteBanners(env, chatId, messageId);
    }
    if (d.startsWith("site:bd:")) return siteBannerItem(env, chatId, messageId, d.slice(8));
    if (d === "site:home") return siteHomeScreen(env, chatId, messageId);
    if (d === "site:pages") return sitePages(env, chatId, messageId);
    if (d === "site:sections") return siteSections(env, chatId, messageId);
    if (d.startsWith("site:sec:")) {
      const k = d.slice(9);
      const st0 = await siteDoc(env);
      const cur = ((st0.home || {}).hide || []).slice();
      const next = cur.indexOf(k) >= 0 ? cur.filter((x) => x !== k) : cur.concat([k]);
      await siteMapPatch(env, "home", { hide: next });
      await audit(env, fromId, "إظهار قسم", k + (cur.indexOf(k) >= 0 ? " ← ظاهر" : " ← مخفي"));
      return siteSections(env, chatId, messageId);
    }
    if (d.startsWith("site:pg:")) {
      const k = d.slice(8);
      const st0 = await siteDoc(env);
      const cur = ((st0.nav || {}).hide || []).slice();
      const next = cur.indexOf(k) >= 0 ? cur.filter((x) => x !== k) : cur.concat([k]);
      await siteMapPatch(env, "nav", { hide: next });
      await audit(env, fromId, "إظهار صفحة", k + (cur.indexOf(k) >= 0 ? " ← ظاهر" : " ← مخفي"));
      return sitePages(env, chatId, messageId);
    }

    /* المزادات */
    if (d === "auc:h") return auctionsScreen(env, chatId, messageId);
    if (d === "auc:stats") return auctionStats(env, chatId, messageId);
    if (d === "auc:win") return auctionWinners(env, chatId, messageId);
    if (d === "auc:ok") {
      const f = await flowTake(env, chatId, "auction_new");
      if (!f || f.step !== "confirm") return send(env, chatId, "الخطوة انتهت — ابدأ من الأول.");
      await flowClear(env, chatId);
      const dd = f.data || {};
      const id = "A" + Date.now().toString(36).toUpperCase();
      await fsCreate(env, AUC_PATH + "/" + id, {
        id, title_ar: dd.title_ar || "", desc_ar: dd.desc_ar || "", productId: dd.productId || "",
        images: Array.isArray(dd.images) ? dd.images.slice(0, 5) : [], listPrice: Number(dd.listPrice) || 0,
        priceStart: Number(dd.priceStart) || 0, minIncrement: Number(dd.minIncrement) || 0,
        buyNow: 0, maxBid: 0, fee: 0,
        startAt: Number(dd.startAt) || Date.now(), endAt: Number(dd.endAt) || 0,
        extendSec: 30, extendWindowSec: 120, payWindowMin: 120,
        active: true, cancelled: false, deleted: false,
        topBid: 0, topUid: "", topName: "", bidders: 0, bidsCount: 0,
        createdAt: Date.now(), createdBy: "bot:" + fromId,
      });
      await audit(env, fromId, "إنشاء مزاد", `${id} · ${dd.title_ar || ""} · ${money(dd.priceStart)}`);
      return send(env, chatId, `✅ اتنشر المزاد <code>${id}</code>`, kb([[{ text: "🔨 المزاد", callback_data: "auc:" + id }], [back("auc:h", "🔨 المزادات")]]));
    }
    if (d === "auc:no") { await flowClear(env, chatId); return auctionsScreen(env, chatId, messageId); }
    if (d === "auc:new") { await flowSet(env, chatId, { kind: "auction_new", step: "product", data: {} }); return auctionPickProduct(env, chatId, 0); }
    if (d.startsWith("auc:pp:")) return auctionPickProduct(env, chatId, Number(d.slice(7)));
    if (d.startsWith("auc:np:")) {
      const pid = d.slice(7);
      const pr = await fsGet(env, "pkw_products/" + pid);
      if (!pr) return send(env, chatId, "المنتج مش موجود.");
      await flowSet(env, chatId, { kind: "auction_new", step: "price", data: { productId: pid, title_ar: pr.name_ar || pid, desc_ar: pr.desc_ar || "", images: pr.images || [], listPrice: Number(pr.price) || 0, stock: Number(pr.stock) || 0 } });
      return ask(env, chatId, `سعر <b>بداية المزاد</b> لـ «${esc(pr.name_ar || pid)}»؟ (سعره في المتجر ${money(pr.price)})`, String(Math.max(1, Math.round(Number(pr.price) * 0.6) || 100)));
    }
    if (d === "auc:npc") {
      await flowSet(env, chatId, { kind: "auction_new", step: "title", data: {} });
      return ask(env, chatId, "اسم المنتج اللي في المزاد:", "بيجامة باندا الشتوية");
    }
    if (d.startsWith("auc:t:")) {
      const id = d.slice(6);
      const a = await fsGet(env, AUC_PATH + "/" + id);
      if (a) { await fsPatch(env, AUC_PATH + "/" + id, { active: a.active === false }); await audit(env, fromId, a.active === false ? "تشغيل مزاد" : "إيقاف مزاد", a.title_ar || id); }
      return auctionDetail(env, chatId, messageId, id);
    }
    if (d.startsWith("auc:d:")) {
      const id = d.slice(6);
      return edit(env, chatId, messageId, "متأكد تحذف المزاد؟ المزايدات المسجلة بتفضل في السجل لكن المزاد مش هيظهر للعملاء.", kb([[{ text: "🗑️ أيوه احذفه", callback_data: "auc:dd:" + id }, { text: "رجوع", callback_data: "auc:" + id }]]));
    }
    if (d.startsWith("aucpay:c:")) {
      const id = d.slice(9);
      const w = await fsGet(env, "pkw_auction_winners/" + id).catch(() => null);
      if (!w) return edit(env, chatId, messageId, "مفيش فايز مسجل للمزاد ده.", kb([[back("auc:" + id, "🔨 المزاد")]]));
      if (w.status !== "confirmed") return edit(env, chatId, messageId, "الحالة اتغيرت — راجع المزاد تاني.", kb([[back("auc:" + id, "🔨 المزاد")]]));
      const now = Date.now();
      await fsPatch(env, "pkw_auction_winners/" + id, { status: "paid", paidAt: now, collectedBy: "bot:" + fromId });
      await audit(env, fromId, "تحصيل فلوس مزاد", `${id} · ${w.name || w.uid} · ${money(w.amount)}`);
      return auctionDetail(env, chatId, messageId, id);
    }
    if (d.startsWith("aucpay:")) {
      const id = d.slice(7);
      const w = await fsGet(env, "pkw_auction_winners/" + id).catch(() => null);
      if (!w) return edit(env, chatId, messageId, "مفيش فايز مسجل للمزاد ده.", kb([[back("auc:" + id, "🔨 المزاد")]]));
      if (w.status === "paid") return edit(env, chatId, messageId, "الفلوس متسجلة محصلة خلاص ✅", kb([[back("auc:" + id, "🔨 المزاد")]]));
      if (w.status !== "confirmed") return edit(env, chatId, messageId, "العميل لسه مأكدش الطلب — التحصيل بيتسجل بعد التأكيد.", kb([[back("auc:" + id, "🔨 المزاد")]]));
      return edit(env, chatId, messageId,
        `تأكيد تحصيل ${money(w.amount)} من <b>${esc(w.name || w.uid)}</b>؟\nالطلب <code>${esc(w.orderId || "")}</code> — ده بيسجل إن الفلوس اتقبضت فعلًا.`,
        kb([[{ text: "💰 أيوه اتحصلت", callback_data: "aucpay:c:" + id }], [{ text: "رجوع", callback_data: "auc:" + id }]]));
    }
    if (d.startsWith("auc:dd:")) {
      const id = d.slice(7);
      const a = await fsGet(env, AUC_PATH + "/" + id);
      if (a) {
        if (aucState(a) === "live") return edit(env, chatId, messageId, "المزاد مباشر دلوقتي — أوقفه الأول قبل الحذف.", kb([[{ text: "⏸️ إيقاف", callback_data: "auc:t:" + id }], [back("auc:" + id, "رجوع")]]));
        await fsPatch(env, AUC_PATH + "/" + id, { deleted: true, cancelled: true, active: false });
        await audit(env, fromId, "حذف مزاد", a.title_ar || id);
      }
      return auctionsScreen(env, chatId, messageId);
    }
    if (d.startsWith("aucf:")) {
      const [, field, id] = d.split(":");
      const a = await fsGet(env, AUC_PATH + "/" + id);
      if (!a) return send(env, chatId, "المزاد مش موجود.");
      await flowSet(env, chatId, { kind: "auction_field", step: field, id });
      const ask2 = {
        title: ["اسم المزاد:", "بيجامة باندا"],
        priceStart: ["سعر بداية المزاد:", "500"],
        minIncrement: ["أقل قيمة زيادة:", "50"],
        buyNow: ["سعر الشراء الفوري (0 = مفيش):", "1500"],
        maxBid: ["أقصى مزايدة مسموحة (0 = بدون حد):", "0"],
        extendSec: ["لو في مزايدة في آخر المزاد، يتمدد كام ثانية؟ (0 = مفيش تمديد)", "30"],
        payWindowMin: ["مهلة دفع الفايز بالدقايق:", "120"],
        startAt: ["وقت البداية — الصيغة <code>2026-12-25 21:00</code>:", "2026-12-25 21:00"],
        endAt: ["وقت النهاية — <code>2026-12-27 21:00</code>:", "2026-12-27 21:00"],
      }[field] || ["القيمة الجديدة:", ""];
      return ask(env, chatId, ask2[0], ask2[1]);
    }
    if (d.startsWith("aucp:l:")) {
      const id = d.slice(8);
      const bids = (await fsQuery(env, "pkw_bids", { limit: 500 })).filter((b) => b.auctionId === id);
      const map = new Map();
      for (const b of bids) { const k = b.uid; const cur = map.get(k) || { uid: k, name: b.name, n: 0, top: 0 }; cur.n++; cur.top = Math.max(cur.top, Number(b.amount) || 0); map.set(k, cur); }
      const list = [...map.values()].sort((x, y) => y.top - x.top);
      const rows = list.slice(0, 12).map((u) => [{ text: clip(`${u.name || u.uid} · ${u.n} مزايدة · أعلى ${money(u.top)}`, 50), callback_data: "aucu:" + id + ":" + u.uid }]);
      rows.push([back("auc:" + id, "⬅️ المزاد")]);
      return edit(env, chatId, messageId, list.length ? `👥 <b>المشاركون</b> (${list.length})` : "مفيش مشاركين لسه.", kb(rows));
    }
    if (d.startsWith("aucu:")) {
      const [, id, uid] = d.split(":");
      const a = await fsGet(env, AUC_PATH + "/" + id);
      const blocked = await fsGet(env, "pkw_auction_blocks/" + id + "_" + uid);
      return edit(env, chatId, messageId, `👤 <code>${esc(uid)}</code>${blocked ? "\n🚫 محظور من المزاد ده: " + esc(blocked.reason || "") : ""}`,
        kb([[{ text: blocked ? "✅ فك الحظر" : "🚫 احظره من المزاد ده", callback_data: "aucbl:" + id + ":" + uid }], [back("aucp:l:" + id, "⬅️ المشاركون")]]));
    }
    if (d.startsWith("aucbl:")) {
      const [, id, uid] = d.split(":");
      const key = id + "_" + uid;
      const cur = await fsGet(env, "pkw_auction_blocks/" + key);
      if (cur) { await fsDelete(env, "pkw_auction_blocks/" + key); await audit(env, fromId, "فك حظر من مزاد", `${id} · ${uid}`); }
      else { await fsCreate(env, "pkw_auction_blocks/" + key, { auctionId: id, uid, reason: "من البوت", at: Date.now(), by: "bot:" + fromId }); await audit(env, fromId, "حظر من مزاد", `${id} · ${uid}`); }
      return edit(env, chatId, messageId, cur ? "اتفك الحظر ✅" : "اتحظر من المزاد ده 🚫", kb([[back("aucp:l:" + id, "⬅️ المشاركون")]]));
    }
    if (d.startsWith("aucv:")) {
      const bidId = d.slice(6);
      const b = await fsGet(env, "pkw_bids/" + bidId);
      if (!b) return send(env, chatId, "المزايدة مش موجودة.");
      if (b.status === "void") {
        await fsPatch(env, "pkw_bids/" + bidId, { status: "ok", voidReason: "", voidAt: 0 });
        await audit(env, fromId, "إرجاع مزايدة", `${b.auctionId} · ${money(b.amount)}`);
        return send(env, chatId, "✅ المزايدة رجعت صحيحة.", kb([[back("aucb:" + b.auctionId, "⬅️ المزايدات")]]));
      }
      await flowSet(env, chatId, { kind: "bid_void", step: "reason", bidId, auctionId: b.auctionId, amount: b.amount });
      return ask(env, chatId, `سبب إلغاء مزايدة ${money(b.amount)}؟`, "مزايدة مخالفة للشروط");
    }
    if (d.startsWith("aucb:")) {
      const id = d.slice(6);
      const bids = (await fsQuery(env, "pkw_bids", { limit: 500 })).filter((b) => b.auctionId === id).sort((x, y) => Number(y.at) - Number(x.at)).slice(0, 10);
      const rows2 = bids.map((b) => [{ text: `${b.status === "void" ? "✖️" : "•"} ${money(b.amount)} — ${clip(b.name || b.uid, 14)} · ${clock(b.at)}`, callback_data: "aucv:" + b.id }]);
      rows2.push([back("auc:" + id, "⬅️ المزاد")]);
      return edit(env, chatId, messageId, bids.length ? `🧾 <b>آخر المزايدات</b>\nدوس على مزايدة تلغيها لو مخالفة.` : "مفيش مزايدات.", kb(rows2));
    }
    if (d.startsWith("auc:")) return auctionDetail(env, chatId, messageId, d.slice(4));

    /* الإعدادات */
    if (d === "s:h") return settingsScreen(env, chatId, messageId);
    if (d.startsWith("s:e:")) {
      const field = d.slice(4);
      if (!SETTINGS[field]) return;
      await flowSet(env, chatId, { kind: "setting", field });
      return ask(env, chatId, `<b>${esc(SETTINGS[field].label)}</b>:`, SETTINGS[field].ph);
    }
    if (d === "s:news") {
      const s = (await fsGet(env, "pkw_public/config")) || {};
      const on = s.newsOn === false;
      await fsPatch(env, "pkw_public/config", { newsOn: on });
      await audit(env, fromId, on ? "تشغيل شريط الأخبار" : "إيقاف شريط الأخبار", "pkw_public/config");
      return settingsScreen(env, chatId, messageId);
    }
    if (d === "s:maint") {
      const s = (await fsGet(env, "pkw_public/config")) || {};
      const on = s.maintenance !== true;
      await fsPatch(env, "pkw_public/config", { maintenance: on });
      await audit(env, fromId, on ? "تشغيل وضع الصيانة" : "إعادة فتح المتجر", "pkw_public/config");
      return settingsScreen(env, chatId, messageId);
    }
  } catch (e) {
    console.log("callback_fail", e.message);
    try { await answer(env, cq.id, "حصل خطأ، جرب تاني"); } catch (x) {}
  }
}

/* ============================ إشعار طلب جديد ============================ */
async function notifyOrder(env, chatId, o) {
  const c = o.customer || {};
  const items = (o.items || []).map((i) => `• ${esc(i.name || "")}${i.size ? " (" + esc(i.size) + ")" : ""} × ${Number(i.qty || 1)}`).join("\n");
  const text = `🛒 <b>طلب جديد</b> ${esc(o.id)}\n${esc(c.name || "")} — ${esc(c.phone || "")}\n${esc(c.gov || "")}${c.address ? "\n" + esc(c.address) : ""}\n\n${items}\n\n<b>الإجمالي: ${money(o.total)}</b> · ${o.payment === "wallet" ? "محفظة" : "عند الاستلام"}`;
  return send(env, chatId, text, kb([
    [{ text: "👨‍🍳 تجهيز", callback_data: `os:${o.id}:preparing` }, { text: "🚚 شحن", callback_data: `os:${o.id}:shipped` }],
    [{ text: "فتح الطلب", callback_data: "o:" + o.id }],
  ]));
}

/* ============================ إشعارات الحسابات والزوار ============================ */
function newUserText(u) {
  const prov = String(u.provider || u.signInMethod || u.providerId || "").toLowerCase();
  const how = /google/.test(prov) ? "جوجل" : /(password|email)/.test(prov) ? "إيميل وباسورد" : "";
  const lines = ["👤 <b>حساب جديد</b>", esc(u.name || "بدون اسم") + (u.phone ? ` — ${esc(u.phone)}` : "")];
  if (u.email) lines.push(`✉️ ${esc(u.email)}`);
  if (how) lines.push(`الدخول: ${how}`);
  const at = Number(u._created || u.createdAt || u.updatedAt || 0);
  if (at) lines.push(`🕐 ${clock(at)}`);
  return lines.join("\n");
}
const newVisitText = (v) => `👀 <b>زائر جديد</b>\n${visitLabel(v)}\n${v.uid ? "👤 داخل بحسابه" : "زائر مش مسجل"}`;

/* ============================ المهمة الدورية ============================ */
async function pollOrders(env, owner, st) {
  let since = await markOf(env, "orders", 0);
  if (!since) {
    const fromState = Number(st.lastOrderTs) || 0;
    const start = fromState ? fromState + 1 : Date.now();
    await kvPut(env, "mark:orders", start);
    if (!fromState) { await patchState(env, { lastOrderTs: start }); return; }
    since = start;
  }
  const seen = await seenOf(env, "orders");
  const orders = await fsQuery(env, "pkw_orders", {
    limit: 20, orderBy: "createdAt", dir: "ASCENDING",
    where: { fieldFilter: { field: { fieldPath: "createdAt" }, op: "GREATER_THAN_OR_EQUAL", value: { integerValue: String(since) } } },
  });
  let maxTs = since;
  for (const o of orders) {
    maxTs = Math.max(maxTs, Number(o.createdAt) || 0);
    if (seen.has(o.id)) continue;
    if (o.status !== "cancelled") await notifyOrder(env, owner, o);
    await seenAdd(env, "orders", seen, o.id);
  }
  if (maxTs > since) { await kvPut(env, "mark:orders", maxTs); await patchState(env, { lastOrderTs: maxTs }); }
}

/* حسابات جديدة: العلامة على وقت إنشاء المستند (createTime) — مش وقت آخر تعديل */
async function pollUsers(env, owner) {
  const count = await fsCount(env, "pkw_users");
  const lastCount = Number(await kvGet(env, "cnt:users")) || 0;
  let since = await markOf(env, "users", 0);
  if (!since) { await kvPut(env, "mark:users", Date.now()); if (count != null) await kvPut(env, "cnt:users", count); return; }
  if (count != null && count === lastCount) return;
  const seen = await seenOf(env, "users");
  const users = await fsQuery(env, "pkw_users", { limit: 250 });
  let maxC = since;
  for (const u of users) maxC = Math.max(maxC, Number(u._created) || 0);
  const fresh = users.filter((u) => (Number(u._created) || 0) > since && !seen.has(u.id)).sort((a, b) => (a._created || 0) - (b._created || 0));
  for (const u of fresh) {
    await send(env, owner, newUserText(u), kb([[{ text: "👤 العميل", callback_data: "cu:" + u.id }, { text: "🚫 حظر", callback_data: "bu:" + u.id }]]));
    await seenAdd(env, "users", seen, u.id);
  }
  if (maxC > since) await kvPut(env, "mark:users", maxC);
  if (count != null) await kvPut(env, "cnt:users", count);
}

/* زوار جدد: صف واحد لكل جهاز، فالإشعار مرة واحدة عند أول ظهور */
/* تنبيه أمني: محاولات دخول اللوحة الفاشلة بتتكتب في pkw_logs بـkind=security، والبوت بيبلّغ المالك */
async function pollSecurity(env, owner) {
  const st = await getState(env);
  const since = Number(st.secSince || 0);
  if (!since) { await patchState(env, { secSince: Date.now() }); return; }
  const rows = await fsQuery(env, "pkw_logs", { limit: 20, orderBy: "at", dir: "DESCENDING", where: { fieldFilter: { field: { fieldPath: "at" }, op: "GREATER_THAN", value: { integerValue: String(since) } } } });
  const sec = rows.filter((r) => String(r.kind || "") === "security");
  let maxAt = since;
  for (const r of rows) maxAt = Math.max(maxAt, Number(r.at || 0));
  for (const r of sec.slice(0, 5)) {
    await send(env, owner, `🔐 <b>تنبيه أمني</b>\n${esc(r.action || "حدث")}${r.email ? "\nالحساب: " + esc(r.email) : ""}${r.fails ? "\nعدد المحاولات: " + Number(r.fails) : ""}`, kb([]));
  }
  if (maxAt > since) await patchState(env, { secSince: maxAt });
}

async function pollVisits(env, owner) {
  const count = await fsCount(env, "pkw_visits");
  const lastCount = Number(await kvGet(env, "cnt:visits")) || 0;
  let since = await markOf(env, "visits", 0);
  if (!since) { await kvPut(env, "mark:visits", Date.now()); if (count != null) await kvPut(env, "cnt:visits", count); return; }
  if (count != null && count === lastCount) return;
  const seen = await seenOf(env, "visits");
  const rows = await fsQuery(env, "pkw_visits", { limit: 60, orderBy: "firstSeenAt", dir: "DESCENDING" });
  let maxT = since;
  for (const v of rows) maxT = Math.max(maxT, Number(v.firstSeenAt) || 0);
  const fresh = rows.filter((v) => (Number(v.firstSeenAt) || 0) > since && !seen.has(v.id)).sort((a, b) => (a.firstSeenAt || 0) - (b.firstSeenAt || 0));
  for (const v of fresh) {
    await send(env, owner, newVisitText(v), kb([[{ text: "👀 الزوار", callback_data: "v:h" }]]));
    await seenAdd(env, "visits", seen, v.id);
  }
  if (maxT > since) await kvPut(env, "mark:visits", maxT);
  if (count != null) await kvPut(env, "cnt:visits", count);
}

/* تنبيه المخزون الواطي: مرة لكل منتج عند كل مستوى يوصل له (‎٣ أو أقل) */
/* تنبيه المخزون: بنقرا العلامة الأول وبنكتب بس لما الحالة تتغير (عشان ما نستهلكش حد KV كل دقيقة) */
async function pollLowStock(env, owner) {
  const prods = await allProducts(env);
  for (const p of prods) {
    if (p.demo === true) continue;
    const s = Number(p.stock || 0);
    const key = "mark:stock:" + p.id;
    const state = s > 3 ? "ok" : String(s);
    const last = await kvGet(env, key);
    if (last === state) continue;                 // نفس الحالة → مفيش كتابة ومفيش تنبيه
    const wrote = await kvPut(env, key, state);   // كتابة واحدة عند التغيير بس
    if (state === "ok") continue;                 // رجع طبيعي → نسجّل وخلاص
    if (!wrote) continue;                         // KV مليان → مانبعتش تنبيه كل دقيقة
    console.log("stock_alert", p.id, s);
    await send(env, owner, `⚠️ <b>المخزون قرّب يخلص</b>\n${esc(p.name_ar || p.id)}\nالمتبقي: <b>${s}</b>`, kb([[{ text: "📦 المنتج", callback_data: "p:" + p.id }]]));
  }
}

async function tick(env, scheduledTime) {
  if (!env.BOT_TOKEN) return;
  kvReset();
  const at = Number(scheduledTime) || Date.now();
  const minute = Math.floor(at / 60000);
  const st = await getState(env);
  if (env.WORKER_URL && env.WEBHOOK_SECRET && (!st.webhookAt || Date.now() - Number(st.webhookAt) > 3600 * 1000)) {
    const r = await tg(env, "setWebhook", { url: env.WORKER_URL, secret_token: env.WEBHOOK_SECRET, allowed_updates: ["message", "callback_query"] });
    if (r.ok) await patchState(env, { webhookAt: Date.now() });
  }
  if (!(await kvGet(env, "cmds:v1"))) {
    const r = await tg(env, "setMyCommands", { commands: COMMANDS.map(([command, description]) => ({ command, description })) });
    if (r.ok) await kvPut(env, "cmds:v1", "1");
  }
  const owner = await ownerId(env, st);
  if (!owner) return;
  try { await pollOrders(env, owner, st); } catch (e) { console.log("orders_poll_fail", e.message); }
  try { await pollLowStock(env, owner); } catch (e) { console.log("stock_poll_fail", e.message); }
  try { await pollAuctions(env, owner); } catch (e) { console.log("auction_poll_fail", e.message); }
  try { await weeklyBackup(env, owner, at); } catch (e) { console.log("backup_weekly_fail", e.message); }
  try {
    const queue = await fsQuery(env, "pkw_push_queue", { limit: 50, orderBy: "at", dir: "ASCENDING" });
    for (const q of queue) {
      if (Number(q.sent || 0)) continue;
      if (Number(q.at || 0) > at) continue;
      let subs = await pushSubs(env);
      if (q.uid) subs = subs.filter((s) => s.uid === q.uid);
      let ok = 0;
      for (const sub of subs.slice(0, 200)) { try { await sendPush(env, sub, { title: q.title || "🐼 Panda Kids Wear", body: q.body || "", url: q.url || "/", tag: "sch-" + q.id }); ok++; } catch (e) {} }
      await fsPatch(env, "pkw_push_queue/" + q.id, { sent: 1, sentAt: Date.now(), reached: ok });
      console.log("scheduled_push", q.id, ok);
      if (owner) { try { await send(env, owner, `⏰ الإشعار المجدول اتبعت: <b>${esc(q.title || "")}</b> — ${ok} جهاز`); } catch (e) {} }
    }
  } catch (e) { console.log("queue_fail", e.message); }
  /* ملخص الساعة ٩ بالليل بتوقيت القاهرة — مرة واحدة في اليوم */
  try {
    const local = new Date(at + cairoOffset(at));
    const hh = local.getUTCHours();
    if (hh === 21) {
      const day = local.toISOString().slice(0, 10);
      if ((await kvGet(env, "daily:" + day)) !== "1") {
        await kvPut(env, "daily:" + day, "1");
        console.log("daily_summary", day);
        await dailySummary(env, owner, null);
      }
    }
  } catch (e) { console.log("daily_summary_fail", e.message); }
  if (minute % 5 === 0) { try { await pollUsers(env, owner); } catch (e) { console.log("users_poll_fail", e.message); } }
  if (minute % 5 === 0) { try { await pollSecurity(env, owner); } catch (e) { console.log("security_poll_fail", e.message); } }
  if (minute % 2 === 0) { try { await pollVisits(env, owner); } catch (e) { console.log("visits_poll_fail", e.message); } }
}

/* ============================ HTTP ============================ */
const jsonRes = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

export default {
  async fetch(req, env, ctx) {
    kvReset();
    const url = new URL(req.url);
    const origin = req.headers.get("origin") || "*";
    const corsOrigin = /^(https:\/\/dshdljfs-prog\.github\.io|https:\/\/panda-kids-wear\.pages\.dev|https:\/\/[a-z0-9-]+\.panda-kids-wear\.pages\.dev|https:\/\/pandakidswear\.pages\.dev|https:\/\/[a-z0-9-]+\.pandakidswear\.pages\.dev|http:\/\/localhost:8080)$/.test(origin) ? origin : "https://dshdljfs-prog.github.io";
    const cors = {
      "access-control-allow-origin": corsOrigin,
      "access-control-allow-methods": "GET,OPTIONS",
      "access-control-allow-headers": "*",
      "access-control-max-age": "86400",
      vary: "Origin",
      "cache-control": "no-store",
    };
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (req.method === "GET") {
      if (url.pathname === "/health") return jsonRes({ ok: true, service: "panda-admin-bot", build: env.BUILD_ID || "" });
      if (url.pathname === "/push/key") return new Response(JSON.stringify({ key: PUSH_PUBLIC }), { status: 200, headers: { ...cors, "content-type": "application/json; charset=utf-8" } });
      return new Response("panda admin bot", { status: 200 });
    }
    if (req.method !== "POST") return new Response("method", { status: 405 });
    if (!env.BOT_TOKEN || !env.WEBHOOK_SECRET) return new Response("not configured", { status: 503 });
    const secret = req.headers.get("x-telegram-bot-api-secret-token") || "";
    if (!same(secret, env.WEBHOOK_SECRET)) return new Response("forbidden", { status: 403 });
    let update;
    try { update = await req.json(); } catch (e) { return new Response("bad json", { status: 400 }); }
    try {
      if (update.message && update.message.from) await onMessage(env, update.message, update.message.from.id);
      else if (update.callback_query && update.callback_query.from) await onCallback(env, update.callback_query, update.callback_query.from.id);
    } catch (e) { console.log("update_fail", e && e.message); }
    return jsonRes({ ok: true });
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(tick(env, event && event.scheduledTime)); },
};
