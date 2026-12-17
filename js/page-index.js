
const AR = {
 heroLead: "ملابس أطفال بتصميم فخم وخامات قطنية مريحة، مختارة بعناية لكل مرحلة: من أول يوم لحد أول يوم مدرسة.",
 statProducts: "منتج متاح", statRate: "تقييم العملاء", statGov: "محافظة بنشحن لها",
 fc1: "خامات قطن 100%", fc2: "الدفع عند الاستلام", shopByCat: "اتفرج على أقسام المتجر",
 promoTitle: "خصم لحد 30% على أطقم الخروج", promoSub: "العرض ساري على المختار من أطقم الخروج والبيجامات، والكميات محدودة.",
 f1t: "شحن لكل المحافظات", f1s: "توصيل 2–5 أيام عمل", f2t: "الدفع عند الاستلام", f2s: "أو فودافون كاش",
 f3t: "استبدال واسترجاع", f3s: "خلال 14 يوم", f4t: "دعم على واتساب", f4s: "بنساعدك تختار المقاس",
 catProducts: "منتج"
};
const EN = {
 heroLead: "Premium kids clothing in soft cotton, picked for every stage: from baby's first day to the first day of school.",
 statProducts: "products", statRate: "customer rating", statGov: "governorates covered",
 fc1: "100% cotton fabrics", fc2: "Cash on delivery", shopByCat: "Browse the store categories",
 promoTitle: "Up to 30% off outfit sets", promoSub: "Valid on selected outfit sets and pyjamas, limited quantities.",
 f1t: "Nationwide delivery", f1s: "2–5 working days", f2t: "Cash on delivery", f2s: "or Vodafone Cash",
 f3t: "Returns & exchange", f3s: "within 14 days", f4t: "WhatsApp support", f4s: "we help you pick a size",
 catProducts: "products"
};
const CAT_ICON = {"boys": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><path d=\"M8 4l4 2 4-2 3 3-2 3v9H7V10L5 7z\"/></svg>", "girls": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><path d=\"M9 3h6l3 6-2 1 3 11H5l3-11-2-1z\"/></svg>", "newborn": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><path d=\"M12 8a4 4 0 0 1 4 4v7H8v-7a4 4 0 0 1 4-4z\"/><path d=\"M9 6a3 3 0 0 1 6 0\"/></svg>", "sets": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><rect x=\"4\" y=\"8\" width=\"16\" height=\"12\" rx=\"2\"/><path d=\"M8 8V6a4 4 0 0 1 8 0v2\"/></svg>", "home": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><path d=\"M4 11l8-7 8 7v9H4z\"/></svg>", "pajamas": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><path d=\"M20 14a8 8 0 1 0-16 0z\"/><path d=\"M12 2v4\"/></svg>", "shoes": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><path d=\"M3 16h11l4-3 3 3v3H3z\"/><path d=\"M7 13v3\"/></svg>", "accessories": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" style=\"width:26px;height:26px;color:var(--gold3)\"><path d=\"M6 12a6 6 0 0 1 12 0z\"/><path d=\"M4 12h16v2H4z\"/></svg>"};
const L = (k) => (PKW.S.lang === "ar" ? AR : EN)[k] || k;
const TESTIMONIALS = [
 { ar: "الخامة ممتازة والمقاس مظبوط، وابني مبسوط بالتيشيرت جداً.", en: "Great fabric and the size was spot on. My son loves the tee.", n: "منة ع." },
 { ar: "طلبت طقم خروج للبنوتة ووصل في يومين، التغليف تحفة.", en: "Ordered an outfit set for my daughter, arrived in two days, lovely packaging.", n: "سارة م." },
 { ar: "التعامل محترم والأسعار مناسبة لجودة زي دي.", en: "Friendly service and fair prices for this quality.", n: "أحمد ر." }
];
window.pagePaint = function () {
 const S = PKW.S;
 if (!S.products.length) return;
 document.getElementById("stProducts").textContent = S.products.length + "+";
 document.getElementById("catGrid").innerHTML = S.cats.map((c) => {
  const n = S.products.filter((p) => p.cat === c.id).length;
  return `<a class="cat" href="cat-${c.id}.html"><div class="ico">${CAT_ICON[c.id] || ""}</div><b>${PKW.esc(PKW.nm(c, "name"))}</b><span>${n} ${L("catProducts")}</span></a>`;
 }).join("");
 const grid = (el, list) => { document.getElementById(el).innerHTML = list.slice(0, 4).map(PKW.card).join(""); };
 grid("newGrid", S.products.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));
 grid("bestGrid", S.products.filter((p) => p.badge === "best").concat(S.products).slice(0, 4));
 grid("offersGrid", S.products.filter((p) => p.oldPrice && p.oldPrice > p.price).slice(0, 4));
 document.getElementById("revGrid").innerHTML = TESTIMONIALS.map((x) => `
  <div class="panel"><div class="stars">★★★★★</div>
  <p style="margin:8px 0 12px">${PKW.esc(S.lang === "ar" ? x.ar : x.en)}</p>
  <b style="font-size:13px">${PKW.esc(x.n)}</b></div>`).join("");
 PKW.bindCards(document);
};
PKW.boot("index.html");

/* ---------- welcome panda (once per visitor) ---------- */
(function () {
  var KEY = "pkw_welcome_v1";
  var el = document.getElementById("pandaHello");
  if (!el) return;
  try { if (localStorage.getItem(KEY)) return; } catch (e) {}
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
  setTimeout(function () { el.classList.remove("hide"); paintText(); }, 900);
  var pd = document.getElementById("phPanda");
  if (pd) pd.onclick = play;
  if (btn) btn.onclick = play;
  var x = document.getElementById("phX");
  if (x) x.onclick = function () { el.classList.add("hide"); try { localStorage.setItem(KEY, "1"); } catch (e) {} };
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
