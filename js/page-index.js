
const AR = {
 heroLead: "ملابس أطفال بتصميم فخم وخامات قطنية مريحة، مختارة بعناية لكل مرحلة: من أول يوم لحد أول يوم مدرسة.",
 statProducts: "منتج متاح", statGov: "محافظة بنشحن لها",
 fc1: "خامات قطن 100%", fc2: "الدفع عند الاستلام", shopByCat: "اتفرج على أقسام المتجر",
 promoTitle: "خصومات على مختار من أطقم الخروج", promoSub: "العرض ساري على المختار من أطقم الخروج والبيجامات، والكميات محدودة.",
 f1t: "شحن لكل المحافظات", f1s: "بيتحدد حسب المحافظة وبيتأكد معاك قبل التسليم", f2t: "الدفع عند الاستلام", f2s: "أو فودافون كاش",
 f3t: "استبدال واسترجاع", f3s: "خلال 14 يوم", f4t: "دعم على واتساب", f4s: "بنساعدك تختار المقاس",
 catProducts: "منتج"
};
const EN = {
 heroLead: "Premium kids clothing in soft cotton, picked for every stage: from baby's first day to the first day of school.",
 statProducts: "products", statGov: "governorates covered",
 fc1: "100% cotton fabrics", fc2: "Cash on delivery", shopByCat: "Browse the store categories",
 promoTitle: "Discounts on selected outfit sets", promoSub: "Valid on selected outfit sets and pyjamas, limited quantities.",
 f1t: "Nationwide delivery", f1s: "set by governorate and confirmed with you before delivery", f2t: "Cash on delivery", f2s: "or Vodafone Cash",
 f3t: "Returns & exchange", f3s: "within 14 days", f4t: "WhatsApp support", f4s: "we help you pick a size",
 catProducts: "products"
};
const CAT_ICON = {"boys": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><path d=\"M8 4l4 2 4-2 3 3-2 3v9H7V10L5 7z\"/></svg>", "girls": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><path d=\"M9 3h6l3 6-2 1 3 11H5l3-11-2-1z\"/></svg>", "newborn": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><path d=\"M12 8a4 4 0 0 1 4 4v7H8v-7a4 4 0 0 1 4-4z\"/><path d=\"M9 6a3 3 0 0 1 6 0\"/></svg>", "sets": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><rect x=\"4\" y=\"8\" width=\"16\" height=\"12\" rx=\"2\"/><path d=\"M8 8V6a4 4 0 0 1 8 0v2\"/></svg>", "home": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><path d=\"M4 11l8-7 8 7v9H4z\"/></svg>", "pajamas": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><path d=\"M20 14a8 8 0 1 0-16 0z\"/><path d=\"M12 2v4\"/></svg>", "shoes": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><path d=\"M3 16h11l4-3 3 3v3H3z\"/><path d=\"M7 13v3\"/></svg>", "accessories": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><path d=\"M6 12a6 6 0 0 1 12 0z\"/><path d=\"M4 12h16v2H4z\"/></svg>"};
const L = (k) => (PKW.S.lang === "ar" ? AR : EN)[k] || k;
window.pagePaint = function () {
 const S = PKW.S;
 if (!S.products.length) return;
 document.getElementById("stProducts").textContent = S.products.length + "+";
 document.getElementById("catGrid").innerHTML = S.cats.map((c) => {
  const n = S.products.filter((p) => p.cat === c.id).length;
  const src = c.image || (window.CAT_IMG || {})[c.id] || "";
  const ico = src
    ? `<div class="ico has-img"><img src="${PKW.esc(src)}" alt="${PKW.esc(PKW.nm(c, "name"))}" loading="lazy" decoding="async"></div>`
    : `<div class="ico">${CAT_ICON[c.id] || ""}</div>`;
  return `<a class="cat" href="cat-${c.id}.html">${ico}<b>${PKW.esc(PKW.nm(c, "name"))}</b><span>${n} ${L("catProducts")}</span></a>`;
 }).join("");
 const grid = (el, list) => { document.getElementById(el).innerHTML = list.slice(0, 4).map(PKW.card).join(""); };
 grid("newGrid", S.products.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));
 grid("bestGrid", S.products.filter((p) => p.badge === "best").concat(S.products).slice(0, 4));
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
        audio.preload = "auto";
      }
      audio.currentTime = 0;
      var pr = audio.play();
      if (pr && pr.catch) pr.catch(function () {});
    } catch (e) {}
  }
  paintText();
  setTimeout(function () { el.classList.remove("hide"); paintText(); try { play(); } catch (e) {} }, 900);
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

(function () {
  const el = document.getElementById("bannerImg");
  if (el && PKW.S.settings && PKW.S.settings.bannerUrl) el.src = PKW.S.settings.bannerUrl;
})();

/* بانرات المتجر من لوحة التحكم (مرتبة وممكن تتوقف) */
(async function () {
  try {
    let list = ((PKW.S.settings || {}).banners || []).slice();
    if (!list.length) {
      try {
        const q = await PKW.db.collection("pkw_banners").get();
        list = q.docs.map((d) => ({ id: d.id, ...d.data() }));
      } catch (e) { list = []; }
    }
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
        return '<div class="offer-card"><b>' + PKW.esc(label) + '</b><span class="offer-code">' + PKW.esc(c.id) + '</span>' +
          '<span class="muted" style="font-size:12px">' + PKW.esc(min.replace(/^ · /, "")) + '</span>' +
          '<span class="offer-timer">ينتهي بعد ' + t + '</span></div>';
      }).join("");
    }
    paint();
    strip.classList.remove("hide");
    setInterval(paint, 60000);
  }).catch(function () {});
})();

/* الباندا 3D + الكتابة بالقلم: نفس قيمة التقدم بتحرك الدراع وتكشف الحروف */
(function () {
  var host = document.getElementById("heroPanda");
  var band = document.getElementById("mascotBand");
  var name = document.getElementById("mbName");
  if (!host || !band || !name) return;

  var RM = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var seen = false;
  try { seen = sessionStorage.getItem("pkw_name_written") === "1"; } catch (e) {}
  var skipWrite = RM || seen;
  if (skipWrite) { band.classList.add("static"); }

  var mod = null, mounted = false, started = false;

  function mount() {
    if (mounted) return Promise.resolve(mod);
    mounted = true;
    return import("./panda-3d.js?v=8").then(function (m) { mod = m; m.mount(host); return m; }).catch(function () { return null; });
  }

  function write() {
    if (started) return;
    started = true;
    mount().then(function (m) {
      var t0 = performance.now(), DUR = 2300;
      function frame(now) {
        var p = Math.min(1, (now - t0) / DUR);
        var eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        name.style.clipPath = "inset(0 " + (100 - eased * 100).toFixed(2) + "% 0 0)";
        if (m && m.writeTo) m.writeTo(eased);
        if (p < 1) requestAnimationFrame(frame);
        else {
          name.style.clipPath = "none";
          band.classList.add("written");
          if (m && m.endWrite) m.endWrite();
          try { sessionStorage.setItem("pkw_name_written", "1"); } catch (e) {}
        }
      }
      requestAnimationFrame(frame);
    });
  }

  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        mount();
        if (!skipWrite) write();
      });
    }, { threshold: 0.3 }).observe(band);
  } else { mount(); if (!skipWrite) write(); }
})();

