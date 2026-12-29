

/* دليل المقاسات: مقاسات القسم لو متحددة، وإلا القالب العام، وإلا دليل عام معقول */
function sizeGuideHTML(p) {
  const ar = PKW.S.lang === "ar";
  const g = (PKW.S.settings || {}).sizeGuide || {};
  const rows = (g.byCat && g.byCat[p.cat]) || g.default || [];
  const fallback = ar
    ? "المقاسات مكتوبة بالسن التقريبي للطفل (مثال: 3-6 يعني من 3 لـ6 شهور). لو الطفل بين مقاسين، اختار المقاس الأكبر عشان يكفيه مدة أطول، وأي قياسات تفصيلية اطلبها مننا على واتساب."
    : "Sizes are given as the child's approximate age (e.g. 3-6 means 3 to 6 months). If the child is between two sizes, take the larger one, and ask us on WhatsApp for detailed measurements.";
  if (!rows.length) return `<div class="muted" style="font-size:13px;line-height:1.9;margin-top:8px">${fallback}</div>`;
  const head = ar ? ["المقاس", "الطول سم", "الصدر سم", "الوسط سم", "الوزن كجم"] : ["Size", "Length cm", "Chest cm", "Waist cm", "Weight kg"];
  return `<div style="overflow-x:auto;margin-top:8px"><table class="size-table">
    <thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((r) => `<tr><td>${PKW.esc(r.size || "")}</td><td>${PKW.esc(r.len || "")}</td><td>${PKW.esc(r.chest || "")}</td><td>${PKW.esc(r.waist || "")}</td><td>${PKW.esc(r.weight || "")}</td></tr>`).join("")}</tbody>
  </table></div>
  <div class="muted" style="font-size:12px;margin-top:6px">${ar ? "القياسات تقريبية ±2 سم." : "Measurements are approximate ±2 cm."}</div>`;
}

