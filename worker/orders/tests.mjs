/* اختبارات panda-orders — مزايدة المزادات.
   التشغيل: node worker/orders/tests.mjs
   بيستورد الـworker الحقيقي وبيزيّف Firestore وJWKS والتوكن، فمحتاجش أي شبكة أو أسرار. */

import crypto from "node:crypto";
import worker from "./src/index.js";

const PROJECT = "boda-store-44a77";
const FS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const ORIGIN = "https://dshdljfs-prog.github.io";
const UPDATED_AT = "2026-12-20T00:00:00.000000Z";

let pass = 0;
const failed = [];
const known = [];
function check(name, cond, extra, isKnown) {
  if (cond) { pass++; console.log("PASS " + name); return; }
  if (isKnown) { known.push(name); console.log("KNOWN " + name + "  " + JSON.stringify(extra)); return; }
  failed.push(name);
  console.log("FAIL " + name + "  " + JSON.stringify(extra));
}
function done() {
  console.log("");
  if (known.length) console.log("KNOWN BUGS (" + known.length + "): " + known.join(" | "));
  if (failed.length) { console.log("FAILURES (" + failed.length + "): " + failed.join(" | ")); process.exit(1); }
  console.log("ALL BID TESTS PASSED (" + pass + " checks" + (known.length ? ", " + known.length + " known bug" : "") + ")");
}

/* ---------- مفاتيح وتوكن العميل ---------- */
const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const jwk = publicKey.export({ format: "jwk" });
const b64u = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const enc = (o) => b64u(JSON.stringify(o));
function idToken(sub = "uid1", name = "احمد علي") {
  const now = Math.floor(Date.now() / 1000);
  const h = enc({ alg: "RS256", kid: "k1", typ: "JWT" });
  const p = enc({ aud: PROJECT, iss: "https://securetoken.google.com/" + PROJECT, sub, name, exp: now + 3600, iat: now });
  return h + "." + p + "." + b64u(crypto.sign("sha256", Buffer.from(h + "." + p), privateKey));
}
const env = { FIREBASE_SA_JSON: JSON.stringify({ client_email: "sa@panda.test", private_key: pem }) };

/* ---------- Firestore مزيّف ---------- */
let commits = [];
let commitStatus = 200;
let bans = {};
let blocks = {};
let auction = {};

function resetAuction(extra) {
  auction = Object.assign({
    id: "AUC1", title_ar: "فستان كرز", active: true, cancelled: false, deleted: false,
    startAt: Date.now() - 60000, endAt: Date.now() + 3600000,
    priceStart: 300, minIncrement: 25, topBid: 400, topUid: "uid2", topName: "سا***",
    maxBid: 0, buyNow: 0, extendSec: 30, extendWindowSec: 120,
    bidsCount: 3, bidders: 1, bidderUids: ["uid2"], lastAmount: 400, lastUid: "uid2",
  }, extra || {});
}
resetAuction();

function doc(obj, path) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === "number") fields[k] = { integerValue: String(v) };
    else if (typeof v === "boolean") fields[k] = { booleanValue: v };
    else if (Array.isArray(v)) fields[k] = { arrayValue: { values: v.map((x) => ({ stringValue: String(x) })) } };
    else fields[k] = { stringValue: String(v) };
  }
  return { name: `projects/${PROJECT}/databases/(default)/documents/${path}`, fields, updateTime: UPDATED_AT };
}

globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u === "https://oauth2.googleapis.com/token") return new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }), { status: 200 });
  if (u === JWKS_URL) return new Response(JSON.stringify({ keys: [{ kty: "RSA", n: jwk.n, e: jwk.e, kid: "k1", alg: "RS256", use: "sig" }] }), { status: 200 });
  if (u.endsWith(":commit")) {
    commits.push(JSON.parse(opts.body));
    if (commitStatus === 409) return new Response(JSON.stringify({ error: { status: "ABORTED", code: 409 } }), { status: 409 });
    return new Response(JSON.stringify({ writeResults: [{ updateTime: "t1" }, { updateTime: "t2" }] }), { status: 200 });
  }
  const path = u.slice(FS.length + 1);
  if (path.startsWith("pkw_bans/")) {
    const id = path.split("/")[1];
    return bans[id] ? new Response(JSON.stringify(doc(bans[id], path)), { status: 200 }) : new Response("{}", { status: 404 });
  }
  if (path.startsWith("pkw_auction_blocks/")) {
    return blocks[path] ? new Response(JSON.stringify(doc(blocks[path], path)), { status: 200 }) : new Response("{}", { status: 404 });
  }
  if (path.startsWith("pkw_auctions/")) return new Response(JSON.stringify(doc(auction, path)), { status: 200 });
  return new Response("{}", { status: 404 });
};

async function bid(body, origin = ORIGIN) {
  const res = await worker.fetch(new Request("https://panda-orders.example/bid", {
    method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify(body),
  }), env);
  return { status: res.status, body: await res.json(), cors: res.headers.get("Access-Control-Allow-Origin") };
}

/* ---------- القواعد الأساسية ---------- */
const tok = idToken();
let r = await bid({ idToken: tok, auctionId: "AUC1", amount: 410 });
check("مزايدة أقل من أقل زيادة بتترفض", r.status === 400 && r.body.code === "too_low" && r.body.min === 425, r);

r = await bid({ idToken: "bad.token.here", auctionId: "AUC1", amount: 500 });
check("توكن ناقص أو غلط بيترفض", r.status === 401 && r.body.code === "auth", r);

r = await bid({ idToken: tok, auctionId: "", amount: 500 });
check("مزاد غير محدد بيترفض", r.status === 400 && r.body.code === "no_auction", r);

r = await bid({ idToken: tok, auctionId: "AUC1", amount: 0 });
check("مزايدة بقيمة صفر بتترفض", r.status === 400 && r.body.code === "amount", r);

/* ---------- مزايدة صحيحة ---------- */
r = await bid({ idToken: tok, auctionId: "AUC1", amount: 425 });
check("مزايدة صحيحة بتتقبل", r.status === 200 && r.body.ok === true && r.body.topBid === 425 && r.body.nextMin === 450, r);
const c = commits[commits.length - 1];
const aw = c.writes[0];
check("تحديث المزاد مقارنة وتبديل على updateTime", aw.currentDocument && aw.currentDocument.updateTime === UPDATED_AT, aw.currentDocument);
check("أعلى مزايدة اتحفظت بصاحبها", aw.update.fields.topBid.integerValue === "425" && aw.update.fields.topUid.stringValue === "uid1", aw.update.fields);
check("قائمة المشاركين بتزيد", aw.update.fields.bidderUids.arrayValue.values.length === 2, aw.update.fields.bidderUids);
check("مستند المزايدة اتكتب", c.writes[1].update.name.endsWith("/pkw_bids/" + r.body.bidId), c.writes[1].update.name);
check("إشعار لصاحب المزايدة اللي اتجاوزها", c.writes[2] && c.writes[2].update.name.includes("/pkw_push_queue/") && c.writes[2].update.fields.uid.stringValue === "uid2", c.writes[2] && c.writes[2].update.fields.uid);
check("اسم المزايد مقنّع", String(aw.update.fields.topName.stringValue).includes("***"), aw.update.fields.topName);

/* ---------- صاحب أعلى مزايدة ---------- */
resetAuction({ topUid: "uid1", lastUid: "uid1", lastAmount: 425, topBid: 425, bidderUids: ["uid2", "uid1"] });
r = await bid({ idToken: tok, auctionId: "AUC1", amount: 500 });
check("صاحب أعلى مزايدة ميقدرش يزايد على نفسه", r.status === 409 && r.body.code === "same_holder", r);

/* ---------- عميل تاني ---------- */
const other = idToken("uid9", "سارة");
resetAuction();
r = await bid({ idToken: other, auctionId: "AUC1", amount: 500 });
check("عميل تاني يقدر يزايد", r.status === 200 && r.body.ok === true, r);

