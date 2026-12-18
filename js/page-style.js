/* نسّقلي لبس طفلي — كل الاقتراحات من كتالوج المتجر الحقيقي، ومفيش أي منتج وهمي */
(function () {
  const P = window.PKW;
  const S = P.S;
  const root = () => document.getElementById("styRoot");

  const SLOTS = [
    { id: "top", ar: "قطعة علوية", keys: ["تيشيرت", "قميص", "بلوزة", "توب", "بودي", "tee", "shirt", "blouse", "top"] },
    { id: "bottom", ar: "قطعة سفلية", keys: ["بنطلون", "جيب", "شورت", "ترنج", "جونلة", "pants", "jeans", "skirt", "shorts", "trouser"] },
    { id: "dress", ar: "فستان / طقم", keys: ["فستان", "طقم", "بيجامة", "دريس", "dress", "set", "pajama"] },
    { id: "outer", ar: "جاكيت", keys: ["جاكيت", "هودي", "سويت", "معطف", "jacket", "hoodie", "sweat", "coat"] },
    { id: "shoes", ar: "حذاء", keys: ["حذاء", "شوز", "صندل", "shoes", "sneaker", "sandal"] },
    { id: "acc", ar: "إكسسوار", keys: ["كاب", "طاقية", "جوارب", "شراب", "إكسسوار", "cap", "sock", "accessor"] },
  ];

  const state = { base: null, picks: {}, gender: "", age: "", size: "" };

  const ar = () => (S.lang || "ar") === "ar";
  const L = (a, b) => (ar() ? a : b);

  function slotOf(p) {
    const hay = ((P.nm(p, "name") || "") + " " + (p.name_en || "") + " " + (P.catName(p.cat) || "")).toLowerCase();
    for (const s of SLOTS) if (s.keys.some((k) => hay.includes(k.toLowerCase()))) return s.id;
    return "other";
  }

  function available(p) {
    return p && Number(p.stock || 0) > 0;
  }

  function sizeOk(p) {
    if (!state.size) return true;
    return (p.sizes || []).map(String).includes(String(state.size));
  }

  function colourNames(p) {
    return (p.colors || []).map((c) => (c.name_ar || c.name || "")).filter(Boolean);
  }

  function colourScore(a, b) {
    const A = colourNames(a), B = colourNames(b);
    if (!A.length || !B.length) return 0;
    const neutral = ["أسود", "ابيض", "أبيض", "كريمي", "بيج", "رمادي", "black", "white", "cream", "beige", "grey", "gray"];
    const isNeutral = (n) => neutral.some((x) => n.toLowerCase().includes(x.toLowerCase()));
    if (A.some((x) => B.includes(x))) return 3;             // نفس اللون
    if (A.some(isNeutral) || B.some(isNeutral)) return 2;   // لون محايد بيمشي مع أي حاجة
    return 0;
  }

  function priceScore(a, b) {
    const pa = Number(a.price || 0), pb = Number(b.price || 0);
    if (!pa || !pb) return 0;
    const r = Math.max(pa, pb) / Math.min(pa, pb);
    return r <= 1.6 ? 2 : r <= 2.4 ? 1 : 0;
  }

  function genderOk(p) {
    if (!state.gender) return true;
    const hay = ((P.nm(p, "name") || "") + " " + (p.name_en || "")).toLowerCase();
    const boys = /أولاد|ولد|boys|boy/.test(hay);
    const girls = /بنات|بنت|girls|girl/.test(hay);
    if (state.gender === "boy" && girls && !boys) return false;
    if (state.gender === "girl" && boys && !girls) return false;
    return true;
  }

  function ageOk(p) {
    if (!state.age) return true;
    const age = Number(state.age);
    const sizes = (p.sizes || []).map(String);
    if (!sizes.length) return true;
    // مقاسات الأطفال زي 1-2 أو 2-3 أو 3-4 أو 6-9 (شهور)
    const fits = sizes.some((s) => {
      const m = s.match(/(\d+)\s*-\s*(\d+)/);
      if (!m) return true;
      const lo = Number(m[1]), hi = Number(m[2]);
      return age >= lo && age <= hi + 1;
    });
    return fits;
  }

  function allowedPairs(baseId) {
    const map = (S.settings && S.settings.outfitPairs) || {};
    const list = map[baseId];
    return Array.isArray(list) && list.length ? list : null;
  }

  function candidates(slot, exclude) {
    const base = state.picks.base;
    const allowed = base ? allowedPairs(base) : null;
    return S.products.filter((p) => available(p) && slotOf(p) === slot && !exclude.includes(p.id) && genderOk(p) && sizeOk(p)
      && (!allowed || allowed.includes(p.id) || p.id === base));
  }

  function score(a, b) {
    return colourScore(a, b) + priceScore(a, b) + (ageOk(b) ? 1 : 0);
  }

  function pickBest(slot, chosen) {
    const exclude = chosen.map((p) => p.id);
    const list = candidates(slot, exclude);
    if (!list.length) return null;
    const ref = chosen[0];
    return list.slice().sort((x, y) => score(ref, y) - score(ref, x))[0];
  }

  function outfit() {
    return Object.keys(state.picks).map((k) => S.products.find((p) => p.id === state.picks[k])).filter(Boolean);
  }

  function buildFrom(baseId) {
    const base = S.products.find((p) => p.id === baseId);
    if (!base) return;
    state.base = baseId;
    state.picks = { base: baseId };
    const slot = slotOf(base);
    const chosen = [base];
    // فستان أو طقم = مش محتاج قطعة سفلية
    const wanted = slot === "dress" ? ["shoes", "acc"] : slot === "shoes" ? ["top", "bottom"] : ["bottom", "shoes"];
    wanted.forEach((w) => {
      const best = pickBest(w, chosen);
      if (best) { state.picks[w] = best.id; chosen.push(best); }
    });
    render();
  }

  function total() {
    return outfit().reduce((n, p) => n + Number(p.price || 0), 0);
  }

  function money(n) { return P.money(n); }

  function cardHTML(p, slotId, extra) {
    const stock = Number(p.stock || 0);
    return `<article class="sty-card ${extra || ""}">
      <a class="sty-thumb" href="${P.productUrl(p)}"><img src="${P.esc((p.images || [])[0] || "")}" alt="${P.esc(P.altText(p))}" loading="lazy"></a>
      <div class="sty-info">
        <span class="cat-lbl">${P.esc(slotLabel(slotId))}</span>
        <h4><a href="${P.productUrl(p)}">${P.esc(P.nm(p, "name"))}</a></h4>
        <div class="sty-meta"><b>${money(p.price)}</b><span>${stock > 0 ? L("متاح " + stock + " قطعة", stock + " in stock") : L("خلص", "Sold out")}</span></div>
        <div class="sty-sizes">${(p.sizes || []).map((s) => `<i class="${state.size && String(s) === String(state.size) ? "on" : ""}">${P.esc(String(s))}</i>`).join("")}</div>
      </div>
      <div class="sty-actions">
        ${extra === "base" ? "" : `<button class="btn btn-line btn-sm" data-swap="${slotId}">${L("بدّل", "Swap")}</button>`}
        ${extra === "base" ? "" : `<button class="btn btn-line btn-sm" data-remove="${slotId}">${L("شيل", "Remove")}</button>`}
      </div>
    </article>`;
  }

  function slotLabel(id) {
    const s = SLOTS.find((x) => x.id === id);
    return s ? s.ar : L("قطعة", "Piece");
  }

  function render() {
    const avail = S.products.filter(available);
    if (!avail.length) {
      root().innerHTML = `<div class="panel"><p>${L("مفيش منتجات متاحة في المتجر دلوقتي.", "No products are available right now.")}</p></div>`;
      return;
    }
    const chosen = outfit();
    const ready = (window.__readyOutfits || []).filter((o) => o.active !== false && (o.items || []).length >= 2);
    const sum = total();

    const pieces = chosen.map((p) => cardHTML(p, slotOf(p), state.picks.base === p.id ? "base" : "")).join("");

    // اقتراحات إضافية للقطع اللي مش موجودة
    const missing = [];
    const have = chosen.map((p) => slotOf(p));
    ["top", "bottom", "shoes"].forEach((s) => { if (!have.includes(s) && !have.includes("dress")) missing.push(s); });

    root().innerHTML = `
      <div class="sty-top panel">
        <div class="sty-controls">
          <div class="seg" role="group" aria-label="${L("للبنت ولا للولد", "Boy or girl")}">
            <button data-gender="boy" class="${state.gender === "boy" ? "on" : ""}">${L("ولد", "Boy")}</button>
            <button data-gender="girl" class="${state.gender === "girl" ? "on" : ""}">${L("بنت", "Girl")}</button>
            <button data-gender="" class="${!state.gender ? "on" : ""}">${L("الكل", "Any")}</button>
          </div>
          <label class="sty-field"><span>${L("السن", "Age")}</span>
            <select id="styAge">
              <option value="">${L("أي سن", "Any age")}</option>
              ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((a) => `<option value="${a}" ${String(state.age) === String(a) ? "selected" : ""}>${a} ${L("سنة", "y")}</option>`).join("")}
            </select></label>
          <label class="sty-field"><span>${L("المقاس", "Size")}</span>
            <select id="stySize">
              <option value="">${L("أي مقاس", "Any size")}</option>
              ${[...new Set(avail.flatMap((p) => p.sizes || []))].sort().map((s) => `<option value="${P.esc(String(s))}" ${String(state.size) === String(s) ? "selected" : ""}>${P.esc(String(s))}</option>`).join("")}
            </select></label>
        </div>
        ${state.base ? "" : `<p class="sty-hint">${L("اختار قطعة البداية من تحت، وإحنا نكمّل الطقم من الكتالوج.", "Pick a starting piece below and we'll build the outfit from the catalogue.")}</p>`}
      </div>

      ${(!state.base && ready.length) ? `<div class="sty-pick"><h3 class="sty-h">${L("أطقم جاهزة من المتجر", "Ready-made outfits")}</h3>
        <div class="sty-ready">${ready.map((o) => {
          const ps = (o.items || []).map((id) => S.products.find((x) => x.id === id)).filter(Boolean);
          const total = ps.reduce((n, x) => n + Number(x.price || 0), 0);
          return `<button class="sty-readycard" data-ready="${P.esc(o.id)}">
            <span class="sr-imgs">${ps.slice(0, 3).map((x) => `<img src="${P.esc((x.images || [])[0] || "")}" alt="" loading="lazy">`).join("")}</span>
            <b>${P.esc(o.name_ar || "")}</b><i>${ps.length} ${L("قطع", "pieces")} · ${money(total)}</i>
          </button>`;
        }).join("")}</div></div>` : ""}
      ${state.base ? `
      <div class="sty-outfit">
        <div class="sty-grid">${pieces}</div>
        ${missing.length ? `<p class="sty-note">${L("مفيش قطع متاحة تكمل الجزء ده دلوقتي: " + missing.map(slotLabel).join("، "), "Nothing available to complete: " + missing.map(slotLabel).join(", "))}</p>` : ""}
        <div class="sty-total panel">
          <div><span>${L("إجمالي الطقم", "Outfit total")}</span><b>${money(sum)}</b>
          ${(P.S.settings && Number(P.S.settings.outfitDiscount) > 0 && P.S.settings.outfitCoupon)
            ? `<span class="sty-disc">خصم ${Number(P.S.settings.outfitDiscount)}% على الطقم بكود ${P.esc(String(P.S.settings.outfitCoupon))} — بيتطبق في السلة</span>`
            : ""}</div>
          <div class="sty-total-actions">
            <button class="btn btn-gold" id="styAdd">${L("ضيف الطقم كله للسلة", "Add the whole outfit")}</button>
            <button class="btn btn-line" id="styShare">${L("شارك الطقم", "Share")}</button>
            <button class="btn btn-line" id="styReset">${L("ابدأ من جديد", "Start over")}</button>
          </div>
        </div>
      </div>` : `
      <div class="sty-pick">
        <h3 class="sty-h">${L("اختار قطعة البداية", "Pick the starting piece")}</h3>
        <div class="sty-start">${avail.filter(genderOk).slice(0, 24).map((p) => `
          <button class="sty-startcard" data-base="${P.esc(p.id)}">
            <img src="${P.esc((p.images || [])[0] || "")}" alt="${P.esc(P.altText(p))}" loading="lazy">
            <span>${P.esc(P.nm(p, "name"))}</span><b>${money(p.price)}</b>
          </button>`).join("")}</div>
      </div>`}
    `;
    wire();
  }

  function wire() {
    const el = root();
    el.querySelectorAll("[data-gender]").forEach((b) => b.onclick = () => { state.gender = b.dataset.gender; render(); });
    const age = el.querySelector("#styAge"); if (age) age.onchange = () => { state.age = age.value; render(); };
    const size = el.querySelector("#stySize"); if (size) size.onchange = () => { state.size = size.value; render(); };
    el.querySelectorAll("[data-base]").forEach((b) => b.onclick = () => buildFrom(b.dataset.base));
    el.querySelectorAll("[data-ready]").forEach((b) => b.onclick = () => loadReady(b.dataset.ready));
    el.querySelectorAll("[data-remove]").forEach((b) => b.onclick = () => { delete state.picks[b.dataset.remove]; render(); });
    el.querySelectorAll("[data-swap]").forEach((b) => b.onclick = () => swap(b.dataset.swap));
    const add = el.querySelector("#styAdd"); if (add) add.onclick = addAll;
    const share = el.querySelector("#styShare"); if (share) share.onclick = shareOutfit;
    const reset = el.querySelector("#styReset"); if (reset) reset.onclick = () => { state.base = null; state.picks = {}; render(); };
  }

  function loadReady(id) {
    const o = (window.__readyOutfits || []).find((x) => x.id === id);
    if (!o) return;
    state.picks = {};
    (o.items || []).forEach((pid) => {
      const p = S.products.find((x) => x.id === pid);
      if (!p || !available(p)) return;
      const slot = slotOf(p);
      if (!state.picks[slot]) state.picks[slot] = pid;
    });
    const first = Object.values(state.picks)[0];
    if (!first) { P.toast(L("قطع الطقم مش متاحة دلوقتي", "This outfit's pieces are unavailable")); return; }
    state.base = first;
    render();
  }

  function swap(slot) {
    const current = S.products.find((p) => p.id === state.picks[slot]);
    const exclude = outfit().map((p) => p.id);
    const list = candidates(slot, exclude);
    if (!list.length) { P.toast(L("مفيش بديل متاح للقطعة دي دلوقتي", "No other option available right now")); return; }
    const ref = S.products.find((p) => p.id === state.picks.base) || current;
    list.sort((x, y) => score(ref, y) - score(ref, x));
    state.picks[slot] = list[0].id;
    render();
  }

  async function addAll() {
    const items = outfit();
    if (!items.length) return;
    const flags = [];
    let added = 0;
    items.forEach((p) => {
      const size = state.size && (p.sizes || []).map(String).includes(String(state.size)) ? state.size : (p.sizes || [])[0] || "";
      if (Number(p.stock || 0) <= 0) { flags.push(P.nm(p, "name") + " — " + L("خلص من المخزون", "out of stock")); return; }
      if (!size) { flags.push(P.nm(p, "name") + " — " + L("مفيش مقاس متاح", "no size available")); return; }
      P.addToCart(p.id, String(size), (colourNames(p)[0] || ""), 1);
      added++;
    });
    // تسجيل حقيقي للاستخدام (حدث فعلي، مش عدّاد عند التحميل)
    try {
      await P.db.collection("pkw_outfit_events").add({
        type: "add_all", at: new Date().toISOString(), at_ms: Date.now(), items: items.map((p) => p.id),
        total: total(), uid: (P.S.user && P.S.user.uid) || null, added: added,
      });
    } catch (e) { /* القواعد ممكن تمنع، مش بنكسر التجربة */ }
    await applyOutfitCoupon();
    if (flags.length) P.toast(L("اتضاف " + added + "، ومحتاج تراجع: " + flags.join(" · "), "Added " + added + "; check: " + flags.join(" · ")));
    else P.toast(L("الطقم اتضاف للسلة", "Outfit added to cart"));
    setTimeout(() => { location.href = "cart.html"; }, 700);
  }

  function shareUrl() {
    const ids = outfit().map((p) => p.id).join(",");
    const q = new URLSearchParams();
    q.set("o", ids);
    if (state.gender) q.set("for", state.gender);
    if (state.age) q.set("age", state.age);
    if (state.size) q.set("size", state.size);
    return location.origin + location.pathname + "?" + q.toString();
  }

  async function shareOutfit() {
    const url = shareUrl();
    try {
      if (navigator.share) { await navigator.share({ title: L("طقم من باندا كيدز وير", "An outfit from Panda Kids Wear"), url }); return; }
      await navigator.clipboard.writeText(url);
      P.toast(L("لينك الطقم اتنسخ", "Outfit link copied"));
    } catch (e) { P.toast(L("مش قادر أشارك دلوقتي", "Couldn't share right now")); }
  }

  function fromUrl() {
    const q = new URLSearchParams(location.search);
    if (q.get("for")) state.gender = q.get("for");
    if (q.get("age")) state.age = q.get("age");
    if (q.get("size")) state.size = q.get("size");
    const ids = (q.get("o") || "").split(",")
      .map((x) => x.trim())
      .filter((x) => /^[A-Za-z0-9_-]{1,40}$/.test(x))
      .slice(0, 8);
    if (ids.length) {
      state.picks = {};
      ids.forEach((id) => {
        const p = S.products.find((x) => x.id === id);
        if (!p) return;
        const slot = slotOf(p);
        if (!state.picks[slot]) state.picks[slot] = id;
      });
      const first = Object.values(state.picks)[0];
      if (first) state.base = first;
    }
  }

  async function boot() {
    await P.boot();
    const st = P.S.settings || {};
    if (st.outfitOn === false) {
      root().innerHTML = `<div class="panel"><h3 style="margin-top:0">نسّقلي لبس طفلي</h3>
        <p class="muted">الفيتشر متوقف حاليًا في المتجر. تقدر تكمل تسوق عادي من <a href="shop.html">المتجر</a>.</p></div>`;
      return;
    }
    fromUrl();
    try {
      const q = await P.db.collection("pkw_outfits").get();
      window.__readyOutfits = q.docs.map((d) => Object.assign({ id: d.id }, d.data()));
    } catch (e) { window.__readyOutfits = []; }
    render();
  }

  /* خصم الطقم بيتطبق في السلة بكوبون حقيقي، مش بحساب في المتصفح */
  async function applyOutfitCoupon() {
    const st = P.S.settings || {};
    const code = String(st.outfitCoupon || "").trim().toUpperCase();
    if (!code) return;
    try {
      const c = await P.getCoupon(code);
      if (c) sessionStorage.setItem("pkw_coupon", JSON.stringify(c));
    } catch (e) { /* الكوبون مش موجود: السلة هتكمل من غير خصم */ }
  }

  document.addEventListener("DOMContentLoaded", boot);
})();
