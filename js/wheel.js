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
  var S = { cfg: null, prizes: [], rot: 0, busy: false, guest: null, left: 0, nextAt: 0, win: -1, glow: 0, muted: false };
  var canvas, ctx, DPR = Math.min(2, window.devicePixelRatio || 1);
  var EN = WHEEL_CFG.lang === "en";
  var MUTE_KEY = "pkw_wheel_muted";
  var REDUCED = false;
  try { REDUCED = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) {}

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
    var rim = Math.max(9, r * 0.075);
    var inner = r - rim;
    ctx.clearRect(0, 0, w, w);

    /* gold rim with depth */
    var rg = ctx.createLinearGradient(0, 0, w, w);
    rg.addColorStop(0, "#f3dfa0"); rg.addColorStop(0.28, "#c9a227");
    rg.addColorStop(0.55, "#8a6b12"); rg.addColorStop(0.78, "#e6c667"); rg.addColorStop(1, "#a5811b");
    ctx.beginPath(); ctx.arc(r, r, r - 1, 0, Math.PI * 2);
    ctx.fillStyle = rg; ctx.fill();
    ctx.beginPath(); ctx.arc(r, r, r - 2, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = 1.5 * DPR; ctx.stroke();

    ctx.save(); ctx.translate(r, r); ctx.rotate(S.rot);
    for (var i = 0; i < n; i++) {
      var a0 = i * seg - Math.PI / 2, a1 = a0 + seg, p = S.prizes[i];
      var base = p.color || cols[i % cols.length];
      var won = (i === S.win);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, inner, a0, a1); ctx.closePath();
      ctx.fillStyle = base; ctx.fill();
      /* gloss: light from the top-left */
      var gl = ctx.createRadialGradient(-inner * 0.35, -inner * 0.45, inner * 0.05, 0, 0, inner);
      gl.addColorStop(0, "rgba(255,255,255,.34)");
      gl.addColorStop(0.55, "rgba(255,255,255,.08)");
      gl.addColorStop(1, "rgba(0,0,0,.22)");
      ctx.fillStyle = gl; ctx.fill();
      if (won) {
        ctx.fillStyle = "rgba(255,240,180," + (0.16 + S.glow * 0.34).toFixed(3) + ")"; ctx.fill();
      }
      ctx.strokeStyle = "rgba(255,255,255,.42)"; ctx.lineWidth = 1.2 * DPR; ctx.stroke();
      /* label */
      ctx.save(); ctx.rotate(a0 + seg / 2);
      var label = txt(p, "label") || "";
      var maxCh = n > 8 ? 12 : 16;
      if (label.length > maxCh) label = label.slice(0, maxCh - 1) + "…";
      var fs = Math.max(9.5 * DPR, Math.min(16 * DPR, (inner * 0.60) / Math.max(4, label.length) * 2.1));
      ctx.fillStyle = c.text || "#fff";
      ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 3 * DPR;
      ctx.font = "800 " + fs + "px Cairo, system-ui, sans-serif";
      ctx.textAlign = "right"; ctx.textBaseline = "middle";
      ctx.fillText(label, inner - 12 * DPR, 0);
      ctx.restore();
    }
    ctx.restore();

    /* inner shading ring so the hub sits into the wheel */
    var ir = ctx.createRadialGradient(r, r, inner * 0.62, r, r, inner);
    ir.addColorStop(0, "rgba(0,0,0,0)"); ir.addColorStop(1, "rgba(0,0,0,.30)");
    ctx.beginPath(); ctx.arc(r, r, inner, 0, Math.PI * 2); ctx.fillStyle = ir; ctx.fill();
    ctx.beginPath(); ctx.arc(r, r, inner, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(11,11,11,.28)"; ctx.lineWidth = 2 * DPR; ctx.stroke();
  }
  /* ---------- sound: synthesised, no audio files, no licence ---------- */
  var actx = null;
  function ac() {
    if (!actx) {
      try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; }
    }
    if (actx && actx.state === "suspended") { try { actx.resume(); } catch (e) {} }
    return actx;
  }
  function soundOn() { return !!S.cfg && S.cfg.soundOn !== false && !S.muted; }
  function tick(vol) {
    if (!soundOn()) return;
    var a = ac(); if (!a) return;
    var t0 = a.currentTime;
    var o = a.createOscillator(), g = a.createGain(), f = a.createBiquadFilter();
    o.type = "square";
    o.frequency.setValueAtTime(1500 + Math.random() * 500, t0);
    f.type = "bandpass"; f.frequency.value = 2200; f.Q.value = 1.6;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.004, Math.min(0.09, vol || 0.04)), t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.055);
    o.connect(f); f.connect(g); g.connect(a.destination);
    o.start(t0); o.stop(t0 + 0.07);
  }
  function buildUp(ms) {
    if (!soundOn()) return null;
    var a = ac(); if (!a) return null;
    var t0 = a.currentTime, dur = Math.min(4.5, Math.max(0.8, ms / 1000));
    var o = a.createOscillator(), g = a.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(180, t0);
    o.frequency.exponentialRampToValueAtTime(520, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.035, t0 + dur * 0.75);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(a.destination);
    o.start(t0); o.stop(t0 + dur + 0.05);
    return { o: o, g: g, stop: function () { try { g.gain.cancelScheduledValues(a.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.08); o.stop(a.currentTime + 0.1); } catch (e) {} } };
  }
  function chime() {
    if (!soundOn()) return;
    var a = ac(); if (!a) return;
    var t0 = a.currentTime;
    var notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach(function (hz, i) {
      var o = a.createOscillator(), g = a.createGain();
      o.type = "triangle"; o.frequency.value = hz;
      var s = t0 + i * 0.085;
      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime(0.085, s + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.55);
      o.connect(g); g.connect(a.destination);
      o.start(s); o.stop(s + 0.6);
    });
  }
  function syncMute() {
    var b = $("whMute");
    if (!b) return;
    b.textContent = S.muted ? "🔇" : "🔊";
    b.setAttribute("aria-pressed", S.muted ? "true" : "false");
    b.setAttribute("aria-label", S.muted ? (EN ? "Sound off" : "الصوت مقفول") : (EN ? "Sound on" : "الصوت شغال"));
    b.title = b.getAttribute("aria-label");
  }
  function toggleMute() {
    S.muted = !S.muted;
    try { localStorage.setItem(MUTE_KEY, S.muted ? "1" : "0"); } catch (e) {}
    syncMute();
    if (!S.muted) tick(0.05);
    toast(S.muted ? (EN ? "Sound off" : "الصوت اتقفل") : (EN ? "Sound on" : "الصوت شغال"));
  }
  function flex(speed) {
    var p = $("whPointer"); if (!p) return;
    var a = Math.max(-17, Math.min(17, speed * 820));
    p.style.transform = "translateX(-50%) rotate(" + a.toFixed(2) + "deg)";
  }
  function glowPulse() {
    var t0 = performance.now(), dur = 950;
    function step(t) {
      var k = Math.min(1, (t - t0) / dur);
      S.glow = 0.5 + 0.5 * Math.sin(k * Math.PI * 2 - Math.PI / 2);
      draw();
      if (k < 1) requestAnimationFrame(step); else { S.glow = 0; draw(); }
    }
    requestAnimationFrame(step);
  }
  function spinTo(index) {
    var n = S.prizes.length, seg = (Math.PI * 2) / n;
    var from = S.rot;
    var target = -(index * seg + seg / 2);
    var delta = ((target - from) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    S.win = -1; S.glow = 0;
    if (REDUCED) {
      S.rot = target; S.win = index; draw();
      return Promise.resolve();
    }
    var turns = 6 + Math.floor(Math.random() * 2);
    var to = from + turns * Math.PI * 2 + delta;
    var overshoot = Math.min(seg * 0.12, 0.09);
    var dur = 5200;
    var build = buildUp(dur);
    return new Promise(function (res) {
      var t0 = performance.now(), lastIdx = null, lastT = t0;
      function frame(t) {
        var k = Math.min(1, (t - t0) / dur);
        var e = 1 - Math.pow(1 - k, 3.1);
        var ang = from + (to - from) * e;
        if (k > 0.86) {
          var b = (k - 0.86) / 0.14;
          ang += overshoot * Math.sin(b * Math.PI) * (1 - b);
        }
        var d = ang - S.rot;
        S.rot = ang;
        var dt = Math.max(8, t - lastT); lastT = t;
        var speed = Math.abs(d) / dt;
        var idx = Math.floor(-S.rot / seg);
        if (idx !== lastIdx) { lastIdx = idx; tick(Math.min(0.085, 0.012 + speed * 26)); }
        flex(speed);
        draw();
        if (k < 1) requestAnimationFrame(frame);
        else {
          flex(0);
          if (build) build.stop();
          S.win = index; glowPulse(); res();
        }
      }
      requestAnimationFrame(frame);
    });
  }
  var metaTimer = null;
  function renderMeta() {
    var left = $("whLeft"), next = $("whNext");
    if (left) left.textContent = S.left > 0 ? (EN ? S.left + " spin left" : "فاضل " + S.left + " محاولة") : (EN ? "No spins left now" : "مفيش محاولات دلوقتي");
    if (next) {
      if (S.nextAt && S.nextAt > Date.now()) {
        var ms = S.nextAt - Date.now();
        var h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), sec = Math.floor((ms % 60000) / 1000);
        next.textContent = (EN ? "Next in " : "المحاولة الجاية بعد ") +
          (h ? h + (EN ? "h " : " س ") : "") +
          (m || h ? m + (EN ? "m " : " د ") : "") +
          (h ? "" : sec + (EN ? "s" : " ث"));
        next.textContent = next.textContent.replace(/\s+$/, "");
        next.hidden = false;
        if (!metaTimer) metaTimer = setInterval(renderMeta, 1000);
      } else {
        next.hidden = true;
        if (metaTimer) { clearInterval(metaTimer); metaTimer = null; }
      }
    }
  }
  function clearCode() {
    var row = $("whCodeRow"), code = $("whCode"), cp = $("whCopy");
    if (row) row.hidden = true;
    if (code) code.textContent = "";
    if (cp) cp.hidden = true;
  }
  function showResult(res) {
    var box = $("whResult"); if (!box) return;
    box.hidden = false;
    var p = res.prize || {}, line = "";
    /* a prize with no coupon must not inherit the code of an earlier win */
    if (!res.coupon) clearCode();
    var isLose = (p.type === "luck" || p.type === "none");
    $("whRTitle").textContent = isLose
      ? (txt(S.cfg, "lose") || (EN ? "So close!" : "قريب أوي! جرب تاني بكرة"))
      : (txt(S.cfg, "win") || (EN ? "You won" : "مبروك! كسبت")) + " " + txt(p, "label");
    if (res.coupon) {
      $("whCodeRow").hidden = false;
      var cpb = $("whCopy"); if (cpb) cpb.hidden = false;
      $("whCode").textContent = res.coupon.code;
      line = res.coupon.type === "shipping" ? (EN ? "Free shipping coupon" : "كوبون شحن مجاني")
        : res.coupon.type === "amount" ? (EN ? money(res.coupon.value) + " off" : "خصم " + money(res.coupon.value))
        : (EN ? res.coupon.percent + "% off" : "خصم " + res.coupon.percent + "%");
      if (res.coupon.minOrder) line += EN ? " · min order " + money(res.coupon.minOrder) : " · أقل طلب " + money(res.coupon.minOrder);
      var d = new Date(res.coupon.endsAt);
      line += EN ? " · valid to " + d.toLocaleDateString("en-GB") : " · صالح لحد " + d.toLocaleDateString("ar-EG");
    } else if (p.type === "points") line = EN ? p.points + " points" : p.points + " نقطة";
    else if (isLose) line = EN ? "Better luck next time, the wheel loves a return visit" : "الحظ بيحب اللي بيرجع، جرب تاني لما المحاولة ترجع";
    else line = EN ? "We will contact you about your gift" : "هنكلمك بخصوص الهدية";
    $("whRText").textContent = line;
    $("whRFine").textContent = isLose ? "" : (EN ? "Screenshot this code. It is single use." : "صوّر الكود ده. بيستخدم مرة واحدة.");
    tick(0.08);
  }
  function isLosePrize(p) { return !!p && (p.type === "luck" || p.type === "none"); }
  function cooling() { return !!(S.nextAt && S.nextAt > Date.now()); }
  function setBusy(b) {
    S.busy = b;
    var btn = $("whSpin");
    if (btn) {
      btn.disabled = b || S.left <= 0 || cooling();
      $("whHubTxt").textContent = b ? "…" : (cooling() ? (EN ? "Wait" : "استنى") : (EN ? "Spin" : "جرب حظك"));
    }
  }
  function spin() {
    if (S.busy || S.left <= 0) return;
    if (cooling()) { toast(EN ? "Your next spin is later" : "المحاولة الجاية بعد " + (document.getElementById("whNext") || {}).textContent); return; }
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
          if (res.error === "closed_window") { showClosed({ open: false, nextOpenAt: res.nextOpenAt }); toast(EN ? "The wheel is closed now" : "العجلة مقفولة دلوقتي"); return; }
          if (res.paused || res.error === "off") { paused(res.msg); return; }
          toast(EN ? "Try again in a moment" : "جرب تاني بعد شوية"); return;
        }
        var idx = 0;
        for (var i = 0; i < S.prizes.length; i++) if (S.prizes[i].id === res.prize.id) { idx = i; break; }
        return spinTo(idx).then(function () {
          chime();
          showResult(res);
          S.left = res.spinsLeft || 0;
          var cdRes = Number(res.cooldownLeft) || 0;
          S.nextAt = cdRes > 0 ? Date.now() + cdRes : (res.resetAt || 0);
          setBusy(false); renderMeta();
          var pd = $("whPanda");
          if (pd) pd.textContent = isLosePrize(res.prize)
            ? (txt(S.cfg, "lose") || (EN ? "So close!" : "قريب أوي! جرب تاني بكرة"))
            : (txt(S.cfg, "win") || "مبروك") + " 🎉";
        });
      })
      .catch(function () { setBusy(false); toast(EN ? "Connection problem" : "مشكلة في الاتصال"); });
  }
  var closedTimer = null;
  function whenText(ms) {
    var d = new Date(ms);
    var days = EN ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] : ["الأحد", "الاتنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
    var t = d.toLocaleTimeString(EN ? "en-GB" : "ar-EG", { hour: "2-digit", minute: "2-digit" });
    return days[d.getDay()] + (EN ? " at " : " الساعة ") + t;
  }
  function countdownText(ms) {
    var left = Math.max(0, ms - Date.now());
    var h = Math.floor(left / 3600000), m = Math.floor((left % 3600000) / 60000), s = Math.floor((left % 60000) / 1000);
    return (h ? h + (EN ? "h " : " س ") : "") + (m ? m + (EN ? "m " : " د ") : "") + s + (EN ? "s" : " ث");
  }
  function showClosed(w) {
    $("whMain").hidden = true; $("whLoading").hidden = true; $("whPaused").hidden = true;
    var box = $("whClosed"); if (!box) return;
    box.hidden = false;
    var when = $("whClosedWhen"), cd = $("whClosedCount");
    if (w && w.nextOpenAt) {
      when.textContent = (EN ? "Back " : "هترجع ") + whenText(w.nextOpenAt);
      cd.hidden = false;
      var upd = function () {
        cd.textContent = countdownText(w.nextOpenAt);
        if (Date.now() >= w.nextOpenAt) { clearInterval(closedTimer); closedTimer = null; load(); }
      };
      upd(); clearInterval(closedTimer); closedTimer = setInterval(upd, 1000);
    } else {
      when.textContent = EN ? "The wheel is closed for now" : "العجلة مقفولة دلوقتي";
      cd.hidden = true;
      clearInterval(closedTimer); closedTimer = null;
    }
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
    if (cfg.window && cfg.window.open === false) { $("whClosed").hidden = false; return showClosed(cfg.window); }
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
        if (s.window && s.window.open === false) return showClosed(s.window);
        S.left = s.spinsLeft || 0;
        var cdLeft = Number(s.cooldownLeft) || 0;
        S.nextAt = cdLeft > 0 ? Date.now() + cdLeft : (s.spinsLeft > 0 ? 0 : (s.periodEnd || 0));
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
    try { S.muted = localStorage.getItem(MUTE_KEY) === "1"; } catch (e) {}
    syncMute();
    var mb = $("whMute"); if (mb) mb.addEventListener("click", toggleMute);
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
