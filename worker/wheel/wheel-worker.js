/* ============================================================================
 PANDA — Lucky Wheel: trusted draw (Cloudflare Worker, free plan)
 The browser never decides a prize. This Worker verifies who is spinning,
 reads settings + prizes from Firestore, enforces every play rule, picks the
 prize with a CSPRNG over the eligible weights only, writes the spin (and the
 coupon) with a service credential the page never sees, and answers the page
 with the result for the animation.
 Secrets (dashboard, never in code): API_KEY, SERVICE_EMAIL, SERVICE_PASS, HMAC_KEY
 Vars: PROJECT_ID, PREFIX, COUPON_COLLECTION
 ========================================================================== */
const SITE_ORIGIN = "https://dshdljfs-prog.github.io";
const ALLOWED_ORIGINS = [/^https:\/\/dshdljfs-prog\.github\.io$/, /^https:\/\/panda-kids-wear\.pages\.dev$/, /^https:\/\/[a-z0-9-]+\.panda-kids-wear\.pages\.dev$/, /^https:\/\/pandakidswear\.pages\.dev$/, /^https:\/\/[a-z0-9-]+\.pandakidswear\.pages\.dev$/, /^http:\/\/localhost:8080$/];
const allowOrigin = (req) => {
 const o = (req && req.headers.get("origin")) || "";
 return ALLOWED_ORIGINS.some((re) => re.test(o)) ? o : SITE_ORIGIN;
};
const CORS = {
 "access-control-allow-origin": SITE_ORIGIN,
 "access-control-allow-headers": "content-type",
 "access-control-allow-methods": "GET,POST,OPTIONS",
 "access-control-max-age": "86400",
};
function json(o, status = 200) {
 return new Response(JSON.stringify(o), {
 status,
 headers: { ...CORS, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
 });
}
const now = () => Date.now();

/* ---------- firestore value helpers ---------- */
function plain(fields) {
 if (!fields) return null;
 const out = {};
 for (const [k, v] of Object.entries(fields)) out[k] = plainValue(v);
 return out;
}
function plainValue(v) {
 if (!v || typeof v !== "object") return null;
 if ("stringValue" in v) return v.stringValue;
 if ("integerValue" in v) return Number(v.integerValue);
 if ("doubleValue" in v) return Number(v.doubleValue);
 if ("booleanValue" in v) return !!v.booleanValue;
 if ("nullValue" in v) return null;
 if ("timestampValue" in v) return Date.parse(v.timestampValue);
 if ("mapValue" in v) return plain(v.mapValue.fields);
 if ("arrayValue" in v) return (v.arrayValue.values || []).map(plainValue);
 return null;
}

/* ---------- auth ---------- */
let TOK = { t: null, exp: 0 };
async function serviceToken(env) {
 const sec = Math.floor(now() / 1000);
 if (TOK.t && TOK.exp > sec + 120) return TOK.t;
 const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${env.API_KEY}`, {
 method: "POST",
 headers: { "content-type": "application/json" },
 body: JSON.stringify({ email: env.SERVICE_EMAIL, password: env.SERVICE_PASS, returnSecureToken: true }),
 });
 if (!r.ok) throw new Error("service_auth_" + r.status);
 const d = await r.json();
 TOK = { t: d.idToken, exp: sec + Number(d.expiresIn || 3600) };
 return d.idToken;
}
async function verifyIdToken(env, idToken) {
 const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${env.API_KEY}`, {
 method: "POST",
 headers: { "content-type": "application/json" },
 body: JSON.stringify({ idToken }),
 });
 if (!r.ok) return null;
 const d = await r.json();
 const u = (d.users || [])[0];
 return u ? { uid: u.localId, email: u.email || "", emailVerified: u.emailVerified === true || u.emailVerified === "true" } : null;
}

