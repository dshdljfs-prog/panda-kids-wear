/* Panda Kids Wear — مزادات PANDA (الصفحات الثلاثة: القائمة، التفاصيل، مزاداتي) */
(function () {
  const BID_API = "https://panda-orders.bod01276461885.workers.dev/bid";
  const page = document.body.getAttribute("data-page") || "auctions";
  /* الصفحات دي بتبدأ الـcore بنفسها زي باقي الصفحات (page-product.js بيعمل PKW.boot) */
  try { if (window.PKW && PKW.boot) PKW.boot("auctions.html"); } catch (e) {}
  const el = (id) => document.getElementById(id);
  const money = (n) => (Number(n) || 0).toLocaleString("en-EG") + " ج";
  const nm = (v) => esc(String(v || "عميل").replace(/\*+/g, "•••"));
  /* اسم مقنّع مفهوم بدل شرطات ولاتيني: «عميل ٧٤٢» */
  const mask = (uid, fallback) => {
    const src = String(uid || fallback || "");
    if (!src) return "عميل";
    let h = 0;
    for (let i = 0; i < src.length; i++) h = (h * 31 + src.charCodeAt(i)) % 9973;
    return "عميل " + String(100 + (h % 900));
  };
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const status = (msg, bad) => { const n = el("aucStatus"); if (!n) return; n.textContent = msg || ""; n.classList.toggle("err", !!bad); };

  function state(a) {
    const t = Date.now();
    if (!a) return "ended";
    if (a.cancelled === true || a.deleted === true) return "cancelled";
    if (a.active === false) return "paused";
    if (t < Number(a.startAt || 0)) return "scheduled";
    if (t >= Number(a.endAt || 0)) return "ended";
    return "live";
  }
  function stateLabel(a) {
    return { live: "مباشر", scheduled: "لم يبدأ", ended: "انتهى", paused: "متوقف", cancelled: "ملغي" }[state(a)] || "—";
  }
  function countdown(ms) {
    const left = Math.max(0, ms - Date.now());
    const d = Math.floor(left / 864e5), h = Math.floor((left % 864e5) / 36e5), m = Math.floor((left % 36e5) / 6e4), s = Math.floor((left % 6e4) / 1000);
    if (d > 0) return `${d} يوم ${h} ساعة`;
    if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  function priceOf(a) { return Number(a.topBid) || Number(a.priceStart) || 0; }
  function nextOf(a) { return priceOf(a) + (Number(a.minIncrement) || 0); }
  function thumb(a) {
    const img = (Array.isArray(a.images) && a.images[0]) || (a.image || "");
    return img ? `<img src="${esc(img)}" alt="${esc(a.title_ar || "مزاد")}" loading="lazy" decoding="async">` : `<span class="muted">بدون صورة</span>`;
  }
  function visible(a) { return a && a.deleted !== true && a.cancelled !== true; }

  function ready(cb) {
    if (window.PKW && PKW.db && PKW.S && PKW.S.ready) return cb();
    let tries = 0;
    const t = setInterval(() => {
      tries++;
      if (window.PKW && PKW.db && PKW.S && PKW.S.ready) { clearInterval(t); cb(); }
      else if (tries > 60) { clearInterval(t); status("مقدرناش نحمّل المتجر — حدّث الصفحة.", true); }
    }, 250);
  }
  const db = () => PKW.db;
  const user = () => (PKW.auth && PKW.auth.currentUser) || null;

  /* ---------------- صفحة القائمة ---------------- */
  let all = [];
  let tab = "live";
  function paintList() {
    const grid = el("aucGrid"); if (!grid) return;
    const me = user();
    const now = Date.now();
    let list = all.filter(visible);
    if (tab === "live") list = list.filter((a) => state(a) === "live");
    else if (tab === "soon") list = list.filter((a) => state(a) === "scheduled");
    else if (tab === "ended") list = list.filter((a) => state(a) === "ended");
    else list = list.filter((a) => me && Array.isArray(a.bidderUids) && a.bidderUids.indexOf(me.uid) >= 0);
    list.sort((x, y) => (state(x) === "live" ? Number(x.endAt) : Number(x.startAt)) - (state(y) === "live" ? Number(y.endAt) : Number(y.startAt)));
    grid.innerHTML = list.map((a) => {
      const st = state(a);
      return `<article class="auc-card" data-id="${esc(a.id)}">
        <div class="auc-thumb">${thumb(a)}<span class="auc-badge ${st === "live" ? "live" : ""}">${st === "live" ? "<i></i>" : ""}${stateLabel(a)}</span></div>
        <div class="auc-body">
          <h3 class="auc-name">${esc(a.title_ar || "مزاد")}</h3>
          <div class="auc-meta"><span>${Number(a.bidders) || 0} مشارك</span><span class="auc-timer" data-end="${Number(a.endAt) || 0}" data-start="${Number(a.startAt) || 0}" data-st="${st}">${st === "live" ? countdown(Number(a.endAt)) : st === "scheduled" ? "يبدأ " + new Date(Number(a.startAt)).toLocaleString("ar-EG", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "انتهى"}</span></div>
          <div class="auc-price">${a.topBid ? money(a.topBid) : money(a.priceStart)}<small>${a.topBid ? "أعلى مزايدة" : "سعر البداية"}</small></div>
          <a class="btn ${st === "live" ? "btn-gold" : "btn-line"}" href="auction.html?id=${encodeURIComponent(a.id)}">${st === "live" ? "شارك في المزاد" : st === "scheduled" ? "شوف التفاصيل" : "شوف النتيجة"}</a>
        </div>
      </article>`;
    }).join("");
    el("aucEmpty").classList.toggle("hide", list.length > 0);
    const liveN = all.filter((a) => visible(a) && state(a) === "live").length;
    const soonN = all.filter((a) => visible(a) && state(a) === "scheduled").length;
    const box = el("aucLive");
    if (box) box.innerHTML = `<span>${liveN} مزاد مباشر</span><span>${soonN} قادم</span><span>${all.filter((a) => visible(a) && state(a) === "ended").length} منتهي</span>`;
    if (!me && tab === "mine") status("سجّل دخولك عشان تشوف مزاداتك.", true);
  }
  function tickTimers() {
    document.querySelectorAll(".auc-timer[data-end]").forEach((n) => {
      const st = n.getAttribute("data-st");
      if (st === "live") {
        const left = Number(n.getAttribute("data-end")) - Date.now();
        n.textContent = left > 0 ? countdown(Number(n.getAttribute("data-end"))) : "بيتقفل…";
      }
    });
  }
  function initList() {
    el("aucTabs").addEventListener("click", (e) => {
      const b = e.target.closest(".auc-tab"); if (!b) return;
      tab = b.getAttribute("data-tab");
      el("aucTabs").querySelectorAll(".auc-tab").forEach((x) => x.classList.toggle("active", x === b));
      paintList();
    });
    db().collection("pkw_auctions").onSnapshot((snap) => {
      all = snap.docs.map((d) => Object.assign({ id: d.id }, d.data()));
      paintList();
    }, (e) => status("مقدرناش نقرا المزادات دلوقتي — جرب تحدّث الصفحة.", true));
    setInterval(tickTimers, 1000);
  }

  /* ---------------- صفحة التفاصيل ---------------- */
  let aucId = "";
  let auc = null;
  let bids = [];
  let chosen = 0;
  function paintDetail() {
    const box = el("aucBody"); if (!box || !auc) return;
    const st = state(auc);
    const me = user();
    const minNext = nextOf(auc);
    if (!chosen || chosen < minNext) chosen = minNext;
    const gallery = (Array.isArray(auc.images) && auc.images.length ? auc.images : [auc.image || ""]).filter(Boolean);
    const myBids = bids.filter((b) => me && b.uid === me.uid);
    const topMine = auc.topUid && me && auc.topUid === me.uid;
    const log = bids.slice(0, 12).map((b) => `<li><span>${mask(b.uid, b.name)}</span><span class="v">${money(b.amount)}</span><span class="muted">${new Date(Number(b.at)).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}</span></li>`).join("");
    box.innerHTML = `<div class="auc-detail">
      <div class="auc-gallery">${gallery.length ? `<img src="${esc(gallery[0])}" alt="${esc(auc.title_ar)}">` : ""}</div>
      <div class="auc-side">
        <div class="auc-meta"><span class="auc-badge ${st === "live" ? "live" : ""}" style="position:static">${st === "live" ? "<i></i>" : ""}${stateLabel(auc)}</span><span class="auc-timer" id="detailTimer" data-end="${Number(auc.endAt) || 0}" data-st="${st}">${st === "live" ? countdown(Number(auc.endAt)) : ""}</span></div>
        <h1>${esc(auc.title_ar || "مزاد")}</h1>
        ${auc.desc_ar ? `<p class="muted" style="margin:0">${esc(auc.desc_ar)}</p>` : ""}
        <div class="auc-facts">
          <div class="auc-fact"><b>أعلى مزايدة</b><span>${auc.topBid ? money(auc.topBid) : "—"}</span></div>
          <div class="auc-fact"><b>سعر البداية</b><span>${money(auc.priceStart)}</span></div>
          <div class="auc-fact"><b>أقل زيادة</b><span>${money(auc.minIncrement)}</span></div>
          <div class="auc-fact"><b>المشاركون</b><span>${Number(auc.bidders) || 0}</span></div>
          <div class="auc-fact"><b>صاحب أعلى مزايدة</b><span>${auc.topUid ? mask(auc.topUid, auc.topName) : "—"}</span></div>
          <div class="auc-fact"><b>الزيادة الجاية</b><span>${money(minNext)}</span></div>
        </div>
        ${st === "scheduled" ? `<div id="regBox" class="auc-reg-wrap"></div>` : ""}
        ${st === "live" ? `<div class="auc-bidbox">
          <div class="row">${[minNext, minNext + Number(auc.minIncrement || 0), minNext + 2 * Number(auc.minIncrement || 0)].map((v, i) => `<button type="button" class="auc-chip ${i === 0 ? "on" : ""}" data-v="${v}">${money(v)}</button>`).join("")}</div>
          <input id="bidAmount" type="number" inputmode="numeric" min="${minNext}" step="${Number(auc.minIncrement) || 1}" value="${chosen}" aria-label="قيمة المزايدة">
          <button type="button" class="btn btn-gold" id="bidBtn" style="width:100%;margin-top:10px" ${!me ? "disabled" : ""}>${!me ? "سجّل دخولك الأول" : topMine ? "إنت صاحب أعلى مزايدة" : "زايد دلوقتي"}</button>
          <p class="muted" style="font-size:12.5px;margin:8px 0 0">لو حد زايد قبلك بلحظة، هنقولك السعر الجديد وتقدر تزوّد تاني.</p>
        </div>` : `<p class="muted">${st === "ended" ? (auc.winnerUid ? "المزاد انتهى — اتعلن الفايز." : "المزاد انتهى بدون مزايدات.") : st === "scheduled" ? "المزاد لسه مابدأش." : "المزاد متوقف دلوقتي."}</p>`}
        ${myBids.length ? `<p class="muted" style="font-size:13px">مزايداتك: ${myBids.length} · أعلاها ${money(Math.max.apply(null, myBids.map((b) => Number(b.amount) || 0)))}</p>` : ""}
        <div><b style="font-size:14px">آخر المزايدات</b><ul class="auc-log" id="bidLog">${log || "<li class='muted'>مفيش مزايدات لسه — كن أول واحد.</li>"}</ul></div>
      </div>
    </div>`;
    const chips = box.querySelectorAll(".auc-chip");
    chips.forEach((c) => c.onclick = () => { chips.forEach((x) => x.classList.remove("on")); c.classList.add("on"); chosen = Number(c.getAttribute("data-v")); const inp = el("bidAmount"); if (inp) inp.value = chosen; });
    const btn = el("bidBtn");
    if (btn) btn.onclick = placeBid;
    if (st === "scheduled") watchReg(); else { if (regUnsub) { regUnsub(); regUnsub = null; } }
  }
  async function placeBid() {
    const me = user();
    if (!me) { status("سجّل دخولك الأول عشان تزايد.", true); return; }
    const inp = el("bidAmount");
    const amount = Math.round(Number(inp && inp.value) || 0);
    if (!(amount > 0)) { status("اكتب قيمة المزايدة.", true); return; }
    const btn = el("bidBtn");
    if (btn) { btn.disabled = true; btn.textContent = "بنسجل مزايدتك…"; }
    status("لحظة واحدة، بنسجّل مزايدتك…");
    try {
      const token = await me.getIdToken();
      const r = await fetch(BID_API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idToken: token, auctionId: aucId, amount }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) {
        status("تم ✅ مزايدتك اتسجلت.");
        const side = document.querySelector(".auc-side");
        if (side) { side.classList.remove("auc-flash"); void side.offsetWidth; side.classList.add("auc-flash"); }
      } else {
        status(j.reason || "مقدرناش نسجل المزايدة.", true);
        if (j.code === "conflict" || j.code === "too_low" || j.code === "same_holder") setTimeout(() => location.reload(), 1400);
      }
    } catch (e) { status("مشكلة في الاتصال — جرب تاني.", true); }
    if (btn) { btn.disabled = false; btn.textContent = "زايد دلوقتي"; }
  }
  /* ---------------- التسجيل قبل بداية المزاد ---------------- */
  let regUnsub = null;
  const regId = () => { const me = user(); return me && aucId ? aucId + "_" + me.uid : ""; };
  function paintReg(registered, failed) {
    const box = el("regBox"); if (!box) return;
    if (failed) { box.innerHTML = `<p class="muted" style="font-size:13px">مقدرناش نتأكد من تسجيلك دلوقتي — جرّب تحديث الصفحة.</p>`; return; }
    box.innerHTML = registered
      ? `<div class="auc-reg on"><div><b>إنت مسجل ✓</b><span>هنبعتلك إشعار أول ما المزاد يبدأ، وتقدر تزايد من هنا على طول.</span></div><button type="button" class="btn btn-line btn-sm" id="regCancel">إلغاء التسجيل</button></div>`
      : `<div class="auc-reg"><div><b>سجّل قبل ما يبدأ</b><span>سجّل حسابك وهنبعتلك إشعار لحظة ما المزاد يفتح.</span></div><button type="button" class="btn btn-gold" id="regBtn">سجّل قبل ما يبدأ</button></div>`;
    const b = el("regBtn"), c = el("regCancel");
    if (b) b.onclick = () => saveReg(true, b);
    if (c) c.onclick = () => saveReg(false, c);
  }
  function watchReg() {
    if (regUnsub) { regUnsub(); regUnsub = null; }
    const me = user();
    if (!me) { paintReg(false, false); return; }
    /* بنقرا تسجيلات الحساب نفسه بس (مش مستند بالـid عشان المستند اللي مش موجود بيرجع رفض) */
    regUnsub = db().collection("pkw_auction_regs").where("uid", "==", me.uid)
      .onSnapshot((snap) => {
        const hit = snap.docs.some((d) => String((d.data() || {}).auctionId || "") === aucId);
        paintReg(hit, false);
      }, () => paintReg(false, true));
  }
  async function saveReg(on, btn) {
    const me = user();
    if (!me) { status("سجّل دخولك الأول عشان تسجل في المزاد.", true); return; }
    if (btn) btn.disabled = true;
    try {
      if (on) {
        await db().collection("pkw_auction_regs").doc(regId()).set({ auctionId: aucId, uid: me.uid, name: String(me.displayName || "").slice(0, 60), at: Date.now() });
        status("تم التسجيل ✓ هنبعتلك إشعار أول ما المزاد يبدأ.");
      } else {
        await db().collection("pkw_auction_regs").doc(regId()).delete();
        status("اتلغى تسجيلك في المزاد ده.");
      }
    } catch (e) { status("مقدرناش نسجل دلوقتي — جرّب تاني.", true); }
    if (btn) btn.disabled = false;
  }

  /* ---------------- شاشة الاحتفال بالفايز ---------------- */
  function celebrate() {
    if (document.getElementById("aucWin")) return;
    const img = (Array.isArray(auc.images) && auc.images[0]) || auc.image || "";
    const price = Number(auc.finalAmount || auc.topBid) || 0;
    const d = document.createElement("div");
    d.id = "aucWin";
    const bits = Array.from({ length: 36 }).map((_, i) => `<i style="--i:${i};left:${(i * 37 + 11) % 100}%;animation-delay:${((i % 12) * 0.18).toFixed(2)}s"></i>`).join("");
    d.innerHTML = `<div class="auc-win-card" role="dialog" aria-label="مبروك كسبت المزاد">
      <div class="auc-confetti">${bits}</div>
      <span class="auc-win-crown">🏆</span>
      <h2>مبروك، كسبت المزاد</h2>
      ${img ? `<img class="auc-win-img" src="${esc(img)}" alt="${esc(auc.title_ar || "")}">` : ""}
      <b class="auc-win-name">${esc(auc.title_ar || "منتج المزاد")}</b>
      <div class="auc-win-price">${money(price)}</div>
      <p>خطوتك الجاية: كمّل الطلب بالدفع عند الاستلام، أو كلّمنا على واتساب ونظبطهولك.</p>
      <div class="auc-win-actions">
        <a class="btn btn-gold" id="aucWinPay" href="my-auctions.html">كمّل الطلب</a>
        <a class="btn btn-line" id="aucWinWa" target="_blank" rel="noopener" href="https://wa.me/">كلّمنا على واتساب</a>
      </div>
      <button type="button" class="auc-win-close" aria-label="إغلاق">×</button>
    </div>`;
    document.body.appendChild(d);
    d.querySelector(".auc-win-close").onclick = () => d.remove();
    const wa = d.querySelector("#aucWinWa");
    try { if (wa && PKW.waLink) wa.href = PKW.waLink("كسبت مزاد «" + (auc.title_ar || "") + "» بسعر " + price + " جنيه — عايز أكمّل الطلب."); } catch (e) {}
    db().collection("pkw_auction_winners").doc(aucId).get().then((sn) => {
      const w = sn.exists ? sn.data() : null;
      const pay = d.querySelector("#aucWinPay");
      if (w && w.orderId && pay) pay.href = "checkout.html?order=" + encodeURIComponent(w.orderId);
    }).catch(() => {});
  }

  function initDetail() {
    aucId = new URLSearchParams(location.search).get("id") || "";
    if (!aucId) { el("aucBody").innerHTML = `<p class="auc-panel">المزاد مش محدد. <a href="auctions.html">كل المزادات</a></p>`; return; }
    db().collection("pkw_auctions").doc(aucId).onSnapshot((d) => {
      if (!d.exists || d.data().deleted === true) { el("aucBody").innerHTML = `<p class="auc-panel">المزاد ده مش موجود. <a href="auctions.html">كل المزادات</a></p>`; return; }
      auc = Object.assign({ id: d.id }, d.data());
      const me = user();
      const win = state(auc) === "ended" && auc.winnerUid && me && auc.winnerUid === me.uid;
      paintDetail();
      if (win) { const side = document.querySelector(".auc-side"); if (side) side.classList.add("auc-won"); status("مبروك! إنت كسبت المزاد — كمّل الطلب."); celebrate(); }
    }, () => status("مقدرناش نقرا المزاد — جرب تحدّث الصفحة.", true));
    db().collection("pkw_bids").where("auctionId", "==", aucId).onSnapshot((snap) => {
      bids = snap.docs.map((d) => Object.assign({ id: d.id }, d.data())).filter((b) => b.status !== "void").sort((a, b) => Number(b.amount) - Number(a.amount));
      paintDetail();
    }, () => {});
    let lastState = auc ? state(auc) : "";
    setInterval(() => {
      const n = el("detailTimer");
      if (n && n.getAttribute("data-st") === "live") {
        const left = Number(n.getAttribute("data-end")) - Date.now();
        n.textContent = left > 0 ? countdown(Number(n.getAttribute("data-end"))) : "بيتقفل…";
      }
      /* المزاد بدأ أو قفل: نعيد رسم الصفحة على طول من غير ما نستنى أي تغيير في البيانات */
      if (auc) {
        const now = state(auc);
        if (now !== lastState) { lastState = now; paintDetail(); }
      }
    }, 1000);
  }

  /* ---------------- صفحة مزاداتي ---------------- */
  function initMine() {
    const box = el("myBody");
    const draw = async () => {
      const me = user();
      if (!me) { box.innerHTML = `<div class="auc-panel"><p>سجّل دخولك عشان تشوف مزاداتك.</p><a class="btn btn-gold" href="account.html">تسجيل الدخول</a></div>`; return; }
      box.innerHTML = `<p class="auc-panel">جاري التحميل…</p>`;
      try {
        const [bidsSnap, winSnap, aucSnap] = await Promise.all([
          db().collection("pkw_bids").where("uid", "==", me.uid).get(),
          db().collection("pkw_auction_winners").where("uid", "==", me.uid).get(),
          db().collection("pkw_auctions").get(),
        ]);
        const auctions = {};
        aucSnap.docs.forEach((d) => { auctions[d.id] = Object.assign({ id: d.id }, d.data()); });
        const myBids = bidsSnap.docs.map((d) => d.data()).filter((b) => b.status !== "void");
        const wins = {};
        winSnap.docs.forEach((d) => { const w = d.data(); wins[w.auctionId] = w; });
        const byAuction = {};
        myBids.forEach((b) => { const k = b.auctionId; (byAuction[k] = byAuction[k] || []).push(b); });
        const rows = Object.keys(byAuction).map((id) => {
          const a = auctions[id] || { id, title_ar: "مزاد محذوف" };
          const mine = byAuction[id];
          const top = Math.max.apply(null, mine.map((b) => Number(b.amount) || 0));
          const w = wins[id];
          const st = state(a);
          let pill = `<span class="auc-pill">${stateLabel(a)}</span>`;
          if (w && w.status === "pending") pill = `<span class="auc-pill pay">فزت — مستني دفع</span>`;
          else if (w && w.status === "paid") pill = `<span class="auc-pill win">فزت ودفعت ✅</span>`;
          else if (w && w.status === "forfeit") pill = `<span class="auc-pill lose">فزت ومادفعتش في المهلة</span>`;
          else if (st === "ended") pill = a.topUid && a.topUid === me.uid ? `<span class="auc-pill win">فزت</span>` : `<span class="auc-pill lose">خسرت</span>`;
          return `<div class="auc-rowline">
            <div><b>${esc(a.title_ar || "مزاد")}</b><div class="muted" style="font-size:12.5px">أعلى مزايدة ليك: ${money(top)} · ${mine.length} مزايدة</div></div>
            <div style="text-align:end;display:flex;flex-direction:column;gap:6px;align-items:flex-end">${pill}
              ${w && w.status === "pending" && w.orderId
                ? `<a class="btn btn-gold btn-sm" href="checkout.html?order=${encodeURIComponent(w.orderId)}">إتمام الدفع</a>`
                : `<a class="btn btn-line btn-sm" href="auction.html?id=${encodeURIComponent(id)}">شوف المزاد</a>`}
            </div>
          </div>`;
        });
        const wonCount = Object.keys(wins).length;
        box.innerHTML = `<div class="auc-panel">
          <div class="auc-facts" style="margin-bottom:14px">
            <div class="auc-fact"><b>مزادات شاركت فيها</b><span>${Object.keys(byAuction).length}</span></div>
            <div class="auc-fact"><b>كسبت</b><span>${wonCount}</span></div>
          </div>
          ${rows.length ? rows.join("") : `<p class="muted">مشاركتش في أي مزاد لسه. <a href="auctions.html">شوف المزادات الحالية</a></p>`}
        </div>`;
      } catch (e) { box.innerHTML = `<p class="auc-panel">مقدرناش نحمّل مزاداتك دلوقتي. جرّب تحدّث الصفحة.</p>`; }
    };
    if (PKW.auth) PKW.auth.onAuthStateChanged(() => draw());
    else draw();
  }

  ready(() => {
    if (page === "auctions") initList();
    else if (page === "auction") initDetail();
    else if (page === "myauctions") initMine();
  });
})();
