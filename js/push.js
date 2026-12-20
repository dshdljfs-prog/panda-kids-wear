/* Web push for the store: subscribe, unsubscribe, and the honest state row.
   The sender (Worker with VAPID) is owned by another agent; its key endpoint and the
   payload shape land in CFG.keyUrl below, and sw.js already reads both common shapes. */
(function () {
  const CFG = {
    keyUrl: "https://panda-admin-bot.bod01276461885.workers.dev/push/key",
    keyFields: ["publicKey", "key", "vapidPublicKey"],
    collection: "pkw_push_subs",
    swPath: "sw.js",
    docStore: "pkw_push_doc"
  };

  const L = (ar, en) => (window.PKW && PKW.S && PKW.S.lang === "en" ? en : ar);
  const T = {
    title: L("إشعارات المتجر", "Store notifications"),
    why: L("لما ننزل منتجات جديدة أو عرض، هنبعتلك إشعار. مش أكتر من كام رسالة في الشهر، وتقدر تقفلها في أي وقت.", "When we add new pieces or run an offer we will send you a notification. Only a few messages a month, and you can turn it off any time."),
    on: L("فعّل الإشعارات", "Turn on notifications"),
    off: L("قفل الإشعارات", "Turn off notifications"),
    enabled: L("الإشعارات مفعّلة", "Notifications are on"),
    noSupport: L("الإشعارات مش متاحة على الجهاز ده، فمش هنقدر نوصلك رسالة عليه.", "This browser does not support notifications, so we cannot reach you here."),
    denied: L("الإشعارات مقفولة. افتحها من إعدادات الإشعارات عندك وبعدين ارجع هنا.", "Notifications are blocked in your browser settings. Allow them for this site, then come back."),
    needLogin: L("سجّل دخول الأول عشان نربط الإشعارات بحسابك.", "Sign in first so we can tie notifications to your account."),
    failed: L("مش قادرين نفعّل الإشعارات دلوقتي. جرب تاني بعد شوية.", "We could not turn notifications on right now. Please try again."),
    offNow: L("الإشعارات اتقفلت.", "Notifications are off."),
    ask: L("عايزين نبلّغك أول ما ينزل جديد أو عرض؟", "Want a heads up when something new or on offer lands?"),
    later: L("مش دلوقتي", "Not now"),
    iosHome: L("على الآيفون الإشعارات بتشتغل بعد ما تضيف المتجر للشاشة الرئيسية: من سفاري اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية»، وبعدها افتحه من الأيقونة وفعّل الإشعارات من هنا.", "On iPhone, notifications need the store added to your Home Screen: in Safari tap Share, then Add to Home Screen, open it from the icon and turn notifications on here.")
  };

  function step(name, fn) {
    return Promise.resolve().then(fn).catch(function (e) {
      var err = new Error(name + ": " + ((e && (e.name || e.code)) || "خطأ"));
      err.step = name;
      err.detail = (e && e.name ? e.name : "") + (e && e.message ? " " + e.message : "");
      err.cause = e;
      throw err;
    });
  }

  function supported() {
    return typeof navigator !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  }

  function b64ToBytes(base64) {
    const pad = "=".repeat((4 - (base64.length % 4)) % 4);
    const s = (base64 + pad).replace(/-/g, "+").replace(/_/g, "/");
    const raw = atob(s);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16);
  }

  function docId(uid, endpoint) { return uid.slice(0, 8) + "_" + hash(endpoint); }

  async function registration() {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing) return existing;
    return navigator.serviceWorker.register(CFG.swPath, { scope: "./" });
  }

  async function fetchKey() {
    const res = await fetch(CFG.keyUrl, { cache: "no-store" });
    if (!res.ok) throw new Error("key " + res.status);
    const body = await res.json();
    const flat = (body && body.data && typeof body.data === "object") ? body.data : body;
    for (const f of CFG.keyFields) {
      const v = flat && flat[f];
      if (typeof v === "string" && v.length > 20) return v;
    }
    throw new Error("no key in response");
  }

  async function enable() {
    const user = PKW.S.user;
    if (!user) { PKW.toast(T.needLogin); return false; }
    try {
      const perm = await step("طلب الإذن", () => Notification.requestPermission());
      if (perm !== "granted") { PKW.toast(T.denied); return false; }

      const key = await step("مفتاح VAPID", async () => {
        const k = await fetchKey();
        const bytes = b64ToBytes(k);
        if (bytes.length !== 65 || bytes[0] !== 4) throw new Error("key-bytes-" + bytes.length + "-" + bytes[0]);
        return bytes;
      });

      const reg = await step("تسجيل الـservice worker", async () => {
        const r = await navigator.serviceWorker.register(CFG.swPath, { scope: "./" });
        await navigator.serviceWorker.ready;
        return r;
      });

      const sub = await step("الاشتراك", () => reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
      const json = sub.toJSON();
      const id = docId(user.uid, json.endpoint);

      await step("الحفظ", () => PKW.db.collection(CFG.collection).doc(id).set({
        endpoint: json.endpoint,
        keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
        uid: user.uid,
        ua: (navigator.userAgent || "").slice(0, 300),
        createdAt: Date.now()
      }));
      try { localStorage.setItem(CFG.docStore, id); } catch (e) {}
      return true;
    } catch (e) {
      const why = e && e.step ? "فشل " + e.step + ": " + String(e.detail || "").slice(0, 60) : T.failed;
      PKW.toast(why);
      try { console.error("[panda-push]", e && e.step, e && e.detail, e); } catch (x) {}
      return false;
    }
  }

  async function disable() {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      const user = PKW.S.user;
      if (sub) {
        const id = docId(user.uid, sub.endpoint);
        await sub.unsubscribe().catch(() => {});
        await PKW.db.collection(CFG.collection).doc(id).delete().catch(() => {});
      }
      let saved = null;
      try { saved = localStorage.getItem(CFG.docStore); } catch (e) {}
      if (saved && user) await PKW.db.collection(CFG.collection).doc(saved).delete().catch(() => {});
      try { localStorage.removeItem(CFG.docStore); } catch (e) {}
      PKW.toast(T.offNow);
      return true;
    } catch (e) {
      return false;
    }
  }

  async function currentSub() {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) return null;
      return await reg.pushManager.getSubscription();
    } catch (e) { return null; }
  }

  async function render(box) {
    if (!box) return;
    box.innerHTML = "";
    if (!supported()) {
      box.innerHTML = '<p class="muted" style="font-size:12.5px;margin:0;line-height:1.8">' + T.noSupport + "</p>";
      return;
    }
    if (!CFG.keyUrl) return;                       // not wired to the sender yet: show nothing, never a dead button
    if (!PKW.S.user) {
      box.innerHTML = '<p class="muted" style="font-size:12.5px;margin:0;line-height:1.8">' + T.needLogin + "</p>";
      return;
    }
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent || "");
    const standalone = (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
    if (isIOS && !standalone) {
      box.innerHTML = '<h4 style="margin:0 0 6px;font-size:14px">' + T.title + "</h4>" +
        '<p class="muted" style="font-size:12.5px;margin:0;line-height:1.9">' + T.iosHome + "</p>";
      return;
    }
    if (Notification.permission === "denied") {
      box.innerHTML = '<p class="muted" style="font-size:12.5px;margin:0;line-height:1.8">' + T.denied + "</p>";
      return;
    }

    const sub = await currentSub();
    const on = !!sub && Notification.permission === "granted";
    box.innerHTML =
      '<h4 style="margin:0 0 6px;font-size:14px">' + T.title + "</h4>" +
      '<p class="muted" style="font-size:12.5px;margin:0 0 10px;line-height:1.9">' + (on ? T.enabled : T.why) + "</p>" +
      '<button class="btn ' + (on ? "btn-line" : "btn-gold") + '" type="button" id="pushBtn" style="width:100%">' + (on ? T.off : T.on) + "</button>";
    const btn = document.getElementById("pushBtn");
    if (btn) btn.onclick = async () => {
      btn.disabled = true;
      if (on) { await disable(); } else { const ok = await enable(); if (ok) PKW.toast(T.enabled); }
      btn.disabled = false;
      render(box);
    };
  }


  /* أول زيارة: سؤال لطيف مش نافذة إذن من أول ثانية */
  const ASK_KEY = "pkw_push_ask";
  const ASK_DAYS = 30;

  function askDismissed() {
    try {
      const v = Number(localStorage.getItem(ASK_KEY) || 0);
      return !!v && Date.now() - v < ASK_DAYS * 86400000;
    } catch (e) { return false; }
  }
  function markAskDismissed() { try { localStorage.setItem(ASK_KEY, String(Date.now())); } catch (e) {} }

  function canAsk() {
    if (!supported() || !CFG.keyUrl) return false;
    if (Notification.permission !== "default") return false;
    if (askDismissed()) return false;
    /* بنسأل مرة واحدة بس في الصفحة الرئيسية — مش في صفحات المزاد ولا الدفع ولا أي مكان تاني */
    const page = (document.body && document.body.getAttribute("data-page")) || "";
    if (page !== "index" && page !== "home") return false;
    if (!/(^|\/)index\.html$|\/$/.test(location.pathname)) return false;
    const a = document.activeElement;
    if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return false;
    return true;
  }

  function closeAsk(el) { if (el && el.parentNode) el.parentNode.removeChild(el); }

  function showAsk() {
    if (!canAsk()) return;
    const el = document.createElement("div");
    el.className = "push-ask";
    el.setAttribute("role", "dialog");
    el.innerHTML = '<div class="push-ask-txt">' + T.ask + "</div>" +
      '<div class="push-ask-btns">' +
      '<button type="button" class="push-ask-on">' + T.on + "</button>" +
      '<button type="button" class="push-ask-off">' + T.later + "</button></div>";
    /* بيتحط في التخطيط نفسه بعد الهيرو، مش عايم فوق المحتوى */
    el.classList.add("inline");
    const hero = document.querySelector(".hero");
    if (hero && hero.parentNode) hero.parentNode.insertBefore(el, hero.nextSibling);
    else document.body.insertBefore(el, document.body.firstChild);
    el.querySelector(".push-ask-off").onclick = () => { markAskDismissed(); closeAsk(el); };
    el.querySelector(".push-ask-on").onclick = async () => {
      const btn = el.querySelector(".push-ask-on");
      btn.disabled = true;
      if (!PKW.S.user) {
        PKW.toast(T.needLogin);
        markAskDismissed();
        closeAsk(el);
        setTimeout(() => { location.href = "account.html"; }, 900);
        return;
      }
      const ok = await enable();
      if (ok) { PKW.toast(T.enabled); closeAsk(el); }
      else btn.disabled = false;
    };
  }

  function scheduleAsk() {
    if (!canAsk()) return;
    let shown = false;
    const go = () => { if (!shown && canAsk()) { shown = true; showAsk(); } };
    // مش بنقاطع أول شاشة: بنسأل بعد ما الزائر يتفاعل (ينزل في الصفحة)، أو بعد نص دقيقة لو قعد يقرأ
    window.addEventListener("scroll", () => { if (window.scrollY > 160) go(); }, { passive: true });
    setTimeout(go, 30000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scheduleAsk);
  else scheduleAsk();

  window.PKW = window.PKW || {};
  PKW.push = { render: render, enable: enable, disable: disable, supported: supported, setKeyUrl: (u) => { CFG.keyUrl = u; }, keyUrl: () => CFG.keyUrl };
})();