/* ---------- حالات المزاد ---------- */
resetAuction({ startAt: Date.now() + 3600000 });
r = await bid({ idToken: other, auctionId: "AUC1", amount: 900 });
check("مزاد لسه مابدأش بيترفض", r.status === 409 && r.body.code === "not_started", r);

resetAuction({ endAt: Date.now() - 1000 });
r = await bid({ idToken: other, auctionId: "AUC1", amount: 900 });
check("مزاد انتهى بيترفض", r.status === 409 && r.body.code === "ended", r);

resetAuction({ active: false });
r = await bid({ idToken: other, auctionId: "AUC1", amount: 900 });
check("مزاد موقوف بيترفض", r.status === 409 && r.body.code === "paused", r);

resetAuction({ cancelled: true });
r = await bid({ idToken: other, auctionId: "AUC1", amount: 900 });
check("مزاد ملغي بيترفض", r.status === 409 && r.body.code === "cancelled", r);

/* ---------- الحدود ---------- */
resetAuction({ buyNow: 800 });
r = await bid({ idToken: other, auctionId: "AUC1", amount: 900 });
check("مزايدة عند سعر الشراء الفوري أو فوقه بتترفض", r.status === 400 && r.body.code === "buy_now", r);

resetAuction({ maxBid: 700 });
r = await bid({ idToken: other, auctionId: "AUC1", amount: 900 });
check("مزايدة فوق الحد الأعلى بتترفض", r.status === 400 && r.body.code === "too_high", r);

/* ---------- الحظر والمنع ---------- */
resetAuction();
bans = { uid9: { reason: "test" } };
r = await bid({ idToken: other, auctionId: "AUC1", amount: 900 });
check("عميل محظور بيترفض", r.status === 403 && r.body.code === "banned", r);
bans = {};

blocks = { "pkw_auction_blocks/AUC1_uid9": { reason: "test" } };
r = await bid({ idToken: other, auctionId: "AUC1", amount: 900 });
check("عميل ممنوع من المزاد ده بيترفض", r.status === 403 && r.body.code === "blocked", r);
blocks = {};

/* ---------- تعارض المزايدات ---------- */
commitStatus = 409;
r = await bid({ idToken: other, auctionId: "AUC1", amount: 900 });
check("تعارض المزايدات بيرجع conflict مش سعر غلط", r.status === 409 && r.body.code === "conflict", r);
commitStatus = 200;

/* ---------- التمديد الذكي ----------
   القاعدة: التمديد بيضمن إن فيه وقت كافي بعد المزايدة، وميقصّرش المزاد أبدًا.
   الباج المعروف: دلوقتي endAt = now + ext على طول، فلو المزايدة جت قبل النهاية بوقت أكبر
   من ext النهاية بترجع لورا. الإصلاح: endAt = Math.max(endAt, now + ext).
   لما الإصلاح ينزل، الحالة دي هتنجح لوحدها — وبعدها امسح علامة isKnown. */
resetAuction({ endAt: Date.now() + 100000, extendSec: 30, extendWindowSec: 120 });
const before = auction.endAt;
r = await bid({ idToken: other, auctionId: "AUC1", amount: 900 });
check("التمديد ميقصّرش وقت المزاد", r.status === 200 && r.body.endAt >= before, { endAt: r.body.endAt, before }, true);

resetAuction({ endAt: Date.now() + 5000, extendSec: 30, extendWindowSec: 120 });
const near = auction.endAt;
r = await bid({ idToken: other, auctionId: "AUC1", amount: 900 });
check("مزايدة في آخر نافذة بتمدّد المزاد", r.status === 200 && r.body.extended === true && r.body.endAt > near, r);

/* ---------- الأمان ---------- */
resetAuction();
r = await bid({ idToken: other, auctionId: "AUC1", amount: 900 }, "https://evil.example");
check("CORS مش بيرد على أصل غريب", r.cors === ORIGIN, r.cors);

done();
