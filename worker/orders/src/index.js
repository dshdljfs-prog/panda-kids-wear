/* Panda Kids Wear — كاتب الطلبات على السيرفر.
   الهدف: العميل يبعت السلة والكوبون بس؛ الأسعار والشحن والخصم بيتحسبوا هنا من مستندات Firestore نفسها.
   أي فرق بين اللي العميل قاله واللي المستندات بتقوله = رفض برسالة واضحة، مش تصحيح.
   الإعداد: سر FIREBASE_SA_JSON (Service Account لـ panda-orders) + متغير PROJECT_ID. */

const PROJECT = "boda-store-44a77";
const ORIGINS = [
  "https://dshdljfs-prog.github.io",
  "https://pandakidswear.pages.dev",
  "https://panda-kids-wear.pages.dev",
  "http://localhost:8080"
];
/* بروفايات Cloudflare Pages (فروع/معاينات) بتيجي على subdomain متغير */
const PREVIEW_RE = /^https:\/\/[a-z0-9-]+\.(panda-kids-wear|pandakidswear)\.pages\.dev$/;
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/datastore";
const DOCS = `projects/${PROJECT}/databases/(default)/documents`;
const FS = `https://firestore.googleapis.com/v1/${DOCS}`;
const SHIP_GOVS = null; // الشحن مسطح دلوقتي؛ لو بقى حسب المحافظة يتظبط هنا

let cached = { token: "", exp: 0 };

function cors(origin) {
  const ok = ORIGINS.includes(origin) || PREVIEW_RE.test(String(origin || ""));
  return {
    "Access-Control-Allow-Origin": ok ? origin : ORIGINS[0],
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

function json(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: Object.assign({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }, cors(origin))
  });
}

function b64url(buf) {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function accessToken(env) {
  const now = Math.floor(Date.now() / 1000);
  if (cached.token && cached.exp - 60 > now) return cached.token;
  const sa = JSON.parse(env.FIREBASE_SA_JSON);
  const header = { alg: "RS256", typ: "JWT" };
  const claim = {
    iss: sa.client_email,
    scope: SCOPE,
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600
  };
  const enc = (o) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const unsigned = enc(header) + "." + enc(claim);
  const pem = sa.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  const jwt = unsigned + "." + b64url(sig);
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=" + encodeURIComponent(jwt)
  });
  const data = await res.json();
  if (!res.ok) throw new Error("token: " + (data.error_description || data.error || res.status));
  cached = { token: data.access_token, exp: now + Number(data.expires_in || 3600) };
  return cached.token;
}