const id = document.body.dataset.pid || new URLSearchParams(location.search).get("id");
let sel = { img: 0, size: "", color: "", qty: 1 };
function render() {
  const p = PKW.product(id);
  if (!p) { document.getElementById("main").innerHTML = `<div class="empty">المنتج غير موجود <br><a class="btn btn-gold" style="margin-top:14px" href="shop.html">${PKW.t("shop")}</a></div>`; return; }
  document.title = PKW.nm(p, "name") + " | " + (p.name_en || "") + " — Panda Kids Wear";
  // "الأكثر مبيعًا" بتتكتب من أرقام مبيعات حقيقية بس — مفيش طلبات يعني مفيش اللافتة دي
  const OLD = Number(p.oldPrice || 0) > Number(p.price || 0) ? Number(p.oldPrice) : 0;
  const BADGE = p.featured ? (PKW.S.lang === "ar" ? "⭐ مميز" : "⭐ FEATURED") : ({ new: "جديد", offer: "عرض" }[p.badge] || "");
  (function () {
    const base = "https://pandakidswear.pages.dev" + (location.pathname.indexOf("/en/") === 0 ? "/en/product" : "/product");
    const url = base + "?id=" + encodeURIComponent(p.id);
    const setA = (sel, attr, val) => { const el = document.querySelector(sel); if (el) el.setAttribute(attr, val); };
    const setM = (prop, val) => { let el = document.querySelector('meta[property="' + prop + '"]'); if (!el) { el = document.createElement("meta"); el.setAttribute("property", prop); document.head.appendChild(el); } el.setAttribute("content", val); };
    setA('link[rel="canonical"]', "href", url);
    setM("og:url", url);
    setM("og:title", PKW.nm(p, "name"));
    setM("og:image", location.origin + "/" + (p.images || [])[0]);
    const isEn = location.pathname.indexOf("/en/") === 0;
    const d = isEn
      ? (p.name_en || p.name_ar || "") + " — EGP " + p.price + ", cash on delivery, from Panda Kids Wear."
      : (p.name_ar || "") + " من باندا كيدز وير — " + (p.name_en || "") + ". " + p.price + " ج.م، والدفع عند الاستلام، والشحن بيتأكد معاك قبل التسليم.";
    setA('meta[name="description"]', "content", d);
    setM("og:description", d);
  })();
  if (!sel.size) sel.size = (p.sizes || [])[0] || "";
  if (!sel.color) sel.color = (p.colors || [])[0] ? p.colors[0].name_ar : "";
  document.getElementById("crumbs").innerHTML = `<a href="index.html">${PKW.t("home")}</a> / <a href="cat-${p.cat}.html">${PKW.esc(PKW.catName(p.cat))}</a> / <span>${PKW.esc(PKW.nm(p, "name"))}</span>`;
  const imgs = p.images || [];
  document.getElementById("main").innerHTML = `
  <div>
    <div style="background:#fff;border:1px solid var(--line);border-radius:20px;overflow:hidden">
      <img id="big" src="${PKW.esc(imgs[sel.img] || imgs[0] || "")}" alt="${PKW.esc((p.name_ar||"")+" — "+(p.name_en||""))}" style="width:100%;aspect-ratio:1/1;object-fit:cover">
    </div>
    <div style="display:flex;gap:10px;margin-top:12px">
      ${imgs.map((s, i) => `<button data-img="${i}" style="border:2px solid ${i === sel.img ? "var(--gold)" : "var(--line)"};border-radius:12px;overflow:hidden;width:82px;height:82px;padding:0;background:#fff"><img src="${PKW.esc(s)}" alt="${PKW.esc(PKW.altText(p))} — صورة ${i + 1}" style="width:100%;height:100%;object-fit:cover"></button>`).join("")}
    </div>
  </div>
  <div>
    <span class="cat-lbl muted" style="font-size:12px">${PKW.esc(PKW.catName(p.cat))}</span>
    <h1 style="font-size:clamp(22px,3vw,32px);margin:6px 0">${PKW.esc(PKW.nm(p, "name"))}</h1>
    ${BADGE ? `<div style="margin:0 0 8px"><span class="tag new" style="position:static;display:inline-block">${BADGE}</span></div>` : ""}
    <div style="display:flex;align-items:baseline;gap:12px;margin:16px 0">
      <b style="font-size:28px">${PKW.money(p.price)}</b>${OLD ? `<s class="muted" style="font-size:17px;font-weight:600">${PKW.money(OLD)}</s>` : ""}
    </div>
    <p class="muted" style="font-size:14.5px">${PKW.esc(PKW.nm(p, "desc") || (PKW.S.lang === "ar" ? "خامة قطنية مريحة، مقاسات دقيقة، وتشطيب ناعم على جلد الطفل." : "Soft cotton fabric, true-to-size fit and a gentle finish on kids' skin."))}</p>
    <div class="field" style="margin-top:18px"><label>${PKW.t("size")}</label>
      <div class="sizes">${(p.sizes || []).map((s) => `<button class="size-opt ${s === sel.size ? "on" : ""}" data-size="${PKW.esc(s)}">${PKW.esc(s)}</button>`).join("")}</div>
      <details style="margin-top:10px">
        <summary style="cursor:pointer;font-size:13px;font-weight:800;color:var(--gold3)">${PKW.S.lang === "ar" ? "دليل المقاسات" : "Size guide"}</summary>
        ${sizeGuideHTML(p)}
      </details></div>
    <div class="field"><label>${PKW.t("color")}</label>
      <div class="colors">${(p.colors || []).map((c) => `<button class="color-opt ${c.name_ar === sel.color ? "on" : ""}" data-color="${PKW.esc(c.name_ar)}"><i style="background:${PKW.esc(c.hex)}"></i>${PKW.esc(c.name_ar)}</button>`).join("")}</div></div>
    ${PKW.soldOut(p)
      ? `<div class="soldout-box"><b>${PKW.S.lang === "ar" ? "خلص من المخزون" : "Sold out"}</b><span>${PKW.S.lang === "ar" ? "المنتج ده خلص دلوقتي. كلّمنا على واتساب ونقولك أول ما يرجع." : "This item is sold out. Message us and we will tell you when it is back."}</span></div>`
      : `<div style="display:flex;align-items:center;gap:14px;margin:18px 0">
      <div class="qty"><button id="dec">−</button><span id="q">${sel.qty}</span><button id="inc">+</button></div>
      <span class="status done">${PKW.stockLabel(p)}</span>
    </div>`}
    <div class="act">
      ${PKW.soldOut(p)
        ? `<button class="btn btn-gold act-primary" id="soldBtn" disabled>${PKW.S.lang === "ar" ? "خلص من المخزون" : "Sold out"}</button>`
        : `<button class="btn btn-gold act-primary" id="add">${PKW.t("add")}</button>`}
      <div class="act-row">
        <button class="btn btn-dark act-sec" id="buyNow" ${PKW.soldOut(p) ? "disabled" : ""}>${PKW.S.lang === "ar" ? "اشتري دلوقتي" : "Buy now"}</button>
        <a class="btn btn-line act-sec" href="style.html?o=${encodeURIComponent(p.id)}">${PKW.S.lang === "ar" ? "نسّق معاها" : "Style it"}</a>
      </div>
      <div class="act-row act-quiet">
        <button class="btn btn-ghost act-sec" id="fav"><span class="fav-ic ${PKW.favs().includes(p.id) ? "on" : ""}" style="width:18px;height:18px;display:inline-block"><svg viewBox="0 0 24 24" fill="currentColor" class="h-on" aria-hidden="true"><path d="M12 20.9S3.4 15.9 3.4 9.9A4.9 4.9 0 0 1 12 6.6a4.9 4.9 0 0 1 8.6 3.3c0 6-8.6 11-8.6 11z"/></svg><svg class="h-off" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M12 20.4S3.9 15.6 3.9 9.9A4.6 4.6 0 0 1 12 6.9a4.6 4.6 0 0 1 8.1 3c0 5.7-8.1 10.5-8.1 10.5z"/></svg></span>${PKW.t("favorites")}</button>
        <button class="btn btn-ghost act-sec" id="waAsk">${PKW.S.lang === "ar" ? "اسأل على واتساب" : "Ask on WhatsApp"}</button>
      </div>
    </div>
    <div class="panel" style="margin-top:18px;background:var(--cream)">
      <div style="display:flex;gap:10px;font-size:13px"><span><svg style="width:20px;height:20px;color:var(--gold3)" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 7h11v9H3z"/><path d="M14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="1.6"/><circle cx="17" cy="18" r="1.6"/></svg></span><span>${PKW.S.lang === "ar" ? "الدفع عند الاستلام متاح — والشحن بيتأكد معاك قبل التسليم." : "Cash on delivery available - shipping is confirmed with you before delivery."}</span></div>
      <div style="display:flex;gap:10px;font-size:13px;margin-top:8px"><span><svg style="width:20px;height:20px;color:var(--gold3)" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 9h10a4 4 0 0 1 0 8H9"/><path d="M7 6L4 9l3 3"/></svg></span><span>${PKW.S.lang === "ar" ? "استبدال أو استرجاع خلال 14 يوم بشرط عدم الاستخدام." : "Exchange or return within 14 days if unused."}</span></div>
    </div>
  </div>`;
  document.querySelectorAll("[data-img]").forEach((b) => b.onclick = () => { sel.img = Number(b.dataset.img); render(); });
  document.querySelectorAll("[data-size]").forEach((b) => b.onclick = () => { sel.size = b.dataset.size; render(); });
  document.querySelectorAll("[data-color]").forEach((b) => b.onclick = () => { sel.color = b.dataset.color; render(); });
  const incEl = document.getElementById("inc"), decEl = document.getElementById("dec");
  if (incEl) incEl.onclick = () => { const stock = Number(p.stock || 0); if (stock > 0 && sel.qty >= stock) { PKW.toast(PKW.S.lang === "ar" ? "المتاح " + PKW.arNum(stock) + " بس" : "Only " + stock + " available"); return; } sel.qty++; render(); };
  if (decEl) decEl.onclick = () => { sel.qty = Math.max(1, sel.qty - 1); render(); };
  const addEl = document.getElementById("add");
  if (addEl) addEl.onclick = () => { if (PKW.addToCart(p.id, sel.size, sel.color, sel.qty)) PKW.toast(PKW.t("added") + " ✓"); };
  const bn = document.getElementById("buyNow");
  if (bn && !PKW.soldOut(p)) bn.onclick = () => { if (PKW.addToCart(p.id, sel.size, sel.color, sel.qty)) location.href = "checkout.html"; };
  document.getElementById("waAsk").onclick = () => window.open(PKW.waProduct(p), "_blank");
  document.getElementById("fav").onclick = () => { PKW.toggleFav(p.id); render(); };
  const rel = PKW.S.products.filter((x) => x.cat === p.cat && x.id !== p.id).slice(0, 4);
  const relList = rel.length ? rel : PKW.S.products.filter((x) => x.id !== p.id).slice(0, 4);
  document.getElementById("related").innerHTML = relList.map(PKW.card).join("");
  PKW.bindCards(document);
  setupStickyAdd(p);
  rememberViewed(p.id);
  paintRecentlyViewed(p.id);
  loadReviews(p.id);
}
async function loadReviews(pid) {
  const revs = await PKW.getReviews(pid);
  const ar = PKW.S.lang === "ar";
  const chip = (r) => r.verified === true
    ? `<span class="vchip ok">${ar ? "شراء موثق" : "Verified purchase"}</span>`
    : `<span class="vchip">${ar ? "زائر" : "Visitor"}</span>`;
  if (revs.length) {
    const total = revs.length;
    const avg = revs.reduce((a, r) => a + Number(r.rating || 0), 0) / total;
    const rows = [5, 4, 3, 2, 1].map((s) => {
      const n = revs.filter((r) => Number(r.rating) === s).length;
      const w = total ? Math.round((n / total) * 100) : 0;
      return `<div class="hrow"><span>${PKW.arNum(s)}</span><i><b style="width:${w}%"></b></i><em>${PKW.arNum(n)}</em></div>`;
    }).join("");
    const stats = `<div class="panel revstats"><div class="rbig"><b>${PKW.arNum(avg.toFixed(1))}</b><span class="stars">${PKW.stars(avg)}</span><em>${PKW.arNum(total)} ${ar ? "تقييم" : "reviews"}</em></div><div class="hbars">${rows}</div></div>`;
    const holder = document.getElementById("revList");
    const box = document.getElementById("revStats") || (() => { const d = document.createElement("div"); d.id = "revStats"; holder.parentNode.insertBefore(d, holder); return d; })();
    box.innerHTML = stats;
  } else {
    const box = document.getElementById("revStats"); if (box) box.innerHTML = "";
  }
  document.getElementById("revList").innerHTML = revs.length ? revs.map((r) => `
    <div class="panel" style="margin-bottom:12px">
      <div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><b style="font-size:13.5px">${PKW.esc(r.name || "عميل")}</b><span style="display:flex;gap:8px;align-items:center">${chip(r)}<span class="stars">${PKW.stars(r.rating)}</span></span></div>
      <p style="margin:8px 0 0;font-size:13.5px" class="muted">${PKW.esc(r.text)}</p></div>`).join("")
    : `<div class="panel muted">${PKW.S.lang === "ar" ? "لسه مفيش تقييمات على المنتج ده — كن أول واحد يقيّمه." : "No reviews yet — be the first to review it."}</div>`;
  let canReview = false;
  if (PKW.S.user) {
    try {
      const mine = await PKW.myOrders();
      canReview = mine.some((o) => (o.items || []).some((i) => i.id === pid));
    } catch (e) { canReview = false; }
  }
  if (!canReview) {
    document.getElementById("revForm").innerHTML = `<h3 style="margin-top:0;font-size:16px">${PKW.t("writeReview")}</h3>
      <p class="muted" style="font-size:13px">${PKW.S.user
        ? "التقييم متاح للعملاء اللي اشتروا المنتج ده بالفعل. لو اشتريته من حساب تاني، سجّل دخول بيه."
        : "التقييم متاح للعملاء اللي اشتروا المنتج ده بالفعل. سجّل دخولك الأول."}</p>
      ${PKW.S.user ? "" : `<a class="btn btn-line btn-sm" href="account.html">تسجيل الدخول</a>`}`;
    return;
  }
  document.getElementById("revForm").innerHTML = `
    <h3 style="margin-top:0;font-size:16px">${PKW.t("writeReview")}</h3>
    <div class="field"><label>${PKW.S.lang === "ar" ? "اسمك" : "Your name"}</label><input id="rn"></div>
    <div class="field"><label>${PKW.S.lang === "ar" ? "التقييم" : "Rating"}</label>
      <select id="rr"><option value="5">★★★★★</option><option value="4">★★★★</option><option value="3">★★★</option><option value="2">★★</option><option value="1">★</option></select></div>
    <div class="field"><label>${PKW.S.lang === "ar" ? "رأيك" : "Your review"}</label><textarea id="rt" rows="3"></textarea></div>
    <button class="btn btn-dark" id="rs" style="width:100%">${PKW.t("send")}</button>`;
  document.getElementById("rs").onclick = async () => {
    const name = document.getElementById("rn").value.trim(), rating = document.getElementById("rr").value, text = document.getElementById("rt").value.trim();
    if (!name || !text) return PKW.toast(PKW.S.lang === "ar" ? "اكتب اسمك ورأيك" : "Add your name and review");
    if (!PKW.S.user) return PKW.toast(PKW.S.lang === "ar" ? "سجّل الدخول الأول عشان تكتب تقييم" : "Sign in to write a review");
    if (PKW.bans) { const b = await PKW.bans.blocked(); if (b.banned) return PKW.toast(b.message); }
    try { await PKW.addReview(pid, name, rating, text); PKW.toast(PKW.S.lang === "ar" ? "شكراً على تقييمك ✓" : "Thanks for your review ✓"); loadReviews(pid); }
    catch (e) { PKW.toast(PKW.S.lang === "ar" ? "حصلت مشكلة، جرب تاني" : "Something went wrong"); }
  };
}
window.pagePaint = function () { if (!PKW.S.products.length) return; render(); };
PKW.boot("shop.html");

