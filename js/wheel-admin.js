/* PANDA — Lucky Wheel admin section (portable).
   Drop-in: include this file, add a tab that calls WheelAdmin.render(container).
   Data lives in Firestore; the draw itself is decided by the Worker only. */
window.WheelAdmin = (function () {
  "use strict";
  var CFG = {
    prefix: "pkw_wheel",          // pkw_wheel_config / pkw_wheel_prizes / pkw_wheel_spins / pkw_wheel_coupons / pkw_wheel_logs
    worker: "https://panda-wheel-store.bod01276461885.workers.dev",
    logCollection: "pkw_wheel_logs",
    firebaseConfig: {
      apiKey: "AIzaSyAevwXLWX2g0jbFCuqwTHAJtBE2LgWtVQA",
      authDomain: "boda-store-44a77.firebaseapp.com",
      projectId: "boda-store-44a77",
      storageBucket: "boda-store-44a77.firebasestorage.app",
      messagingSenderId: "503264801823",
      appId: "1:503264801823:web:f6300abe7c3ddddddcd12a"
    },
    couponsCollection: "pkw_coupons",   // the store's own coupons, so checkout picks them up
  };
  var db = null, cfg = null, prizes = [], spins = [], coupons = [], logs = [], me = "";
  var PANE = null, PANE_RANGE = "7", watcherOn = false;
  var P = function (k) { return CFG.prefix + "_" + k; };
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); };
  var money = function (n) { return (Number(n) || 0).toLocaleString("ar-EG") + " ج.م"; };
  var day = function (ms) { return ms ? new Date(Number(ms)).toISOString().slice(0, 10) : ""; };


  /* own styles injected by the module so no shared CSS file is edited */
  var STYLED = false;
  function injectCss() {
    if (STYLED || document.getElementById("wc-css")) return;
    STYLED = true;
    var css = ""
      + ".wc{font-family:Cairo,system-ui,sans-serif;color:#0b0b0b}"
      + ".wc-head{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:12px}"
      + ".wc-head b{font-size:15px}"
      + ".wc-state{display:inline-block;margin-inline-start:8px;font-size:11.5px;font-weight:800;border-radius:999px;padding:4px 10px;background:#fdecea;color:#8c2f26}"
      + ".wc-state.on{background:#e7f6ec;color:#1f7a3d}"
      + ".wc-sec{border:1px solid #e8e2d5;border-radius:14px;margin-bottom:10px;background:#fff;overflow:hidden}"
      + ".wc-sec>summary{cursor:pointer;padding:12px 14px;font-weight:900;font-size:13.5px;background:#fbf8f2;list-style:none}"
      + ".wc-sec>summary::-webkit-details-marker{display:none}"
      + ".wc-body{padding:12px 14px}"
      + ".wc-f{display:block;margin-bottom:10px;font-size:12.5px}"
      + ".wc-f>span{display:block;font-weight:800;margin-bottom:5px}"
      + ".wc-f i{display:block;font-style:normal;font-size:11px;color:#8a8478;margin-top:4px}"
      + ".wc-f input,.wc-f select,.wc-f textarea{width:100%;padding:9px 10px;border:1.5px solid #e6e0d3;border-radius:10px;font-family:inherit;font-size:13px;background:#fbf8f2}"
      + ".wc-f input[type=color]{padding:2px;height:38px}"
      + ".wc-grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px}"
      + "@media(max-width:560px){.wc-grid2{grid-template-columns:1fr}}"
      + ".wc-sw{display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:700;margin:6px 0;flex-wrap:wrap}"
      + ".wc-sw input{width:18px;height:18px}"
      + ".wc-sw i{font-style:normal;font-size:11px;color:#8a8478;flex-basis:100%}"
      + ".wc-btn{border:0;background:#0b0b0b;color:#fff;font-family:inherit;font-weight:800;font-size:12.5px;padding:9px 14px;border-radius:10px;cursor:pointer}"
      + ".wc-btn.gold{background:linear-gradient(160deg,#d4af37,#a9861c);color:#fff;width:100%;padding:12px}"
      + ".wc-btn.ghost{background:#fff;color:#0b0b0b;border:1.5px solid #e6e0d3}"
      + ".wc-btn.danger{background:#fff;color:#b03a2e;border:1.5px solid #efd3cf}"
      + ".wc-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}"
      + ".wc-prize{border:1px solid #ece6d8;border-radius:12px;padding:10px;margin-bottom:10px;background:#fff}"
      + ".wc-prize-head{display:flex;gap:6px;flex-wrap:wrap;align-items:center;padding:12px 10px;font-size:13px;cursor:pointer;list-style:none;background:#fbf8f2;border-radius:10px;min-height:44px}"
      + ".wc-prize[open] .wc-prize-head{border-radius:10px 10px 0 0;margin-bottom:8px}"
      + ".wc-prize-head::-webkit-details-marker{display:none}"
      + "@media(max-width:560px){.wc-btn{padding:12px 16px;font-size:13px}.wc-sec>summary{padding:14px}.wc-f input,.wc-f select,.wc-f textarea{padding:12px 11px;font-size:14px}}"
      + ".wc-pill{font-size:10.5px;font-weight:800;background:#f2ede2;color:#5a5449;border-radius:999px;padding:3px 8px}"
      + ".wc-pill.off{background:#fdecea;color:#8c2f26}"
      + ".wc-kv{display:flex;justify-content:space-between;gap:10px;padding:7px 0;border-bottom:1px dashed #ece6d8;font-size:12.5px}"
      + ".wc-kv b{white-space:nowrap}"
      + ".wc-chips{display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap}"
      + ".wc-chip{border:1.5px solid #e6e0d3;background:#fff;border-radius:999px;padding:6px 11px;font-family:inherit;font-size:12px;font-weight:800;cursor:pointer}"
      + ".wc-chip.on{background:#0b0b0b;color:#fff;border-color:#0b0b0b}"
      + ".wc-save{position:sticky;bottom:0;background:linear-gradient(to top,#faf7f1 70%,rgba(250,247,241,0));padding:10px 0 6px}"
      + ".wc-save span{font-size:12px;color:#1f7a3d;font-weight:800;margin-inline-start:8px}"
      + ".wc-mute{font-size:12px;color:#8a8478;line-height:1.7}"
      + ".wc-warn{font-size:12.5px;line-height:1.8;margin:8px 0 0;padding:10px 12px;border-radius:10px;background:#fdecea;color:#8c2f26;font-weight:700}"
      + ".wc-empty{text-align:center;padding:18px 10px}"
      + ".wc-empty p{font-size:12.5px;color:#6f6a60;line-height:1.8;margin:8px 0 12px}"
      + ".wc-list{max-height:320px;overflow:auto}";
    var st = document.createElement("style");
    st.id = "wc-css"; st.textContent = css;
    document.head.appendChild(st);
  }

  function boot() {
    return new Promise(function (res, rej) {
      var done = function () {
        try {
          if (!firebase.apps.length) firebase.initializeApp(window.MS_FIREBASE_CONFIG || window.PKW_FIREBASE_CONFIG || CFG.firebaseConfig);
          db = firebase.firestore();
          var u = firebase.auth().currentUser;
          me = u ? u.email : "";
          res(db);
        } catch (e) { rej(e); }
      };
      try {
        if (!window.firebase) return rej(new Error("Firebase SDK مش محمّل في الصفحة"));
        if (typeof firebase.firestore !== "function") {
          var s = document.createElement("script");
          s.src = "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js";
          s.onload = done;
          s.onerror = function () { rej(new Error("مش قادر أحمل Firestore SDK")); };
          document.head.appendChild(s);
          return;
        }
        done();
      } catch (e) { rej(e); }
    });
  }
  function log(action, target) {
    return db.collection(CFG.logCollection).add({ by: me || "admin", action: action, target: target || "", at: Date.now() }).catch(function () {});
  }
  async function loadAll() {
    var c = await db.collection(P("config")).doc("main").get();
    cfg = c.exists ? c.data() : null;
    var p = await db.collection(P("prizes")).get();
    prizes = p.docs.map(function (d) { var o = d.data(); o.id = d.id; return o; })
      .sort(function (a, b) { return (a.order || 0) - (b.order || 0) || a.id.localeCompare(b.id); });
    var s = await db.collection(P("spins")).get();
    spins = s.docs.map(function (d) { var o = d.data(); o.id = d.id; return o; });
    var cp = await db.collection(CFG.couponsCollection || P("coupons")).get();
    coupons = cp.docs.map(function (d) { var o = d.data(); o.id = d.id; return o; });
    var lg = await db.collection(CFG.logCollection).get();
    logs = lg.docs.map(function (d) { return d.data(); }).sort(function (a, b) { return (b.at || 0) - (a.at || 0); }).slice(0, 50);
  }
  /* only write what this tab actually changed, so a stale tab cannot push
     old values back over newer ones someone else saved */
  function flatObj(obj, prefix, out) {
    out = out || {};
    Object.keys(obj || {}).forEach(function (k) {
      var v = obj[k], p = prefix ? prefix + "." + k : k;
      if (v && typeof v === "object" && !Array.isArray(v)) flatObj(v, p, out);
      else out[p] = v;
    });
    return out;
  }
  function diffPatch(base, next) {
    var a = flatObj(base || {}), b = flatObj(next || {}), out = {};
    Object.keys(b).forEach(function (k) {
      if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out[k] = b[k];
    });
    return out;
  }
  function isEditing() {
    var el = document.activeElement;
    if (!el || !el.tagName || !PANE || !PANE.contains(el)) return false;
    return /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName);
  }
  function watchStale() {
    if (watcherOn) return;
    watcherOn = true;
    var busy = false;
    function refresh() {
      if (busy || !PANE || document.hidden) return;
      busy = true;
      var before = JSON.stringify([cfg, prizes]);
      loadAll().then(function () {
        if (JSON.stringify([cfg, prizes]) !== before && !isEditing()) {
          PANE.innerHTML = '<div class="wc">' + html(PANE_RANGE) + "</div>";
          bind(PANE, PANE_RANGE);
        }
      }).catch(function () {}).then(function () { busy = false; });
    }
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) refresh(); });
    setInterval(refresh, 60000);
  }
  function defaults() {
    return {
      enabled: false, hidden: true,
      pausedMsg: "عجلة الحظ متوقفة مؤقتًا، ترقبوا عودتها قريبًا",
      title_ar: "عجلة الحظ", title_en: "Lucky Wheel", desc_ar: "", desc_en: "",
      panda_ar: ["أهلاً بيك! جرب حظك مع باندا 🐼"], panda_en: ["Welcome! Try your luck with Panda 🐼"],
      win_ar: "مبروك! كسبت", win_en: "You won", soundOn: true,
      play: { guestsAllowed: false, spinsPerPeriod: 1, period: "day", customDays: 7, cooldownSeconds: 86400 },
      coupon: { expiryDays: 14, minOrder: 0, singleUse: true },
      colors: { ring: ["#c9a227", "#0b0b0b", "#e8d9a8", "#7a1f1f"], text: "#ffffff", hub: "#0b0b0b", pointer: "#c9a227", bg: "#faf7f1" },
    };
  }
  function get(k, d) { return cfg && cfg[k] !== undefined ? cfg[k] : d; }
  function getP(k, d) { return cfg && cfg.play && cfg.play[k] !== undefined ? cfg.play[k] : d; }
  function getC(k, d) { return cfg && cfg.coupon && cfg.coupon[k] !== undefined ? cfg.coupon[k] : d; }

  /* ---------- html ---------- */
  function section(title, body, open) {
    return '<details class="wc-sec"' + (open ? " open" : "") + '><summary>' + title + "</summary><div class=\"wc-body\">" + body + "</div></details>";
  }
  function field(label, input, hint) {
    return '<label class="wc-f"><span>' + label + "</span>" + input + (hint ? '<i>' + hint + "</i>" : "") + "</label>";
  }
  function sw(label, id, on, hint) {
    return '<label class="wc-sw"><input type="checkbox" id="' + id + '"' + (on ? " checked" : "") + '><span>' + label + "</span>" + (hint ? "<i>" + hint + "</i>" : "") + "</label>";
  }
  function num(id, v, min, max, step) {
    return '<input type="number" id="' + id + '" value="' + (v == null ? "" : v) + '" min="' + (min == null ? 0 : min) + '"' +
      (max != null ? ' max="' + max + '"' : "") + ' step="' + (step || 1) + '" inputmode="decimal">';
  }
  function txt(id, v, ph) { return '<input type="text" id="' + id + '" value="' + esc(v || "") + '" placeholder="' + esc(ph || "") + '">'; }

  function prizesHtml() {
    if (!prizes.length) return '<p class="wc-mute">مفيش جوائز لسه. أضف أول جائزة من تحت — من غير جائزة العجلة مش هتشتغل.</p>';
    var totalW = prizes.reduce(function (n, p) { return p.active === false ? n : n + (Number(p.weight) || 0); }, 0);
    var warn = totalW <= 0
      ? '<p class="wc-warn">كل الأوزان صفر، يعني مفيش جائزة ممكن تكسب. حدد وزن أكبر من صفر لكل جائزة مفعّلة.</p>'
      : (prizes.filter(function (p) { return p.active !== false && (Number(p.weight) || 0) <= 0; }).length
        ? '<p class="wc-warn">فيه جائزة مفعّلة وزنها صفر، يعني مستحيل تكسب. الأوزان بتتقسم على مجموع ' + totalW + '.</p>'
        : "");
    return warn + prizes.map(function (p, i) {
      return '<details class="wc-prize" data-pid="' + esc(p.id) + '">' +
        '<summary class="wc-prize-head"><b>' + (esc(p.label_ar) || "جائزة بدون اسم") + '</b><span class="wc-pill">' + esc(p.type || "none") + "</span>" +
        '<span class="wc-pill">' + (Number(p.weight) || 0) + ' وزن · ' + (totalW ? ((Number(p.weight) || 0) / totalW * 100).toFixed(1) : "0") + '%</span>' + (p.active === false ? '<span class="wc-pill off">موقوفة</span>' : "") + "</summary>" +
        '<div class="wc-grid2">' +
        field("الاسم بالعربي", txt("p" + i + "_ar", p.label_ar)) +
        field("الاسم بالإنجليزي", txt("p" + i + "_en", p.label_en)) +
        field("النوع", '<select id="p' + i + '_type">' + ["discount:خصم بالنسبة %", "amount:مبلغ ثابت", "shipping:شحن مجاني", "gift:هدية", "points:نقاط", "luck:حظ أوفر", "none:مطفي"].map(function (o) {
          var kv = o.split(":"); return '<option value="' + kv[0] + '"' + ((p.type || "none") === kv[0] ? " selected" : "") + ">" + kv[1] + "</option>";
        }).join("") + "</select>") +
        field("نسبة الخصم %", num("p" + i + "_percent", p.percent, 0, 100, 1)) +
        field("قيمة ثابتة (اختياري)", num("p" + i + "_amount", p.amount, 0, 100000, 1)) +
        field("نقاط", num("p" + i + "_points", p.points, 0, 100000, 1)) +
        field("الاحتمالية (وزن)", num("p" + i + "_weight", p.weight, 0, 1000, 1), "الوزن نسبة بين الجوائز — مش لازم مجموع 100") +
        field("حد الفوز الكلي", num("p" + i + "_winLimit", p.winLimit, 0, 100000, 1), "0 = بلا حد") +
        field("حد الفوز للشخص", num("p" + i + "_perUserLimit", p.perUserLimit, 0, 1000, 1), "0 = بلا حد") +
        field("المخزون", num("p" + i + "_stock", p.stock, 0, 100000, 1), "فاضي = بلا حد") +
        field("يبدأ", '<input type="date" id="p' + i + '_startsAt" value="' + day(p.startsAt) + '">') +
        field("ينتهي", '<input type="date" id="p' + i + '_endsAt" value="' + day(p.endsAt) + '">') +
        field("صورة (رابط)", txt("p" + i + "_image", p.image, "https://…")) +
        field("لون الشريحة", '<input type="color" id="p' + i + '_color" value="' + esc(p.color || "#c9a227") + '">') +
        "</div>" +
        sw("الجائزة مفعّلة", "p" + i + "_active", p.active !== false) +
        '<div class="wc-row"><button class="wc-btn" data-psave="' + i + '">حفظ الجائزة</button>' +
        '<button class="wc-btn danger" data-pdel="' + esc(p.id) + '">حذف</button></div></details>';
    }).join("");
  }

  function statsHtml(range) {
    var from = range === "all" ? 0 : Date.now() - Number(range) * 86400000;
    var list = spins.filter(function (s) { return (Number(s.at) || 0) >= from; });
    var winners = {}, perPrize = {}, disc = 0;
    list.forEach(function (s) {
      winners[s.key || s.uid || s.id] = 1;
      perPrize[s.prizeId] = (perPrize[s.prizeId] || 0) + 1;
      disc += Number(s.percent) || 0;
    });
    var top = Object.keys(perPrize).sort(function (a, b) { return perPrize[b] - perPrize[a]; })[0];
    var topName = top ? ((prizes.find(function (p) { return p.id === top; }) || {}).label_ar || top) : "—";
    var cps = coupons.filter(function (c) { return (Number(c.createdAt) || 0) >= from; });
    var used = cps.filter(function (c) { return c.used === true; }).length;
    var rows = [
      ["عدد اللفات", list.length],
      ["لاعبين مختلفين", Object.keys(winners).length],
      ["الجائزة الأكثر فوزًا", topName + (top ? " (" + perPrize[top] + ")" : "")],
      ["كوبونات صادرة", cps.length],
      ["كوبونات مستخدمة", used],
      ["مجموع نسب الخصم الممنوحة", disc + "%"],
    ];
    return '<div class="wc-chips">' + [["1", "اليوم"], ["7", "7 أيام"], ["30", "30 يوم"], ["all", "الكل"]].map(function (r) {
      return '<button class="wc-chip' + (String(range) === r[0] ? " on" : "") + '" data-range="' + r[0] + '">' + r[1] + "</button>";
    }).join("") + "</div>" + rows.map(function (r) {
      return '<div class="wc-kv"><span>' + r[0] + "</span><b>" + esc(r[1]) + "</b></div>";
    }).join("");
  }

  function couponsHtml() {
    if (!coupons.length) return '<p class="wc-mute">مفيش كوبونات صادرة لسه.</p>';
    return coupons.slice().sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); }).slice(0, 40).map(function (c) {
      return '<div class="wc-kv"><span><code>' + esc(c.id) + "</code> · " + (c.type === "shipping" ? "شحن مجاني" : c.type === "amount" ? money(c.value) : (c.percent || 0) + "%") +
        (c.minOrder ? " · أقل " + money(c.minOrder) : "") + " · " + (c.used ? "مستخدم" : "متاح") + "</span><b>" +
        esc(new Date(Number(c.endsAt) || 0).toLocaleDateString("ar-EG")) + "</b></div>";
    }).join("");
  }
  function logsHtml() {
    if (!logs.length) return '<p class="wc-mute">مفيش تغييرات مسجلة.</p>';
    return logs.slice(0, 30).map(function (l) {
      return '<div class="wc-kv"><span>' + esc(l.action) + (l.target ? " · " + esc(l.target) : "") + "</span><b>" +
        esc(new Date(Number(l.at) || 0).toLocaleString("ar-EG")) + "</b></div>";
    }).join("");
  }

  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function dtLocal(ms) {
    if (!ms) return "";
    var d = new Date(Number(ms));
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()) + "T" + pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }
  function hm(min) {
    min = Math.max(0, Math.min(1440, Number(min) || 0));
    return pad2(Math.floor(min / 60) % 24) + ":" + pad2(min % 60);
  }
  function toMin(v) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(v || ""));
    return m ? Math.min(1440, Number(m[1]) * 60 + Number(m[2])) : 0;
  }
  function windowWords(w) {
    w = w || {};
    if (w.on !== true) return "مفتوحة دايمًا";
    var bits = [];
    if (w.fromAt) bits.push("من " + new Date(Number(w.fromAt)).toLocaleString("ar-EG", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }));
    if (w.toAt) bits.push("لحد " + new Date(Number(w.toAt)).toLocaleString("ar-EG", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }));
    if (w.daily === true) bits.push("كل يوم من " + hm(w.dailyFrom) + " لـ " + hm(w.dailyTo));
    return bits.length ? bits.join(" · ") : "محددة من غير تواريخ — راجع الحقول";
  }
  function windowHtml() {
    var w = get("window", {}) || {};
    return '<div class="wc-grid2">' +
      field("من تاريخ ووقت", '<input type="datetime-local" id="wc_win_from" value="' + dtLocal(w.fromAt) + '">') +
      field("لحد تاريخ ووقت", '<input type="datetime-local" id="wc_win_to" value="' + dtLocal(w.toAt) + '">') +
      field("كل يوم من", '<input type="time" id="wc_win_dfrom" value="' + hm(w.dailyFrom || 1080) + '">') +
      field("كل يوم لحد", '<input type="time" id="wc_win_dto" value="' + hm(w.dailyTo || 1380) + '">') + "</div>" +
      sw("تحديد وقت للعجلة", "wc_win_on", w.on === true, "لو مقفولة: العجلة شغالة على طول") +
      sw("نافذة يومية متكررة", "wc_win_daily", w.daily === true, "مثال: من 6 مساءً لـ 11 مساءً كل يوم") +
      '<p class="wc-mute">' + esc(windowWords(w)) + "</p>" +
      '<p class="wc-mute">السيرفر هو اللي بيرفض السحب بره الوقت ده، مش الصفحة بس.</p>';
  }
  function html(range) {
    var on = get("enabled", false), hidden = get("hidden", true);
    var ring = (get("colors", {}) || {}).ring || ["#c9a227", "#0b0b0b"];
    var colors = (cfg && cfg.colors) || {};
    return '' +
      '<div class="wc-head">' +
      '<div><b>إدارة عجلة الحظ 🐼🎡</b><span class="wc-state ' + (on && !hidden ? "on" : "off") + '">' +
      (on && !hidden ? "ظاهرة للزوار" : on && hidden ? "مخفية (الإعدادات محفوظة)" : "مقفولة") + "</span></div>" +
      '<div class="wc-row"><button class="wc-btn" id="wcOn">' + (on ? "إيقاف العجلة" : "تشغيل العجلة") + "</button>" +
      '<button class="wc-btn ghost" id="wcHide">' + (hidden ? "إظهارها في المتجر" : "إخفاؤها من المتجر") + "</button></div></div>" +
      (on && !hidden && !prizes.filter(function (p) { return p.active !== false; }).length
        ? '<p class="wc-warn">العجلة شغالة بس مفيش جائزة مفعّلة، فمش هتظهر للعميل. فعّل جائزة من قسم «الجوائز» أو اضغط «تهيئة العجلة» وعدّل نسبها.</p>'
        : "") +

      section("1) التشغيل والإيقاف", field("رسالة الإيقاف للعملاء", txt("wc_paused", get("pausedMsg", "")), "بتظهر للعميل لما العجلة مقفولة"),
        true) +

      section("2) قواعد اللعب", '<div class="wc-grid2">' +
        field("محاولات لكل لاعب", num("wc_spins", getP("spinsPerPeriod", 1), 1, 100, 1)) +
        field("الفترة", '<select id="wc_period">' + [["day", "كل يوم"], ["week", "كل أسبوع"], ["custom", "كل عدد أيام تحدده"]].map(function (o) {
          return '<option value="' + o[0] + '"' + (getP("period", "day") === o[0] ? " selected" : "") + ">" + o[1] + "</option>";
        }).join("") + "</select>") +
        field("عدد الأيام (للفترة المخصصة)", num("wc_days", getP("customDays", 7), 1, 90, 1)) +
        field("تبريد بين المحاولات (ثانية)", num("wc_cool", getP("cooldownSeconds", 86400), 0, 604800, 1), "86400 = 24 ساعة من آخر محاولة للعميل نفسه، مش من نص الليل") + "</div>" +
        sw("الزوار يقدروا يلعبوا", "wc_guests", getP("guestsAllowed", false), "لو مقفولة: اللعب للمسجلين بس") +
        sw("صوت العجلة", "wc_sound", get("soundOn", true)) +
        '<p class="wc-mute">سيبها مقفولة: العميل لازم يسجل دخول عشان الكوبون يتعلّم إنه استخدم ويتقفل بعد أول طلب، وكوبون الزائر ممكن يتستخدم أكتر من مرة.</p>') +

      section("3) الكوبونات", '<div class="wc-grid2">' +
        field("صلاحية الكوبون (أيام)", num("wc_exp", getC("expiryDays", 14), 1, 365, 1)) +
        field("أقل قيمة للطلب", num("wc_min", getC("minOrder", 0), 0, 100000, 1)) + "</div>" +
        sw("الكوبون لمرة واحدة", "wc_single", getC("singleUse", true)) +
        '<p class="wc-mute">الكوبونات بتتصدر من السيرفر لحظة الفوز، وبتتقرأ في الشيك أوت بنفس طريقة كوبونات المتجر.</p>' +
        '<div class="wc-list">' + couponsHtml() + "</div>") +

      section("4) الجوائز", '<div class="wc-list">' + prizesHtml() + "</div>" +
        '<button class="wc-btn ghost" id="wcAddPrize">+ إضافة جائزة</button>', true) +

      section("5) الإحصائيات", '<div id="wcStats">' + statsHtml(range || "7") + "</div>") +

      section("6) الشكل والتصميم", '<div class="wc-grid2">' +
        field("عنوان العجلة (عربي)", txt("wc_title_ar", get("title_ar", ""))) +
        field("Title (EN)", txt("wc_title_en", get("title_en", ""))) +
        field("وصف قصير (عربي)", txt("wc_desc_ar", get("desc_ar", ""))) +
        field("Description (EN)", txt("wc_desc_en", get("desc_en", ""))) + "</div>" +
        field("رسائل باندا (كل رسالة في سطر)", '<textarea id="wc_panda" rows="3">' + esc((get("panda_ar", []) || []).join("\n")) + "</textarea>") +
        field("ألوان شرائح العجلة (كل لون في سطر)", '<textarea id="wc_ring" rows="4">' + esc(ring.join("\n")) + "</textarea>") +
        '<div class="wc-grid2">' +
        field("لون النص", '<input type="color" id="wc_ctext" value="' + esc(colors.text || "#ffffff") + '">') +
        field("لون القلب", '<input type="color" id="wc_chub" value="' + esc(colors.hub || "#0b0b0b") + '">') + "</div>") +

      section("7) وقت العجلة", windowHtml()) +

      section("8) سجل التغييرات", '<div class="wc-list">' + logsHtml() + "</div>") +

      '<div class="wc-save"><button class="wc-btn gold" id="wcSave">حفظ الإعدادات</button><span id="wcMsg"></span></div>' +
      '<p class="wc-mute" style="margin-top:10px">العجلة على: <a href="wheel.html" target="_blank" rel="noopener">wheel.html</a> · السحب بيتحدد على السيرفر</p>';
  }

  function collect() {
    var ring = ($("wc_ring").value || "").split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
    var panda = ($("wc_panda").value || "").split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
    return {
      pausedMsg: $("wc_paused").value.trim(),
      title_ar: $("wc_title_ar").value.trim(), title_en: $("wc_title_en").value.trim(),
      desc_ar: $("wc_desc_ar").value.trim(), desc_en: $("wc_desc_en").value.trim(),
      panda_ar: panda, soundOn: $("wc_sound").checked,
      play: {
        guestsAllowed: $("wc_guests").checked, spinsPerPeriod: Number($("wc_spins").value || 1),
        period: $("wc_period").value, customDays: Number($("wc_days").value || 7),
        cooldownSeconds: Number($("wc_cool").value || 0),
      },
      coupon: { expiryDays: Number($("wc_exp").value || 14), minOrder: Number($("wc_min").value || 0), singleUse: $("wc_single").checked },
      colors: { ring: ring.length ? ring : ["#c9a227", "#0b0b0b"], text: $("wc_ctext").value, hub: $("wc_chub").value, pointer: "#c9a227", bg: "#faf7f1" },
      window: {
        on: $("wc_win_on").checked,
        fromAt: $("wc_win_from").value ? Date.parse($("wc_win_from").value) : 0,
        toAt: $("wc_win_to").value ? Date.parse($("wc_win_to").value) : 0,
        daily: $("wc_win_daily").checked,
        dailyFrom: toMin($("wc_win_dfrom").value),
        dailyTo: toMin($("wc_win_dto").value),
        tzOffsetMinutes: 120,
      },
      updatedAt: Date.now(), updatedBy: me,
    };
  }
  function prizeFrom(i) {
    var g = function (k) { var el = $("p" + i + "_" + k); return el ? el.value : ""; };
    var d = function (v) { var t = Date.parse(v); return v ? t : null; };
    return {
      label_ar: g("ar").trim(), label_en: g("en").trim(), type: g("type"),
      percent: Number(g("percent") || 0), amount: Number(g("amount") || 0), points: Number(g("points") || 0),
      weight: Number(g("weight") || 0), winLimit: Number(g("winLimit") || 0), perUserLimit: Number(g("perUserLimit") || 0),
      stock: g("stock") === "" ? null : Number(g("stock")),
      startsAt: d(g("startsAt")), endsAt: d(g("endsAt")),
      image: g("image").trim(), color: g("color"), active: $("p" + i + "_active").checked, order: i,
    };
  }

  function bind(root, range) {
    PANE = root; PANE_RANGE = range; watchStale();
    var msg = function (t) { var m = $("wcMsg"); if (m) { m.textContent = t; setTimeout(function () { if (m.textContent === t) m.textContent = ""; }, 2500); } };
    $("wcOn").onclick = async function () {
      var on = !get("enabled", false);
      await db.collection(P("config")).doc("main").set({ enabled: on, updatedAt: Date.now(), updatedBy: me }, { merge: true });
      await log(on ? "تشغيل عجلة الحظ" : "إيقاف عجلة الحظ");
      await loadAll(); root.innerHTML = html(range); bind(root, range);
    };
    $("wcHide").onclick = async function () {
      var hid = !get("hidden", true);
      await db.collection(P("config")).doc("main").set({ hidden: hid, updatedAt: Date.now(), updatedBy: me }, { merge: true });
      await log(hid ? "إخفاء العجلة" : "إظهار العجلة");
      await loadAll(); root.innerHTML = html(range); bind(root, range);
    };
    $("wcSave").onclick = async function () {
      try {
        var ref = db.collection(P("config")).doc("main");
        var next = collect();
        var base = Object.assign({}, cfg || {});
        var nx = Object.assign({}, next);
        delete base.updatedAt; delete base.updatedBy; delete nx.updatedAt; delete nx.updatedBy;
        var patch = diffPatch(base, nx);
        if (!Object.keys(patch).length) { msg("مفيش تغيير"); return; }
        patch.updatedAt = Date.now(); patch.updatedBy = me;
        await ref.set(patch, { merge: true });
        await log("حفظ إعدادات العجلة", Object.keys(patch).join(", "));
        msg("اتحفظ ✓"); await loadAll();
      } catch (e) { msg("مش قادر أحفظ: " + (e.code || e.message)); }
    };
    var addBtn = $("wcAddPrize");
    if (addBtn) addBtn.onclick = async function () {
      var id = "pr" + Date.now().toString(36);
      await db.collection(P("prizes")).doc(id).set({
        label_ar: "جائزة جديدة", label_en: "New prize", type: "discount", percent: 0, amount: 0, points: 0,
        weight: 10, winLimit: 0, perUserLimit: 0, stock: null, startsAt: null, endsAt: null,
        image: "", color: "#c9a227", active: false, order: prizes.length, createdAt: Date.now(),
      });
      await log("إضافة جائزة", id);
      await loadAll(); root.innerHTML = html(range); bind(root, range);
    };
    root.querySelectorAll("[data-psave]").forEach(function (b) {
      b.onclick = async function () {
        var i = Number(b.dataset.psave), p = prizes[i];
        if (!p) return;
        try {
          var patch = diffPatch(p, prizeFrom(i));
          if (!Object.keys(patch).length) { msg("مفيش تغيير"); return; }
          await db.collection(P("prizes")).doc(p.id).set(patch, { merge: true });
          await log("تعديل جائزة", (p.label_ar || p.id) + " · " + Object.keys(patch).join(", "));
          msg("الجائزة اتحفظت ✓"); await loadAll();
        } catch (e) { msg("مش قادر أحفظ: " + (e.code || e.message)); }
      };
    });
    root.querySelectorAll("[data-pdel]").forEach(function (b) {
      b.onclick = async function () {
        if (!confirm("حذف الجائزة؟")) return;
        await db.collection(P("prizes")).doc(b.dataset.pdel).delete();
        await log("حذف جائزة", b.dataset.pdel);
        await loadAll(); root.innerHTML = html(range); bind(root, range);
      };
    });
    root.querySelectorAll("[data-range]").forEach(function (b) {
      b.onclick = function () { $("wcStats").innerHTML = statsHtml(b.dataset.range); bind(root, b.dataset.range); };
    });
  }

  return {
    CFG: CFG,
    render: async function (container, opts) {
      if (opts && opts.prefix) CFG.prefix = opts.prefix;
      injectCss();
      container.innerHTML = '<div class="wc"><p class="wc-mute">بجيب بيانات العجلة…</p></div>';
      try {
        await boot();
        await loadAll();
        if (!cfg) {
          container.innerHTML = '<div class="wc"><div class="wc-empty"><b>العجلة لسه مش متظبطة</b>' +
            '<p>مفيش إعدادات محفوظة. اضغط الزر ده مرة واحدة عشان أجهز الإعدادات الافتراضية (مقفولة ومخفية) مع 4 صفوف جوائز فاضية تعدلها.</p>' +
            '<button class="wc-btn gold" id="wcInit">تهيئة العجلة</button></div></div>';
          document.getElementById("wcInit").onclick = async function () {
            await db.collection(P("config")).doc("main").set(Object.assign(defaults(), { createdAt: Date.now(), updatedBy: me }), { merge: true });
            var seeds = [
              { label_ar: "خصم على الطلب", label_en: "Order discount", type: "discount", percent: 0, weight: 30, color: "#c9a227" },
              { label_ar: "شحن مجاني", label_en: "Free shipping", type: "shipping", percent: 0, weight: 20, color: "#0b0b0b" },
              { label_ar: "هدية صغيرة", label_en: "Small gift", type: "gift", percent: 0, weight: 30, color: "#7a1f1f" },
              { label_ar: "نقاط", label_en: "Points", type: "points", points: 0, weight: 20, color: "#e8d9a8" },
            ];
            for (var i = 0; i < seeds.length; i++) {
              var id = "pr" + (Date.now() + i).toString(36);
              await db.collection(P("prizes")).doc(id).set(Object.assign({
                winLimit: 0, perUserLimit: 0, stock: null, startsAt: null, endsAt: null, image: "",
                active: false, order: i, createdAt: Date.now(),
              }, seeds[i]));
            }
            await log("تهيئة عجلة الحظ", "defaults + 4 prizes");
            await this.render(container, opts);
          }.bind(this);
          return;
        }
        container.innerHTML = '<div class="wc">' + html("7") + "</div>";
        bind(container, "7");
      } catch (e) {
        container.innerHTML = '<div class="wc"><p class="wc-mute">تعذر تحميل العجلة: ' + esc(e.code || e.message) + "</p></div>";
      }
    },
  };
})();