/* ---------- Firestore REST ---------- */
async function fsGet(env, path) {
  const res = await fetch(`${FS}/${path}`, { headers: { Authorization: "Bearer " + (await accessToken(env)) } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("read " + path + ": " + res.status);
  return res.json();
}

/* آخر N مستند من مجموعة، مرتبة بالتاريخ — قراءة واحدة بس (بدون أي كتابة) */
async function fsRecent(env, collection, field, limit) {
  const body = { structuredQuery: { from: [{ collectionId: collection }], limit: limit || 100,
    orderBy: [{ field: { fieldPath: field }, direction: "DESCENDING" }] } };
  const r = await fetch(`${FS}:runQuery`, { method: "POST", headers: { Authorization: "Bearer " + (await accessToken(env)), "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) return [];
  const rows = await r.json();
  return rows.filter((x) => x.document).map((x) => {
    const out = { id: String(x.document.name || "").split("/").pop() };
    const f = x.document.fields || {};
    for (const k of Object.keys(f)) out[k] = f[k].stringValue ?? f[k].integerValue ?? f[k].booleanValue ?? (f[k].doubleValue ?? null);
    return out;
  });
}

const V = {
  s: (v) => ({ stringValue: String(v == null ? "" : v) }),
  n: (v) => ({ doubleValue: Number(v || 0) }),
  i: (v) => ({ integerValue: String(Math.round(Number(v || 0))) }),
  b: (v) => ({ booleanValue: !!v }),
  nullv: () => ({ nullValue: null }),
  arr: (list) => ({ arrayValue: { values: list } }),
  map: (o) => ({ mapValue: { fields: o } })
};

function val(field) {
  if (!field || typeof field !== "object") return null;
  if ("stringValue" in field) return field.stringValue;
  if ("doubleValue" in field) return Number(field.doubleValue);
  if ("integerValue" in field) return Number(field.integerValue);
  if ("booleanValue" in field) return field.booleanValue;
  if ("nullValue" in field) return null;
  if ("arrayValue" in field) return (field.arrayValue.values || []).map(val);
  if ("mapValue" in field) {
    const out = {};
    Object.keys(field.mapValue.fields || {}).forEach((k) => (out[k] = val(field.mapValue.fields[k])));
    return out;
  }
  return null;
}

function docData(doc) {
  if (!doc || !doc.fields) return null;
  const out = {};
  Object.keys(doc.fields).forEach((k) => (out[k] = val(doc.fields[k])));
  return out;
}

async function fsCommit(env, writes) {
  const res = await fetch(`${FS}:commit`, {
    method: "POST",
    headers: { Authorization: "Bearer " + (await accessToken(env)), "Content-Type": "application/json" },
    body: JSON.stringify({ writes })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error("commit: " + JSON.stringify(data.error || data).slice(0, 200));
  return data;
}

/* ---------- الحساب ---------- */
function orderCode() {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  const rnd = crypto.getRandomValues(new Uint8Array(8));
  for (let i = 0; i < 8; i++) s += A[rnd[i] % A.length];
  return "PKW-" + s;
}

function clean(str, max) {
  return String(str == null ? "" : str).trim().slice(0, max);
}

/* ---------- التحقق من تسجيل دخول العميل (Firebase ID token) ---------- */
const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
let jwksCache = { at: 0, keys: [] };
function b64urlToBytes(str) {
  const s = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  const pad = s + "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
/* uid موثوق من توكن جوجل — بيرجع null لو مفيش توكن أو التوكن مش سليم */
async function verifiedUid(env, idToken) {
  const t = String(idToken || "").trim();
  if (!t) return null;
  try {
    const who = await verifyIdToken(env, t);
    return (who && who.uid) ? String(who.uid) : null;
  } catch (e) {
    return null;
  }
}

async function verifyIdToken(env, idToken) {
  const parts = String(idToken || "").split(".");
  if (parts.length !== 3) return null;
  let header, payload;
  try {
    header = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0])));
    payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1])));
  } catch (e) { return null; }
  if (header.alg !== "RS256") return null;
  if (!jwksCache.keys.length || Date.now() - jwksCache.at > 3600 * 1000) {
    try {
      const r = await fetch(JWKS_URL);
      const j = await r.json();
      jwksCache = { at: Date.now(), keys: Array.isArray(j.keys) ? j.keys : [] };
    } catch (e) { /* نستخدم الكاش القديم */ }
  }
  const jwk = jwksCache.keys.find((k) => k.kid === header.kid) || jwksCache.keys[0];
  if (!jwk) return null;
  let ok = false;
  try {
    const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlToBytes(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  } catch (e) { return null; }
  if (!ok) return null;
  const now = Math.floor(Date.now() / 1000);
  if (Number(payload.exp || 0) <= now) return null;
  if (payload.aud !== PROJECT) return null;
  if (payload.iss !== "https://securetoken.google.com/" + PROJECT) return null;
  if (!payload.sub) return null;
  return { uid: String(payload.sub), name: clean(payload.name || "", 40) };
}
function maskName(name) {
  const n = String(name || "").trim();
  if (!n) return "عميل";
  if (n.length <= 3) return n[0] + "***";
  return n.slice(0, 3) + "***";
}

/* ---------- المزايدة: مقارنة وتبديل ذري (compare-and-set) ---------- */
async function bidHandler(env, body, origin) {
  const who = await verifyIdToken(env, body.idToken);
  if (!who) return json({ ok: false, reason: "لازم تسجل دخول الأول", code: "auth" }, 401, origin);
  const auctionId = clean(body.auctionId, 60);
  const amount = Math.round(Number(body.amount || 0));
  if (!auctionId) return json({ ok: false, reason: "المزاد مش محدد", code: "no_auction" }, 400, origin);
  if (!(amount > 0)) return json({ ok: false, reason: "اكتب قيمة المزايدة", code: "amount" }, 400, origin);

  const ban = await fsGet(env, "pkw_bans/" + who.uid);
  if (ban) return json({ ok: false, reason: "حسابك محظور من المتجر", code: "banned" }, 403, origin);
  const blocked = await fsGet(env, "pkw_auction_blocks/" + auctionId + "_" + who.uid);
  if (blocked) return json({ ok: false, reason: "مش مسموح لك تشارك في المزاد ده", code: "blocked" }, 403, origin);

  const doc = await fsGet(env, "pkw_auctions/" + auctionId);
  if (!doc) return json({ ok: false, reason: "المزاد مش موجود", code: "not_found" }, 404, origin);
  const a = docData(doc);
  const now = Date.now();
  if (a.deleted === true || a.cancelled === true) return json({ ok: false, reason: "المزاد ملغي", code: "cancelled" }, 409, origin);
  if (a.active === false) return json({ ok: false, reason: "المزاد متوقف", code: "paused" }, 409, origin);
  if (now < Number(a.startAt || 0)) return json({ ok: false, reason: "المزاد لسه مابدأش", code: "not_started", startAt: Number(a.startAt || 0) }, 409, origin);
  if (now >= Number(a.endAt || 0)) return json({ ok: false, reason: "المزاد انتهى", code: "ended", endAt: Number(a.endAt || 0) }, 409, origin);

  const top = Number(a.topBid || 0);
  const start = Number(a.priceStart || 0);
  const inc = Number(a.minIncrement || 0);
  const minNext = top > 0 ? top + inc : Math.max(start, 1);
  if (amount < minNext) return json({ ok: false, reason: `أقل مزايدة مسموحة ${minNext}`, code: "too_low", min: minNext }, 400, origin);
  const cap = Number(a.maxBid || 0);
  if (cap && amount > cap) return json({ ok: false, reason: `أقصى مزايدة ${cap}`, code: "too_high", max: cap }, 400, origin);
  if (a.topUid && String(a.topUid) === who.uid) return json({ ok: false, reason: "إنت صاحب أعلى مزايدة بالفعل", code: "same_holder", min: minNext }, 409, origin);
  if (Number(a.lastAmount || 0) === amount && String(a.lastUid || "") === who.uid) return json({ ok: false, reason: "المزايدة دي متسجلة بالفعل", code: "duplicate", min: minNext }, 409, origin);
  const buyNow = Number(a.buyNow || 0);
  if (buyNow && amount >= buyNow) return json({ ok: false, reason: `المزايدة لازم تكون أقل من سعر الشراء الفوري ${buyNow}`, code: "buy_now", buyNow }, 400, origin);

  /* التمديد الذكي: مزايدة في آخر نافذة → تمديد من وقت السيرفر */
  let endAt = Number(a.endAt || 0);
  const win = Number(a.extendWindowSec || 0) * 1000;
  const ext = Number(a.extendSec || 0) * 1000;
  if (win > 0 && ext > 0 && now >= endAt - win) endAt = Math.max(endAt, now + ext);

  const userDoc = await fsGet(env, "pkw_users/" + who.uid).catch(() => null);
  const u = userDoc ? docData(userDoc) : null;
  const name = clean((u && (u.name || u.displayName)) || who.name || "", 40) || "عميل";
  const bidderUids = Array.isArray(a.bidderUids) ? a.bidderUids.slice(0, 300) : [];
  const isNew = bidderUids.indexOf(who.uid) < 0;
  if (isNew) bidderUids.push(who.uid);
  const bidId = "B" + now.toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();

  const writes = [
    {
      update: {
        name: `${DOCS}/pkw_auctions/${auctionId}`,
        fields: {
          topBid: V.i(amount), topUid: V.s(who.uid), topName: V.s(maskName(name)),
          lastUid: V.s(who.uid), lastAmount: V.i(amount),
          bidsCount: V.i(Number(a.bidsCount || 0) + 1),
          bidders: V.i(bidderUids.length), bidderUids: V.arr(bidderUids.map((x) => V.s(x))),
          endAt: V.i(endAt), lastBidAt: V.i(now), topAt: V.i(now),
        },
      },
      updateMask: { fieldPaths: ["topBid", "topUid", "topName", "lastUid", "lastAmount", "bidsCount", "bidders", "bidderUids", "endAt", "lastBidAt", "topAt"] },
      currentDocument: { updateTime: doc.updateTime },
    },
    {
      update: {
        name: `${DOCS}/pkw_bids/${bidId}`,
        fields: {
          auctionId: V.s(auctionId), uid: V.s(who.uid), name: V.s(maskName(name)),
          amount: V.i(amount), at: V.i(now), status: V.s("ok"), ip: V.s(""),
        },
      },
    },
  ];
  /* إشعار للي اتجاوزته مزايدته */
  if (a.topUid && String(a.topUid) !== who.uid) {
    const nid = "N" + now.toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
    writes.push({
      update: {
        name: `${DOCS}/pkw_push_queue/${nid}`,
        fields: {
          title: V.s("🐼 اتجاوزوا مزايدتك"), body: V.s(`${a.title_ar || "المزاد"} — دلوقتي ${amount} جنيه`),
          url: V.s("/auction.html?id=" + auctionId), uid: V.s(String(a.topUid)), at: V.i(now), sent: V.i(0), createdAt: V.i(now),
        },
      },
    });
  }

  let res;
  try {
    res = await fetch(`${FS}:commit`, {
      method: "POST",
      headers: { Authorization: "Bearer " + (await accessToken(env)), "Content-Type": "application/json" },
      body: JSON.stringify({ writes }),
    });
  } catch (e) {
    return json({ ok: false, reason: "مشكلة في الاتصال، جرب تاني", code: "network" }, 502, origin);
  }
  if (res.status === 409 || res.status === 400) {
    const err = await res.json().catch(() => ({}));
    const code = String((err.error || {}).status || "");
    if (res.status === 409 || code === "ABORTED" || code === "FAILED_PRECONDITION") {
      return json({ ok: false, reason: "حد سبقك بمزايدة — حدّث وشوف السعر الجديد", code: "conflict" }, 409, origin);
    }
    return json({ ok: false, reason: "مقدرناش نسجل المزايدة", code: "write" }, 400, origin);
  }
  if (!res.ok) return json({ ok: false, reason: "مقدرناش نسجل المزايدة", code: "write" }, 502, origin);

  return json({
    ok: true, bidId, amount, topBid: amount, topName: maskName(name),
    nextMin: amount + inc, endAt, bidders: bidderUids.length, extended: endAt > Number(a.endAt || 0),
  }, 200, origin);
}

/* ---------- طلب المزاد: عرض وتأكيد الدفع من صفحة الدفع — صاحب الطلب بس ---------- */
function orderPublic(o) {
  return {
    code: String(o.code || o.id || ""),
    status: String(o.status || ""),
    payment: String(o.payment || "cod"),
    source: String(o.source || ""),
    auctionId: String(o.auctionId || ""),
    total: Number(o.total || 0),
    subtotal: Number(o.subtotal || 0),
    shipping: Number(o.shipping || 0),
    discount: Number(o.discount || 0),
    items: Array.isArray(o.items) ? o.items.map((it) => ({ id: String(it.id || ""), name: String(it.name || ""), size: String(it.size || ""), color: String(it.color || ""), qty: Number(it.qty || 1), price: Number(it.price || 0) })) : [],
    customer: { name: String((o.customer || {}).name || ""), phone: String((o.customer || {}).phone || ""), address: String((o.customer || {}).address || ""), gov: String((o.customer || {}).gov || "") },
    createdAt: Number(o.createdAt || 0),
  };
}

async function loadOwnOrder(env, who, body) {
  const code = clean(body.code, 40).toUpperCase();
  if (!/^PKW-[A-Z0-9]{4,12}$/.test(code)) return { err: { reason: "رقم الطلب مش صحيح", code: "bad_code", status: 400 } };
  const doc = await fsGet(env, "pkw_orders/" + encodeURIComponent(code)).catch(() => null);
  const o = docData(doc);
  if (!o) return { err: { reason: "مفيش طلب بالرقم ده", code: "not_found", status: 404 } };
  if (!o.userId || String(o.userId) !== who.uid) return { err: { reason: "الطلب ده مش بتاع الحساب اللي فاتح الصفحة", code: "not_owner", status: 403 } };
  return { order: o, code };
}

async function orderView(env, body, origin) {
  const who = await verifyIdToken(env, body.idToken);
  if (!who) return json({ ok: false, reason: "سجّل دخولك الأول عشان تكمّل الطلب", code: "login" }, 401, origin);
  const r = await loadOwnOrder(env, who, body);
  if (r.err) return json({ ok: false, reason: r.err.reason, code: r.err.code }, r.err.status, origin);
  return json({ ok: true, order: orderPublic(r.order) }, 200, origin);
}

async function orderComplete(env, body, origin) {
  const who = await verifyIdToken(env, body.idToken);
  if (!who) return json({ ok: false, reason: "سجّل دخولك الأول عشان تكمّل الطلب", code: "login" }, 401, origin);
  if (await fsGet(env, "pkw_bans/" + encodeURIComponent(who.uid)).catch(() => null)) return json({ ok: false, reason: "حسابك موقوف — كلّمنا على واتساب", code: "banned" }, 403, origin);
  const r = await loadOwnOrder(env, who, body);
  if (r.err) return json({ ok: false, reason: r.err.reason, code: r.err.code }, r.err.status, origin);
  const o = r.order;
  const code = r.code;
  const status = String(o.status || "");
  if (status === "cancelled") return json({ ok: false, reason: "الطلب ده اتلغى — كلّمنا على واتساب لو محتاج مساعدة", code: "cancelled" }, 409, origin);
  if (status !== "new") return json({ ok: true, already: true, order: orderPublic(o) }, 200, origin);

  const c = body.customer || {};
  const cur = o.customer || {};
  const customer = {
    name: clean(c.name || cur.name, 60),
    phone: clean(c.phone || cur.phone, 20),
    address: clean(c.address, 300),
    gov: clean(c.gov, 40),
    notes: clean(c.notes || cur.notes, 300),
  };
  if (customer.name.length < 3) return json({ ok: false, reason: "اكتب اسمك بالكامل", code: "name" }, 400, origin);
  if (!/^01[0-9]{9}$/.test(customer.phone)) return json({ ok: false, reason: "رقم الموبايل مش صحيح", code: "phone" }, 400, origin);
  if (customer.address.length < 8) return json({ ok: false, reason: "اكتب عنوان أوضح", code: "address" }, 400, origin);
  if (!customer.gov) return json({ ok: false, reason: "اختار المحافظة", code: "gov" }, 400, origin);

  const now = Date.now();
  const writes = [{
    update: {
      name: `${DOCS}/pkw_orders/${code}`,
      fields: {
        customer: V.map({ name: V.s(customer.name), phone: V.s(customer.phone), address: V.s(customer.address), gov: V.s(customer.gov), notes: V.s(customer.notes) }),
        status: V.s("confirmed"),
        customerConfirmedAt: V.i(now),
        confirmSource: V.s("customer"),
        payment: V.s("cod"),
        updatedAt: V.i(now),
      },
    },
    updateMask: { fieldPaths: ["customer", "status", "customerConfirmedAt", "confirmSource", "payment", "updatedAt"] },
  }];
  if (String(o.source || "") === "auction" && o.auctionId) {
    writes.push({
      update: {
        name: `${DOCS}/pkw_auction_winners/${encodeURIComponent(String(o.auctionId))}`,
        fields: { status: V.s("confirmed"), confirmedAt: V.i(now) },
      },
      updateMask: { fieldPaths: ["status", "confirmedAt"] },
    });
  }
  try { await fsCommit(env, writes); }
  catch (e) { return json({ ok: false, reason: "مقدرناش نحفظ الطلب، جرب تاني", code: "write" }, 502, origin); }
  const after = Object.assign({}, o, { customer, status: "confirmed" });
  return json({ ok: true, order: orderPublic(after) }, 200, origin);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
    /* /health: بصمة النسخة المنشورة — للمطابقة الأوتوماتيك مع main */
    if (request.method === "GET" && new URL(request.url).pathname === "/health") {
      return json({ ok: true, service: "panda-orders", build: env.BUILD_ID || "" }, 200, origin);
    }
    if (request.method !== "POST") return json({ ok: false, error: "method" }, 405, origin);
    const url = new URL(request.url);
    if (url.pathname.endsWith("/order-view") || url.pathname.endsWith("/order-complete")) {
      let ob;
      try { ob = await request.json(); } catch (e) { return json({ ok: false, reason: "الطلب مش مفهوم", code: "body" }, 400, origin); }
      return url.pathname.endsWith("/order-view") ? orderView(env, ob || {}, origin) : orderComplete(env, ob || {}, origin);
    }
    if (url.pathname.endsWith("/bid")) {
      let bb;
      try { bb = await request.json(); } catch (e) { return json({ ok: false, reason: "الطلب مش مفهوم", code: "body" }, 400, origin); }
      return bidHandler(env, bb || {}, origin);
    }
    if (url.pathname.endsWith("/complaint")) {
      let cb;
      try { cb = await request.json(); } catch (e) { return json({ ok: false, reason: "الشكوى مش مفهومة" }, 400, origin); }
      const name = clean(cb.name, 60);
      const phone = clean(cb.phone, 20);
      const text = clean(cb.text, 1000);
      const uid = await verifiedUid(env, cb.idToken);
      if (text.length < 5) return json({ ok: false, reason: "اكتب شكوتك بتفصيل أكتر" }, 400, origin);
      if (!name) return json({ ok: false, reason: "اكتب اسمك" }, 400, origin);
      if (phone && !/^01[0-9]{9}$/.test(phone)) return json({ ok: false, reason: "رقم الموبايل مش صحيح" }, 400, origin);
      /* حد أقصى: ٣ شكاوى في الساعة لكل IP و٣ لكل رقم — قراءة واحدة للأخيرة بس، من غير أي كتابة زيادة */
      const ip = String(request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "").split(",")[0].trim();
      const cutoff = Date.now() - 3600 * 1000;
      const recent = await fsRecent(env, "pkw_complaints", "at", 100);
      const inHour = recent.filter((c) => Number(c.at || 0) >= cutoff);
      const ipCount = ip ? inHour.filter((c) => String(c.ip || "") === ip).length : 0;
      const phoneCount = phone ? inHour.filter((c) => String(c.phone || "") === phone).length : 0;
      if (ipCount >= 3 || phoneCount >= 3) return json({ ok: false, reason: "بعتهت شكاوى كتير، جرب بعد شوية" }, 429, origin);
      const at = Date.now();
      const cid = "CMP" + at.toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();
      const w = await fetch(`${FS}/pkw_complaints/${cid}`, {
        method: "PATCH",
        headers: { Authorization: "Bearer " + (await accessToken(env)), "content-type": "application/json" },
        body: JSON.stringify({ fields: {
          name: { stringValue: name }, phone: { stringValue: phone || "" }, text: { stringValue: text },
          uid: uid ? { stringValue: uid } : { nullValue: null }, status: { stringValue: "new" },
          ip: { stringValue: ip || "" },
          at: { integerValue: String(at) },
        } }),
      });
      if (!w.ok) return json({ ok: false, reason: "مقدرناش نسجل الشكوى، جرب تاني" }, 502, origin);
      return json({ ok: true, id: cid }, 200, origin);
    }
    if (!url.pathname.endsWith("/order")) return json({ ok: false, error: "not found" }, 404, origin);

    let body;
    try { body = await request.json(); } catch (e) { return json({ ok: false, reason: "الطلب مش مفهوم" }, 400, origin); }

    const refuse = (reason, code) => json({ ok: false, reason }, code || 400, origin);

    /* بيانات العميل */
    const c = body.customer || {};
    const customer = {
      name: clean(c.name, 60),
      phone: clean(c.phone, 20),
      address: clean(c.address, 300),
      gov: clean(c.gov, 40),
      notes: clean(c.notes, 300)
    };
    if (customer.name.length < 3) return refuse("اكتب اسمك بالكامل");
    if (!/^01[0-9]{9}$/.test(customer.phone)) return refuse("رقم الموبايل مش صحيح");
    if (customer.address.length < 8) return refuse("اكتب عنوان أوضح");
    if (!customer.gov) return refuse("اختار المحافظة");
    /* الحظر: نفس فكرة القواعد — بنبص على صف الحساب وصف الموبايل قبل أي كتابة */
    /* الهوية بتتأكد من توكن جوجل مش من نص بيبعته المتصفح:
       توكن صالح = بنستخدم uid بتاعه، مفيش توكن = طلب زائر من غير حساب. */
    const uid = await verifiedUid(env, body.idToken);
    if (await fsGet(env, "pkw_bans/" + encodeURIComponent(customer.phone))) return refuse("حسابك موقوف — كلّمنا على واتساب", 403);
    if (uid && await fsGet(env, "pkw_bans/" + encodeURIComponent(uid))) return refuse("حسابك موقوف — كلّمنا على واتساب", 403);
    const email = clean(body.email || (c.email || ""), 120).toLowerCase();
    if (email && await fsGet(env, "pkw_bans/" + email)) return refuse("حسابك موقوف — كلّمنا على واتساب", 403);
    /* حد الطلبات ومنع التكرار — قراءة واحدة لآخر ٦٠ طلب، من غير أي كتابة زيادة */
    const ip = String(request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "").split(",")[0].trim();
    const nowMs0 = Date.now();
    const recentOrders = await fsRecent(env, "pkw_orders", "createdAt", 60);
    const idem = clean(body.idem, 64);
    if (idem) {
      /* نفس بصمة السلة في خلال ١٠ دقايق = نفس الطلب؛ بنرجع الطلب اللي اتعمل بدل ما نعمل واحد تاني */
      const dup = recentOrders.find((o) => String(o.idem || "") === idem && Number(o.createdAt || 0) >= nowMs0 - 600000);
      if (dup) return json({ ok: true, code: dup.code || dup.id, duplicate: true, subtotal: dup.subtotal, shipping: dup.shipping, discount: dup.discount, total: dup.total }, 200, origin);
    }
    const hourAgo = nowMs0 - 3600e3, dayAgo = nowMs0 - 86400e3;
    /* حد الرقم بيتحسب على رقم الحساب المسجل لو فيه حساب — مش على الرقم اللي بيتكتب في الفورم */
    let acctPhone = "";
    if (uid) {
      const u = await fsGet(env, "pkw_users/" + encodeURIComponent(uid)).catch(() => null);
      const ud = docData(u) || {};
      acctPhone = String(ud.phone || ud.phoneNumber || "").replace(/[^0-9]/g, "");
    }
    const limitPhone = acctPhone || customer.phone;
    const ipCount = ip ? recentOrders.filter((o) => Number(o.createdAt || 0) >= hourAgo && String(o.ip || "") === ip).length : 0;
    const phoneCount = recentOrders.filter((o) => Number(o.createdAt || 0) >= dayAgo && String(o.phone || "") === limitPhone).length;
    if (ip && ipCount >= 5) return json({ ok: false, reason: "بعتت طلبات كتير من نفس الاتصال — استنى شوية وجرب تاني أو كلّمنا على واتساب", code: "rate_ip" }, 429, origin);
    if (phoneCount >= 3) return json({ ok: false, reason: "الرقم ده عمل طلبات كتير النهاردة — كلّمنا على واتساب ونكمّل طلبك", code: "rate_phone" }, 429, origin);

    const payment = body.payment === "wallet" ? "wallet" : "cod";
    const lang = body.lang === "en" ? "en" : "ar";
    const lines = Array.isArray(body.items) ? body.items.slice(0, 20) : [];
    if (!lines.length) return refuse("السلة فاضية");

    /* المنتجات من المستندات نفسها */
    const ids = Array.from(new Set(lines.map((l) => clean(l.id, 40)).filter(Boolean)));
    const products = {};
    const rawProducts = {};
    await Promise.all(ids.map(async (id) => {
      const doc = await fsGet(env, "pkw_products/" + encodeURIComponent(id));
      products[id] = doc ? docData(doc) : null;
      rawProducts[id] = doc;
    }));

    const items = [];
    const qtyById = {};
    let subtotal = 0;
    for (const line of lines) {
      const id = clean(line.id, 40);
      const p = products[id];
      if (!p) return refuse("في منتج في السلة مش موجود في المتجر — امسحه وجرب تاني");
      if (p.hidden === true) return refuse("في منتج في السلة مش معروض للبيع دلوقتي");
      if (p.demo === true) return refuse("في منتجات تجريبية في السلة — مش متاحة للطلب لسه");
      const qty = Math.max(1, Math.min(50, Math.round(Number(line.qty) || 1)));
      const stock = Number(p.stock || 0);
      if (stock <= 0) return refuse("«" + (p.name_ar || p.name_en || id) + "» خلص من المخزون");
      /* بنجمع الكمية على نفس المنتج: السلة ممكن يكون فيها نفس القطعة في أكتر من سطر */
      const already = qtyById[id] || 0;
      if (already + qty > stock) return refuse("الكمية مش متاحة — المتاح من «" + (p.name_ar || p.name_en || id) + "» " + stock + " بس");
      qtyById[id] = already + qty;
      const size = clean(line.size, 30);
      const color = clean(line.color, 40);
      if (Array.isArray(p.sizes) && p.sizes.length && size && !p.sizes.includes(size)) return refuse("المقاس «" + size + "» مش متاح للمنتج ده");
      const price = Number(p.price || 0);
      subtotal += price * qty;
      items.push({ id, name: clean(p.name_ar || p.name_en || id, 120), size, color, qty, price });
    }
    if (!items.length) return refuse("السلة فاضية");

    /* الشحن من إعدادات المتجر */
    const cfgDoc = await fsGet(env, "pkw_public/config");
    const cfg = docData(cfgDoc) || {};
    const shippingConfirmed = cfg.shippingConfirmed === true && cfg.shipping !== null && cfg.shipping !== undefined && cfg.shipping !== "";
    const freeOver = Number(cfg.freeOver || 0);
    let shipping = null;
    if (shippingConfirmed) {
      const base = Number(cfg.shipping || 0);
      shipping = freeOver > 0 && subtotal >= freeOver ? 0 : base;
    }

    /* الكوبون من المستند */
    let discount = 0;
    let couponCode = "";
    let wheelCoupon = false;
    const rawCoupon = clean(body.coupon, 24).toUpperCase();
    if (rawCoupon) {
      const cdoc = await fsGet(env, "pkw_coupons/" + encodeURIComponent(rawCoupon));
      const cp = docData(cdoc);
      if (!cp) return refuse("الكود غير صحيح أو منتهي أو مستخدم قبل كده");
      if (cp.active === false) return refuse("الكود ده موقوف");
      if (cp.used === true) return refuse("الكود ده مستخدم قبل كده");
      const now = Date.now();
      const ends = Number(cp.endsAt || cp.expires || 0);
      if (ends && ends < now) return refuse("الكود ده انتهى");
      const starts = Number(cp.startsAt || 0);
      if (starts && starts > now) return refuse("الكود ده لسه مبدأش");
      if (cp.minOrder && subtotal < Number(cp.minOrder)) return refuse("الكود محتاج طلب بقيمة " + Number(cp.minOrder) + " ج.م على الأقل");
      if (Number(cp.maxUses) > 0 && Number(cp.uses || 0) >= Number(cp.maxUses)) return refuse("الكود ده استنفد عدد استخداماته");
      if (cp.ownerUid && cp.ownerUid !== (uid || null)) return refuse("الكود ده مش بتاع الحساب اللي بيطلب");
      const forUids = Array.isArray(cp.forUids) ? cp.forUids.map(String) : [];
      const forPhones = Array.isArray(cp.forPhones) ? cp.forPhones.map(String) : [];
      if (forUids.length || forPhones.length) {
        const uidOk = uid && forUids.includes(String(uid));
        const phoneOk = forPhones.includes(String(customer.phone || ""));
        if (!uidOk && !phoneOk) return refuse("الكود ده مخصوص لعملاء معينين");
      }
      if (cp.type === "percent") discount = Math.round((subtotal * Number(cp.value || 0)) / 100);
      else if (cp.type === "shipping") { discount = 0; shipping = 0; }
      else if (cp.type === "fixed") discount = Math.min(Number(cp.value || 0), subtotal);
      discount = Math.max(0, Math.min(discount, subtotal));
      couponCode = rawCoupon;
      /* كوبون العجلة (ownerUid موجود) بيتحسب مرة واحدة بس؛ كوبونات اللوحة برومو بيتكرر */
      wheelCoupon = !!cp.ownerUid;
      var couponLimited = Number(cp.maxUses) > 0;
      /* منع الاستخدام المزدوج: بنقفل على نسخة الكوبون اللي قريتها */
      var couponGuard = cdoc.updateTime;
      var couponPath = cdoc.name;
    }

    const total = Math.max(0, subtotal + (shipping || 0) - discount);
    const code = orderCode();
    const nowMs = Date.now();

    const orderFields = {
      code: V.s(code),
      userId: uid ? V.s(uid) : V.nullv(),
      customer: V.map({
        name: V.s(customer.name), phone: V.s(customer.phone), address: V.s(customer.address),
        gov: V.s(customer.gov), notes: V.s(customer.notes)
      }),
      items: V.arr(items.map((i) => V.map({
        id: V.s(i.id), name: V.s(i.name), size: V.s(i.size), color: V.s(i.color),
        qty: V.i(i.qty), price: V.n(i.price)
      }))),
      itemIds: V.arr(items.map((i) => V.s(i.id))),
      subtotal: V.n(subtotal),
      shipping: shipping === null ? V.nullv() : V.n(shipping),
      discount: V.n(discount),
      total: V.n(total),
      coupon: V.s(couponCode),
      payment: V.s(payment),
      status: V.s("new"),
      createdAt: V.i(nowMs),
      lang: V.s(lang),
      ip: V.s(ip || ""),
      phone: V.s(limitPhone),
      idem: V.s(idem || ""),
      server: V.b(true)
    };

    const writes = [{
      update: { name: `${DOCS}/pkw_orders/${code}`, fields: orderFields }
    }];
    /* خصم المخزون في نفس الـcommit: لو حد سبقنا وعدّل المنتج، الـcommit كله بيفشل ومفيش طلب بيتكتب */
    Object.keys(qtyById).forEach((id) => {
      const raw = rawProducts[id];
      const p = products[id];
      if (!raw || !p) return;
      const left = Math.max(0, Number(p.stock || 0) - qtyById[id]);
      writes.push({
        update: {
          name: raw.name,
          fields: Object.assign({}, raw.fields, { stock: V.i(left), stockUpdatedAt: V.i(nowMs) })
        },
        currentDocument: { updateTime: raw.updateTime }
      });
    });
    if (couponCode && couponGuard && (wheelCoupon || couponLimited)) {
      const cdoc = await fsGet(env, "pkw_coupons/" + encodeURIComponent(couponCode));
      writes.push({
        update: {
          name: cdoc.name,
          fields: Object.assign({}, cdoc.fields, wheelCoupon ? { used: V.b(true) } : {}, {
            usedAt: V.i(nowMs),
            usedOrder: V.s(code),
            /* العدّاد بيقرا integer أو double، فأي كتابة من برّه مش بتتخطى حد الاستخدام */
            uses: V.i(Number(val((cdoc.fields || {}).uses) || 0) + 1)
          })
        },
        currentDocument: { updateTime: couponGuard }
      });
    }

    try {
      await fsCommit(env, writes);
    } catch (e) {
      const msg = String(e.message || "");
      if (msg.includes("FAILED_PRECONDITION")) {
        if (msg.includes("pkw_products")) return refuse("الكمية اللي في السلة اتغيرت — راجع السلة وجرب تاني", 409);
        return refuse("الكود ده استخدم للتو — جرّب من غيره", 409);
      }
      console.log("pkw commit failed:", msg.slice(0, 400));
      return json({ ok: false, reason: "مش قادر أسجل الطلب دلوقتي، جرّب تاني" }, 502, origin);
    }

    return json({
      ok: true,
      code,
      subtotal, shipping, discount, total,
      coupon: couponCode,
      items: items.map((i) => ({ id: i.id, qty: i.qty, price: i.price }))
    }, 200, origin);
  }
};