/* ---------- signed guest token ---------- */
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function hmac(env, msg) {
 const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.HMAC_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
 return b64u(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg)));
}
const GUEST_DAYS = 30;
async function issueGuest(env, ipHash, uaHash) {
 const gid = b64u(crypto.getRandomValues(new Uint8Array(12)));
 const exp = now() + GUEST_DAYS * 86400000;
 const sig = await hmac(env, `g|${gid}|${exp}|${ipHash}|${uaHash}`);
 return { gid, exp, t: `${gid}.${exp}.${sig}` };
}
async function readGuest(env, t, ipHash, uaHash) {
 const parts = String(t || "").split(".");
 if (parts.length !== 3) return null;
 const [gid, expS, sig] = parts;
 const exp = Number(expS);
 if (!gid || !exp || exp < now()) return null;
 const want = await hmac(env, `g|${gid}|${exp}|${ipHash}|${uaHash}`);
 if (want.length !== sig.length) return null;
 let diff = 0;
 for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i);
 return diff === 0 ? { gid, exp } : null;
}
async function sha(s) {
 return b64u(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(s))));
}

/* ---------- firestore REST ---------- */
function fsBase(env) {
 return `https://firestore.googleapis.com/v1/projects/${env.PROJECT_ID}/databases/(default)/documents`;
}
async function fsGet(env, coll, id) {
 const r = await fetch(`${fsBase(env)}/${coll}/${encodeURIComponent(id)}`, {
 headers: { authorization: `Bearer ${await serviceToken(env)}` },
 });
 if (r.status === 404) return null;
 if (!r.ok) {
 const body = await r.text().catch(() => "");
 throw new Error(`fs_get_${coll}_${r.status}:${body.slice(0, 200)}`);
 }
 const d = await r.json();
 return { id, data: plain(d.fields) || {}, updateTime: d.updateTime };
}
async function fsList(env, coll, pageSize = 100) {
 const r = await fetch(`${fsBase(env)}/${coll}?pageSize=${pageSize}`, {
 headers: { authorization: `Bearer ${await serviceToken(env)}` },
 });
 if (!r.ok) throw new Error(`fs_list_${coll}_${r.status}`);
 const d = await r.json();
 return (d.documents || []).map((x) => ({ id: x.name.split("/").pop(), data: plain(x.fields) || {} }));
}
async function fsCommit(env, writes) {
 const r = await fetch(`${fsBase(env)}:commit`, {
 method: "POST",
 headers: { authorization: `Bearer ${await serviceToken(env)}`, "content-type": "application/json" },
 body: JSON.stringify({ writes }),
 });
 const body = await r.json().catch(() => ({}));
 if (!r.ok) {
 const err = new Error("fs_commit_" + r.status);
 err.detail = body;
 err.status = r.status;
 throw err;
 }
 return body;
}
/* count documents matching a simple equality query (used for prize caps) */
async function fsCountInWindow(env, coll, key, periodStart) {
 const r = await fetch(`${fsBase(env)}:runAggregationQuery`, {
 method: "POST",
 headers: { authorization: `Bearer ${await serviceToken(env)}`, "content-type": "application/json" },
 body: JSON.stringify({
 structuredAggregationQuery: {
 structuredQuery: {
 from: [{ collectionId: coll }],
 where: {
 compositeFilter: {
 op: "AND",
 filters: [
 { fieldFilter: { field: { fieldPath: "key" }, op: "EQUAL", value: { stringValue: String(key) } } },
 { fieldFilter: { field: { fieldPath: "periodStart" }, op: "EQUAL", value: { integerValue: String(periodStart) } } },
 ],
 },
 },
 },
 aggregations: [{ alias: "n", count: {} }],
 },
 }),
 });
 if (!r.ok) return null;
 const rows = await r.json();
 const agg = (rows[0] && rows[0].result && rows[0].result.aggregateFields) || {};
 return agg.n ? Number(plainValue(agg.n)) : 0;
}

async function fsLatestSpinAt(env, coll, key) {
 const r = await fetch(`${fsBase(env)}:runQuery`, {
 method: "POST",
 headers: { authorization: `Bearer ${await serviceToken(env)}`, "content-type": "application/json" },
 body: JSON.stringify({
 structuredQuery: {
 from: [{ collectionId: coll }],
 where: { fieldFilter: { field: { fieldPath: "key" }, op: "EQUAL", value: { stringValue: String(key) } } },
 orderBy: [{ field: { fieldPath: "at" }, direction: "DESCENDING" }],
 limit: 1,
 },
 }),
 });
 if (!r.ok) return null;
 const rows = await r.json();
 const doc = rows[0] && rows[0].document;
 if (!doc) return 0;
 return Number(plain(doc.fields).at) || 0;
}