/* شريط «أضف للسلة» الثابت على الموبايل — بيظهر بعد ما زرار الإضافة الأصلي يغيب عن الشاشة */
function setupStickyAdd(p) {
  const bar = document.getElementById("stickyAdd");
  if (!bar) return;
  const mainAdd = document.getElementById("add");
  if (!mainAdd || PKW.soldOut(p)) { bar.classList.remove("on"); return; }
  bar.innerHTML = '<div class="sa-price"><b>' + PKW.money(p.price) + '</b><span>' + PKW.esc(PKW.nm(p, "name")) + '</span></div>' +
    '<button type="button" class="btn btn-gold" id="saBtn">' + PKW.t("add") + '</button>';
  document.getElementById("saBtn").onclick = () => mainAdd.click();
  if (!("IntersectionObserver" in window)) { setOn(true); return; }
  const setOn = (on) => {
    bar.classList.toggle("on", on);
    // الشريط الثابت بيفتح مكان لسؤال الإشعارات فوقه بدل ما يتراكبوا
    document.body.classList.toggle("sticky-on", on);
  };
  const io = new IntersectionObserver((rows) => {
    rows.forEach((r) => setOn(!r.isIntersecting));
  }, { threshold: 0.2 });
  io.observe(mainAdd);
}

/* شوفته قبل كده */
function rememberViewed(id) {
  try {
    const key = "pkw_recent";
    const list = JSON.parse(localStorage.getItem(key) || "[]").filter((x) => x && x !== id);
    list.unshift(id);
    localStorage.setItem(key, JSON.stringify(list.slice(0, 12)));
  } catch (e) {}
}

function paintRecentlyViewed(currentId) {
  const box = document.getElementById("recent");
  if (!box) return;
  let ids = [];
  try { ids = JSON.parse(localStorage.getItem("pkw_recent") || "[]"); } catch (e) {}
  const list = ids.filter((id) => id !== currentId).map((id) => PKW.S.products.find((x) => x.id === id)).filter(Boolean).slice(0, 6);
  if (list.length < 2) { box.innerHTML = ""; box.classList.add("hide"); return; }
  box.classList.remove("hide");
  box.innerHTML = '<h3 class="sec-title" style="font-size:17px;margin:0 0 12px">' + (PKW.S.lang === "ar" ? "شوفته قبل كده" : "Recently viewed") + '</h3>' +
    '<div class="grid" style="grid-template-columns:repeat(3,1fr)">' + list.map(PKW.card).join("") + '</div>';
  PKW.bindCards(box);
}
