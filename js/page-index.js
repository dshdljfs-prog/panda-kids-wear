
const AR = {
 heroLead: "ملابس أطفال بتصميم فخم وخامات قطنية مريحة، مختارة بعناية لكل مرحلة: من أول يوم لحد أول يوم مدرسة.",
 statProducts: "منتج متاح", statCod: "الدفع عند الاستلام", statCodSub: "متاح على كل الطلبات",
 fc1: "خامات قطن 100%", fc2: "الدفع عند الاستلام", shopByCat: "اتفرج على أقسام المتجر",
 promoTitle: "خصومات على مختار من أطقم الخروج", promoSub: "العرض ساري على المختار من أطقم الخروج والبيجامات، والكميات محدودة.",
 f1t: "الشحن بيتأكد قبل التسليم", f1s: "بنكلمك نأكد التفاصيل والسعر قبل ما نجهز الطلب", f2t: "الدفع عند الاستلام", f2s: "بتدفع كاش للمندوب عند التسليم",
 f3t: "استبدال واسترجاع", f3s: "خلال {n} يوم", f4t: "دعم على واتساب", f4s: "بنساعدك تختار المقاس",
 catProducts: "منتج"
};
const EN = {
 heroLead: "Premium kids clothing in soft cotton, picked for every stage: from baby's first day to the first day of school.",
 statProducts: "products", statCod: "Cash on delivery", statCodSub: "available on every order",
 fc1: "100% cotton fabrics", fc2: "Cash on delivery", shopByCat: "Browse the store categories",
 promoTitle: "Discounts on selected outfit sets", promoSub: "Valid on selected outfit sets and pyjamas, limited quantities.",
 f1t: "Nationwide delivery", f1s: "set by governorate and confirmed with you before delivery", f2t: "Cash on delivery", f2s: "you pay the courier on delivery",
 f3t: "Returns & exchange", f3s: "within {n} days", f4t: "WhatsApp support", f4s: "we help you pick a size",
 catProducts: "products"
};
const CAT_ICON = {"boys": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><path d=\"M8 4l4 2 4-2 3 3-2 3v9H7V10L5 7z\"/></svg>", "girls": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><path d=\"M9 3h6l3 6-2 1 3 11H5l3-11-2-1z\"/></svg>", "newborn": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><path d=\"M12 8a4 4 0 0 1 4 4v7H8v-7a4 4 0 0 1 4-4z\"/><path d=\"M9 6a3 3 0 0 1 6 0\"/></svg>", "sets": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><rect x=\"4\" y=\"8\" width=\"16\" height=\"12\" rx=\"2\"/><path d=\"M8 8V6a4 4 0 0 1 8 0v2\"/></svg>", "home": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><path d=\"M4 11l8-7 8 7v9H4z\"/></svg>", "pajamas": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><path d=\"M20 14a8 8 0 1 0-16 0z\"/><path d=\"M12 2v4\"/></svg>", "shoes": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><path d=\"M3 16h11l4-3 3 3v3H3z\"/><path d=\"M7 13v3\"/></svg>", "accessories": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><path d=\"M6 12a6 6 0 0 1 12 0z\"/><path d=\"M4 12h16v2H4z\"/></svg>"};
const L = (k) => (PKW.S.lang === "ar" ? AR : EN)[k] || k;
window.pagePaint = function () {
 const S = PKW.S;
 // الصفحة بترسم حتى لو الكتالوج فاضي: الأقسام بتفضل ظاهرة، والمنتجات بتوري حالة فاضية
 const EMPTY_GRID = `<div class="panel muted" style="grid-column:1/-1;text-align:center;padding:26px">${PKW.S.lang === "ar" ? "المنتجات بتتحدث دلوقتي — ارجع لنا قريب." : "Products are being updated — check back soon."}</div>`;
 document.getElementById("stProducts").textContent = (S.products.length || 0) + "+";
 const covers = (S.settings && S.settings.catCovers) || {};
 const coverFor = (cid) => {
  const catDoc = S.cats.find((x) => x.id === cid) || {};
  const manual = covers[cid] || catDoc.image || (window.CAT_IMG || {})[cid] || "";
  if (manual) return manual;
  const withImg = S.products.filter((p) => p.cat === cid && (p.images || [])[0]);
  const inStock = withImg.filter((p) => Number(p.stock || 0) > 0);
  const pick = inStock[0] || withImg[0];
  return pick ? pick.images[0] : "";
 };
 document.getElementById("catGrid").innerHTML = S.cats.map((c) => {
  const n = S.products.filter((p) => p.cat === c.id).length;
  const src = coverFor(c.id);
  const photo = src
    ? `<span class="cat-photo"><img src="${PKW.esc(src)}" alt="${PKW.esc(PKW.nm(c, "name"))}" loading="lazy" decoding="async"></span><span class="cat-scrim"></span>`
    : `<span class="cat-ico">${CAT_ICON[c.id] || ""}</span>`;
  return `<a class="cat ${src ? "has-photo" : ""}" href="cat-${c.id}.html">${photo}<span class="cat-txt"><b>${PKW.esc(PKW.nm(c, "name"))}</b><span>${n} ${L("catProducts")}</span></span></a>`;
 }).join("");
 const grid = (el, list) => {
  const node = document.getElementById(el);
  if (!node) return;
  node.innerHTML = list.length ? list.slice(0, 4).map(PKW.card).join("") : EMPTY_GRID;
 };
 grid("newGrid", S.products.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));
 grid("bestGrid", S.products.slice(0, 4)); // مفيش ترتيب "الأكثر مبيعًا" غير لما تبقى فيه طلبات حقيقية
 PKW.bindCards(document);
};
PKW.boot("index.html");