/* Spin grants written by the Telegram admin bot: pkw_wheel_grants/{uid}
 { extraSpins, noCooldown, expiresAt, grantedBy, createdAt }. Read only. */
async function readGrant(env, uid) {
 if (!uid) return null;
 let d = null;
 try { d = await fsGet(env, `${P(env)}_grants`, docId(uid)); } catch (e) { return null; }
 if (!d) return null;
 const g = d.data || {};
 const exp = Number(g.expiresAt) || 0;
 if (exp && exp < now()) return null;
 return {
 extraSpins: Math.max(0, Math.min(1000, Number(g.extraSpins) || 0)),
 noCooldown: g.noCooldown === true,
 expiresAt: exp,
 grantedBy: g.grantedBy || "",
 };
}

async function fsCount(env, coll, field, value) {
 const r = await fetch(`${fsBase(env)}:runAggregationQuery`, {
 method: "POST",
 headers: { authorization: `Bearer ${await serviceToken(env)}`, "content-type": "application/json" },
 body: JSON.stringify({
 structuredAggregationQuery: {
 structuredQuery: {
 from: [{ collectionId: coll }],
 where: {
 fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: { stringValue: String(value) } },
 },
 },
 aggregations: [{ alias: "n", count: {} }],
 },
 }),
 });
 if (!r.ok) return null;
 const rows = await r.json();
 const agg = (rows[0] && rows[0].result && rows[0].result.aggregateFields) || {};
 return agg.n ? Number(plainValue(agg.n)) : 0;
}

/* ---------- settings ---------- */
const P = (env) => String(env.PREFIX || "wheel").replace(/[^a-z0-9_]/gi, "");
const C = (env) => ({
 config: `${P(env)}_config`,
 prizes: `${P(env)}_prizes`,
 spins: `${P(env)}_spins`,
 state: `${P(env)}_state`,
 coupons: env.COUPON_COLLECTION || `${P(env)}_coupons`,
 logs: `${P(env)}_logs`,
});
const DEFAULTS = {
 enabled: false,
 hidden: true,
 pausedMsg: "عجلة الحظ متوقفة مؤقتًا، ترقبوا عودتها قريبًا",
 title_ar: "عجلة الحظ",
 title_en: "Lucky Wheel",
 desc_ar: "",
 desc_en: "",
 panda_ar: ["أهلاً بيك! جرب حظك مع باندا 🐼"],
 win_ar: "مبروك! كسبت",
 lose_ar: "قريب أوي! جرب تاني بكرة",
 soundOn: true,
 play: { guestsAllowed: false, spinsPerPeriod: 1, period: "day", customDays: 7, cooldownSeconds: 86400 },
 coupon: { expiryDays: 14, minOrder: 0, singleUse: true },
 window: { on: false, fromAt: 0, toAt: 0, daily: false, dailyFrom: 1080, dailyTo: 1380, tzOffsetMinutes: 120 },
 colors: { ring: ["#c9a227", "#0b0b0b", "#e8d9a8", "#7a1f1f"], text: "#ffffff", hub: "#0b0b0b", pointer: "#c9a227", bg: "#faf7f1" },
};
function mergeConfig(raw) {
 const c = { ...DEFAULTS, ...(raw || {}) };
 c.play = { ...DEFAULTS.play, ...((raw && raw.play) || {}) };
 c.coupon = { ...DEFAULTS.coupon, ...((raw && raw.coupon) || {}) };
 c.colors = { ...DEFAULTS.colors, ...((raw && raw.colors) || {}) };
 c.window = { ...DEFAULTS.window, ...((raw && raw.window) || {}) };
 return c;
}
/* Is the wheel open right now? Absolute from/to plus an optional daily window.
 tzOffsetMinutes is the store's offset from UTC (Cairo = 120). */
