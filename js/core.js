/* Panda Kids Wear — core app layer */
const PKW = (() => {
  const FB = {
    apiKey: "AIzaSyAevwXLWX2g0jbFCuqwTHAJtBE2LgWtVQA",
    authDomain: "boda-store-44a77.firebaseapp.com",
    projectId: "boda-store-44a77",
    storageBucket: "boda-store-44a77.firebasestorage.app",
    messagingSenderId: "503264801823",
    appId: "1:503264801823:web:f6300abe7c3ddddddcd12a"
  };
  if (!firebase.apps.length) firebase.initializeApp(FB);
  const db = firebase.firestore();
  const auth = firebase.auth();
  try { db.enablePersistence({ synchronizeTabs: true }).catch(() => {}); } catch (e) {}

  const S = {
    products: [], cats: [], settings: {}, site: {}, cart: [], favs: [], user: null,
    lang: window.PKW_FORCE_LANG || localStorage.getItem("pkw_lang") || "ar", ready: false,
    wheel: null, wheelPrizes: 0
  };

  /* نسخة كاش الكتالوج — بتتغير لما نصلح حاجة في الإعدادات عشان كل الأجهزة تسحب الجديدة */
  const CACHE_KEY = "pkw_catalog_v3";

  const T = {
    ar: {
      home: "الرئيسية", shop: "المتجر", cats: "الأقسام", about: "من نحن", contact: "تواصل معنا",
      search: "ابحث عن منتج...", cart: "السلة", account: "حسابي", favorites: "المفضلة", admin: "لوحة التحكم",
      add: "أضف للسلة", added: "تمت الإضافة للسلة", shopNow: "تسوق الآن", newest: "أحدث المنتجات",
      best: "مختارات من المتجر", offers: "العروض والخصومات", viewAll: "عرض الكل", all: "الكل",
      empty: "مفيش حاجة هنا لسه", total: "الإجمالي", subtotal: "المجموع", shipping: "الشحن",
      discount: "الخصم", checkout: "إتمام الطلب", continue: "متابعة التسوق", remove: "حذف",
      qty: "الكمية", size: "المقاس", color: "اللون", price: "السعر", filter: "فلترة", sort: "ترتيب",
      name: "الاسم بالكامل", phone: "رقم الموبايل", address: "العنوان بالتفصيل", gov: "المحافظة",
      notes: "ملاحظات (اختياري)", pay: "طريقة الدفع", cod: "الدفع عند الاستلام", wallet: "فودافون كاش / محفظة",
      coupon: "كود الخصم", apply: "تطبيق", order: "تأكيد الطلب", orderDone: "تم استلام طلبك",
      track: "متابعة حالة الطلب", trackHint: "ادخل رقم الطلب لمتابعة حالته", code: "رقم الطلب",
      login: "تسجيل الدخول", signup: "إنشاء حساب", logout: "تسجيل الخروج", email: "البريد الإلكتروني",
      password: "كلمة السر", myOrders: "طلباتي", myAccount: "حسابي", profile: "البيانات الشخصية",
      save: "حفظ", reviews: "التقييمات", writeReview: "اكتب تقييمك", send: "إرسال",
      related: "منتجات مشابهة", outOfStock: "غير متوفر", inStock: "متوفر", stock: "المخزون",
      freeShip: "شحن مجاني فوق", secure: "دفع آمن", support: "دعم على واتساب", returns: "استبدال واسترجاع",
      orderStatus: { new: "جديد", confirmed: "تم التأكيد", shipped: "تم الشحن", delivered: "تم التسليم", cancelled: "ملغي" }
    },
    en: {
      home: "Home", shop: "Shop", cats: "Categories", about: "About", contact: "Contact",
      search: "Search products...", cart: "Cart", account: "Account", favorites: "Favorites", admin: "Admin",
      add: "Add to cart", added: "Added to cart", shopNow: "Shop now", newest: "New arrivals",
      best: "Store picks", offers: "Offers", viewAll: "View all", all: "All",
      empty: "Nothing here yet", total: "Total", subtotal: "Subtotal", shipping: "Shipping",
      discount: "Discount", checkout: "Checkout", continue: "Continue shopping", remove: "Remove",
      qty: "Qty", size: "Size", color: "Colour", price: "Price", filter: "Filters", sort: "Sort",
      name: "Full name", phone: "Mobile number", address: "Detailed address", gov: "Governorate",
      notes: "Notes (optional)", pay: "Payment method", cod: "Cash on delivery", wallet: "Vodafone Cash / wallet",
      coupon: "Coupon code", apply: "Apply", order: "Place order", orderDone: "Order received",
      track: "Track order", trackHint: "Enter your order number to track it", code: "Order number",
      login: "Sign in", signup: "Create account", logout: "Sign out", email: "Email",
      password: "Password", myOrders: "My orders", myAccount: "My account", profile: "Profile",
      save: "Save", reviews: "Reviews", writeReview: "Write a review", send: "Send",
      related: "You may also like", outOfStock: "Out of stock", inStock: "In stock", stock: "Stock",
      freeShip: "Free shipping over", secure: "Secure payment", support: "WhatsApp support", returns: "Returns & exchange",
      orderStatus: { new: "New", confirmed: "Confirmed", shipped: "Shipped", delivered: "Delivered", cancelled: "Cancelled" }
    }
  };
  const t = (k) => (T[S.lang] || T.ar)[k] ?? k;
  const nm = (o, base) => (S.lang === "ar" ? (o[base + "_ar"] || o[base + "_en"] || "") : (o[base + "_en"] || o[base + "_ar"] || ""));
  const money = (n) => {
    const v = Number(n || 0);
    return S.lang === "ar" ? v.toLocaleString("ar-EG") + " ج.م" : "EGP " + v.toLocaleString("en-US");
  };
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  /* مسارات الصور بتتخزن في الداتابيز بشكل مستقل عن الدومين (assets/...) وبتتحوّل هنا
     لمسار ينفع من أي صفحة ومن أي استضافة. */
  const asset = (u) => {
    if (u == null) return u;
    let s = String(u).trim();
    if (!s) return s;
    if (/^(https?:|data:|blob:)/i.test(s)) return s;
    if (s.indexOf("../") === 0 || s.indexOf("./") === 0) return s;
    s = s.replace(/^\/+panda-kids-wear\//i, "/").replace(/^\/+/, "");
    return (location.pathname.indexOf("/en/") >= 0 ? "../" : "") + s;
  };
  const MEDIA_KEY = /^(images?|img|image|cover|logo|banner|bannerUrl|photo|hero|ogImage|pic|thumb)$/i;
  const fixMedia = (o) => {
    if (!o || typeof o !== "object") return o;
    if (Array.isArray(o)) { for (let i = 0; i < o.length; i++) { if (typeof o[i] === "string") o[i] = asset(o[i]); else fixMedia(o[i]); } return o; }
    for (const k in o) {
      const v = o[k];
      if (typeof v === "string") { if (MEDIA_KEY.test(k) || /^(\/?panda-kids-wear\/)?assets\//i.test(v)) o[k] = asset(v); }
      else if (v && typeof v === "object") fixMedia(v);
    }
    return o;
  };
  const stars = (r) => { const f = Math.round(Number(r || 0)); return "★★★★★".slice(0, f) + "☆☆☆☆☆".slice(0, 5 - f); };

  /* ---------- catalog ---------- */
  async function loadCatalog(force) {
    const cached = localStorage.getItem(CACHE_KEY);
    if (cached && !force) {
      try {
        const c = JSON.parse(cached);
        S.allProducts = c.products || [];
        S.products = S.allProducts.filter((x) => !x.hidden);
        S.cats = c.cats || []; S.settings = c.settings || {}; S.site = c.site || {};
        /* وضع الصيانة مايتقريش من نسخة قديمة — القرار بياخده الرد الحقيقي بس */
        if (S.settings && typeof S.settings === "object") { S.settings = { ...S.settings }; delete S.settings.maintenance; }
        fixMedia(S.allProducts); fixMedia(S.cats); fixMedia(S.settings); fixMedia(S.site);
        S.ready = true; paint();
      } catch (e) {}
    }
    try {
      const [p, c, s, sg] = await Promise.all([
        db.collection("pkw_products").get(),
        db.collection("pkw_categories").get(),
        db.collection("pkw_public").doc("config").get(),
        db.collection("pkw_public").doc("site").get().catch(() => null)
      ]);
      S.allProducts = p.docs.map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      S.products = S.allProducts.filter((x) => !x.hidden);
      S.cats = c.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.order || 0) - (b.order || 0));
      if (s.exists) S.settings = { id: s.id, ...s.data() };
      if (sg && sg.exists) S.site = { id: sg.id, ...sg.data() };
      fixMedia(S.allProducts); fixMedia(S.cats); fixMedia(S.settings); fixMedia(S.site);
      S.ready = true;
      S.settingsFromNetwork = true;
      const keep = { ...(S.settings || {}) }; delete keep.maintenance;
      localStorage.setItem(CACHE_KEY, JSON.stringify({ products: S.products, cats: S.cats, settings: keep, site: S.site, at: Date.now() }));
    } catch (e) {
      console.warn("catalog", e);
    }
    paint();
    return S;
  }
  const catName = (id) => { const c = S.cats.find((x) => x.id === id); return c ? nm(c, "name") : id; };

  /* ---------- cart ---------- */
  const CART_KEY = "pkw_cart_v1";
  function loadCart() { try { S.cart = JSON.parse(localStorage.getItem(CART_KEY) || "[]"); } catch (e) { S.cart = []; } }
  function saveCart() { localStorage.setItem(CART_KEY, JSON.stringify(S.cart)); paintCartBadge(); }
  const cartCount = () => S.cart.reduce((n, i) => n + Number(i.qty || 1), 0);
  const product = (id) => S.products.find((p) => p.id === id);
  function addToCart(id, size, color, qty) {
    const p = product(id); if (!p) return false;
    if (soldOut(p)) { toast(S.lang === "ar" ? "المنتج ده خلص من المخزون" : "This item is sold out"); return false; }
    const key = id + "|" + (size || "") + "|" + (color || "");
    const line = S.cart.find((l) => l.key === key);
    const stock = Number(p.stock || 0);
    const want = (line ? line.qty : 0) + Number(qty || 1);
    if (stock > 0 && want > stock) {
      toast(S.lang === "ar" ? "المتاح من المنتج ده " + arNum(stock) + " بس" : "Only " + stock + " available");
      if (line) line.qty = stock; else S.cart.push({ key, id, size: size || "", color: color || "", qty: stock });
      saveCart(); return false;
    }
    if (line) line.qty = want;
    else S.cart.push({ key, id, size: size || "", color: color || "", qty: Number(qty || 1) });
    saveCart(); return true;
  }
  function setQty(key, qty) {
    const l = S.cart.find((x) => x.key === key); if (!l) return;
    const p = product(l.id) || {};
    const stock = Number(p.stock || 0);
    let q = Math.max(0, Number(qty));
    if (stock > 0 && q > stock) { q = stock; toast(S.lang === "ar" ? "المتاح من المنتج ده " + arNum(stock) + " بس" : "Only " + stock + " available"); }
    l.qty = q; if (l.qty === 0) S.cart = S.cart.filter((x) => x.key !== key);
    saveCart();
  }
  const removeLine = (key) => { S.cart = S.cart.filter((x) => x.key !== key); saveCart(); };
  function cartLines() {
    return S.cart.map((l) => { const p = product(l.id) || {}; return { ...l, p, line: Number(p.price || 0) * l.qty }; });
  }
  function cartTotals(coupon) {
    const lines = cartLines();
    const sub = lines.reduce((n, l) => n + l.line, 0);
    const shipSet = S.settings.shipping != null && S.settings.shipping !== "" && S.settings.shippingConfirmed === true;
    const ship = shipSet ? Number(S.settings.shipping) : null;
    const freeOver = Number(S.settings.freeOver || 0);
    let shipCost = sub === 0 ? 0 : (ship === null ? null : (freeOver && sub >= freeOver ? 0 : ship));
    let disc = 0;
    if (coupon) {
      if (coupon.type === "percent") disc = Math.round(sub * Number(coupon.value) / 100);
      // كوبون الشحن بيصفّر الشحن بس — أي قيمة على الكوبون مش بتتخصم من تمن البضاعة
      else if (coupon.type === "shipping") disc = 0;
      else disc = Number(coupon.value || 0);
      disc = Math.min(disc, sub);
    }
    return { lines, sub, ship: shipCost, shipTbd: shipCost === null, disc, total: Math.max(0, sub + (shipCost || 0) - disc) };
  }

  /* ---------- favorites ---------- */
  const FAV_KEY = "pkw_favs_v1";
  function loadFavs() {
    let local = [];
    try { local = JSON.parse(localStorage.getItem(FAV_KEY) || "[]"); } catch (e) { local = []; }
    S.favs = Array.isArray(local) ? local : [];
    if (S.user) {
      db.collection("pkw_users").doc(S.user.uid).get().then((d) => {
        const server = (d.exists && Array.isArray(d.data().fav)) ? d.data().fav : [];
        // مفضلة الضيف بتنتقل لحسابه أول ما يسجل، ومفيش فقدان لأي عنصر
        const merged = Array.from(new Set(server.concat(S.favs)));
        S.favs = merged;
        localStorage.setItem(FAV_KEY, JSON.stringify(merged));
        if (merged.length !== server.length) db.collection("pkw_users").doc(S.user.uid).set({ fav: merged }, { merge: true }).catch(() => {});
        paint();
      }).catch(() => {});
    }
  }
  function toggleFav(id) {
    const i = S.favs.indexOf(id);
    if (i >= 0) S.favs.splice(i, 1); else S.favs.push(id);
    localStorage.setItem(FAV_KEY, JSON.stringify(S.favs));
    if (S.user) db.collection("pkw_users").doc(S.user.uid).set({ fav: S.favs }, { merge: true }).catch(() => {});
    paint();
  }

  /* ---------- orders ---------- */
  function orderCode() {
    const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let s = "";
    for (let i = 0; i < 8; i++) s += A[Math.floor(Math.random() * A.length)];
    return "PKW-" + s;
  }
  async function createOrder(data) {
    const code = orderCode();
    // شكل السطور مقفول: 20 سطر كتير على متجر صغير، وكل حقل بطول محدود
    const items = (data.items || []).slice(0, 20).map((i) => ({
      id: String(i.id || "").slice(0, 40),
      name: String(i.name || "").slice(0, 120),
      size: String(i.size || "").slice(0, 30),
      color: String(i.color || "").slice(0, 40),
      qty: Math.max(1, Math.min(50, Math.round(Number(i.qty) || 1))),
      price: Math.max(0, Number(i.price) || 0)
    }));
    const doc = {
      code, userId: S.user ? S.user.uid : null, customer: {
        name: String(data.name || "").slice(0, 60),
        phone: String(data.phone || "").slice(0, 20),
        address: String(data.address || "").slice(0, 300),
        gov: String(data.gov || "").slice(0, 40),
        notes: String(data.notes || "").slice(0, 300)
      },
      items: items, itemIds: items.map((i) => i.id),
      subtotal: data.subtotal, shipping: data.shipping, discount: data.discount,
      total: data.total, coupon: data.coupon || "", payment: data.payment || "cod",
      status: "new", createdAt: Date.now(), lang: S.lang
    };
    try {
      await db.collection("pkw_orders").doc(code).set(doc);
    } catch (e) {
      if (e && e.code === "permission-denied") {
        const ban = new Error("banned");
        ban.banMessage = "حسابك موقوف — كلّمنا على واتساب";
        throw ban;
      }
      throw e;
    }
    return doc;
  }
  /* ---------- كاتب الطلبات على السيرفر (فلاج) ----------
     لما ORDERS_WORKER يتحدد، الطلب بيروح للـWorker اللي بيحسب الأسعار والخصم من المستندات.
     لو الـWorker وقع أو رجّع خطأ سيرفر، بنكمل بالمسار القديم عشان المتجر مايقفش. */
  const ORDERS_WORKER = "https://panda-orders.bod01276461885.workers.dev";
  /* بصمة السلة: نفس المحتوى = نفس البصمة، عشان إعادة الإرسال ما تعملش طلب مكرر */
  function cartFingerprint(data) {
    const who = (S.user && S.user.uid) || String(data.phone || "");
    const parts = (data.items || []).map((i) => [i.id, i.size || "", i.color || "", Number(i.qty) || 1]).sort();
    const raw = JSON.stringify([who, parts, String(data.coupon || "").toUpperCase(), String(data.payment || "cod")]);
    let h = 5381;
    for (let i = 0; i < raw.length; i++) h = ((h * 33) ^ raw.charCodeAt(i)) >>> 0;
    return "I" + h.toString(36).toUpperCase();
  }
  async function submitOrder(data) {
    if (ORDERS_WORKER) {
      let idToken = null;
      try { if (S.user) idToken = await S.user.getIdToken(); } catch (e) {}
      const payload = {
        idem: cartFingerprint(data),
        idToken: idToken,
        uid: S.user ? S.user.uid : null,
        email: (S.user && S.user.email) || "",
        customer: { name: data.name, phone: data.phone, address: data.address, gov: data.gov, notes: data.notes || "" },
        items: (data.items || []).map((i) => ({ id: i.id, size: i.size, color: i.color, qty: i.qty })),
        coupon: data.coupon || "",
        payment: data.payment || "cod",
        lang: S.lang
      };
      try {
        const res = await fetch(ORDERS_WORKER.replace(/\/$/, "") + "/order", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
        });
        const out = await res.json().catch(() => ({}));
        if (res.ok && out && out.ok) return { id: out.code, code: out.code, server: true, subtotal: out.subtotal, shipping: out.shipping, discount: out.discount, total: out.total };
        // رفض مقصود من السيرفر (سعر/كوبون/مخزون): بنوصّله للعميل زي ما هو
        if (res.status === 400 || res.status === 403 || res.status === 409 || res.status === 429) {
          const e = new Error(out && out.reason ? out.reason : "الطلب مرفوض");
          e.reason = e.message;
          throw e;
        }
        console.warn("[orders] worker said", res.status, out);
      } catch (e) {
        if (e && e.reason) throw e;
        console.warn("[orders] worker unreachable, using the direct path", e);
      }
    }
    return createOrder(data);
  }

  async function trackOrder(code) {
    const c = String(code || "").trim().toUpperCase();
    const d = await db.collection("pkw_orders").doc(c).get();
    return d.exists ? { id: d.id, ...d.data() } : null;
  }
  async function myOrders() {
    if (!S.user) return [];
    const q = await db.collection("pkw_orders").where("userId", "==", S.user.uid).get();
    return q.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }
  async function getCoupon(code) {
    const c = String(code || "").trim().toUpperCase();
    if (!c) return null;
    const d = await db.collection("pkw_coupons").doc(c).get();
    if (!d.exists) return null;
    const v = d.data();
    if (v.active === false) return null;
    if (v.used === true) return null;
    // الكوبونات من اللوحة بتتخزن بـ startsAt/endsAt، واللي من العجلة بـ expires — الاتنين بيتحسبوا
    const now = Date.now();
    const ends = Number(v.endsAt || v.expires || 0);
    if (ends && ends < now) return null;
    const starts = Number(v.startsAt || 0);
    if (starts && starts > now) return null;
    return { id: d.id, ...v };
  }
  async function getReviews(pid) {
    try {
      const q = await db.collection("pkw_reviews").where("productId", "==", pid).get();
      return q.docs.map((d) => ({ id: d.id, ...d.data() }))
        .filter((r) => r.approved !== false)
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 20);
    } catch (e) { return []; }
  }
  async function addReview(pid, name, rating, text) {
    // التقييمات للحسابات بس (القواعد بتشترط تسجيل الدخول) — الزائر بيتقاله يسجل الأول
    if (!S.user) { const e = new Error("signin"); e.needSignIn = true; throw e; }
    // مراجعة واحدة لكل منتج لكل زائر: نفس الـid بيتمنع بيه التكرار في القواعد
    const who = S.user.uid.slice(0, 12);
    const docId = String(pid).slice(0, 40).replace(/[^A-Za-z0-9_-]/g, "") + "_" + who.replace(/[^A-Za-z0-9_-]/g, "");
    const key = "pkw_rv_" + docId;
    const last = Number(localStorage.getItem(key) || 0);
    if (Date.now() - last < 60000) throw new Error("استنى شوية قبل ما تبعت تقييم تاني");
    // «شراء موثق»: بنحسبها من طلبات نفس الحساب اللي فيها المنتج — مش بيانات اتصال، ومفيش تليفون أو عنوان في المراجعة
    let verified = false, orderId = "";
    if (S.user) {
      try {
        const mine = await myOrders();
        const hit = mine.find((o) => (o.items || []).some((i) => i.id === pid));
        if (hit) { verified = true; orderId = String(hit.code || hit.id || "").slice(0, 40); }
      } catch (e) {}
    }
    const doc = {
      productId: String(pid).slice(0, 40),
      name: String(name).slice(0, 60),
      rating: Math.max(1, Math.min(5, Number(rating) || 5)),
      text: String(text).slice(0, 800),
      createdAt: Date.now(),
      uid: S.user.uid,
      verified: verified,
    };
    if (orderId) doc.orderId = orderId;
    await db.collection("pkw_reviews").doc(docId).set(doc);
    localStorage.setItem(key, String(Date.now()));
  }
  function visitorId() {
    let v = localStorage.getItem("pkw_vid");
    if (!v) { v = "v" + Math.random().toString(36).slice(2, 10); localStorage.setItem("pkw_vid", v); }
    return v;
  }

  /* ---------- auth ---------- */
  function providerOf(u) {
    const list = (u && u.providerData) || [];
    for (const p of list) { if (/google/i.test((p && p.providerId) || "")) return "google"; }
    return "password";
  }
  /* صف المستخدم بيتكتب لحظة التسجيل نفسه، عشان إشعار «حساب جديد» يوصل في وقته.
     لو الصف موجود ما بنلمسوش (بنسجّل الـprovider بس لو ناقص). */
  async function ensureUserRow(u) {
    if (!u || !u.uid) return;
    try {
      const ref = db.collection("pkw_users").doc(u.uid);
      const snap = await ref.get();
      const prov = providerOf(u);
      if (snap.exists) {
        if (!(snap.data() || {}).provider) await ref.set({ provider: prov }, { merge: true });
        return;
      }
      await ref.set({ name: u.displayName || "", phone: "", provider: prov, createdAt: Date.now() }, { merge: true });
    } catch (e) { try { console.warn("[panda-users]", e && (e.code || e.name)); } catch (x) {} }
  }
  function onAuth(cb) { auth.onAuthStateChanged((u) => { S.user = u; ensureUserRow(u); loadFavs(); paint(); cb && cb(u); }); }
  const signIn = (email, pass) => auth.signInWithEmailAndPassword(email, pass);
  const signUp = (email, pass) => auth.createUserWithEmailAndPassword(email, pass);
  const signInGoogle = async () => {
    const prov = new firebase.auth.GoogleAuthProvider();
    try {
      return await auth.signInWithPopup(prov);
    } catch (e) {
      const c = (e && e.code) || "";
      if (/popup-blocked|operation-not-supported|web-storage-unsupported/i.test(c)) {
        return auth.signInWithRedirect(prov);
      }
      throw e;
    }
  };
  const googleRedirectResult = () => auth.getRedirectResult().catch(() => null);
  const signOut = () => auth.signOut();
  async function saveProfile(patch) {
    if (!S.user) return;
    await db.collection("pkw_users").doc(S.user.uid).set(patch, { merge: true });
  }
  async function getProfile() {
    if (!S.user) return null;
    const d = await db.collection("pkw_users").doc(S.user.uid).get();
    return d.exists ? d.data() : null;
  }
  async function getShip() {
    if (!S.user) return null;
    try { const d = await db.collection("pkw_users").doc(S.user.uid).get(); return d.exists ? (d.data().ship || null) : null; }
    catch (e) { return null; }
  }
  async function saveShip(v) {
    if (!S.user) return;
    await db.collection("pkw_users").doc(S.user.uid).set({ ship: v, shipUpdatedAt: Date.now() }, { merge: true });
  }
  async function clearShip() {
    if (!S.user) return;
    await db.collection("pkw_users").doc(S.user.uid).set({ ship: null, shipUpdatedAt: Date.now() }, { merge: true });
  }
  const isAdmin = () => !!(S.user && S.user.emailVerified && ["dshdljfs@gmail.com", "bod01276461885@gmail.com"].includes(S.user.email));

  /* ---------- ui ---------- */
  /* هوية المتجر: الاسم والشعار من إدارة الموقع (pkw_public/site) وبعدها إعدادات اللوحة، وأخيرًا الافتراضي */
  const siteOf = () => (S.site || {});
  const brandOf = () => (siteOf().brand || {});
  const storeName = () => String(brandOf().name_ar || S.settings.store_ar || "PANDA KIDS").trim();
  const storeNameEn = () => String(brandOf().name_en || S.settings.store_en || "KIDS WEAR").trim();
  const logoUrl = () => String(brandOf().logo || S.settings.logo || "assets/logo-panda.png").trim();
  const logo = (cls) => '<img src="' + esc(logoUrl()) + '" alt="' + esc(storeName()) + '" width="44" height="44">';
  const WA_NUMBER = "201207419368";
  const waNum = () => {
    let n = String((S.settings && S.settings.whatsapp) || WA_NUMBER).replace(/[^0-9]/g, "");
    if (n.length === 11 && n.charAt(0) === "0") n = "20" + n.slice(1);
    return n;
  };
  const waLink = (msg) => {
    const n = waNum();
    if (!n) return "";
    return "https://wa.me/" + n + "?text=" + encodeURIComponent(msg || "");
  };
  const FB_DEFAULT = "https://www.facebook.com/pandakids53";
  const IG_DEFAULT = "https://www.instagram.com/2pandamini";
  const TT_DEFAULT = "https://www.tiktok.com/@pandakidswear0";
  const fbUrl = () => String((S.settings || {}).facebook || FB_DEFAULT).trim();
  const igUrl = () => String((S.settings || {}).instagram || IG_DEFAULT).trim();
  const ttUrl = () => String((S.settings || {}).tiktok || TT_DEFAULT).trim();
  const waGeneral = () => waLink(S.lang === "ar"
    ? "أهلاً باندا كيدز وير، عايز أستفسر عن منتجاتكم"
    : "Hi Panda Kids Wear, I have a question about your products");
  const waProduct = (p) => waLink((S.lang === "ar" ? "أهلاً باندا كيدز وير، عايز أستفسر عن المنتج ده: " : "Hi Panda Kids Wear, I have a question about this product: ")
    + nm(p, "name") + "\n" + new URL(productUrl(p), location.href).href);
  const waOrder = (code) => waLink((S.lang === "ar" ? "أهلاً باندا كيدز وير، عايز أستفسر عن طلبي رقم " : "Hi Panda Kids Wear, I have a question about my order ")
    + code);
  function newsItems() {
    const st = S.settings || {};
    let list = Array.isArray(st.news) ? st.news : [];
    // توافق مع الإعداد القديم: نص الإعلان المفرد لسه بيتعرض كخبر واحد
    if (!list.length && String(st.announce || "").trim() && st.announceOn !== false) {
      list = [{ id: "legacy", text: st.announce, link: st.announceLink || "", on: true }];
    }
    const now = Date.now();
    /* التواريخ في اللوحة بتتكتب يوم/شهر/سنة من غير وقت — بتتحسب بتوقيت مصر مش UTC،
       وإلا الخبر اللي بيبدأ النهاردة بيتأجل ساعتين. */
    const when = (v) => {
      const t = String(v || "").trim();
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
      if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
      const p = Date.parse(t);
      return isNaN(p) ? 0 : p;
    };
    return list.filter((n) => n && n.on !== false && String(n.text || "").trim())
      .filter((n) => {
        const from = when(n.from);
        const to = n.to ? when(n.to) + 86399000 : 0;
        return (!from || now >= from) && (!to || now <= to);
      });
  }

  function announceBar() {
    if (/\/(admin|maintenance)(\.html)?$/.test(location.pathname.replace(/\/$/, ""))) return "";
    const st = S.settings || {};
    if (st.newsOn === false) return "";
    const items = newsItems();
    if (!items.length) return "";
    const safeLink = (l) => {
      const link = String(l || "").trim();
      return /^https?:\/\//i.test(link) || /^[a-z0-9-]+\.html/i.test(link) ? link : "";
    };
    const single = false; // حتى لو خبر واحد، بيتكرر بفاصل ويبقى متحرك
    const piece = (n) => {
      const link = safeLink(n.link);
      const txt = esc(String(n.text || "").trim());
      const inner = link
        ? `<a class="ann-item" href="${esc(link)}"${/^https?:/i.test(link) ? ' target="_blank" rel="noopener"' : ""}>${txt}</a>`
        : `<span class="ann-item">${txt}</span>`;
      return inner + (single ? "" : `<span class="ann-sep" aria-hidden="true">&#9670;</span>`);
    };
    const half = items.map(piece).join("");
    tickerSet = half;
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => startTicker(), 0);
    const badge = `<span class="ann-badge" aria-hidden="true"><i></i><b>${S.lang === "ar" ? "أخبار" : "NEWS"}</b></span>`;
    return `<div class="announce ticker${reduced ? " still" : ""}" role="region" aria-label="${S.lang === "ar" ? "أخبار المتجر" : "Store news"}">`
      + badge
      + `<div class="ann-viewport"><div class="ann-move">${half}${reduced ? "" : half}</div></div></div>`;
  }

  /* شريط أخبار متحرك: بيتحرك من اليمين للشمال بسرعة مقروءة، بيقف على اللمس، ويثبت لو الحركة متوقفة */
  let tickerSet = "";
  const TICKER_SPEED = 52; // بكسل في الثانية
  /* عدد النسخ بيتحسب من عرض نسخة واحدة ومن عرض الشريط، عشان الشريط يفضل مليان مهما كان الخبر قصير */
  function tickerDensity(bar) {
    const move = bar.querySelector(".ann-move");
    const viewport = bar.querySelector(".ann-viewport");
    if (!move || !viewport || !tickerSet) return;
    if (bar.classList.contains("still")) { move.innerHTML = tickerSet + tickerSet; return; }
    move.style.animationName = "none";
    move.innerHTML = tickerSet;                 // نسخة واحدة بس، عشان نقيس عرضها الحقيقي
    const setW = move.scrollWidth;
    if (!setW) { move.style.animationName = ""; return; }
    const vw = viewport.clientWidth || bar.clientWidth || 320;
    // الطول الكلي ناقص نسخة واحدة = مسافة اللفة، ولازم يغطي الشاشة كلها + نسخة زيادة للأمان
    const copies = Math.max(2, Math.ceil(vw / setW) + 2);
    // سرعة مقروءة: 52 بكسل/ث للخبر القصير، وبتزيد شوية للخبر الطويل عشان اللفة ما تبقاش بطيئة (سقف 80)
    const speed = setW <= 900 ? TICKER_SPEED : Math.min(80, TICKER_SPEED + (setW - 900) / 60);
    let html = "";
    for (let i = 0; i < copies; i++) html += tickerSet;
    move.innerHTML = html;
    move.style.setProperty("--shift", setW + "px");
    move.style.animationDuration = Math.max(2, setW / speed).toFixed(1) + "s";
    move.style.animationName = "";
    bar.dataset.speed = speed.toFixed(1);
    bar.dataset.copies = String(copies);
    bar.dataset.setw = String(Math.round(setW));
  }
  function startTicker() {
    const bar = document.querySelector(".announce.ticker");
    if (!bar) return;
    const move = bar.querySelector(".ann-move");
    if (!move) return;
    tickerDensity(bar);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => tickerDensity(bar));
    let rt = 0;
    window.addEventListener("resize", () => {
      clearTimeout(rt);
      rt = setTimeout(() => tickerDensity(bar), 150);
    });
    const pause = () => bar.classList.add("paused");
    const play = () => bar.classList.remove("paused");
    bar.addEventListener("mouseenter", pause);
    bar.addEventListener("mouseleave", play);
    bar.addEventListener("touchstart", pause, { passive: true });
    bar.addEventListener("touchend", play);
    bar.addEventListener("touchcancel", play);
    bar.addEventListener("focusin", pause);
    bar.addEventListener("focusout", play);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) pause(); else play();
    });
  }
  function fitAnnounce() {
    document.querySelectorAll(".announce").forEach((bar) => {
      const track = bar.querySelector(".ann-track");
      if (!track) return;
      const over = track.scrollWidth > bar.clientWidth + 4;
      bar.classList.toggle("scroll", over);
      if (over) {
        const secs = Math.max(8, Math.min(24, track.scrollWidth / 38));
        track.style.animationDuration = secs + "s";
      } else track.style.animationDuration = "";
    });
  }
  window.addEventListener("resize", fitAnnounce);

  // لينك العجلة في الهيدر بيتبع إعدادات العجلة نفسها: مخفية أو مقفولة أو مفيش جائزة مفعّلة = مفيش لينك
  // الظهور بقى بإخفاء العجلة بس: العجلة المقفولة أو بره وقتها أو من غير جوايز لسه بتظهر،
  // والصفحة نفسها بتقول للعميل إنها متوقفة — «إخفاء العجلة» هو اللي بيشيل اللينك والزر
  const wheelOn = () => !!(S.wheel && S.wheel.hidden !== true);
  // صفحة العجلة موجودة في جذر الموقع بس، فلازم لينك صح من صفحات /en
  const wheelHref = () => (S.lang === "ar" ? "wheel.html" : "../wheel.html");
  function loadWheelState() {
    return db.collection("pkw_wheel_config").doc("main").get()
      .then((d) => { S.wheel = d.exists ? d.data() : null; })
      .catch(() => { S.wheel = null; })
      .then(() => {
        S.wheelPrizes = 0;
        return db.collection("pkw_wheel_prizes").get()
          .then((snap) => { S.wheelPrizes = snap.docs.filter((x) => x.data().active !== false).length; })
          .catch(() => { S.wheelPrizes = 0; });
      })
      .then(() => { paint(); });
  }
  function header(active) {
    const el = document.getElementById("app-header"); if (!el) return;
    let items = [["home", "index.html", t("home")], ["shop", "shop.html", t("shop")], ["wardrobe", "wardrobe.html", S.lang === "ar" ? "دولاب باندا الذكي" : "Smart Wardrobe"]];
    if (wheelOn()) items.push(["wheel", wheelHref(), S.lang === "ar" ? "عجلة الحظ" : "Lucky Wheel"]);
    items.push(["auctions", "auctions.html", S.lang === "ar" ? "مزادات PANDA" : "PANDA Auctions"]);
    items.push(["cats", "shop.html#cats", t("cats")], ["about", "about.html", t("about")], ["contact", "contact.html", t("contact")]);
    const hiddenNav = (siteOf().nav && Array.isArray(siteOf().nav.hide)) ? siteOf().nav.hide : [];
    items = items.filter((it) => hiddenNav.indexOf(it[0]) < 0);
    el.innerHTML = `
    ${announceBar()}
    <header class="site"><div class="wrap hd">
      <a class="brand" href="index.html">${logo()}<span>${esc(storeName())}<small>${esc(storeNameEn())}</small></span></a>
      <nav class="main" id="nav">${items.map(([, h, l]) => `<a href="${h}" class="${active === h ? "active" : ""}">${l}</a>`).join("")}
        <a href="account.html">${t("myAccount")}</a></nav>
      <form class="hd-search" id="hdSearch" role="search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input id="hdQ" type="search" placeholder="${t("search")}" aria-label="${t("search")}" autocomplete="off"></form>
      <div class="hd-actions">
        <a class="wardrobe-btn" href="wardrobe.html" aria-label="${S.lang === "ar" ? "دولابي — احفظ القطع" : "My wardrobe — save pieces"}"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="7.4" cy="5.6" r="2.5"/><circle cx="16.6" cy="5.6" r="2.5"/><circle cx="12" cy="13" r="7"/><circle cx="9.6" cy="12" r="1.15" fill="currentColor" stroke="none"/><circle cx="14.4" cy="12" r="1.15" fill="currentColor" stroke="none"/><path d="M12 15.4v.9"/></svg><b>${S.lang === "ar" ? "دولابي" : "My Wardrobe"}</b></a>
        <button class="lang-toggle" id="langBtn" aria-label="${S.lang === "ar" ? "English" : "العربية"}">${S.lang === "ar" ? "EN" : "AR"}</button>
        <a class="icon-btn" href="shop.html" aria-label="${t("search")}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg></a>
        <a class="icon-btn" href="account.html#favs" aria-label="${t("favorites")}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20s-7-4.4-7-9.3A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 7 3.7C19 15.6 12 20 12 20z"/></svg><span class="badge hide" id="favBadge"></span></a>
        <a class="icon-btn" href="cart.html" aria-label="${t("cart")}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 7h12l-1.2 12H7.2z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg><span class="badge hide" id="cartBadge">0</span></a>
        <button class="icon-btn menu-btn" id="menuBtn" aria-label="menu"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
      </div>
    </div>
      <div class="hd-search-m"><form id="hdSearchM" role="search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input id="hdQM" type="search" placeholder="${t("search")}" aria-label="${t("search")}" autocomplete="off"></form></div>
    </header>`;
    const hdForm = document.getElementById("hdSearch");
    if (hdForm) hdForm.onsubmit = (e) => {
      e.preventDefault();
      const v = (document.getElementById("hdQ").value || "").trim();
      location.href = "shop.html" + (v ? "?q=" + encodeURIComponent(v) : "");
    };
    wireSuggest("hdQ", "hdSearch");
    wireSuggest("hdQM", "hdSearchM");
    const mForm = document.getElementById("hdSearchM");
    if (mForm) mForm.onsubmit = (e) => {
      e.preventDefault();
      const v = (document.getElementById("hdQM").value || "").trim();
      location.href = "shop.html" + (v ? "?q=" + encodeURIComponent(v) : "");
    };
    document.getElementById("menuBtn").onclick = () => document.getElementById("nav").classList.toggle("open");
    const shareBtn = document.getElementById("shareStore");
    if (shareBtn) shareBtn.onclick = async () => {
      const url = location.origin + location.pathname.replace(/[^/]*$/, "") ;
      const data = { title: "Panda Kids Wear", text: S.lang === "ar" ? "متجر باندا كيدز وير — ملابس أطفال بخامات مريحة وتصميم أنيق" : "Panda Kids Wear - comfortable, thoughtfully designed kids clothing", url: url };
      try {
        if (navigator.share) { await navigator.share(data); return; }
        await navigator.clipboard.writeText(url);
        toast(S.lang === "ar" ? "لينك المتجر اتنسخ" : "Store link copied");
      } catch (e) {}
    };
    document.getElementById("langBtn").onclick = () => {
      const toEn = S.lang === "ar";
      const file = location.pathname.split("/").pop() || "index.html";
      if (window.PKW_FORCE_LANG) {
        // إحنا في النسخة الإنجليزية: نرجع للعربية
        location.href = "../" + file + location.search;
        return;
      }
      if (toEn) { location.href = "en/" + file + location.search; return; }
      setLang("ar");
    };
  }
  function footer() {
    const el = document.getElementById("app-footer"); if (!el) return;
    const wa = waLink(S.lang === "ar" ? "أهلاً، عايز أستفسر عن منتج من باندا كيدز وير" : "Hi, I have a question about Panda Kids Wear");
    el.innerHTML = `
    <footer class="site"><div class="wrap">
      <div class="f-grid">
        <div>
          <div class="f-brand">${logo()}<span class="f-mark">${esc(storeNameEn() || storeName())}</span></div>
          <p class="f-note">${S.lang === "ar" ? "ملابس أطفال بتصميم فخم وخامات قطنية مريحة، من أول يوم لطفلك لحد أول يوم مدرسة." : "Premium kids clothing in soft cotton, from baby's first day to the first day of school."}</p>
        </div>
        <div><h4>${t("shop")}</h4>${S.cats.slice(0, 6).map((c) => `<a href="cat-${c.id}.html">${esc(nm(c, "name"))}</a>`).join("")}</div>
        <div><h4>${S.lang === "ar" ? "روابط" : "Links"}</h4>
          <a href="about.html">${t("about")}</a><a href="contact.html">${t("contact")}</a>
          <a href="returns.html">${S.lang === "ar" ? "سياسة الاستبدال والاسترجاع" : "Returns policy"}</a>
          <a href="privacy.html">${S.lang === "ar" ? "سياسة الخصوصية" : "Privacy policy"}</a>
          <a href="account.html">${t("myAccount")}</a></div>
        <div><h4>${t("contact")}</h4>
          ${wa ? `<div class="soc-row"><a class="soc" href="${esc(fbUrl())}" target="_blank" rel="noopener" aria-label="Facebook"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.91h2.54V9.85c0-2.5 1.49-3.89 3.77-3.89 1.09 0 2.23.2 2.23.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56v1.88h2.78l-.44 2.91h-2.34V22c4.78-.76 8.45-4.92 8.45-9.94z"/></svg></a><span class="soc-lbl">Facebook</span></div>` : ""}
        ${igUrl() ? `<div class="soc-row"><a class="soc" href="${esc(igUrl())}" target="_blank" rel="noopener" aria-label="Instagram"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r="1.1" fill="currentColor" stroke="none"/></svg></a><span class="soc-lbl">Instagram</span></div>` : ""}
        ${ttUrl() ? `<div class="soc-row"><a class="soc" href="${esc(ttUrl())}" target="_blank" rel="noopener" aria-label="TikTok"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.5 3h-2.6v11.4a2.4 2.4 0 1 1-1.9-2.35V9.4a5 5 0 1 0 4.5 4.97V8.9a5.6 5.6 0 0 0 3.3 1.06V7.4a3.1 3.1 0 0 1-3.3-3.1z"/></svg></a><span class="soc-lbl">TikTok</span></div>` : ""}
        ${wa ? `<div class="soc-row"><a class="soc" href="${waGeneral()}" target="_blank" rel="noopener" aria-label="WhatsApp"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.04 2c-5.5 0-9.96 4.46-9.96 9.96 0 1.76.46 3.42 1.27 4.86L2 22l5.3-1.32a9.9 9.9 0 0 0 4.74 1.2c5.5 0 9.96-4.46 9.96-9.96S17.54 2 12.04 2zm0 18.1c-1.53 0-2.96-.42-4.18-1.14l-.3-.18-3.1.77.8-3.02-.2-.31a8.1 8.1 0 0 1-1.25-4.36c0-4.5 3.66-8.15 8.16-8.15s8.15 3.65 8.15 8.15-3.65 8.24-8.08 8.24zm4.5-6.1c-.25-.13-1.47-.72-1.7-.8-.23-.09-.4-.13-.56.12-.17.25-.64.8-.79.96-.14.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.38-1.72-.15-.25-.02-.39.11-.51.11-.11.25-.29.37-.43.12-.15.16-.25.25-.42.08-.17.04-.31-.02-.44-.06-.12-.56-1.35-.77-1.85-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.44.06-.67.31-.23.25-.88.86-.88 2.1s.9 2.44 1.03 2.61c.12.17 1.77 2.7 4.29 3.79.6.26 1.06.41 1.43.53.6.19 1.15.16 1.58.1.48-.07 1.47-.6 1.68-1.18.21-.58.21-1.08.15-1.18-.06-.11-.23-.17-.48-.3z"/></svg></a><span class="soc-lbl">${S.lang === "ar" ? "واتساب المتجر" : "Store WhatsApp"}</span></div>` : ""}
        <button class="soc-row share-row" id="shareStore" type="button"><span class="soc" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg></span><span class="soc-lbl">${S.lang === "ar" ? "شارك المتجر" : "Share the store"}</span></button>
          <p class="f-note">${S.lang === "ar" ? "الدفع عند الاستلام متاح — والشحن بيتأكد معاك قبل التسليم." : "Cash on delivery available - shipping is confirmed with you before delivery."}</p>
          <div class="pay"><span>${t("cod")}</span>${(S.settings.payments && S.settings.payments.wallet && String(S.settings.walletNumber||"").replace(/[^0-9]/g,"").length >= 10) ? "<span>" + (S.lang === "ar" ? "فودافون كاش" : "Vodafone Cash") + "</span>" : ""}</div>
        </div>
      </div>
      <div class="f-bottom"><span>© ${new Date().getFullYear()} Panda Kids Wear — ${S.lang === "ar" ? "كل الحقوق محفوظة" : "All rights reserved"}</span>
      <span>${S.lang === "ar" ? "صنع في مصر" : "Made in Egypt"}</span></div>
    </div></footer>
    <a class="wa-fab" href="${waGeneral()}" target="_blank" rel="noopener" aria-label="WhatsApp"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.04 2c-5.5 0-9.96 4.46-9.96 9.96 0 1.76.46 3.42 1.27 4.86L2 22l5.3-1.32a9.9 9.9 0 0 0 4.74 1.2c5.5 0 9.96-4.46 9.96-9.96S17.54 2 12.04 2zm0 18.1c-1.53 0-2.96-.42-4.18-1.14l-.3-.18-3.1.77.8-3.02-.2-.31a8.1 8.1 0 0 1-1.25-4.36c0-4.5 3.66-8.15 8.16-8.15s8.15 3.65 8.15 8.15-3.65 8.24-8.08 8.24zm4.5-6.1c-.25-.13-1.47-.72-1.7-.8-.23-.09-.4-.13-.56.12-.17.25-.64.8-.79.96-.14.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.38-1.72-.15-.25-.02-.39.11-.51.11-.11.25-.29.37-.43.12-.15.16-.25.25-.42.08-.17.04-.31-.02-.44-.06-.12-.56-1.35-.77-1.85-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.44.06-.67.31-.23.25-.88.86-.88 2.1s.9 2.44 1.03 2.61c.12.17 1.77 2.7 4.29 3.79.6.26 1.06.41 1.43.53.6.19 1.15.16 1.58.1.48-.07 1.47-.6 1.68-1.18.21-.58.21-1.08.15-1.18-.06-.11-.23-.17-.48-.3z"/></svg></a>
    <div class="mob-bar">
      <a href="index.html" class="${location.pathname.endsWith("index.html") || location.pathname.endsWith("/") ? "on" : ""}"><svg style="width:22px;height:22px;color:var(--gold3)" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 11l8-7 8 7v9H4z"/></svg><span>${t("home")}</span></a>
      <a href="shop.html"><svg style="width:22px;height:22px;color:var(--gold3)" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 8h14l-1 12H6z"/><path d="M9 8a3 3 0 0 1 6 0"/></svg><span>${t("shop")}</span></a>
      <a href="cart.html"><svg style="width:22px;height:22px;color:var(--gold3)" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="9" cy="19" r="1.6"/><circle cx="17" cy="19" r="1.6"/><path d="M3 5h2l2 10h11l2-7H6"/></svg><span>${t("cart")}</span></a>
      <a href="account.html"><svg style="width:22px;height:22px;color:var(--gold3)" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="8" r="3.4"/><path d="M5 20a7 7 0 0 1 14 0"/></svg><span>${t("myAccount")}</span></a>
    </div>`;
  }

  function slugify(str) {
    return String(str || "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }
  function productUrl(p) {
    // صفحات الـslug الثابتة كانت للكتالوج القديم بس، فالمنتجات الجديدة بتفتح من product.html بالـid
    return "product.html?id=" + encodeURIComponent(p.id);
  }
  function altText(p) {
    return ((p.name_ar || "") + " — " + (p.name_en || "")).trim();
  }
  // حالة المخزون: صفر أو أقل = خلص، من ١ لـ٥ = آخر كام قطعة، غير كده متوفر من غير أرقام
  const arNum = (n) => (S.lang === "ar" ? String(n).replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]) : String(n));
  function soldOut(p) { return Number((p || {}).stock || 0) <= 0; }
  function stockLabel(p) {
    const n = Number((p || {}).stock || 0);
    if (n <= 0) return S.lang === "ar" ? "خلص من المخزون" : "Sold out";
    if (n <= 5) return S.lang === "ar" ? "آخر " + arNum(n) + (n === 1 ? " قطعة" : " قطع") : "Only " + n + " left";
    return t("inStock");
  }
  /* اقتراحات بحث من كتالوج المتجر نفسه (مفيش أي خدمة خارجية) */
  function wireSuggest(inputId, formId) {
    const inp = document.getElementById(inputId);
    const form = document.getElementById(formId);
    if (!inp || !form) return;
    let box = null;
    const close = () => { if (box) { box.remove(); box = null; } };
    const paintList = () => {
      const q = (inp.value || "").trim().toLowerCase();
      close();
      if (q.length < 2) return;
      const list = (S.products || []).filter((p) => {
        const a = String(nm(p, "name") || "").toLowerCase();
        const b = String(p.name_en || "").toLowerCase();
        return a.includes(q) || b.includes(q);
      }).slice(0, 6);
      if (!list.length) return;
      box = document.createElement("div");
      box.className = "hd-sug";
      box.innerHTML = list.map((p) => `<a href="${productUrl(p)}"><img src="${esc((p.images || [])[0] || "")}" alt=""><span>${esc(nm(p, "name"))}</span><b>${money(p.price)}</b></a>`).join("");
      form.appendChild(box);
    };
    inp.addEventListener("input", paintList);
    inp.addEventListener("blur", () => setTimeout(close, 150));
    inp.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  }

  function card(p) {
    const out = soldOut(p);
    const oldP = Number(p.oldPrice || 0) > Number(p.price || 0) ? Number(p.oldPrice) : 0;
    const tag = out ? `<span class="tag sold">${S.lang === "ar" ? "خلص من المخزون" : "SOLD OUT"}</span>`
      : (p.featured ? `<span class="tag new">⭐ ${S.lang === "ar" ? "مميز" : "FEATURED"}</span>`
      : (p.badge === "new" ? `<span class="tag new">${S.lang === "ar" ? "جديد" : "NEW"}</span>` : ""));
    const isFav = S.favs.includes(p.id);
    return `<article class="card">
      <a class="thumb" href="${productUrl(p)}">${tag}
        <img src="${esc((p.images || [])[0] || "")}" alt="${esc(altText(p))}" loading="lazy"></a>
      <button class="fav ${isFav ? "on" : ""}" data-fav="${esc(p.id)}" aria-label="${isFav ? "إزالة من المفضلة" : "إضافة للمفضلة"}" aria-pressed="${isFav ? "true" : "false"}"><svg viewBox="0 0 24 24" fill="currentColor" class="h-on" aria-hidden="true"><path d="M12 20.9S3.4 15.9 3.4 9.9A4.9 4.9 0 0 1 12 6.6a4.9 4.9 0 0 1 8.6 3.3c0 6-8.6 11-8.6 11z"/></svg><svg class="h-off" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M12 20.4S3.9 15.6 3.9 9.9A4.6 4.6 0 0 1 12 6.9a4.6 4.6 0 0 1 8.1 3c0 5.7-8.1 10.5-8.1 10.5z"/></svg></button>
      <div class="body">
        <span class="cat-lbl">${esc(catName(p.cat))}</span>
        <h3><a href="${productUrl(p)}">${esc(nm(p, "name"))}</a></h3>
        <div class="price"><b>${money(p.price)}</b>${oldP ? ` <s class="muted" style="font-weight:600">${money(oldP)}</s>` : ""}</div>
        <button class="add" data-add="${esc(p.id)}"${out ? " disabled" : ""}>${out ? (S.lang === "ar" ? "خلص من المخزون" : "Sold out") : t("add")}</button>
      </div></article>`;
  }
  function bindCards(root) {
    (root || document).querySelectorAll("[data-add]").forEach((b) => {
      b.onclick = (e) => {
        e.preventDefault();
        const p = product(b.dataset.add); if (!p) return;
        const size = (p.sizes || [])[Math.min(1, (p.sizes || []).length - 1)] || "";
        const color = (p.colors || [])[0] ? p.colors[0].name_ar : "";
        addToCart(p.id, size, color, 1);
        toast(t("added") + " ✓");
      };
    });
    (root || document).querySelectorAll("[data-fav]").forEach((b) => {
      b.onclick = (e) => { e.preventDefault(); toggleFav(b.dataset.fav); };
    });
  }
  function paint() {
    document.documentElement.lang = S.lang;
    // الهيدر بيعيد رسمه بعد تحميل الإعدادات، عشان الشريط/الشعار يظهروا بالبيانات الحقيقية
    if (S.ready && document.getElementById("app-header")) header(location.pathname.split("/").pop() || "index.html");
    document.documentElement.dir = S.lang === "ar" ? "rtl" : "ltr";
    document.body.dir = S.lang === "ar" ? "rtl" : "ltr";
    paintCartBadge();
    syncGiftFab();
    document.querySelectorAll("[data-t]").forEach((n) => {
      const v = (T[S.lang] || T.ar)[n.dataset.t];
      if (v != null && typeof v === "string") n.textContent = v;
    });
    applySite();
    if (typeof window.pagePaint === "function") window.pagePaint();
  }

  /* ---------- إدارة الموقع: ألوان، هوية، هيرو، إظهار/إخفاء أقسام ---------- */
  const THEMES = {
    gold:  { gold: "#C9A227", gold2: "#E7C873", gold3: "#8E6F16", ink: "#0B0B0B", cream: "#FBF7F0", cream2: "#F4EDE1", line: "#E7DECD" },
    black: { gold: "#D4AF37", gold2: "#EFD9A0", gold3: "#A98420", ink: "#000000", cream: "#F6F6F6", cream2: "#EDEDED", line: "#E0E0E0" },
    green: { gold: "#1F7A4D", gold2: "#4FB183", gold3: "#155C39", ink: "#0C1A13", cream: "#F5FBF7", cream2: "#E9F5EE", line: "#D8EADF" },
    blue:  { gold: "#1F5FA8", gold2: "#4E8FD0", gold3: "#17457A", ink: "#0B1220", cream: "#F5F8FC", cream2: "#E9EFF7", line: "#D9E2EE" },
    rose:  { gold: "#C2185B", gold2: "#E85C8E", gold3: "#93123F", ink: "#1A0B12", cream: "#FDF6F8", cream2: "#F8EAEF", line: "#F0D9E1" },
    brown: { gold: "#8E6F16", gold2: "#B8923A", gold3: "#6B5310", ink: "#141109", cream: "#FAF6EC", cream2: "#F2EBDA", line: "#E6DCC5" }
  };
  function applySite() {
    const st = siteOf();
    const th = st.theme || {};
    const preset = THEMES[th.key];
    const root = document.documentElement.style;
    if (preset) Object.keys(preset).forEach((k) => root.setProperty("--" + k, preset[k]));
    /* رجوع الثيم للأساسي لازم يشيل ألوان البرست اللي اتطبقت قبل كده (من الكاش) */
    else ["gold", "gold2", "gold3", "ink", "cream", "cream2", "line"].forEach((k) => root.removeProperty("--" + k));
    if (th.radius === "sharp") { root.setProperty("--r", "8px"); root.setProperty("--r-sm", "6px"); }
    else if (th.radius === "soft") { root.setProperty("--r", "26px"); root.setProperty("--r-sm", "16px"); }
    else { root.removeProperty("--r"); root.removeProperty("--r-sm"); }
    const hero = st.hero || {};
    const line = document.querySelector(".hero-line");
    if (line && String(hero.title || "").trim()) line.textContent = String(hero.title).trim();
    const sub = document.getElementById("heroSub");
    if (sub) {
      const txt = String(hero.sub || "").trim();
      sub.textContent = txt;
      sub.classList.toggle("hide", !txt);
    }
    const cta = document.querySelector(".hero-cta a");
    if (cta) {
      if (String(hero.btn || "").trim()) cta.textContent = String(hero.btn).trim();
      if (String(hero.link || "").trim()) cta.href = String(hero.link).trim();
    }
    const ph = document.querySelector(".hero-photo");
    if (ph && String(hero.image || "").trim()) { ph.src = String(hero.image).trim(); ph.removeAttribute("srcset"); }
    const mb = document.getElementById("mbName");
    if (mb) mb.textContent = storeName();
    const mbEn = document.querySelector(".mascot-band .mb-en");
    if (mbEn) mbEn.textContent = storeNameEn();
    const mbSub = document.querySelector(".mascot-band .mb-sub");
    if (mbSub && String(brandOf().tagline || S.settings.desc_ar || "").trim()) mbSub.textContent = String(brandOf().tagline || S.settings.desc_ar).trim();
    const hidden = (st.home && Array.isArray(st.home.hide)) ? st.home.hide : [];
    hidden.forEach((id) => { const el = document.getElementById(id); if (el) el.classList.add("hide"); });
  }
  function paintCartBadge() {
    const b = document.getElementById("cartBadge"); if (!b) return;
    const n = cartCount(); b.textContent = n; b.classList.toggle("hide", n === 0);
    const f = document.getElementById("favBadge");
    if (f) { f.textContent = S.favs.length; f.classList.toggle("hide", !S.favs.length); }
  }
  // زر الهدية العائم: نفس شرط لينك الهيدر بالظبط (العجلة مفعّلة، مش مخفية، وفيه جائزة واحدة على الأقل)
  function syncGiftFab() {
    const page = document.body.dataset.page || "";
    const here = (location.pathname.split("/").pop() || "").toLowerCase();
    const show = wheelOn() && page !== "admin" && page !== "maintenance" && here !== "wheel.html";
    let el = document.getElementById("giftFab");
    if (!show) {
      if (el) el.remove();
      document.body.classList.remove("has-gift");
      return;
    }
    if (el) return;
    el = document.createElement("a");
    el.id = "giftFab";
    el.className = "gift-fab";
    el.href = wheelHref();
    el.setAttribute("aria-label", S.lang === "ar" ? "عجلة الحظ - جرب حظك واكسب هدية" : "Lucky Wheel - spin and win a prize");
    el.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.2 11h15.6v8.6H4.2z"/><path d="M2.8 7.6h18.4V11H2.8z"/><path d="M12 7.6v12"/><path d="M12 7.6C10.7 4.7 9.5 3.6 8.1 3.6a2.2 2.2 0 0 0 0 4.4"/><path d="M12 7.6c1.3-2.9 2.5-4 3.9-4a2.2 2.2 0 0 1 0 4.4"/></svg>';
    document.body.appendChild(el);
    document.body.classList.add("has-gift");
  }
  function setLang(l) { S.lang = l; localStorage.setItem("pkw_lang", l); header(document.body.dataset.page === "home" ? "index.html" : (document.body.dataset.page || "") + ".html"); footer(); paint(); }
  let toastTimer;
  function toast(msg) {
    let el = document.querySelector(".toast");
    if (!el) { el = document.createElement("div"); el.className = "toast"; document.body.appendChild(el); }
    el.textContent = msg; el.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
  }
  const govs = ["القاهرة","الجيزة","الإسكندرية","الدقهلية","الشرقية","المنوفية","القليوبية","البحيرة","الغربية","بورسعيد","دمياط","الإسماعيلية","السويس","كفر الشيخ","الفيوم","بني سويف","المنيا","أسيوط","سوهاج","قنا","الأقصر","أسوان","البحر الأحمر","الوادي الجديد","مطروح","شمال سيناء","جنوب سيناء"];

  async function bootShell(page) {
    googleRedirectResult();
    loadCart(); loadFavs(); header(page); footer(); paint();
    loadWheelState();
    return S;
  }

  async function isStaff() {
    if (!S.user) return null;
    if (isAdmin()) return { owner: true, perms: ["*"] };
    try {
      const d = await db.collection("pkw_staff").doc(String(S.user.email || "").toLowerCase()).get();
      if (d.exists && d.data().active !== false) return { owner: false, perms: d.data().perms || [] };
    } catch (e) {}
    return null;
  }
  function maintenanceGate(page) {
    if (!page || page === "admin" || page === "maintenance") return;
    /* لو الإعدادات جاية من كاش قديم مش من الشبكة، مش بنقفل المتجر على الزائر */
    if (S.settingsFromNetwork !== true) return;
    if (!(S.settings && S.settings.maintenance === true)) return;
    Promise.resolve(isStaff()).then((st) => {
      if (!st) location.replace("maintenance.html");
    });
  }
  async function boot(page) {
    googleRedirectResult();
    loadCart(); loadFavs(); header(page); footer(); paint();
    await loadCatalog();
    await loadWheelState();
    maintenanceGate(page);
    return S;
  }

  return { S, t, nm, money, esc, asset, fixMedia, stars, boot, bootShell, loadCatalog, header, footer, paint, setLang, toast,
    productUrl, altText, card, bindCards, product, addToCart, setQty, removeLine, cartLines, cartTotals, cartCount, saveCart, loadWheelState, wheelOn, stockLabel, soldOut, arNum,
    favs: () => S.favs, toggleFav, createOrder, submitOrder, trackOrder, myOrders, getCoupon, getReviews, addReview,
    onAuth, signIn, signUp, signInGoogle, googleRedirectResult, signOut, saveProfile, getProfile, getShip, saveShip, clearShip, isAdmin, waLink, waGeneral, waProduct, waOrder, waNum, isStaff, govs, catName, db, auth };
})();
try { window.PKW = PKW; } catch (e) {}



/* ===== شخصية الباندا العائمة — الإعدادات من pkw_public/config.panda (البوت بيكتبها) ===== */
(function () {
  function seasonText(p) {
    const list = Array.isArray(p.seasonal) ? p.seasonal : [];
    const now = new Date();
    const md = String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0");
    for (const it of list) {
      const from = String(it.from || "").slice(5) || "01-01";
      const to = String(it.to || "").slice(5) || "12-31";
      const inside = from <= to ? (md >= from && md <= to) : (md >= from || md <= to);
      if (inside && it.text) return it.text;
    }
    return "";
  }
  function mount() {
    const cfg = (window.PKW && PKW.S && PKW.S.settings) || {};
    const p = cfg.panda || {};
    if (p.on !== true) return;
    if (document.querySelector(".pkw-panda")) return;
    let hidden = false;
    try { hidden = sessionStorage.getItem("pkw_panda_x") === "1"; } catch (e) {}
    if (hidden) return;
    const lang = (PKW.S && PKW.S.lang) || "ar";
    const msg = seasonText(p) || p.greeting || (lang === "ar" ? "أهلاً بيك في باندا 🐼" : "Welcome to Panda 🐼");
    const el = document.createElement("div");
    el.className = "pkw-panda " + (p.position === "left" ? "left" : "right") + (p.size === "small" ? " small" : p.size === "large" ? " large" : "") + (p.animate === false ? "" : " anim");
    el.innerHTML = '<img class="pp-img" src="' + ((PKW.S && PKW.S.site && PKW.S.site.brand && PKW.S.site.brand.logo) || "assets/logo-panda.png") + '" alt="Panda">' +
      '<div class="pp-bub"><span class="pp-tx"></span><button class="pp-x" aria-label="إغلاق">✕</button></div>';
    el.querySelector(".pp-tx").textContent = msg;
    el.querySelector(".pp-x").onclick = function () { el.remove(); try { sessionStorage.setItem("pkw_panda_x", "1"); } catch (e) {} };
    const img = el.querySelector(".pp-img");
    /* على الموبايل بنبدأ بالأفاتار لوحده عشان الكلام ما يغطيش زرار الشراء، والدوسة بتفتحه وتقفله */
    if (window.innerWidth <= 480) el.classList.add("collapsed");
    img.onclick = function () {
      if (window.innerWidth <= 480) el.classList.toggle("collapsed");
      if (p.sound !== true) return;
      try {
        const a = new Audio("assets/audio/" + (lang === "ar" ? "welcome-ar.mp3" : "welcome-en.mp3"));
        a.play().catch(function () {});
      } catch (e) {}
    };
    document.body.appendChild(el);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(mount, 800); });
  else setTimeout(mount, 800);
})();