/* ---------- welcome panda (once per visitor) ---------- */
(function () {
  var SEEN = "pkw_welcome_seen", CLOSED = "pkw_welcome_closed";
  var el = document.getElementById("pandaHello");
  if (!el) return;
  // يظهر في كل زيارة جديدة، مرة واحدة بس لكل زيارة (مش مع كل تنقل داخلي)
  try {
    if (sessionStorage.getItem(CLOSED) || sessionStorage.getItem(SEEN)) return;
    sessionStorage.setItem(SEEN, "1");
  } catch (e) {}
  var isAr = function () { return (PKW.S && PKW.S.lang ? PKW.S.lang : "ar") === "ar"; };
  var txt = document.getElementById("phText");
  var btn = document.getElementById("phPlay");
  var audio = null;
  function paintText() {
    if (txt) txt.textContent = isAr() ? "مرحبًا بيك في باندا! أناقتهم تبدأ من هنا." : "Welcome to Panda Kids Wear! Their style starts here.";
    if (btn) btn.textContent = isAr() ? "استمع للترحيب" : "Play welcome";
  }
  function play() {
    try {
      if (!audio) {
        audio = new Audio("assets/audio/welcome-" + (isAr() ? "ar" : "en") + ".mp3");
        audio.preload = "none";
      }
      audio.currentTime = 0;
      var pr = audio.play();
      if (pr && pr.catch) pr.catch(function () {});
    } catch (e) {}
  }
  paintText();
  setTimeout(function () { el.classList.remove("hide"); paintText(); }, 900); // الصوت مابيتحملش غير لما الزائر يدوس
  setTimeout(function () { el.classList.add("hide"); }, 12000);
  window.addEventListener("scroll", function () { if (window.scrollY > 220) el.classList.add("hide"); }, { passive: true });
  var pd = document.getElementById("phPanda");
  if (pd) pd.onclick = play;
  if (btn) btn.onclick = play;
  var x = document.getElementById("phX");
  if (x) x.onclick = function () { el.classList.add("hide"); try { sessionStorage.setItem(CLOSED, "1"); } catch (e) {} };
  // autoplay only after a real user gesture
  var started = false;
  var kick = function () {
    if (started) return; started = true;
    document.removeEventListener("pointerdown", kick);
    document.removeEventListener("scroll", kick);
    play();
  };
  document.addEventListener("pointerdown", kick, { once: true, passive: true });
  document.addEventListener("scroll", kick, { once: true, passive: true });
  window.__pkwWelcome = { play: play, hide: function () { el.classList.add("hide"); } };
})();