function windowState(cfg, t) {
 const w = (cfg && cfg.window) || {};
 if (w.on !== true) return { open: true, nextOpenAt: 0, closeAt: 0, reason: "off" };
 const tz = Number(w.tzOffsetMinutes);
 const off = Number.isFinite(tz) ? tz : 120;
 const fromAt = Number(w.fromAt) || 0;
 const toAt = Number(w.toAt) || 0;
 if (fromAt && t < fromAt) return { open: false, nextOpenAt: fromAt, closeAt: toAt, reason: "before" };
 if (toAt && t >= toAt) return { open: false, nextOpenAt: 0, closeAt: toAt, reason: "after" };
 if (w.daily === true) {
 const clamp = (n, a, b) => Math.max(a, Math.min(b, Number.isFinite(n) ? n : a));
 const startMin = clamp(Number(w.dailyFrom), 0, 1439);
 const endMin = clamp(Number(w.dailyTo), 0, 1440);
 if (startMin === endMin) return { open: true, nextOpenAt: 0, closeAt: 0, reason: "all-day" };
 const localMs = t + off * 60000;
 const dayStart = Math.floor(localMs / 86400000) * 86400000;
 const startAt = dayStart + startMin * 60000 - off * 60000;
 const endAt = dayStart + endMin * 60000 - off * 60000;
 if (endMin > startMin) {
 if (t < startAt) return { open: false, nextOpenAt: startAt, closeAt: endAt, reason: "daily-before" };
 if (t >= endAt) return { open: false, nextOpenAt: startAt + 86400000, closeAt: endAt + 86400000, reason: "daily-after" };
 return { open: true, nextOpenAt: 0, closeAt: endAt, reason: "daily-open" };
 }
 /* window crosses midnight, e.g. 22:00 to 02:00 */
 if (t >= startAt) return { open: true, nextOpenAt: 0, closeAt: endAt + 86400000, reason: "daily-open" };
 if (t < endAt) return { open: true, nextOpenAt: 0, closeAt: endAt, reason: "daily-open" };
 return { open: false, nextOpenAt: startAt, closeAt: endAt, reason: "daily-before" };
 }
 return { open: true, nextOpenAt: 0, closeAt: 0, reason: "open" };
}

function periodWindow(cfg, t) {
 t = t || now();
 const play = cfg.play || {};
 const period = play.period === "week" ? "week" : play.period === "custom" ? "custom" : "day";
 const d = new Date(t);
 let start;
 if (period === "week") {
 const day = (d.getDay() + 6) % 7;
 start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - day).getTime();
 } else if (period === "custom") {
 const days = Math.max(1, Math.min(90, Number(play.customDays) || 7));
 start = t - days * 86400000;
 } else {
 start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
 }
 const lengthMs = period === "day" ? 86400000 : period === "week" ? 7 * 86400000 : Math.max(1, Math.min(90, Number(play.customDays) || 7)) * 86400000;
 return { period, start, lengthMs };
}
function prizeEligible(p, t) {
 if (!p || p.active === false) return false;
 if (Number(p.startsAt) && t < Number(p.startsAt)) return false;
 if (Number(p.endsAt) && t > Number(p.endsAt)) return false;
 if (p.stock != null && Number(p.stock) === 0) return false;
 if (Number(p.weight) <= 0) return false;
 return true;
}
function pickWeighted(list) {
 const total = list.reduce((n, x) => n + Math.max(0, Number(x.w) || 0), 0);
 if (total <= 0) return null;
 const buf = new Uint32Array(1);
 crypto.getRandomValues(buf);
 let r = (buf[0] / 4294967296) * total;
 for (const item of list) {
 r -= Math.max(0, Number(item.w) || 0);
 if (r < 0) return item;
 }
 return list[list.length - 1];
}
const COUPON_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function couponCode() {
 const b = crypto.getRandomValues(new Uint8Array(6));
 let s = "";
 for (const x of b) s += COUPON_CHARS[x % COUPON_CHARS.length];
 return "PANDA-" + s;
}

