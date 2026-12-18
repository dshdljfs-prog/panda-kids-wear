/* PANDA — Lucky Wheel (customer page). Portable: change WHEEL_CFG only.
   The prize is decided by the Worker, never in this file. */
var WHEEL_CFG = {
  worker: "https://panda-wheel-store.bod01276461885.workers.dev",
  guestKey: "pkw_wheel_guest",
  firebaseConfig: {
      apiKey: "AIzaSyAevwXLWX2g0jbFCuqwTHAJtBE2LgWtVQA",
      authDomain: "boda-store-44a77.firebaseapp.com",
      projectId: "boda-store-44a77",
      storageBucket: "boda-store-44a77.firebasestorage.app",
      messagingSenderId: "503264801823",
      appId: "1:503264801823:web:f6300abe7c3ddddddcd12a"
    },
  lang: (document.documentElement.lang || "ar").slice(0, 2) === "en" ? "en" : "ar",
};
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var S = { cfg: null, prizes: [], rot: 0, busy: false, guest: null, left: 0, nextAt: 0 };
  var canvas, ctx, DPR = Math.min(2, window.devicePixelRatio || 1);
  var EN = WHEEL_CFG.lang === "en";

  function api(path, body) {
    return fetch(WHEEL_CFG.worker + path, {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    }).then(function (r) { return r.json().catch(function () { return {}; }); });
  }
  function txt(o, base) {
    if (!o) return "";
    return EN ? (o[base + "_en"] || o[base + "_ar"] || "") : (o[base + "_ar"] || o[base + "_en"] || "");
  }
  function money(n) { return EN ? "EGP " + n : n + " ج.م"; }
  function toast(m) {
    var t = document.querySelector(".wh-toast");
    if (!t) { t = document.createElement("div"); t.className = "wh-toast"; document.body.appendChild(t); }
    t.textContent = m; t.classList.add("on");
    clearTimeout(t._t); t._t = setTimeout(function () { t.classList.remove("on"); }, 2400);
  }
  var authSettled = null;
  /* Firebase restores the saved session a moment after the page loads. Deciding
     "guest" before that lands makes the attempts read and the spin use two
     different identities, so the page shows attempts the spin then refuses. */
  function settleAuth(auth) {
    if (authSettled) return authSettled;
    authSettled = new Promise(function (res) {
      var done = false;
      var finish = function (u) { if (done) return; done = true; res(u || null); };
      var un = auth.onAuthStateChanged(function (u) { try { un(); } catch (e) {} finish(u); });
      setTimeout(function () { try { un(); } catch (e) {} finish(auth.currentUser); }, 2500);
    });
    return authSettled;
  }
  function withToken() {
    return new Promise(function (res) {
      try {
        if (!window.firebase) return res(null);
        var cfg = window.MS_FIREBASE_CONFIG || WHEEL_CFG.firebaseConfig;
        if (!cfg) return res(null);
        if (!firebase.apps.length) firebase.initializeApp(cfg);
        settleAuth(firebase.auth()).then(function (u) {
          if (!u) return res(null);
          u.getIdToken().then(res).catch(function () { res(null); });
        });
      } catch (e) { res(null); }
    });
  }
  function segColors() {
    var c = (S.cfg && S.cfg.colors && S.cfg.colors.ring) || ["#c9a227", "#0b0b0b", "#e8d9a8", "#7a1f1f"];
    return c.length ? c : ["#c9a227", "#0b0b0b"];
  }
  function sizeCanvas() {
    canvas = $("whCanvas"); if (!canvas) return;
    var px = Math.max(220, Math.round(canvas.getBoundingClientRect().width));
    canvas.width = px * DPR; canvas.height = px * DPR;
    ctx = canvas.getContext("2d"); draw();
  }
  function draw() {
    if (!ctx || !S.prizes.length) return;
    var w = canvas.width, r = w / 2, n = S.prizes.length, seg = (Math.PI * 2) / n;
    var cols = segColors(), c = (S.cfg && S.cfg.colors) || {};
    ctx.clearRect(0, 0, w, w);
    ctx.save(); ctx.translate(r, r); ctx.rotate(S.rot);
    for (var i = 0; i < n; i++) {
      var a0 = i * seg - Math.PI / 2, a1 = a0 + seg, p = S.prizes[i];
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r - 2, a0, a1); ctx.closePath();
      ctx.fillStyle = p.color || cols[i % cols.length]; ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = 2 * DPR; ctx.stroke();
      ctx.save(); ctx.rotate(a0 + seg / 2);
      var label = txt(p, "label") || "";
      if (label.length > 18) label = label.slice(0, 17) + "…";
      var fs = Math.max(10 * DPR, Math.min(15 * DPR, (r * 0.62) / Math.max(5, label.length) * 1.8));
      ctx.fillStyle = c.text || "#fff";
      ctx.font = "800 " + fs + "px Cairo, system-ui, sans-serif";
      ctx.textAlign = "right"; ctx.textBaseline = "middle";
      ctx.fillText(label, r - 16 * DPR, 0);
      ctx.restore();
    }
    ctx.restore();
    ctx.beginPath(); ctx.arc(r, r, r - 1, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(11,11,11,.18)"; ctx.lineWidth = 3 * DPR; ctx.stroke();
  }
  var actx = null;
  function tick(vol) {
    if (!S.cfg || S.cfg.soundOn === false) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      var o = actx.createOscillator(), g = actx.createGain();
      o.type = "triangle"; o.frequency.value = 880 + Math.random() * 220;
      g.gain.value = vol || 0.04;
      o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + 0.03);
    } catch (e) {}
  }
  function spinTo(index) {
    var n = S.prizes.length, seg = (Math.PI * 2) / n;
    var from = S.rot, to = -(index * seg + seg / 2) + Math.PI * 2 * (5 + Math.floor(Math.random() * 2));
    while (to < from + Math.PI * 2 * 4) to += Math.PI * 2;
    var dur = 4200, t0 = performance.now(), last = -999;
    return new Promise(function (res) {
      function frame(t) {
        var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
        S.rot = from + (to - from) * e; draw();
        var crossed = Math.floor((S.rot - from) / seg);
        if (crossed !== last) { last = crossed; tick(0.03); }
        if (k < 1) requestAnimationFrame(frame); else res();
      }
      requestAnimationFrame(frame);
    });
  }
  function renderMeta() {
    var left = $("whLeft"), next = $("whNext");
    if (left) left.textContent = S.left > 0 ? (EN ? S.left + " spin left" : "فاضل " + S.left + " محاولة") : (EN ? "No spins left now" : "مفيش محاولات دلوقتي");
    if (next) {
      if (S.nextAt && S.nextAt > Date.now()) {
        var ms = S.nextAt - Date.now(), h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
        next.textContent = (EN ? "Next in " : "المحاولة الجاية بعد ") + (h ? h + (EN ? "h " : "س ") : "") + m + (EN ? "m" : "د");
        next.hidden = false;
      } else next.hidden = true;
    }
  }
  function clearCode() {
    var row = $("whCodeRow"), code = $("whCode");
    if (row) row.hidden = true;
    if (code) code.textContent = "";
  }
  function showResult(res) {
    var box = $("whResult"); if (!box) return;
    box.hidden = false;
    var p = res.prize || {}, line = "";
    /* a prize with no coupon must not inherit the code of an earlier win */
    if (!res.coupon) clearCode();
    $("whRTitle").textContent = (txt(S.cfg, "win") || (EN ? "You won" : "مبروك! كسبت")) + " " + txt(p, "label");
    if (res.coupon) {
      $("whCodeRow").hidden = false;
      $("whCode").textContent = res.coupon.code;
      line = res.coupon.type === "shipping" ? (EN ? "Free shipping coupon" : "كوبون شحن مجاني")
        : res.coupon.type === "amount" ? (EN ? money(res.coupon.value) + " off" : "خصم " + money(res.coupon.value))
        : (EN ? res.coupon.percent + "% off" : "خصم " + res.coupon.percent + "%");
      if (res.coupon.minOrder) line += EN ? " · min order " + money(res.coupon.minOrder) : " · أقل طلب " + money(res.coupon.minOrder);
      var d = new Date(res.coupon.endsAt);
      line += EN ? " · valid to " + d.toLocaleDateString("en-GB") : " · صالح لحد " + d.toLocaleDateString("ar-EG");
    } else if (p.type === "points") line = EN ? p.points + " points" : p.points + " نقطة";
    else line = EN ? "We will contact you about your gift" : "هنكلمك بخصوص الهدية";
    $("whRText").textContent = line;
    $("whRFine").textContent = EN ? "Screenshot this code. It is single use." : "صوّر الكود ده. بيستخدم مرة واحدة.";
    tick(0.08);
  }
  function setBusy(b) {
    S.busy = b;
    var btn = $("whSpin");
    if (btn) { btn.disabled = b || S.left <= 0; $("whHubTxt").textContent = b ? "…" : (EN ? "Spin" : "جرب حظك"); }
  }
  function spin() {
    if (S.busy || S.left <= 0) return;
    setBusy(true);
    var rb = $("whResult"); if (rb) rb.hidden = true;
    clearCode();
    withToken().then(function (tok) { return api("/v1/spin", tok ? { idToken: tok } : { guest: S.guest }); })
      .then(function (res) {
        if (res.guest) { S.guest = res.guest; localStorage.setItem(WHEEL_CFG.guestKey, res.guest); }
        if (!res.ok) {
          setBusy(false);
          if (res.error === "limit") { S.left = 0; S.nextAt = res.resetAt || 0; renderMeta(); toast(EN ? "No spins left — come back later" : "خلصت محاولاتك — استنى المحاولة الجاية"); return; }
          if (res.error === "cooldown") { toast(EN ? "Wait a moment" : "استنى شوية بين المحاولات"); return; }
          if (res.error === "login_required") { toast(EN ? "Sign in to play" : "سجل دخول عشان تلعب"); return; }
          if (res.paused || res.error === "off") { paused(res.msg); return; }
          toast(EN ? "Try again in a moment" : "جرب تاني بعد شوية"); return;
        }
        var idx = 0;
        for (var i = 0; i < S.prizes.length; i++) if (S.prizes[i].id === res.prize.id) { idx = i; break; }
        return spinTo(idx).then(function () {
          showResult(res);
          S.left = res.spinsLeft || 0; S.nextAt = res.resetAt || 0;
          setBusy(false); renderMeta();
          var pd = $("whPanda"); if (pd) pd.textContent = (txt(S.cfg, "win") || "مبروك") + " 🎉";
        });
      })
      .catch(function () { setBusy(false); toast(EN ? "Connection problem" : "مشكلة في الاتصال"); });
  }
  function paused(msg) {
    $("whMain").hidden = true; $("whLoading").hidden = true;
    $("whPaused").hidden = false;
    $("whPausedMsg").textContent = msg || (S.cfg && S.cfg.pausedMsg) || "";
  }
  function ready(cfg, prizes) {
    S.cfg = cfg; S.prizes = prizes || [];
    $("whLoading").hidden = true;
    if (!cfg || cfg.hidden || cfg.enabled === false || !S.prizes.length) return paused(cfg && cfg.pausedMsg);
    $("whPaused").hidden = true; $("whMain").hidden = false;
    var rr = $("whResult"); if (rr) rr.hidden = true;
    clearCode();
    $("whTitle").textContent = txt(cfg, "title") || "عجلة الحظ";
    $("whDesc").textContent = txt(cfg, "desc"); $("whDesc").hidden = !txt(cfg, "desc");
    var msgs = (EN ? cfg.panda_en : cfg.panda_ar) || [];
    $("whPanda").textContent = msgs[0] || "";
    document.title = (txt(cfg, "title") || "عجلة الحظ") + " | PANDA";
    sizeCanvas(); refreshState();
  }
  function refreshState() {
    withToken().then(function (tok) { return api("/v1/state", tok ? { idToken: tok } : { guest: S.guest }); })
      .then(function (s) {
        if (s.guest) { S.guest = s.guest; localStorage.setItem(WHEEL_CFG.guestKey, s.guest); }
        if (s.error) return;
        if (s.enabled === false || s.hidden) return paused(s.pausedMsg);
        S.left = s.spinsLeft || 0;
        S.nextAt = s.spinsLeft > 0 ? 0 : (s.periodEnd || 0);
        setBusy(false); renderMeta();
      }).catch(function () {});
  }
  function load() {
    api("/v1/config").then(function (d) {
      if (!d || !d.config) return paused();
      ready(d.config, d.prizes);
    }).catch(function () { $("whLoading").hidden = true; paused("مش قادرين نوصل للعجلة دلوقتي"); });
  }
  document.addEventListener("DOMContentLoaded", function () {
    S.guest = localStorage.getItem(WHEEL_CFG.guestKey) || null;
    load();
    try {
      if (window.firebase && firebase.apps.length) {
        firebase.auth().onAuthStateChanged(function (u) { if (u) refreshState(); });
      }
    } catch (e) {}
    setInterval(load, 45000);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) load(); });
    var btn = $("whSpin"); if (btn) btn.addEventListener("click", spin);
    var cp = $("whCopy");
    if (cp) cp.addEventListener("click", function () {
      var c = $("whCode").textContent;
      if (navigator.clipboard) navigator.clipboard.writeText(c).then(function () { toast("اتنسخ"); }); else toast(c);
    });
    window.addEventListener("resize", sizeCanvas);
    setInterval(renderMeta, 30000);
  });
})();