/* بانرات المتجر من لوحة التحكم (مرتبة وممكن تتوقف) */
(async function () {
  try {
    let list = ((PKW.S.settings || {}).banners || []).slice();
    try {
      const q = await PKW.db.collection("pkw_banners").get();
      const extra = q.docs.map((d) => ({ id: d.id, ...d.data() }))
        .filter((b) => !list.some((x) => x.id === b.id));
      list = list.concat(extra);
    } catch (e) {}
    list = list.filter((b) => b.active !== false && b.image)
      .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
    if (!list.length) return;
    const strip = document.getElementById("bannerStrip"), row = document.getElementById("promoRow");
    if (!strip || !row) return;
    row.innerHTML = list.map((b) => `<a class="promo-banner" href="${PKW.esc(b.link || "shop.html")}" ${b.link && /^https?:/.test(b.link) ? 'target="_blank" rel="noopener"' : ""}>
      <img src="${PKW.esc(b.image)}" alt="${PKW.esc(b.title || "Panda Kids Wear")}" loading="lazy" decoding="async"></a>`).join("");
    strip.classList.remove("hide");
  } catch (e) {}
})();

/* عروض شغالة بعدّاد وقت حقيقي من تواريخ الكوبونات */
(function () {
  var row = document.getElementById("offerRow"), strip = document.getElementById("offerStrip");
  if (!row || !strip) return;
  PKW.db.collection("pkw_coupons").get().then(function (q) {
    var now = Date.now();
    var list = q.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); })
      .filter(function (c) { return c.active !== false && c.endsAt && Number(c.endsAt) > now; })
      .sort(function (a, b) { return Number(a.endsAt) - Number(b.endsAt); })
      .slice(0, 4);
    if (!list.length) return;
    function paint() {
      row.innerHTML = list.map(function (c) {
        var left = Math.max(0, Number(c.endsAt) - Date.now());
        var d = Math.floor(left / 864e5), h = Math.floor(left % 864e5 / 36e5), m = Math.floor(left % 36e5 / 6e4);
        var label = (c.type === "percent" ? c.value + "% خصم" : "خصم " + PKW.money(c.value));
        var min = c.minOrder ? " · أقل قيمة " + PKW.money(c.minOrder) : "";
        var t = d > 0 ? d + " يوم و " + h + " ساعة" : h > 0 ? h + " ساعة و " + m + " دقيقة" : m + " دقيقة";
        return '<div class="offer-card"><b>' + PKW.esc(label) + '</b><span class="offer-code">الكود بيوصلك من العجلة</span>' +
          '<span class="muted" style="font-size:12px">' + PKW.esc(min.replace(/^ · /, "")) + '</span>' +
          '<span class="offer-timer">ينتهي بعد ' + t + '</span></div>';
      }).join("");
    }
    paint();
    strip.classList.remove("hide");
    setInterval(paint, 60000);
  }).catch(function () {});
})();

/* اسم المتجر بيكتب نفسه مرة واحدة في الزيارة (من غير باندا 3D) */
(function () {
  var band = document.getElementById("mascotBand");
  var name = document.getElementById("mbName");
  if (!band || !name) return;
  var RM = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var seen = false;
  try { seen = sessionStorage.getItem("pkw_name_written") === "1"; } catch (e) {}
  if (RM || seen) { band.classList.add("static"); return; }
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        band.classList.add("write");
        try { sessionStorage.setItem("pkw_name_written", "1"); } catch (err) {}
      });
    }, { threshold: 0.4 }).observe(band);
  } else band.classList.add("write");
})();

/* مدة الاستبدال بتتقرأ من الإعدادات (افتراضي 14 يوم) */
(function () {
  function paintReturns() {
    const n = Number((PKW.S.settings || {}).returnsDays) || 14;
    document.querySelectorAll('[data-t="f3s"]').forEach(function (el) {
      el.textContent = (PKW.S.lang === "ar" ? "خلال " : "within ") + n + (PKW.S.lang === "ar" ? " يوم" : " days");
    });
  }
  paintReturns();
  setTimeout(paintReturns, 1200);
})();