/* ---------- identity ---------- */
async function identityOf(req, env, body) {
 const ip = req.headers.get("cf-connecting-ip") || "";
 const ua = req.headers.get("user-agent") || "";
 const ipHash = (await sha(ip + "|" + (env.HMAC_KEY || ""))).slice(0, 16);
 const uaHash = (await sha(ua)).slice(0, 12);
 if (body && body.idToken) {
 const u = await verifyIdToken(env, body.idToken);
 if (!u) return { error: json({ error: "bad_token", needLogin: true }, 401) };
 return { kind: "user", key: "u:" + u.uid, uid: u.uid, email: u.email, emailVerified: u.emailVerified === true, ipHash, uaHash };
 }
 const g = await readGuest(env, body && body.guest, ipHash, uaHash);
 if (g) return { kind: "guest", key: "g:" + g.gid, guestT: (body && body.guest) || null, ipHash, uaHash };
 const fresh = await issueGuest(env, ipHash, uaHash);
 return { kind: "guest", key: "g:" + fresh.gid, guestT: fresh.t, ipHash, uaHash };
}
const docId = (s) => String(s).replace(/[^A-Za-z0-9:_-]/g, "_").slice(0, 200);

function publicPrize(p) {
 return {
 id: p.id, label_ar: p.label_ar || "", label_en: p.label_en || "", type: p.type || "none",
 percent: Number(p.percent) || 0, amount: Number(p.amount) || 0, points: Number(p.points) || 0,
 image: p.image || "", color: p.color || "",
 };
}

/* ---------- routes ---------- */
async function configRoute(env) {
 const col = C(env);
 const cfgDoc = await fsGet(env, col.config, "main");
 const cfg = mergeConfig(cfgDoc ? cfgDoc.data : null);
 const prizes = (await fsList(env, col.prizes, 100))
 .map((p) => ({ id: p.id, ...p.data }))
 .filter((p) => p.active !== false)
 .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0) || String(a.id).localeCompare(String(b.id)));
 return json({
 config: {
 enabled: cfg.enabled !== false, hidden: cfg.hidden === true, pausedMsg: cfg.pausedMsg,
 title_ar: cfg.title_ar, title_en: cfg.title_en, desc_ar: cfg.desc_ar, desc_en: cfg.desc_en,
 panda_ar: cfg.panda_ar || [], panda_en: cfg.panda_en || [],
 win_ar: cfg.win_ar, win_en: cfg.win_en, lose_ar: cfg.lose_ar, lose_en: cfg.lose_en,
 soundOn: cfg.soundOn !== false, play: cfg.play, coupon: cfg.coupon, colors: cfg.colors,
 window: windowState(cfg, now()), windowCfg: cfg.window,
 },
 prizes: prizes.map(publicPrize),
 serverTime: now(),
 });
}

/* A banned account (pkw_bans/{uid}, written by the Telegram admin bot) cannot spin:
 Firestore rules never see this Worker, so the check has to live here. */
const BAN_MSG_AR = "حسابك موقوف — كلّمنا على واتساب";
async function banOf(env, uid) {
 if (!uid) return null;
 let d = null;
 try { d = await fsGet(env, "pkw_bans", docId(uid)); } catch (e) { return null; }
 if (!d) return null;
 const until = Number((d.data || {}).until) || 0;
 return !until || until > now() ? (d.data || {}) : null;
}

async function stateRoute(req, env) {
 const body = await req.json().catch(() => ({}));
 const id = await identityOf(req, env, body);
 if (id.error) return id.error;
 if (await banOf(env, id.uid)) return json({ error: "banned", banned: true, msg: BAN_MSG_AR }, 403);
 const cfgDoc = await fsGet(env, C(env).config, "main");
 const cfg = mergeConfig(cfgDoc ? cfgDoc.data : null);
 const win = periodWindow(cfg);
 const st = await fsGet(env, C(env).state, docId(id.key));
 /* attempts are counted from the spin records themselves, so a deleted spin
 (or a cleared test run) can never leave a stale counter that refuses play */
 const fromSpins = await fsCountInWindow(env, C(env).spins, id.key, win.start);
 const used = fromSpins != null ? fromSpins : (st && Number(st.data.windowStart) === win.start ? Number(st.data.count) || 0 : 0);
 const fromSpin = await fsLatestSpinAt(env, C(env).spins, id.key);
 const lastAt = Math.max(st ? Number(st.data.lastAt) || 0 : 0, fromSpin || 0);
 const grant = await readGrant(env, id.uid);
 const grantSpins = grant ? grant.extraSpins : 0;
 const cdRaw = Math.max(0, lastAt + (Number(cfg.play.cooldownSeconds) || 0) * 1000 - now());
 const cdLeft = grant && grant.noCooldown ? 0 : cdRaw;
 return json({
 guest: id.kind === "guest" ? id.guestT : null,
 identity: id.kind,
 enabled: cfg.enabled !== false,
 hidden: cfg.hidden === true,
 pausedMsg: cfg.pausedMsg,
 spinsLeft: Math.max(0, (Number(cfg.play.spinsPerPeriod) || 0) + grantSpins - used),
 spinsPerPeriod: Number(cfg.play.spinsPerPeriod) || 0,
 grant: grant || null,
 cooldownLeft: cdLeft,
 window: windowState(cfg, now()),
 periodStart: win.start,
 periodEnd: win.start + win.lengthMs,
 serverTime: now(),
 });
}