/* إعلان المزاد في الشاشة الرئيسية — بيظهر لو فيه مزاد شغال أو قادم */
(function () {
  function money(n) { return (Number(n) || 0).toLocaleString("en-EG") + " ج"; }
  function left(ms) {
    var t = Math.max(0, ms - Date.now());
    var d = Math.floor(t / 864e5), h = Math.floor((t % 864e5) / 36e5), m = Math.floor((t % 36e5) / 6e4), s = Math.floor((t % 6e4) / 1000);
    if (d > 0) return d + " يوم و" + h + " ساعة";
    if (h > 0) return h + ":" + String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
    return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
  }
  function pick(list) {
    var now = Date.now();
    var live = list.filter(function (a) { return a.startAt && a.endAt && now >= Number(a.startAt) && now < Number(a.endAt); })
      .sort(function (a, b) { return Number(a.endAt) - Number(b.endAt); })[0];
    if (live) return { a: live, live: true };
    var soon = list.filter(function (a) { return a.startAt && now < Number(a.startAt); })
      .sort(function (a, b) { return Number(a.startAt) - Number(b.startAt); })[0];
    return soon ? { a: soon, live: false } : null;
  }
  function paint() {
    var sec = document.getElementById("auctionAd"), box = document.getElementById("auctionAdBox");
    if (!sec || !box) return;
    PKW.db.collection("pkw_auctions").get().then(function (q) {
      var list = q.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); })
        .filter(function (a) { return a && a.deleted !== true && a.cancelled !== true && a.active !== false; });
      var hit = pick(list);
      if (!hit) { sec.classList.add("hide"); return; }
      var a = hit.a;
      var img = (Array.isArray(a.images) && a.images[0]) || a.image || "";
      var price = Number(a.topBid) || Number(a.priceStart) || 0;
      var demo = a.demo === true || /تجريب/.test(String(a.title_ar || ""));
      box.innerHTML = '<a class="auc-ad" href="auction.html?id=' + encodeURIComponent(a.id) + '">' +
        '<div class="auc-ad-txt">' +
          '<span class="auc-ad-tag">' + (hit.live ? '<i></i>مزاد شغال دلوقتي' : 'مزاد قادم') + (demo ? ' · تجريبي' : '') + '</span>' +
          '<h3>' + PKW.esc(a.title_ar || "مزاد باندا") + '</h3>' +
          '<div class="auc-ad-price">' + money(price) + '<small>' + (a.topBid ? "أعلى مزايدة" : "سعر البداية") + '</small></div>' +
          '<div class="auc-ad-meta">' +
            '<span class="auc-ad-timer" data-t="' + (hit.live ? Number(a.endAt) : Number(a.startAt)) + '">' + (hit.live ? "بيفضل " + left(Number(a.endAt)) : "يبدأ بعد " + left(Number(a.startAt))) + '</span>' +
            '<span>' + (Number(a.bidders) || 0) + ' مشارك</span>' +
          '</div>' +
          '<span class="auc-ad-cta">' + (hit.live ? "زايد دلوقتي" : "اعرف التفاصيل") + '</span>' +
        '</div>' +
        (img ? '<div class="auc-ad-img"><img src="' + PKW.esc(img) + '" alt="' + PKW.esc(a.title_ar || "") + '" loading="lazy" decoding="async"></div>' : '<div></div>') +
      '</a>';
      sec.classList.remove("hide");
      var timer = box.querySelector(".auc-ad-timer");
      setInterval(function () {
        if (!timer || document.hidden) return;
        var t = Number(timer.getAttribute("data-t"));
        timer.textContent = hit.live ? "بيفضل " + left(t) : "يبدأ بعد " + left(t);
      }, 1000);
    }).catch(function () {});
  }
  var tries = 0;
  var wait = setInterval(function () {
    tries++;
    if (window.PKW && PKW.db && PKW.S && PKW.S.ready) { clearInterval(wait); paint(); }
    else if (tries > 60) clearInterval(wait);
  }, 250);
})();