async function spinRoute(req, env) {
 const body = await req.json().catch(() => ({}));
 const col = C(env);
 const id = await identityOf(req, env, body);
 if (id.error) return id.error;
 const guestOut = id.kind === "guest" ? id.guestT : null;
 if (await banOf(env, id.uid)) return json({ error: "banned", banned: true, paused: true, msg: BAN_MSG_AR, guest: guestOut }, 403);

 const cfgDoc = await fsGet(env, col.config, "main");
 const cfg = mergeConfig(cfgDoc ? cfgDoc.data : null);
 if (cfg.enabled === false || cfg.hidden === true) {
 return json({ error: "off", paused: true, msg: cfg.pausedMsg, guest: guestOut }, 409);
 }
 if (id.kind === "guest" && cfg.play.guestsAllowed === false) {
 return json({ error: "login_required", needLogin: true, guest: guestOut }, 401);
 }
 if (id.kind === "user" && id.emailVerified !== true) {
 return json({ error: "email_unverified", needVerify: true, msg: "فعّل إيميلك الأول وبعدها ارجع جرّب حظك", guest: guestOut }, 403);
 }
 const ws = windowState(cfg, now());
 if (!ws.open) {
 return json({ error: "closed_window", closed: true, nextOpenAt: ws.nextOpenAt, closeAt: ws.closeAt, guest: guestOut }, 409);
 }

 const t = now();
 const win = periodWindow(cfg, t);
 const per = Math.max(1, Math.min(100, Number(cfg.play.spinsPerPeriod) || 1));
 const stateId = docId(id.key);
 const st = await fsGet(env, col.state, stateId);
 const sameWindow = st && Number(st.data.windowStart) === win.start;
 const fromSpins = await fsCountInWindow(env, col.spins, id.key, win.start);
 const used = fromSpins != null ? fromSpins : (sameWindow ? Number(st.data.count) || 0 : 0);
 const fromSpin = await fsLatestSpinAt(env, col.spins, id.key);
 const lastAt = Math.max(st ? Number(st.data.lastAt) || 0 : 0, fromSpin || 0);
 const grant = await readGrant(env, id.uid);
 const grantSpins = grant ? grant.extraSpins : 0;
 const cdMs = Math.max(0, Number(cfg.play.cooldownSeconds) || 0) * 1000;
 if (cdMs && t < lastAt + cdMs && !(grant && grant.noCooldown)) {
 return json({ error: "cooldown", waitMs: lastAt + cdMs - t, guest: guestOut }, 429);
 }
 if (used >= per + grantSpins) {
 return json({ error: "limit", spinsLeft: 0, resetAt: win.start + win.lengthMs, guest: guestOut }, 429);
 }

 /* eligible prizes */
 const all = (await fsList(env, col.prizes, 100)).map((p) => ({ id: p.id, ...p.data }));
 let pool = all.filter((p) => prizeEligible(p, t));
 /* prize caps + per-player caps (only counted when a cap is configured) */
 const capped = [];
 for (const p of pool) {
 const capTotal = Number(p.winLimit) || 0;
 const capUser = Number(p.perUserLimit) || 0;
 if (capTotal > 0) {
 const n = await fsCount(env, col.spins, "prizeId", p.id);
 if (n != null && n >= capTotal) continue;
 }
 if (capUser > 0) {
 const mine = await fsGet(env, col.state, docId(id.key + "~" + p.id));
 if (mine && Number(mine.data.wins) >= capUser) continue;
 }
 capped.push(p);
 }
 pool = capped;
 if (!pool.length) return json({ error: "no_prizes", guest: guestOut }, 503);

 /* جائزة مضمونة لحملة: cfg.guaranteed = { prizeId, uid?, until? }
    لو الشرط مطابق (ومفيش uid يبقى للكل)، بتتاخد مرة واحدة لكل عميل وبتحترم مخزونها */
 const g = cfg.guaranteed || {};
 let guaranteed = null;
 if (g && g.prizeId && (!g.until || Number(g.until) > t) && (!g.uid || String(g.uid) === String(id.key))) {
 const gp = all.find((p) => p.id === String(g.prizeId));
 if (gp && prizeEligible(gp)) {
 const mineG = await fsGet(env, col.state, docId(id.key + "~" + gp.id));
 if (!(mineG && Number(mineG.data.wins) >= 1)) guaranteed = gp;
 }
 }
 const pick = guaranteed ? { p: guaranteed } : pickWeighted(pool.map((p) => ({ p, w: Number(p.weight) || 0 })));
 if (!pick) return json({ error: "no_prizes", guest: guestOut }, 503);
 const prize = pick.p;

 const slot = used + 1;
 const spinId = docId(`${id.key}~${win.start}~${slot}`);
 const decisionHash = (await sha(`${id.key}|${win.start}|${slot}|${t}|${prize.id}|${env.HMAC_KEY}`)).slice(0, 32);

 /* coupon for money-like prizes */
 const isMoney = prize.type === "discount" || prize.type === "amount" || prize.type === "shipping";
 let coupon = null;
 if (isMoney) {
 const days = Math.max(1, Math.min(365, Number(cfg.coupon.expiryDays) || 14));
 const endsAt = t + days * 86400000;
 const pct = Math.max(0, Math.min(100, Number(prize.percent) || 0));
 const amt = Math.max(0, Number(prize.amount) || 0);
 const fixedAmount = prize.type === "amount" || (prize.type === "discount" && pct === 0 && amt > 0);
 coupon = {
 code: couponCode(),
 type: prize.type === "shipping" ? "shipping" : (fixedAmount ? "amount" : "percent"),
 value: prize.type === "shipping" ? 0 : (fixedAmount ? amt : pct),
 percent: prize.type === "shipping" ? 0 : pct,
 amount: prize.type === "shipping" ? 0 : amt,
 minOrder: Math.max(0, Number(cfg.coupon.minOrder) || 0),
 singleUse: cfg.coupon.singleUse !== false,
 active: true,
 used: false,
 startsAt: t,
 endsAt,
 expires: endsAt,
 createdAt: t,
 source: "wheel",
 prizeId: prize.id,
 owner: id.key,
 ownerUid: id.uid || null,
 };
 }

 const spinFields = {
 key: { stringValue: id.key },
 kind: { stringValue: id.kind },
 uid: id.uid ? { stringValue: id.uid } : { nullValue: null },
 guest: id.kind === "guest" ? { stringValue: id.key.slice(2) } : { nullValue: null },
 prizeId: { stringValue: prize.id },
 label_ar: { stringValue: prize.label_ar || "" },
 label_en: { stringValue: prize.label_en || "" },
 type: { stringValue: prize.type || "none" },
 percent: { integerValue: String(Math.round(Number(prize.percent) || 0)) },
 amount: { integerValue: String(Math.round(Number(prize.amount) || 0)) },
 points: { integerValue: String(Math.round(Number(prize.points) || 0)) },
 coupon: { stringValue: coupon ? coupon.code : "" },
 at: { integerValue: String(t) },
 period: { stringValue: win.period },
 periodStart: { integerValue: String(win.start) },
 slot: { integerValue: String(slot) },
 decision: { stringValue: decisionHash },
 ip: { stringValue: id.ipHash },
 };

 const writes = [];
 writes.push({
 update: { name: `projects/${env.PROJECT_ID}/databases/(default)/documents/${col.spins}/${spinId}`, fields: spinFields },
 currentDocument: { exists: false },
 });
 writes.push({
 update: {
 name: `projects/${env.PROJECT_ID}/databases/(default)/documents/${col.state}/${stateId}`,
 fields: { key: { stringValue: id.key }, windowStart: { integerValue: String(win.start) }, count: { integerValue: String(slot) }, lastAt: { integerValue: String(t) } },
 },
 updateMask: { fieldPaths: ["key", "windowStart", "count", "lastAt"] },
 });
 if (coupon) {
 const cf = {};
 for (const [k, v] of Object.entries(coupon)) {
 cf[k] = typeof v === "number" ? { integerValue: String(Math.round(v)) } : typeof v === "boolean" ? { booleanValue: v } : v === null ? { nullValue: null } : { stringValue: String(v) };
 }
 writes.push({
 update: { name: `projects/${env.PROJECT_ID}/databases/(default)/documents/${col.coupons}/${coupon.code}`, fields: cf },
 currentDocument: { exists: false },
 });
 }
 if (prize.stock != null && Number(prize.stock) > 0) {
 writes.push({
 update: { name: `projects/${env.PROJECT_ID}/databases/(default)/documents/${col.prizes}/${prize.id}`, fields: {} },
 updateMask: { fieldPaths: [] },
 updateTransforms: [{ fieldPath: "stock", increment: { integerValue: "-1" } }],
 });
 }
 if (Number(prize.perUserLimit) > 0) {
 writes.push({
 update: { name: `projects/${env.PROJECT_ID}/databases/(default)/documents/${col.state}/${docId(id.key + "~" + prize.id)}`, fields: {} },
 updateMask: { fieldPaths: [] },
 updateTransforms: [{ fieldPath: "wins", increment: { integerValue: "1" } }],
 });
 }

 try {
 await fsCommit(env, writes);
 } catch (e) {
 if (e.status === 409 || e.status === 400) return json({ error: "busy", retry: true, guest: guestOut }, 409);
 throw e;
 }

 return json({
 ok: true,
 spinId,
 guest: guestOut,
 identity: id.kind,
 prize: publicPrize(prize),
 coupon: coupon ? { code: coupon.code, type: coupon.type, value: coupon.value, percent: coupon.percent, minOrder: coupon.minOrder, endsAt: coupon.endsAt } : null,
 spinsLeft: Math.max(0, per + grantSpins - slot),
 cooldownLeft: grant && grant.noCooldown ? 0 : cdMs,
 nextSpinAt: t + cdMs,
 resetAt: win.start + win.lengthMs,
 serverTime: t,
 });
}

export default {
 async fetch(req, env) {
 const url = new URL(req.url);
 const ao = allowOrigin(req);
 const wrap = (res) => {
 const h = new Headers(res.headers);
 h.set("access-control-allow-origin", ao);
 h.set("vary", "Origin");
 return new Response(res.body, { status: res.status, headers: h });
 };
 if (req.method === "OPTIONS") return wrap(new Response(null, { status: 204, headers: CORS }));
 try {
 let res;
 if (url.pathname === "/" || url.pathname === "/health") {
 res = json({ ok: true, service: "panda-lucky-wheel", prefix: P(env), at: now(), build: env.BUILD_ID || "" });
 } else if (url.pathname === "/v1/config") res = await configRoute(env);
 else if (url.pathname === "/v1/state" && req.method === "POST") res = await stateRoute(req, env);
 else if (url.pathname === "/v1/spin" && req.method === "POST") res = await spinRoute(req, env);
 else res = json({ error: "not_found" }, 404);
 return wrap(res);
 } catch (e) {
 console.error("wheel_500", String((e && e.stack) || (e && e.message) || e));
 return wrap(json({ error: "server" }, 500));
 }
 },
};

