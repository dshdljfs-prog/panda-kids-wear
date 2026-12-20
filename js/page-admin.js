/* لوحة تحكم المتجر — كل البيانات من نفس قاعدة بيانات المتجر، وأي تغيير بيظهر للزوار فورًا.
   الحماية الحقيقية في قواعد Firestore: المالك (allowlist) أو موظف مسجّل في pkw_staff بصلاحيات محددة. */
const DB = PKW.db;
const ALL = ["dashboard", "products", "orders", "customers", "coupons", "banners", "settings", "staff", "logs"];
const BUILD = "2026-12-19 02:00";
let tab = ((location.hash || "").slice(1)) || sessionStorage.getItem("pkw_tab") || "dashboard";
let unlocked = false;
let ME = { owner: false, staff: false, perms: [], email: "" };
// أسعار التكلفة بقت في pkw_costs (مش على المنتج) عشان هامش الربح مايبقاش مقروء للعامة
let COSTS = {};
async function loadCosts() {
  try {
    const q = await DB.collection("pkw_costs").get();
    COSTS = {};
    q.docs.forEach((d) => { COSTS[d.id] = Number((d.data() || {}).cost || 0); });
  } catch (e) { COSTS = {}; }
}

const root = () => document.getElementById("root");
async function sha(t) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
const can = (k) => { if (k === "reports") k = "orders"; return ME.owner || ME.perms.includes(k); };

/* ---------- الدخول ---------- */
function gateView(msg) {
  root().innerHTML = `<div class="gate"><div class="panel">
    <div class="lock"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" style="width:26px;height:26px;color:var(--gold3)"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></div>
    <h3 style="margin:0 0 6px;text-align:center">دخول الإدارة</h3>
    <p class="muted" style="font-size:13px;text-align:center;margin:0 0 16px">الصفحة دي لصاحب المتجر وفريقه بس.</p>
    <button class="btn btn-gold" id="g" style="width:100%">تسجيل الدخول بحساب جوجل</button>
    <p class="muted center" style="font-size:12px;margin:14px 0 8px">أو دخول موظف بالإيميل</p>
    <div class="field"><input id="e" type="email" placeholder="إيميل الموظف" autocomplete="username"></div>
    <div class="field"><input id="p" type="password" placeholder="كلمة السر" autocomplete="current-password"></div>
    <button class="btn btn-dark" id="go" style="width:100%">دخول</button>
    <div id="err" class="muted" style="font-size:12.5px;margin-top:10px;text-align:center">${PKW.esc(msg || "")}</div>
    <div class="build-mark" style="text-align:center;margin-top:12px">نسخة اللوحة: ${BUILD} · <span dir="ltr">admin.js v37</span></div>
  </div></div>`;
  document.getElementById("g").onclick = () => {
    document.getElementById("err").textContent = "جاري فتح تسجيل الدخول…";
    PKW.signInGoogle().catch((e) => { document.getElementById("err").textContent = "تعذر الدخول: " + (e.code || e.message); });
  };
  document.getElementById("go").onclick = async () => {
    const err = document.getElementById("err");
    err.textContent = "جاري الدخول…";
    try { await PKW.signIn(document.getElementById("e").value.trim(), document.getElementById("p").value); }
    catch (e) { err.textContent = "الإيميل أو كلمة السر غير صحيحة"; }
  };
}
function notAdminView(email) {
  root().innerHTML = `<div class="gate"><div class="panel">
    <div class="lock"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" style="width:26px;height:26px;color:#b03a2e"><circle cx="12" cy="12" r="8"/><path d="M6.5 6.5l11 11"/></svg></div>
    <h3 style="text-align:center;margin:0 0 6px">الحساب ده مش من فريق الإدارة</h3>
    <p class="muted" style="font-size:13px;text-align:center">${PKW.esc(email || "")} مسجل ومش من حسابات إدارة المتجر.</p>
    <button class="btn btn-line" id="out" style="width:100%">تسجيل الخروج</button></div></div>`;
  document.getElementById("out").onclick = () => PKW.signOut();
}
function passwordView(cfg, setupMode) {
  const lockMs = cfg ? Number(cfg.lockedUntil || 0) - Date.now() : 0;
  const lockMin = lockMs > 0 ? Math.ceil(lockMs / 60000) : 0;
  root().innerHTML = `<div class="gate"><div class="panel">
    <div class="lock"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" style="width:26px;height:26px;color:var(--gold3)"><circle cx="8" cy="8" r="4"/><path d="M11 11l9 9"/><path d="M16 16l2-2"/></svg></div>
    <h3 style="text-align:center;margin:0 0 6px">${setupMode ? "ضبط كلمة سر اللوحة" : "كلمة سر اللوحة"}</h3>
    <p class="muted" style="font-size:13px;text-align:center;margin:0 0 16px">${setupMode ? "أول مرة: اختار كلمة سر للوحة (غير كلمة سر جوجل)." : "اكتب كلمة سر اللوحة للمتابعة."}</p>
    <div class="field"><label>كلمة السر</label><input id="pw" type="password" autocomplete="current-password"></div>
    ${setupMode ? '<div class="field"><label>تأكيد كلمة السر</label><input id="pw2" type="password"></div>' : ""}
    <button class="btn btn-gold" id="ok" style="width:100%">دخول</button>
    <button class="btn btn-line" id="out" style="width:100%;margin-top:8px">تسجيل الخروج</button>
    <div id="err" class="muted" style="font-size:12.5px;margin-top:10px;text-align:center">${lockMin ? "اللوحة مقفولة مؤقتًا بعد محاولات كتير — جرب تاني بعد " + lockMin + " دقيقة." : ""}</div></div></div>`;
  document.getElementById("out").onclick = () => { sessionStorage.removeItem("pkw_panel_sess"); sessionStorage.removeItem("pkw_panel"); PKW.signOut(); };
  document.getElementById("ok").onclick = async () => {
    const pw = document.getElementById("pw").value, err = document.getElementById("err");
    if (pw.length < 6) return (err.textContent = "كلمة السر لازم 6 حروف على الأقل");
    if (setupMode) {
      if (pw !== document.getElementById("pw2").value) return (err.textContent = "الكلمتين مش متطابقين");
      const salt = Math.random().toString(36).slice(2), hash = await sha(salt + ":" + pw);
      try { await DB.collection("pkw_admin").doc("panel").set({ salt, hash, updatedAt: Date.now() }); sessionStorage.setItem("pkw_panel_sess", JSON.stringify({ hash: hash, at: Date.now() })); unlocked = true; shell(); }
      catch (e) { err.textContent = "مقدرتش أحفظ كلمة السر: " + e.message; }
      return;
    }
    const leftMs = Number(cfg.lockedUntil || 0) - Date.now();
    if (leftMs > 0) return (err.textContent = "اللوحة مقفولة مؤقتًا — جرب تاني بعد " + Math.ceil(leftMs / 60000) + " دقيقة.");
    const hash = await sha(cfg.salt + ":" + pw);
    if (hash !== cfg.hash) {
      /* عدّاد المحاولات + سجل أمني: ٥ محاولات غلط = قفل ١٥ دقيقة */
      const fails = Number(cfg.fails || 0) + 1;
      const lock = fails >= 5 ? Date.now() + 15 * 60000 : 0;
      const email = String((PKW.S.user && PKW.S.user.email) || "").toLowerCase();
      try {
        await DB.collection("pkw_admin").doc("panel").set({ fails: lock ? 0 : fails, lockedUntil: lock || Number(cfg.lockedUntil || 0), lastFailAt: Date.now() }, { merge: true });
      } catch (e) {}
      cfg.fails = lock ? 0 : fails;
      cfg.lockedUntil = lock || Number(cfg.lockedUntil || 0);
      try { await DB.collection("pkw_logs").add({ kind: "security", action: "panel_login_fail", email, fails, at: Date.now(), via: "panel" }); } catch (e) {}
      if (lock) { err.textContent = "٥ محاولات غلط — اللوحة اتقفلت ١٥ دقيقة."; return; }
      return (err.textContent = "كلمة السر غير صحيحة (محاولة " + fails + " من ٥)");
    }
    if (Number(cfg.fails || 0) || Number(cfg.lockedUntil || 0)) { try { await DB.collection("pkw_admin").doc("panel").set({ fails: 0, lockedUntil: 0 }, { merge: true }); } catch (e) {} }
    sessionStorage.setItem("pkw_panel_sess", JSON.stringify({ hash: hash, at: Date.now() })); unlocked = true; shell();
  };
}

async function route() {
  const u = PKW.S.user;
  if (!u) return gateView("");
  const owner = PKW.isAdmin();
  let staff = null;
  if (!owner) {
    try {
      const d = await DB.collection("pkw_staff").doc(String(u.email || "").toLowerCase()).get();
      if (d.exists && d.data().active !== false) staff = d.data();
    } catch (e) { return gateView("مش قادر أتحقق من صلاحيات الحساب. جرّب تحديث الصفحة."); }
  }
  if (!owner && !staff) return notAdminView(u.email);
  ME = { owner, staff: !!staff, perms: owner ? ALL.slice() : (staff.perms || []), email: String(u.email || "").toLowerCase() };
  if (staff) { unlocked = true; return shell(); }
  let cfg = null;
  try { const d = await DB.collection("pkw_admin").doc("panel").get(); cfg = d.exists ? d.data() : null; }
  catch (e) { return gateView("مش قادر أتحقق من اللوحة."); }
  if (!cfg) return passwordView(null, true);
  let sess = null;
  try { sess = JSON.parse(sessionStorage.getItem("pkw_panel_sess") || "null"); } catch (e) {}
  const fresh = sess && sess.hash === cfg.hash && (Date.now() - Number(sess.at || 0)) < 8 * 3600 * 1000;
  if (fresh) { unlocked = true; return shell(); }
  sessionStorage.removeItem("pkw_panel_sess");
  sessionStorage.removeItem("pkw_panel");
  return passwordView(cfg, false);
}

/* ---------- الهيكل ---------- */
const TABS = [["dashboard", "الرئيسية", "grid"], ["products", "المنتجات", "tag"], ["orders", "الطلبات", "box"], ["reports", "التقارير", "chart"], ["customers", "العملاء", "user"], ["reviews", "التقييمات", "star"],
  ["wheel", "عجلة الحظ", "tag"], ["coupons", "الخصومات", "percent"], ["banners", "البانرات", "image"], ["settings", "إعدادات المتجر", "cog"], ["staff", "الفريق", "shield"], ["logs", "سجل العمليات", "list"], ["wardrobe", "دولاب باندا الذكي", "tag"]];

function setTab(next) {
  tab = next;
  try { sessionStorage.setItem("pkw_tab", tab); } catch (e) {}
  history.replaceState(null, "", "#" + tab);
  shell();
}

/* الشريط بيفضل مكانه، والتاب المختار بيتظبط في النص بعد ما المحتوى يترسم */
function keepStripVisible(prevScroll, prevY) {
  const strip = document.querySelector(".adm aside");
  if (strip) {
    if (typeof prevScroll === "number") strip.scrollLeft = prevScroll;
    const active = strip.querySelector("[data-tab].on");
    if (active) {
      requestAnimationFrame(function () {
        try { active.scrollIntoView({ inline: "center", block: "nearest" }); } catch (e) {}
        window.scrollTo(0, prevY || 0);
      });
    }
  }
  window.scrollTo(0, prevY || 0);
}

function shell() {
  if (!unlocked) return route();
  if (!can(tab)) tab = ME.perms[0] || "dashboard";
  const prevStrip = document.querySelector(".adm aside");
  const prevScroll = prevStrip ? prevStrip.scrollLeft : 0;
  const prevY = window.scrollY;
  const maint = (PKW.S.settings || {}).maintenance === true;
  root().innerHTML = `
  ${maint ? `<div class="maint-bar"><b>المتجر في وضع الصيانة — الزوار بيشوفوا صفحة صيانة دلوقتي.</b>
     <button class="btn btn-gold btn-sm" id="reopen">إعادة فتح المتجر</button></div>` : ""}
  <div class="adm">
    <aside>${TABS.filter(([k]) => can(k)).map(([k, l]) => `<button data-tab="${k}" class="${tab === k ? "on" : ""}">${l}</button>`).join("")}
      <button id="out" style="color:#b03a2e">تسجيل الخروج</button></aside>
    <div id="pane"><div class="panel">جاري تحميل بيانات المتجر…</div></div>
  </div>
  <div class="build-mark">نسخة اللوحة: ${BUILD} · <span dir="ltr">admin.js v37</span></div>`;
  document.querySelectorAll("[data-tab]").forEach((b) => b.onclick = () => { setTab(b.dataset.tab); });
  document.getElementById("out").onclick = () => { sessionStorage.removeItem("pkw_panel"); PKW.signOut(); };
  const rp = document.getElementById("reopen");
  if (rp) rp.onclick = () => setMaintenance(false);
  keepStripVisible(prevScroll, prevY);
  PKW.loadCatalog(true).then(() => { keepStripVisible(prevScroll, prevY); return paintPane(); }).catch((e) => {
    document.getElementById("pane").innerHTML = `<div class="panel">تعذر تحميل البيانات: ${PKW.esc(e.message)}</div>`;
  });
}
async function log(action, target) {
  try { await DB.collection("pkw_logs").add({ by: ME.email, action, target: target || "", at: Date.now() }); } catch (e) {}
}
async function setMaintenance(on) {
  if (on && !confirm("تشغيل وضع الصيانة هيخفي المتجر عن الزوار. متأكد؟")) return;
  await DB.collection("pkw_public").doc("config").set({ maintenance: !!on }, { merge: true });
  await log(on ? "تشغيل وضع الصيانة" : "إعادة فتح المتجر");
  await PKW.loadCatalog(true);
  PKW.toast(on ? "المتجر في وضع الصيانة" : "المتجر اتفتح تاني");
  shell();
}

/* ---------- بيانات ---------- */
async function loadOrders() {
  try { const q = await DB.collection("pkw_orders").get(); return q.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)); }
  catch (e) { return []; }
}
async function loadCol(name) {
  try { const q = await DB.collection(name).get(); return q.docs.map((d) => ({ id: d.id, ...d.data() })); } catch (e) { return []; }
}
const STATUSES = [["new", "جديد"], ["preparing", "قيد التجهيز"], ["shipped", "تم الشحن"], ["delivered", "تم التسليم"], ["cancelled", "ملغي"]];
const stCls = (s) => (s === "new" ? "new" : s === "shipped" || s === "preparing" ? "ship" : s === "delivered" ? "done" : s === "cancelled" ? "cancel" : "");
const waCustomer = (o) => {
  const ph = String((o.customer || {}).phone || "").replace(/[^0-9]/g, "");
  const n = ph.length === 11 && ph[0] === "0" ? "20" + ph.slice(1) : ph;
  const MSG = {
    new: "طلبك وصلنا وهنأكده معاك حالًا.",
    preparing: "طلبك بيتجهز دلوقتي.",
    shipped: "طلبك في الطريق إليك.",
    delivered: "أتمنى إن الطلب عجبك — لو في أي استفسار أنا موجود.",
    cancelled: "تم إلغاء الطلب. لو في أي استفسار أنا موجود."
  };
  const extra = MSG[o.status] || "";
  return n ? `https://wa.me/${n}?text=` + encodeURIComponent(`أهلاً ${(o.customer || {}).name || ""}، بخصوص طلبك ${o.code || o.id} من Panda Kids Wear. ${extra}`) : "";
};

/* ---------- الشاشات ---------- */
async function paintPane() {
  const pane = document.getElementById("pane");
  if (!pane) return;
  if (can("products")) await loadCosts();
  if (tab === "dashboard") return dashPane(pane);
  if (tab === "products") return productsPane(pane);
  if (tab === "orders") return ordersPane(pane);
  if (tab === "reports") return reportsPane(pane);
  if (tab === "customers") return customersPane(pane);
  if (tab === "reviews") return reviewsPane(pane);
  if (tab === "coupons") return couponsPane(pane);
  if (tab === "wheel") return window.WheelAdmin.render(pane);
  if (tab === "banners") return bannersPane(pane);
  if (tab === "settings") return settingsPane(pane);
  if (tab === "staff") return staffPane(pane);
  if (tab === "logs") return logsPane(pane);
  if (tab === "wardrobe" && ME.owner) return window.PKWWardrobeAdmin.render(pane);
}

async function dashPane(pane) {
  const orders = await loadOrders();
  const now = new Date();
  const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const m0 = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const y0 = new Date(now.getFullYear(), 0, 1).getTime();
  const ok = orders.filter((o) => o.status !== "cancelled");
  const sum = (a) => a.reduce((n, o) => n + Number(o.total || 0), 0);
  const today = ok.filter((o) => (o.createdAt || 0) >= d0);
  const month = ok.filter((o) => (o.createdAt || 0) >= m0);
  const year = ok.filter((o) => (o.createdAt || 0) >= y0);
  const cnt = (s) => orders.filter((o) => o.status === s).length;
  const sold = {};
  ok.forEach((o) => (o.items || []).forEach((i) => { sold[i.name] = (sold[i.name] || 0) + Number(i.qty || 0); }));
  const best = Object.entries(sold).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const users = await loadCol("pkw_users");
  const logs = (await loadCol("pkw_logs")).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 8);
  // رسم آخر 14 يوم
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const s = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i).getTime();
    const e = s + 864e5;
    days.push({ s, v: sum(ok.filter((o) => (o.createdAt || 0) >= s && (o.createdAt || 0) < e)) });
  }
  const max = Math.max(1, ...days.map((d) => d.v));
  // الربح: بيحتاج سعر التكلفة لكل منتج؛ منعرضهوش لو مش متسجل
  let profit = 0, haveCost = false;
  ok.forEach((o) => (o.items || []).forEach((i) => {
    const c = Number(COSTS[i.id] || 0);
    if (c > 0) { haveCost = true; profit += (Number(i.price || 0) - c) * Number(i.qty || 0); }
  }));
  const lowStock = PKW.S.allProducts.filter((p) => Number(p.stock) > 0 && Number(p.stock) <= 5);
  const outStock = PKW.S.allProducts.filter((p) => Number(p.stock) === 0);
  const pending = orders.filter((o) => (o.status || "new") === "new").length;
  const newsOn = (PKW.S.settings || {}).newsOn !== false && ((PKW.S.settings || {}).news || []).length > 0;
  pane.innerHTML = `
  <div class="adm-tools">
    <a class="btn btn-line btn-sm" href="index.html" target="_blank" rel="noopener">شوف المتجر</a>
    <button class="btn btn-line btn-sm" id="admBackup" type="button">نسخة احتياطية</button>
    <button class="btn btn-line btn-sm" id="admRefresh" type="button">تحديث البيانات</button>
  </div>
  <div class="adm-kpis">
    <div class="adm-kpi"><b class="nw">${today.length}</b><span>طلبات النهاردة</span></div>
    <div class="adm-kpi"><b class="nw">${PKW.money(sum(today))}</b><span>مبيعات النهاردة</span></div>
    <div class="adm-kpi${pending ? " warn" : ""}"><b class="nw">${pending}</b><span>طلبات مستنية متابعة</span></div>
    <div class="adm-kpi${lowStock.length ? " warn" : ""}"><b class="nw">${lowStock.length}${outStock.length ? " / " + outStock.length : ""}</b><span>قارب يخلص / خلص</span></div>
    <div class="adm-kpi"><b class="nw">${newsOn ? "شغال" : "مقفول"}</b><span>شريط الأخبار</span></div>
    <div class="adm-kpi"><b class="nw">${PKW.S.products.length}</b><span>منتجات ظاهرة</span></div>
  </div>
  <div class="kpi">
    <div class="stat"><span>مبيعات النهاردة</span><b class="nw">${PKW.money(sum(today))}</b><small>${today.length} طلب</small></div>
    <div class="stat"><span>مبيعات الشهر</span><b class="nw">${PKW.money(sum(month))}</b><small>${month.length} طلب</small></div>
    <div class="stat"><span>مبيعات السنة</span><b class="nw">${PKW.money(sum(year))}</b><small>${year.length} طلب</small></div>
    <div class="stat"><span>${haveCost ? "إجمالي الربح" : "الربح"}</span><b class="nw">${haveCost ? PKW.money(profit) : "—"}</b><small>${haveCost ? "من أسعار التكلفة المسجلة" : "محتاج تسجّل سعر التكلفة لكل منتج"}</small></div>
    <div class="stat"><span>طلبات جديدة</span><b class="nw">${cnt("new")}</b><small>مستنية متابعة</small></div>
    <div class="stat"><span>قيد التجهيز</span><b class="nw">${cnt("preparing")}</b><small></small></div>
    <div class="stat"><span>تم التسليم</span><b class="nw">${cnt("delivered")}</b><small></small></div>
    <div class="stat"><span>ملغية</span><b class="nw">${cnt("cancelled")}</b><small></small></div>
    <div class="stat"><span>عملاء مسجلين</span><b class="nw">${users.length}</b><small></small></div>
    <div class="stat"><span>منتجات</span><b class="nw">${PKW.S.allProducts.length}</b><small>${PKW.S.products.length} ظاهر</small></div>
    <div class="stat"><span>طلبات محتاجة مراجعة</span><b class="nw">${orders.filter((o) => priceProblems(o).length).length}</b><small>تحتاج مراجعة</small></div>
  </div>
  <div class="panel" style="margin-top:16px"><h3 class="ph">مبيعات آخر 14 يوم</h3>
    <div class="chart">${days.map((d) => `<div class="bar"><i style="height:${Math.max(3, Math.round((d.v / max) * 100))}%"></i><span>${new Date(d.s).getDate()}</span></div>`).join("")}</div>
    <div class="muted" style="font-size:12px;margin-top:6px">أعلى قيمة في الفترة: <span class="nw">${PKW.money(max)}</span></div></div>
  <div class="two">
    <div class="panel"><h3 class="ph">الأكثر مبيعًا</h3>${best.length ? best.map(([n, q]) => `<div class="row-line"><span>${PKW.esc(n)}</span><b class="nw">${q} قطعة</b></div>`).join("") : '<div class="muted">لسه مفيش مبيعات</div>'}</div>
    <div class="panel"><h3 class="ph">آخر النشاط</h3>${logs.length ? logs.map((l) => `<div class="row-line"><span>${PKW.esc(l.action)}${l.target ? " — " + PKW.esc(l.target) : ""}</span><small class="muted nw">${new Date(l.at || Date.now()).toLocaleString("ar-EG")}</small></div>`).join("") : '<div class="muted">لسه مفيش نشاط مسجّل</div>'}</div>
  </div>
  <div class="panel" style="margin-top:16px"><h3 class="ph">أحدث الطلبات</h3>
    ${orders.slice(0, 5).map(orderCard).join("") || '<div class="muted">مفيش طلبات لسه</div>'}
    <button class="btn btn-line btn-sm" data-goto="orders" style="margin-top:10px">كل الطلبات</button></div>`;
  (function () {
    const b = document.getElementById("admBackup");
    if (b) b.onclick = () => {
      const payload = backupPayload();
      payload.orders = orders || [];
      downloadJSON(payload, "pkw-backup-" + new Date().toISOString().slice(0, 10) + ".json");
      PKW.toast("نزلت نسخة احتياطية");
    };
    const r = document.getElementById("admRefresh");
    if (r) r.onclick = async () => { r.disabled = true; try { await PKW.loadCatalog(true); dashPane(pane); } catch (e) { r.disabled = false; } };
  })();
  pane.querySelectorAll("[data-goto]").forEach((b) => b.onclick = () => { setTab(b.dataset.goto); });
}

function priceProblems(o) {
  const out = [];
  // أي خصم على الطلب بيتعلّم «محتاج مراجعة» لحد ما يبقى فيه كاتب طلبات على السيرفر
  if (Number(o.discount || 0) > 0) out.push({ review: true, name: "الطلب فيه خصم — راجعه قبل التنفيذ", sent: Number(o.discount) });
  (o.items || []).forEach((i) => {
    const p = PKW.S.allProducts.find((x) => x.id === i.id);
    const sent = Number(i.price);
    // منتج اتشال من الكتالوج مش تلاعب: الطلب محتفظ باسمه وسعره وقت الشراء
    if (!p) return;
    if (Number(p.price) !== sent) out.push({ name: i.name, sent, cat: Number(p.price) });
  });
  const itemsSum = (o.items || []).reduce((n, i) => n + Number(i.price) * Number(i.qty || 0), 0);
  const expected = itemsSum + Number(o.shipping || 0) - Number(o.discount || 0);
  if (Math.abs(expected - Number(o.total || 0)) > 0.5) out.push({ name: "إجمالي الطلب", sent: Number(o.total), cat: expected });
  return out;
}
function orderCard(o, withActions) {
  const c = o.customer || {};
  const wa = waCustomer(o);
  return `<div class="adm-row">
    <div class="adm-row-main">
      <b class="nw">${PKW.esc(o.code || o.id)}</b>
      <span class="status ${stCls(o.status)}">${(PKW.t("orderStatus") || {})[o.status] || (STATUSES.find((s) => s[0] === o.status) || [, o.status])[1]}</span>
      <b class="nw">${PKW.money(o.total)}</b>
    </div>
    <div class="adm-row-sub">${PKW.esc(c.name || "")} · <span class="nw">${PKW.esc(c.phone || "")}</span> · ${PKW.esc(c.gov || "")}</div>
    <div class="adm-row-sub">${new Date(o.createdAt || Date.now()).toLocaleString("ar-EG")} · ${o.payment === "wallet" ? "فودافون كاش" : "الدفع عند الاستلام"}</div>
    <div class="adm-row-sub">الشحن: ${o.shipping == null ? "يتحدد عند التأكيد" : PKW.money(o.shipping)}${Number(o.discount || 0) ? " · الخصم: " + PKW.money(o.discount) : ""}${o.coupon ? " · كوبون " + PKW.esc(o.coupon) : ""}</div>
    <div class="adm-row-sub">${(o.items || []).map((i) => PKW.esc(i.name) + " ×" + i.qty).join(" · ")}</div>
    <div class="adm-row-sub">${PKW.esc(c.address || "")}${c.notes ? " — " + PKW.esc(c.notes) : ""}</div>
    ${(() => { const p = priceProblems(o); return p.length ? `<div class="adm-warn"><b>الطلب محتاج مراجعة</b>${p.map((x) => x.review ? `<div>${PKW.esc(x.name)}: ${PKW.money(x.sent)}</div>` : `<div>${PKW.esc(x.name)}: المُرسل ${PKW.money(x.sent)}${x.cat === null ? " — المنتج مش موجود في الكتالوج" : " — الكتالوج " + PKW.money(x.cat)}</div>`).join("")}</div>` : ""; })()}
    ${withActions ? `<div class="adm-actions">
      <select data-status="${PKW.esc(o.id)}" class="adm-sel">${STATUSES.map(([k, l]) => `<option value="${k}" ${o.status === k ? "selected" : ""}>${l}</option>`).join("")}</select>
      ${wa ? `<a class="btn btn-line btn-sm" href="${PKW.esc(wa)}" target="_blank" rel="noopener">واتساب العميل</a>` : ""}
    </div>` : ""}
  </div>`;
}


/* ---------- مسح الكل: نسخة احتياطية → تأكيد كتابي → حذف دفعي → استرجاع ---------- */
function backupPayload() {
  return {
    kind: "pkw-products-backup", at: new Date().toISOString(), by: ME.email,
    count: PKW.S.allProducts.length,
    products: PKW.S.allProducts, cats: PKW.S.cats,
  };
}
function downloadJSON(obj, name) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
function wireDangerZone(pane, list) {
  const exp = document.getElementById("bkExport");
  const inp = document.getElementById("bkConfirm");
  const del = document.getElementById("bkDelete");
  const prog = document.getElementById("bkProgress");
  const state = document.getElementById("bkState");
  const file = document.getElementById("bkFile");
  const restore = document.getElementById("bkRestore");
  const rsInfo = document.getElementById("rsInfo");
  const rs = document.getElementById("rsState");
  if (!exp) return;
  let pending = null; // محتوى الملف اللي اتحمّل

  exp.onclick = () => {
    const payload = backupPayload();
    downloadJSON(payload, "pkw-products-backup-" + new Date().toISOString().slice(0, 10) + ".json");
    state.textContent = "تم تنزيل نسخة فيها " + payload.count + " منتج — احتفظ بالملف، ده طريق الرجوع الوحيد.";
    state.style.color = "#1c7a4a";
  };

  inp.oninput = () => { del.disabled = inp.value.trim() !== String(list.length); };

  del.onclick = async () => {
    if (inp.value.trim() !== String(list.length)) return;
    del.disabled = true;
    const total = list.length;
    let done = 0;
    prog.textContent = "جاري المسح… 0 من " + total;
    for (let i = 0; i < list.length; i += 300) {
      const slice = list.slice(i, i + 300);
      try {
        const b = DB.batch();
        slice.forEach((p) => b.delete(DB.collection("pkw_products").doc(p.id)));
        await b.commit();
        done += slice.length;
        prog.textContent = "اتمسح " + done + " من " + total + "…";
      } catch (e) {
        prog.textContent = "وقفنا عند " + done + " من " + total + ": " + (e.message || e) +
          " — اللي اتمسح مش هيرجع غير من ملف النسخة (خطوة 3).";
        prog.style.color = "#8f2f22";
        await log("مسح كل المنتجات (متوقف)", done + " من " + total);
        try { await PKW.loadCatalog(true); } catch (err) {}
        shell();
        return;
      }
    }
    await log("مسح كل المنتجات", total + " منتج");
    prog.textContent = "تم مسح " + total + " منتج. للرجوع: نزّل/اختار ملف النسخة في خطوة 3.";
    prog.style.color = "#1c7a4a";
    await PKW.loadCatalog(true);
    shell();
  };

  file.onchange = () => {
    const f = file.files && file.files[0];
    pending = null;
    if (!f) { rsInfo.textContent = ""; restore.disabled = true; return; }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        const items = Array.isArray(data) ? data : (data.products || []);
        if (!items.length) throw new Error("الملف مفيهوش منتجات");
        pending = items;
        rsInfo.textContent = "الملف فيه " + items.length + " منتج (" + f.name + ")";
        rsInfo.style.color = "#1c7a4a";
        restore.disabled = false;
      } catch (e) {
        rsInfo.textContent = "الملف مش مقروء: " + (e.message || e);
        rsInfo.style.color = "#8f2f22";
        restore.disabled = true;
      }
    };
    reader.readAsText(f);
  };

  restore.onclick = async () => {
    if (!pending) return;
    restore.disabled = true;
    let done = 0;
    const total = pending.length;
    rs.textContent = "جاري الاسترجاع… 0 من " + total;
    for (let i = 0; i < pending.length; i += 300) {
      const slice = pending.slice(i, i + 300);
      try {
        const b = DB.batch();
        slice.forEach((p) => {
          const id = p.id || DB.collection("pkw_products").doc().id;
          const data = Object.assign({}, p);
          delete data.id;
          // نفس شروط القواعد: لو حقل ناقص أو نوعه غلط الكتابة بترفض
          data.name_ar = String(data.name_ar || "منتج").slice(0, 120);
          data.name_en = String(data.name_en == null ? "" : data.name_en).slice(0, 120);
          data.cat = String(data.cat || (PKW.S.cats[0] || {}).id || "girls").slice(0, 40);
          data.price = Math.max(0, Math.min(100000, Number(data.price) || 0));
          b.set(DB.collection("pkw_products").doc(id), data);
        });
        await b.commit();
        done += slice.length;
        rs.textContent = "اتسترجع " + done + " من " + total + "…";
      } catch (e) {
        rs.textContent = "وقفنا عند " + done + " من " + total + ": " + (e.message || e);
        rs.style.color = "#8f2f22";
        restore.disabled = false;
        try { await PKW.loadCatalog(true); } catch (err) {}
        return;
      }
    }
    await log("استرجاع منتجات من نسخة", done + " منتج");
    rs.textContent = "تم استرجاع " + done + " منتج. راجع الكتالوج فوق.";
    rs.style.color = "#1c7a4a";
    await PKW.loadCatalog(true);
    shell();
  };
}


/* ---------- التقارير: كل رقم محسوب من الطلبات نفسها ---------- */
let repRange = { key: "7", from: "", to: "" };

function rangeBounds() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const iso = (d) => d.toISOString().slice(0, 10);
  if (repRange.key === "today") return { from: start.getTime(), to: Date.now() };
  if (repRange.key === "7") return { from: start.getTime() - 6 * 86400000, to: Date.now() };
  if (repRange.key === "30") return { from: start.getTime() - 29 * 86400000, to: Date.now() };
  if (repRange.key === "month") return { from: new Date(now.getFullYear(), now.getMonth(), 1).getTime(), to: Date.now() };
  const f = repRange.from ? Date.parse(repRange.from) : start.getTime() - 29 * 86400000;
  const t = repRange.to ? Date.parse(repRange.to) + 86399000 : Date.now();
  return { from: f, to: t };
}

async function reportsPane(pane) {
  pane.innerHTML = `<div class="panel"><div class="ph-row"><h3 class="ph">التقارير</h3>
    <button class="btn btn-line btn-sm" id="repCsv">تصدير CSV للطلبات</button></div>
    <div class="rep-ranges">
      ${[["today", "النهارده"], ["7", "7 أيام"], ["30", "30 يوم"], ["month", "الشهر ده"], ["custom", "مخصص"]]
        .map(([k, l]) => `<button class="btn btn-ghost btn-sm ${repRange.key === k ? "on" : ""}" data-rep="${k}">${l}</button>`).join("")}
    </div>
    <div class="rep-custom" ${repRange.key === "custom" ? "" : "hidden"}>
      <label>من <input type="date" id="repFrom" value="${PKW.esc(repRange.from)}"></label>
      <label>لحد <input type="date" id="repTo" value="${PKW.esc(repRange.to)}"></label>
      <button class="btn btn-gold btn-sm" id="repGo">اعرض</button>
    </div>
    <div id="repBody" class="muted" style="margin-top:14px">جاري الحساب…</div>
  </div>`;

  pane.querySelectorAll("[data-rep]").forEach((b) => b.onclick = () => {
    repRange.key = b.dataset.rep;
    if (repRange.key !== "custom") reportsPane(pane);
    else { pane.querySelector(".rep-custom").hidden = false; }
  });
  const go = pane.querySelector("#repGo");
  if (go) go.onclick = () => {
    repRange.from = pane.querySelector("#repFrom").value;
    repRange.to = pane.querySelector("#repTo").value;
    reportsPane(pane);
  };

  let orders = [];
  try {
    const q = await DB.collection("pkw_orders").get();
    orders = q.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (e) {
    pane.querySelector("#repBody").innerHTML = `<div class="muted">تعذر تحميل الطلبات: ${PKW.esc(e.message || String(e))}</div>`;
    return;
  }
  const { from, to } = rangeBounds();
  const inRange = orders.filter((o) => Number(o.createdAt || 0) >= from && Number(o.createdAt || 0) <= to);
  const done = inRange.filter((o) => o.status === "delivered" || o.status === "completed");
  const cancelled = inRange.filter((o) => o.status === "cancelled" || o.status === "canceled");
  const active = inRange.filter((o) => !cancelled.includes(o));
  const revenue = active.reduce((n, o) => n + Number(o.total || 0), 0);
  const outfitCode = String((PKW.S.settings || {}).outfitCoupon || "").toUpperCase();
  const outfitOrders = outfitCode ? inRange.filter((o) => String(o.coupon || "").toUpperCase() === outfitCode) : [];

  const byProduct = {};
  inRange.forEach((o) => (o.items || []).forEach((i) => {
    const k = i.name || i.id;
    byProduct[k] = byProduct[k] || { qty: 0, value: 0 };
    byProduct[k].qty += Number(i.qty || 0);
    byProduct[k].value += Number(i.price || 0) * Number(i.qty || 0);
  }));
  const topProducts = Object.entries(byProduct).sort((a, b) => b[1].qty - a[1].qty).slice(0, 8);

  const byGov = {};
  inRange.forEach((o) => { const g = (o.customer || {}).gov || "غير محدد"; byGov[g] = (byGov[g] || 0) + 1; });
  const topGovs = Object.entries(byGov).sort((a, b) => b[1] - a[1]).slice(0, 8);

  const fmt = (n) => PKW.money(Math.round(n));
  pane.querySelector("#repBody").innerHTML = `
    <div class="rep-cards">
      <div class="rep-card"><span>طلبات</span><b>${inRange.length}</b></div>
      <div class="rep-card"><span>إيراد (بدون الملغي)</span><b>${fmt(revenue)}</b></div>
      <div class="rep-card"><span>متوسط الطلب</span><b>${inRange.length ? fmt(revenue / Math.max(1, active.length)) : fmt(0)}</b></div>
      <div class="rep-card"><span>سلّمت / اتلغت</span><b>${done.length} / ${cancelled.length}</b></div>
      <div class="rep-card"><span>طلبات من طقم</span><b>${outfitCode ? outfitOrders.length + " (" + Math.round((outfitOrders.length / Math.max(1, inRange.length)) * 100) + "%)" : "—"}</b></div>
    </div>
    <div class="rep-cols">
      <div><h4>أكتر منتجات</h4>${topProducts.length ? topProducts.map(([n, v]) => `<div class="rep-row"><span>${PKW.esc(n)}</span><b>${v.qty} · ${fmt(v.value)}</b></div>`).join("") : '<div class="muted">مفيش بيانات</div>'}</div>
      <div><h4>أكتر محافظات</h4>${topGovs.length ? topGovs.map(([g, c]) => `<div class="rep-row"><span>${PKW.esc(g)}</span><b>${c}</b></div>`).join("") : '<div class="muted">مفيش بيانات</div>'}</div>
    </div>
    <p class="muted" style="font-size:12px;margin-top:12px">الفترة: ${new Date(from).toLocaleDateString("ar-EG")} → ${new Date(to).toLocaleDateString("ar-EG")} · الأرقام محسوبة من ${inRange.length} طلب محفوظ، مفيش تقديرات.</p>`;

  pane.querySelector("#repCsv").onclick = () => exportOrdersCSV(inRange);
}

function exportOrdersCSV(orders) {
  const rows = [["رقم الطلب", "التاريخ", "الحالة", "اسم العميل", "التليفون", "المحافظة", "العنوان", "المنتج", "المقاس", "اللون", "الكمية", "سعر القطعة", "الإجمالي الفرعي", "الشحن", "الخصم", "الإجمالي", "الدفع", "كوبون"]];
  orders.forEach((o) => {
    const c = o.customer || {};
    const items = (o.items || []).length ? o.items : [{}];
    items.forEach((i) => {
      rows.push([
        o.code || o.id, new Date(o.createdAt || 0).toLocaleString("ar-EG"), o.status || "",
        c.name || "", c.phone || "", c.gov || "", c.address || "",
        i.name || "", i.size || "", i.color || "", i.qty || "",
        i.price != null ? Number(i.price) : "", o.subtotal != null ? Number(o.subtotal) : "",
        o.shipping != null ? Number(o.shipping) : "", o.discount != null ? Number(o.discount) : "",
        o.total != null ? Number(o.total) : "", o.payment || "", o.coupon || "",
      ]);
    });
  });
  const csv = rows.map((r) => r.map((v) => {
    const s = String(v == null ? "" : v).replace(/"/g, '""');
    return /[",\n]/.test(s) ? '"' + s + '"' : s;
  }).join(",")).join("\r\n");
  // BOM عشان إكسل يقرأ العربي صح
  const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "pkw-orders-" + new Date().toISOString().slice(0, 10) + ".csv";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

let prodFilter = "all";
function productsPane(pane) {
  const all = PKW.S.allProducts;
  const lowN = all.filter((p) => Number(p.stock) > 0 && Number(p.stock) <= 5).length;
  const outN = all.filter((p) => Number(p.stock) === 0).length;
  const hidN = all.filter((p) => !!p.hidden).length;
  const demN = all.filter((p) => !!p.demo).length;
  const list = all.filter((p) => prodFilter === "low" ? (Number(p.stock) > 0 && Number(p.stock) <= 5)
    : prodFilter === "out" ? Number(p.stock) === 0
    : prodFilter === "hidden" ? !!p.hidden
    : prodFilter === "demo" ? !!p.demo : true);
  const chip = (k, label, n) => `<button class="adm-chip${prodFilter === k ? " on" : ""}" data-pf="${k}">${label} <b class="nw">${n}</b></button>`;
  pane.innerHTML = `<div class="panel">
    <div class="ph-row"><h3 class="ph">المنتجات (${all.length})</h3><button class="btn btn-gold btn-sm" id="newp">+ منتج جديد</button></div>
    <div class="adm-chips" style="margin-bottom:12px">${chip("all", "الكل", all.length)}${chip("low", "قارب يخلص", lowN)}${chip("out", "خلص", outN)}${chip("hidden", "مخفي", hidN)}${demN ? chip("demo", "تجريبي", demN) : ""}</div>
    <div class="adm-list">${list.map((p) => `<div class="adm-card">
      <img src="${PKW.esc((p.images || [])[0] || "")}" alt="">
      <div class="adm-card-body">
        <b>${PKW.esc(p.name_ar)}</b>
        <small class="muted">${PKW.esc(PKW.catName(p.cat))}${p.hidden ? " · مخفي" : ""}${p.demo ? " · تجريبي" : ""}${p.badge === "new" ? " · جديد" : p.badge === "best" ? " · الأكثر مبيعًا" : p.badge === "offer" ? " · عرض" : ""}</small>
        <div class="adm-nums">${Number(p.stock || 0) <= 0 ? '<span class="status cancel">خلص</span>' : ""}<span class="nw">${PKW.money(p.price)}</span><span class="nw"${Number(p.stock) === 0 ? ' style="color:#b3261e;font-weight:900"' : Number(p.stock) <= 5 ? ' style="color:#8a6a00;font-weight:900"' : ""}>المخزون ${Number(p.stock || 0)}</span></div>
        <div class="adm-actions">
          <button class="btn btn-ghost btn-sm" data-edit="${PKW.esc(p.id)}">تعديل</button>
          <button class="btn btn-ghost btn-sm" data-hide="${PKW.esc(p.id)}">${p.hidden ? "إظهار" : "إخفاء"}</button>
          <button class="btn btn-ghost btn-sm" data-dup="${PKW.esc(p.id)}">نسخة</button>
          <button class="btn btn-ghost btn-sm" data-del="${PKW.esc(p.id)}" style="color:#b03a2e">حذف</button>
        </div>
      </div></div>`).join("") || '<div class="muted">مفيش منتجات مطابقة للفلتر ده</div>'}</div>
  </div>
  <div class="panel danger-zone" style="margin-top:16px;border-color:#e6c9c4;background:#fdf7f6">
    <h3 class="ph" style="margin-top:0;color:#8f2f22">مسح كل المنتجات</h3>
    <p class="muted" style="font-size:12.5px;margin-top:0">هيحذف <b>${all.length}</b> منتج من كتالوج المتجر. الطلبات القديمة مش بتتأثر: كل طلب محتفظ باسم وسعر كل قطعة وقت الشراء.</p>
    <div class="danger-steps">
      <div class="danger-step"><b>1. خد نسخة احتياطية الأول</b>
        <button class="btn btn-line btn-sm" id="bkExport">تنزيل نسخة JSON من كل المنتجات</button>
        <span class="muted" style="font-size:12px" id="bkState">مفيش نسخة متاخدة في الجلسة دي</span>
      </div>
      <div class="danger-step"><b>2. اكتب عدد المنتجات (${all.length}) للتأكيد</b>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <input id="bkConfirm" inputmode="numeric" placeholder="${all.length}" style="max-width:120px;padding:10px;border:1.5px solid var(--line);border-radius:10px;font-family:inherit">
          <button class="btn btn-gold btn-sm" id="bkDelete" disabled style="background:#8f2f22;color:#fff">امسح كل المنتجات</button>
        </div>
        <div id="bkProgress" class="muted" style="font-size:12px"></div>
      </div>
      <div class="danger-step"><b>3. الاسترجاع من نسخة</b>
        <span class="muted" style="font-size:12px">الاسترجاع بيتم من ملف JSON اللي نزّلته في الخطوة 1 — من غير الملف مفيش رجوع.</span>
        <label class="btn btn-line btn-sm" style="display:inline-flex;cursor:pointer">اختار ملف النسخة
          <input type="file" id="bkFile" accept=".json,application/json" style="display:none">
        </label>
        <div id="rsInfo" class="muted" style="font-size:12px"></div>
        <button class="btn btn-gold btn-sm" id="bkRestore" disabled style="background:#1c5c3a;color:#fff">استرجع المنتجات من الملف</button>
        <div id="rsState" class="muted" style="font-size:12px"></div>
      </div>
    </div>
  </div>
  <div id="editor" style="margin-top:16px"></div>`;
  document.getElementById("newp").onclick = () => productForm(null);
  pane.querySelectorAll("[data-pf]").forEach((b) => b.onclick = () => { prodFilter = b.dataset.pf; productsPane(pane); });
  wireDangerZone(pane, all);
  pane.querySelectorAll("[data-edit]").forEach((b) => b.onclick = () => productForm(PKW.S.allProducts.find((x) => x.id === b.dataset.edit)));
  pane.querySelectorAll("[data-hide]").forEach((b) => b.onclick = async () => {
    const p = PKW.S.allProducts.find((x) => x.id === b.dataset.hide);
    await DB.collection("pkw_products").doc(p.id).set({ hidden: !p.hidden }, { merge: true });
    await log(p.hidden ? "إظهار منتج" : "إخفاء منتج", p.name_ar);
    await PKW.loadCatalog(true); paintPane();
  });
  pane.querySelectorAll("[data-dup]").forEach((b) => b.onclick = async () => {
    const p = PKW.S.allProducts.find((x) => x.id === b.dataset.dup);
    if (!p) return;
    b.disabled = true;
    try {
      const copy = Object.assign({}, p);
      copy.id = "pk-" + Math.random().toString(36).slice(2, 8);
      copy.name_ar = (p.name_ar || "") + " (نسخة)";
      copy.slug = copy.id;
      copy.hidden = true;
      await DB.collection("pkw_products").doc(copy.id).set(copy);
      await log("تكرار منتج", p.name_ar);
      await PKW.loadCatalog(true); paintPane();
      PKW.toast("اتعملت نسخة مخفية — عدّلها وبعدين ظهّرها");
    } catch (e) { b.disabled = false; PKW.toast(arErr(e)); }
  });
  pane.querySelectorAll("[data-del]").forEach((b) => b.onclick = async () => {
    if (!confirm("تأكيد حذف المنتج؟")) return;
    const p = PKW.S.allProducts.find((x) => x.id === b.dataset.del);
    await DB.collection("pkw_products").doc(b.dataset.del).delete();
    await log("حذف منتج", p ? p.name_ar : b.dataset.del);
    await PKW.loadCatalog(true); paintPane();
  });
}

async function ordersPane(pane) {
  const orders = await loadOrders();
  const q = (pane.dataset.q || "").trim().toLowerCase();
  const st = pane.dataset.st || "";
  const shown0 = q ? orders.filter((o) => (o.code || "").toLowerCase().includes(q) || String((o.customer || {}).name || "").toLowerCase().includes(q) || String((o.customer || {}).phone || "").includes(q)) : orders;
  const shownSt = st ? shown0.filter((o) => (o.status || "new") === st) : shown0;
  const shown = shownSt.slice().sort((a, b) => (priceProblems(b).length ? 1 : 0) - (priceProblems(a).length ? 1 : 0));
  const flagged = shown.filter((o) => priceProblems(o).length).length;
  pane.innerHTML = `<div class="panel">
    <div class="ph-row"><h3 class="ph">الطلبات (${shown.length})</h3></div>
    ${flagged ? `<div class="adm-warn" style="margin:0 0 12px"><b>${flagged} طلب محتاج مراجعة</b><div>الطلبات دي في أول القايمة. راجعها قبل أي شحن — يا إما السعر المُرسل مختلف عن سعر المتجر، يا إما الطلب فيه خصم.</div></div>` : ""}
    <input id="oq" class="adm-search" placeholder="ابحث برقم الطلب أو اسم العميل أو الموبايل" value="${PKW.esc(pane.dataset.q || "")}">
    <div class="adm-chips">${[["", "الكل"], ...STATUSES.map(([k, l]) => [k, l])].map(([k, l]) => {
      const n = k ? orders.filter((o) => (o.status || "new") === k).length : orders.length;
      return `<button class="adm-chip${st === k ? " on" : ""}" data-st="${PKW.esc(k)}" type="button">${PKW.esc(l)} <i>${n}</i></button>`;
    }).join("")}</div>
    <div class="adm-list" style="margin-top:12px">${shown.map((o) => orderCard(o, true)).join("") || '<div class="muted">مفيش طلبات مطابقة</div>'}</div></div>`;
  const inp = document.getElementById("oq");
  inp.oninput = () => { pane.dataset.q = inp.value; clearTimeout(inp._t); inp._t = setTimeout(() => ordersPane(pane), 350); };
  pane.querySelectorAll("[data-st]").forEach((b) => b.onclick = () => { pane.dataset.st = b.dataset.st; ordersPane(pane); });
  pane.querySelectorAll("[data-status]").forEach((s) => s.onchange = async () => {
    await DB.collection("pkw_orders").doc(s.dataset.status).update({ status: s.value, updatedAt: Date.now(), history: firebase.firestore.FieldValue.arrayUnion({ status: s.value, at: Date.now(), by: ME.email }) });
    await log("تغيير حالة طلب", s.dataset.status + " → " + s.value);
    PKW.toast("تم تحديث حالة الطلب"); ordersPane(pane);
  });
}

async function reviewsPane(pane) {
  const list = (await loadCol("pkw_reviews")).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  pane.innerHTML = `<div class="panel"><h3 class="ph">التقييمات (${list.length})</h3>
    <div class="muted" style="font-size:12.5px;margin:8px 0 12px">أي تقييم بيتشال من هنا بيختفي من صفحة المنتج فورًا. «شراء موثق» معناها إن التقييم مربوط بطلب حقيقي لنفس الحساب فيه نفس المنتج.</div>
    <div class="adm-list">${list.map((r) => {
      const p = PKW.S.allProducts.find((x) => x.id === r.productId);
      return `<div class="adm-row">
      <div class="adm-row-main"><b>${PKW.esc(r.name || "بدون اسم")}</b><b class="nw">${"★".repeat(Math.max(1, Math.min(5, Number(r.rating) || 5)))}</b>${r.verified ? '<span class="status done">شراء موثق</span>' : ""}</div>
      <div class="adm-row-sub">${PKW.esc(p ? PKW.nm(p, "name") : r.productId)} · ${new Date(r.createdAt || Date.now()).toLocaleString("ar-EG")}</div>
      <div class="adm-row-sub">${PKW.esc(r.text || "")}</div>
      <div class="adm-actions"><button class="btn btn-ghost btn-sm" data-rvdel="${PKW.esc(r.id)}" style="color:#b03a2e">حذف التقييم</button></div></div>`;
    }).join("") || '<div class="muted">مفيش تقييمات لسه</div>'}</div></div>`;
  pane.querySelectorAll("[data-rvdel]").forEach((b) => b.onclick = async () => {
    if (!confirm("حذف التقييم؟")) return;
    await DB.collection("pkw_reviews").doc(b.dataset.rvdel).delete();
    await log("حذف تقييم", b.dataset.rvdel); PKW.toast("اتحذف"); reviewsPane(pane);
  });
}

async function customersPane(pane) {
  const users = await loadCol("pkw_users");
  const orders = await loadOrders();
  const rows = users.map((u) => {
    const mine = orders.filter((o) => o.userId === u.id && o.status !== "cancelled");
    return { ...u, orders: mine.length, spent: mine.reduce((n, o) => n + Number(o.total || 0), 0) };
  }).sort((a, b) => b.spent - a.spent);
  pane.innerHTML = `<div class="panel"><h3 class="ph">العملاء (${rows.length})</h3>
    <input id="custSearch" type="search" autocomplete="off" placeholder="ابحث بالاسم أو الإيميل أو الموبايل"
      style="width:100%;margin:10px 0 12px;padding:11px 13px;border:1.5px solid var(--line);border-radius:12px;font-family:inherit;font-size:13.5px">
    <div class="adm-list" id="custList"></div></div>`;
  const listEl = document.getElementById("custList");
  const draw = (q) => {
    const qq = String(q || "").trim().toLowerCase();
    const shown = qq ? rows.filter((u) => [u.name, u.email, u.phone].some((v) => String(v || "").toLowerCase().indexOf(qq) >= 0)) : rows;
    listEl.innerHTML = shown.map((u) => `<div class="adm-card">
      <div class="adm-avatar">${PKW.esc((u.name || u.email || "?").trim().charAt(0))}</div>
      <div class="adm-card-body">
        <b>${PKW.esc(u.name || "بدون اسم")}${u.blocked ? ' <span class="status cancel">محظور</span>' : ""}</b>
        <small class="muted">${PKW.esc(u.email || "")}${u.phone ? " · " + PKW.esc(u.phone) : ""}</small>
        <div class="adm-nums"><span class="nw">${u.orders} طلب</span><span class="nw">${PKW.money(u.spent)}</span></div>
        <div class="adm-actions">
          <button class="btn btn-ghost btn-sm" data-cust="${PKW.esc(u.id)}">التفاصيل</button>
          <button class="btn btn-ghost btn-sm" data-block="${PKW.esc(u.id)}">${u.blocked ? "إلغاء الحظر" : "حظر"}</button>
        </div>
        <div id="cbox_${PKW.esc(u.id)}" class="hide"></div>
      </div></div>`).join("") || `<div class="muted">${qq ? "مفيش عميل مطابق للبحث" : "مفيش عملاء مسجلين"}</div>`;
    wire();
  };
  const wire = () => {
    listEl.querySelectorAll("[data-block]").forEach((b) => b.onclick = async () => {
      const u = rows.find((x) => x.id === b.dataset.block);
      const ban = !u.blocked;
      const at = Date.now(), reason = "حظر من اللوحة";
      if (ban) {
        // الحظر الحقيقي في pkw_bans — القواعد بتقراه وقت كتابة الطلب. علامة المستخدم للعرض بس.
        await DB.collection("pkw_bans").doc(u.id).set({ uid: u.id, name: u.name || "", phone: u.phone || "", email: String(u.email || "").toLowerCase(), reason, at, by: ME.email });
        if (u.phone) await DB.collection("pkw_bans").doc(String(u.phone)).set({ phone: String(u.phone), uid: u.id, reason, at, by: ME.email });
        if (u.email) await DB.collection("pkw_bans").doc(String(u.email).toLowerCase()).set({ email: String(u.email).toLowerCase(), uid: u.id, reason, at, by: ME.email });
      } else {
        try { await DB.collection("pkw_bans").doc(u.id).delete(); } catch (e) {}
        if (u.phone) { try { await DB.collection("pkw_bans").doc(String(u.phone)).delete(); } catch (e) {} }
        if (u.email) { try { await DB.collection("pkw_bans").doc(String(u.email).toLowerCase()).delete(); } catch (e) {} }
      }
      await DB.collection("pkw_users").doc(u.id).set({ blocked: ban }, { merge: true });
      await log(ban ? "حظر عميل" : "إلغاء حظر عميل", u.email || u.id);
      customersPane(pane);
    });
    listEl.querySelectorAll("[data-cust]").forEach((b) => b.onclick = async () => {
      const u = rows.find((x) => x.id === b.dataset.cust);
      const box = document.getElementById("cbox_" + u.id);
      if (!box.classList.contains("hide")) return box.classList.add("hide");
      const mine = orders.filter((o) => o.userId === u.id);
      box.innerHTML = `<div class="adm-detail">
        <div class="muted" style="font-size:12.5px">${PKW.esc(u.phone || "بدون موبايل")} · ${PKW.esc(u.gov || "")} · ${PKW.esc(u.address || "")}</div>
        <div style="margin-top:8px">${mine.length ? mine.map((o) => `<div class="row-line"><span class="nw">${PKW.esc(o.code)}</span><span class="muted nw">${PKW.money(o.total)}</span></div>`).join("") : '<span class="muted">مفيش طلبات</span>'}</div>
        <div class="field" style="margin-top:10px"><label>ملاحظات خاصة (مش بتظهر للعميل)</label>
          <textarea id="note_${PKW.esc(u.id)}" rows="2">${PKW.esc(u.adminNote || "")}</textarea></div>
        <button class="btn btn-dark btn-sm" data-note="${PKW.esc(u.id)}">حفظ الملاحظة</button>
      </div>`;
      box.classList.remove("hide");
      box.querySelector("[data-note]").onclick = async () => {
        await DB.collection("pkw_users").doc(u.id).set({ adminNote: document.getElementById("note_" + u.id).value.trim() }, { merge: true });
        await log("حفظ ملاحظة عميل", u.email || u.id); PKW.toast("تم حفظ الملاحظة");
      };
    });
  };
  document.getElementById("custSearch").oninput = (e) => draw(e.target.value);
  draw("");
}

async function couponsPane(pane) {
  const list = await loadCol("pkw_coupons");
  pane.innerHTML = `<div class="panel"><h3 class="ph">كوبونات الخصم (${list.length})</h3>
    <div class="row2" style="margin-top:10px">
      <div class="field"><label>الكود</label><input id="cc" placeholder="PANDA10"></div>
      <div class="field"><label>النوع</label><select id="ct"><option value="percent">نسبة %</option><option value="fixed">مبلغ ثابت</option></select></div>
    </div>
    <div class="row2">
      <div class="field"><label>القيمة</label><input id="cv" type="number" inputmode="decimal" placeholder="10"></div>
      <div class="field"><label>أقل قيمة للطلب</label><input id="cm" type="number" inputmode="decimal" placeholder="0"></div>
    </div>
    <div class="row2">
      <div class="field"><label>يبدأ (اختياري)</label><input id="cs" type="date"></div>
      <div class="field"><label>ينتهي (اختياري)</label><input id="ce" type="date"></div>
    </div>
    <button class="btn btn-gold btn-sm" id="cadd">إضافة الكوبون</button>
    <div class="adm-list" style="margin-top:14px">${list.map((c) => `<div class="adm-row">
      <div class="adm-row-main"><b class="nw">${PKW.esc(c.id)}</b><b class="nw">${c.type === "percent" ? c.value + "%" : PKW.money(c.value)}</b></div>
      <div class="adm-row-sub">${c.minOrder ? "أقل قيمة " + PKW.money(c.minOrder) : "بدون حد أدنى"}${c.startsAt ? " · من " + new Date(c.startsAt).toLocaleDateString("ar-EG") : ""}${c.endsAt ? " · لحد " + new Date(c.endsAt).toLocaleDateString("ar-EG") : ""}</div>
      <div class="adm-actions"><span class="status ${c.active === false ? "cancel" : "done"}">${c.active === false ? "موقوف" : "شغال"}</span>
        <button class="btn btn-ghost btn-sm" data-ctoggle="${PKW.esc(c.id)}">${c.active === false ? "تشغيل" : "إيقاف"}</button>
        <button class="btn btn-ghost btn-sm" data-cdel="${PKW.esc(c.id)}" style="color:#b03a2e">حذف</button></div></div>`).join("") || '<div class="muted">مفيش كوبونات</div>'}</div></div>`;
  document.getElementById("cadd").onclick = async () => {
    const code = document.getElementById("cc").value.trim().toUpperCase();
    if (!code) return PKW.toast("اكتب الكود");
    const sv = document.getElementById("cs").value, ev = document.getElementById("ce").value;
    await DB.collection("pkw_coupons").doc(code).set({
      code: code,
      type: document.getElementById("ct").value, value: Number(document.getElementById("cv").value || 0),
      minOrder: Number(document.getElementById("cm").value || 0), active: true,
      startsAt: sv ? new Date(sv + "T00:00:00").getTime() : null, endsAt: ev ? new Date(ev + "T23:59:59").getTime() : null,
      createdAt: Date.now()
    });
    await log("إضافة كوبون", code); PKW.toast("تمت الإضافة"); couponsPane(pane);
  };
  pane.querySelectorAll("[data-ctoggle]").forEach((b) => b.onclick = async () => {
    const c = list.find((x) => x.id === b.dataset.ctoggle);
    await DB.collection("pkw_coupons").doc(c.id).set({ active: c.active === false }, { merge: true }); couponsPane(pane);
  });
  pane.querySelectorAll("[data-cdel]").forEach((b) => b.onclick = async () => {
    if (!confirm("حذف الكوبون؟")) return;
    await DB.collection("pkw_coupons").doc(b.dataset.cdel).delete(); await log("حذف كوبون", b.dataset.cdel); couponsPane(pane);
  });
}

async function saveBanners(list) {
  await DB.collection("pkw_public").doc("config").set({ banners: list }, { merge: true });
  await PKW.loadCatalog(true);
  await log("تحديث البانرات");
}
async function bannersPane(pane) {
  const list = ((PKW.S.settings || {}).banners || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0));
  pane.innerHTML = `<div class="panel"><h3 class="ph">بانرات الصفحة الرئيسية (${list.length})</h3>
    <p class="muted" style="font-size:12.5px">الصور بس على الخطة المجانية (الفيديو مش ممكن). تقدر تضيف لينك فيديو يوتيوب يفتح لما حد يضغط البانر.</p>
    <div class="adm-list" style="margin-top:12px">${list.map((b) => `<div class="adm-card">
      <img src="${PKW.esc(b.image || "")}" alt="">
      <div class="adm-card-body">
        <b>${PKW.esc(b.title || "بانر")}</b>
        <small class="muted">${b.active === false ? "موقوف" : "ظاهر"} · ترتيب ${Number(b.order || 0)}</small>
        <small class="muted" style="word-break:break-all">${PKW.esc(b.link || "بدون لينك")}</small>
        <div class="adm-actions">
          <button class="btn btn-ghost btn-sm" data-bup="${PKW.esc(b.id)}">ترتيب أعلى</button>
          <button class="btn btn-ghost btn-sm" data-btoggle="${PKW.esc(b.id)}">${b.active === false ? "تشغيل" : "إيقاف"}</button>
          <button class="btn btn-ghost btn-sm" data-bdel="${PKW.esc(b.id)}" style="color:#b03a2e">حذف</button>
        </div></div></div>`).join("") || '<div class="muted">مفيش بانرات</div>'}</div>
    <div class="adm-detail" style="margin-top:14px">
      <div class="field"><label>عنوان البانر (اختياري)</label><input id="bt" placeholder="عرض الصيف"></div>
      <div class="field"><label>لينك يفتح عند الضغط (اختياري)</label><input id="bl" placeholder="shop.html أو https://youtube.com/..."></div>
      <div class="row2"><div class="field"><label>الترتيب</label><input id="bo" type="number" inputmode="numeric" value="${list.length}"></div>
        <div class="field"><label>الصورة</label><label class="btn btn-line btn-sm" style="cursor:pointer;width:100%">اختار صورة<input type="file" id="bf" accept="image/*" style="display:none"></label></div></div>
      <button class="btn btn-gold btn-sm" id="badd">إضافة البانر</button>
    </div></div>`;
  let picked = "";
  document.getElementById("bf").onchange = async (e) => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    picked = await shrinkImage(f, 1200, 0.8); PKW.toast("الصورة جاهزة");
  };
  document.getElementById("badd").onclick = async () => {
    if (!picked) return PKW.toast("اختار صورة الأول");
    const cur = ((PKW.S.settings || {}).banners || []).slice();
    cur.push({ id: "b" + Date.now().toString(36), title: document.getElementById("bt").value.trim(), link: document.getElementById("bl").value.trim(), image: picked, order: Number(document.getElementById("bo").value || 0), active: true, createdAt: Date.now() });
    await saveBanners(cur);
    await log("إضافة بانر"); PKW.toast("تمت الإضافة"); bannersPane(pane);
  };
  pane.querySelectorAll("[data-btoggle]").forEach((b) => b.onclick = async () => {
    const cur = ((PKW.S.settings || {}).banners || []).map((x) => x.id === b.dataset.btoggle ? { ...x, active: x.active === false } : x);
    await saveBanners(cur); bannersPane(pane);
  });
  pane.querySelectorAll("[data-bdel]").forEach((b) => b.onclick = async () => {
    if (!confirm("حذف البانر؟")) return;
    const cur = ((PKW.S.settings || {}).banners || []).filter((x) => x.id !== b.dataset.bdel);
    await saveBanners(cur); bannersPane(pane);
  });
  pane.querySelectorAll("[data-bup]").forEach((b) => b.onclick = async () => {
    const cur = ((PKW.S.settings || {}).banners || []).map((x) => x.id === b.dataset.bup ? { ...x, order: Math.max(0, Number(x.order || 0) - 1) } : x);
    await saveBanners(cur); bannersPane(pane);
  });
}


function outfitForm(o, all, done) {
  const box = document.getElementById("ofReady");
  const v = o || { name_ar: "", items: [], discount: 0, active: true };
  box.innerHTML = `<div class="panel" style="margin-top:10px">
    <div class="field"><label>اسم الطقم</label><input id="o_name" value="${PKW.esc(v.name_ar || "")}" placeholder="مثال: طقم خروج بناتي"></div>
    <div class="field"><label>القطع</label><div class="pair-grid">${all.map((x) => `
      <label class="pair-opt"><input type="checkbox" data-oi="${PKW.esc(x.id)}" ${(v.items || []).includes(x.id) ? "checked" : ""}><span>${PKW.esc(x.name_ar)}</span><i>${PKW.money(x.price)}</i></label>`).join("")}</div></div>
    <div class="row2"><div class="field"><label>خصم الطقم % (اختياري)</label><input id="o_disc" type="number" min="0" max="50" value="${Number(v.discount || 0) || ""}" placeholder="—"></div>
      <div class="field"><label>الحالة</label><select id="o_active"><option value="1" ${v.active !== false ? "selected" : ""}>ظاهر</option><option value="0" ${v.active === false ? "selected" : ""}>مخفي</option></select></div></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-gold btn-sm" id="oSave">حفظ الطقم</button>
      <button class="btn btn-ghost btn-sm" id="oCancel">إلغاء</button></div>
    <div id="oState" class="muted" style="font-size:12px;margin-top:6px"></div></div>`;
  document.getElementById("oCancel").onclick = () => { box.innerHTML = "جاري التحميل…"; done(); };
  document.getElementById("oSave").onclick = async () => {
    const items = [...box.querySelectorAll("[data-oi]:checked")].map((i) => i.dataset.oi);
    const name = document.getElementById("o_name").value.trim();
    const st = document.getElementById("oState");
    if (!name) { st.textContent = "اكتب اسم للطقم"; return; }
    if (items.length < 2) { st.textContent = "اختار قطعتين على الأقل"; return; }
    const data = { name_ar: name.slice(0, 60), items: items.slice(0, 8), discount: Math.max(0, Math.min(50, Number(document.getElementById("o_disc").value || 0))), active: document.getElementById("o_active").value === "1", createdAt: (o && o.createdAt) || Date.now() };
    try {
      if (o && o.id) await DB.collection("pkw_outfits").doc(o.id).set(data, { merge: true });
      else await DB.collection("pkw_outfits").add(data);
      await log("حفظ طقم جاهز", name);
      box.innerHTML = "جاري التحميل…"; done();
    } catch (e) {
      st.textContent = "تعذر الحفظ: " + (e.message || e) + (String(e.message || "").includes("permission") ? " — القواعد الجديدة لسه محتاجة نشر" : "");
    }
  };
}

function settingsPane(pane) {
  const s = PKW.S.settings || {};
  const govs = PKW.govs;
  const fees = s.govFees || {};
  const missing = govs.filter((g) => !Number(fees[g]));
  pane.innerHTML = `
  <div class="panel"><h3 class="ph">إعدادات المتجر<span class="dirty-chip" id="dirtyChip">تغييرات غير محفوظة</span></h3>
    <p class="ph-desc">كل اللي هنا بيظهر في المتجر مباشرة بعد الحفظ. أي خانة فاضية معناها إن الحاجة دي مش مفعّلة.</p>
    <div class="row2"><div class="field"><label>اسم المتجر (عربي)</label><input id="s_ar" value="${PKW.esc(s.store_ar || "")}"></div>
      <div class="field"><label>Store name (EN)</label><input id="s_en" value="${PKW.esc(s.store_en || "")}"></div></div>
    <div class="field"><label>وصف المتجر</label><textarea id="s_desc" rows="2">${PKW.esc(s.desc_ar || "")}</textarea></div>
    <div class="field"><label><input type="checkbox" id="s_shipok" ${s.shippingConfirmed === true ? "checked" : ""}> قيمة الشحن مؤكدة (لازم تتعلّم قبل ما تظهر للعميل)</label></div>
    <div class="field"><label>مدة الاستبدال والاسترجاع (أيام)</label><div class="hint">بتظهر في الرئيسية وصفحة التواصل. لو مش متأكد من المدة، قول لنا ونغيّرها.</div><input id="s_ret" type="number" min="0" max="60" value="${PKW.esc(s.returnsDays || 14)}"></div>
    <div class="field"><label>إنستجرام (رابط كامل)</label><input id="s_ig" value="${PKW.esc(s.instagram || "https://www.instagram.com/2pandamini")}" placeholder="https://www.instagram.com/2pandamini" dir="ltr"></div>
    <div class="field"><label>تيك توك (رابط كامل)</label><input id="s_tt" value="${PKW.esc(s.tiktok || "https://www.tiktok.com/@pandakidswear0")}" placeholder="https://www.tiktok.com/@pandakidswear0" dir="ltr"></div>
    <div class="field"><label>صفحة فيسبوك (رابط كامل)</label><input id="s_fb" value="${PKW.esc(s.facebook || "https://www.facebook.com/pandakids53")}" placeholder="https://www.facebook.com/pandakids53" dir="ltr"></div>
    <div class="field"><label>رقم واتساب (بكود الدولة)</label><div class="hint">مثال: 201207419368 — من غير + ومن غير مسافات. ده رقم زرار الواتساب في كل الموقع.</div><input id="s_wa" value="${PKW.esc(s.whatsapp || "")}" placeholder="201207419368"></div>
    <div class="field"><label>لينك الشعار</label><input id="s_logo" value="${PKW.esc(s.logo || "")}" placeholder="assets/logo-panda.png"></div>
    <div class="field"><label>لينك صورة البانر الافتراضية</label><input id="s_banner" value="${PKW.esc(s.bannerUrl || "")}" placeholder="assets/banner-shop.jpg"></div>
    <div class="row2"><div class="field"><label>قيمة الشحن (جنيه)</label><div class="hint">سيبها فاضية لحد ما تتأكد — وقتها المتجر بيقول للعميل "الشحن بيتأكد قبل التسليم" بدل ما يحسب رقم.</div><input id="s_ship" type="number" inputmode="decimal" value="${s.shipping != null && s.shipping !== "" ? Number(s.shipping) : ""}" placeholder="—"></div>
      <div class="field"><label>شحن مجاني فوق (جنيه)</label><div class="hint">فاضي أو 0 = مفيش شحن مجاني.</div><input id="s_free" type="number" inputmode="decimal" value="${Number(s.freeOver || 0) || ""}" placeholder="—"></div></div>
    <div class="field"><label>أقل قيمة للطلب (فاضي أو 0 = بدون)</label><input id="s_min" type="number" inputmode="decimal" value="${Number(s.minOrder || 0) || ""}" placeholder="—"></div>
    <div class="field"><label>شريط الأخبار في أعلى الموقع</label>
      <label class="pay-opt"><input type="checkbox" id="s_news_on" ${s.newsOn === false ? "" : "checked"}><span>الشريط شغّال <i class="pay-note">لو مفيش أخبار نشطة أو الشريط مقفول، مش هيظهر أي شريط خالص</i></span></label>
      <div id="newsList" class="news-list"></div>
      <button class="btn btn-line btn-sm" id="newsAdd" style="margin-top:8px">+ خبر جديد</button>
      <div id="newsState" class="muted" style="font-size:12px;margin-top:6px"></div>
    </div>
    <div class="field"><label>طرق الدفع المتاحة</label>
      <label class="pay-opt"><input type="checkbox" id="s_cod" ${s.payments && s.payments.cod === false ? "" : "checked"}><span>الدفع عند الاستلام</span></label>
      <label class="pay-opt"><input type="checkbox" id="s_wallet" ${s.payments && s.payments.wallet ? "checked" : ""}><span>فودافون كاش <i class="pay-note">مش هيظهر للعميل غير لما تحط رقم المحفظة تحت</i></span></label>
      <div class="field" style="margin-top:8px"><label>رقم محفظة فودافون كاش (لو فاضي، الخيار مش بيظهر في الدفع)</label><input id="s_wnum" value="${PKW.esc(s.walletNumber || "")}" placeholder="010xxxxxxxx" inputmode="tel"></div></div>
    <div class="field"><label>نسّقلي لبس طفلي</label>
      <label class="pay-opt"><input type="checkbox" id="s_of_on" ${s.outfitOn === false ? "" : "checked"}><span>الفيتشر شغّال في المتجر</span></label>
      <div class="row2" style="margin-top:8px">
        <div class="field"><label>نسبة خصم الطقم % (اختياري)</label><input id="s_of_disc" type="number" inputmode="numeric" min="0" max="50" value="${Number(s.outfitDiscount || 0) || ""}" placeholder="—"></div>
        <div class="field"><label>كود كوبون خصم الطقم (لازم يكون موجود في الخصومات)</label><input id="s_of_code" value="${PKW.esc(s.outfitCoupon || "")}" placeholder="OUTFIT10" dir="ltr"></div>
      </div>
      <div class="muted" style="font-size:12px;margin-top:4px">الخصم بيتطبق فعليًا في السلة من خلال الكوبون ده — مفيش خصم بيتحسب في المتصفح من غير كوبون حقيقي.</div>
      <div id="of_stats" class="muted" style="font-size:12px;margin-top:8px">جاري قراءة إحصائيات الاستخدام…</div>
    </div>
    <div class="field"><label>دليل المقاسات</label>
      <div class="muted" style="font-size:12px;margin-bottom:8px">الجدول ده بيظهر في صفحة المنتج. تقدر تعمله لقسم معين، أو تسيبه كقالب عام لكل الأقسام.</div>
      <select id="sgCat" class="adm-sel" style="max-width:100%">
        <option value="">قالب عام (كل الأقسام)</option>
        ${PKW.S.cats.map((c) => `<option value="${PKW.esc(c.id)}">${PKW.esc(PKW.nm(c, "name"))}</option>`).join("")}
      </select>
      <div id="sgTable" style="margin-top:10px"></div>
      <div id="sgState" class="muted" style="font-size:12px;margin-top:6px"></div>
    </div>
    <div class="field"><label>تنسيق الأطقم — أي منتج يتجوز مع أي</label>
      <div class="muted" style="font-size:12px;margin-bottom:8px">من غير أي تخصيص، المتجر بيختار لوحده (نفس القسم/اللون/السعر/السن). لو حددت منتج هنا، الاقتراحات بتتحصر في اللي تختاره.</div>
      <select id="pairBase" class="adm-sel" style="max-width:100%">
        <option value="">— اختار منتج —</option>
        ${PKW.S.allProducts.map((x) => `<option value="${PKW.esc(x.id)}">${PKW.esc(x.name_ar)}</option>`).join("")}
      </select>
      <div id="pairList" style="margin-top:10px"></div>
      <div id="pairState" class="muted" style="font-size:12px;margin-top:6px"></div>
    </div>
    <div class="field"><label>أطقم جاهزة</label>
      <div id="ofReady" class="muted" style="font-size:12px">جاري التحميل…</div>
    </div>
    <div class="save-wrap"><button class="btn btn-gold" id="ssave">حفظ الإعدادات</button>
      <div class="save-state" id="ssaveState"></div></div></div>

  <div class="panel" style="margin-top:16px"><h3 class="ph">الشحن لكل محافظة</h3>
    <p class="muted" style="font-size:12.5px">أي محافظة من غير سعر، المتجر بيقول للعميل "الشحن بيتأكد معاك قبل التسليم" — مفيش أرقام مخترعة. ${missing.length ? `<b>${missing.length} محافظة لسه بدون سعر.</b>` : "كل المحافظات مسعّرة."}</p>
    <div class="gov-grid">${govs.map((g) => `<label class="gov-cell"><span>${g}</span><input type="number" inputmode="decimal" data-gov="${PKW.esc(g)}" value="${fees[g] ? Number(fees[g]) : ""}" placeholder="—"></label>`).join("")}</div>
    <button class="btn btn-dark btn-sm" id="gsave" style="margin-top:12px">حفظ أسعار الشحن</button></div>

  <div class="panel" style="margin-top:16px"><h3 class="ph">وضع الصيانة</h3>
    <p class="muted" style="font-size:12.5px">لما تشغّله، الزوار بيشوفوا صفحة صيانة فيها الشعار ورقم واتساب، ومحدش يقدر يوصل للمنتجات أو السلة أو الدفع. إنت وفريقك بتشوفوا المتجر عادي.</p>
    ${s.maintenance ? `<button class="btn btn-gold" id="moff">إعادة فتح المتجر</button>` : `<button class="btn btn-line" id="mon">تشغيل وضع الصيانة</button>`}</div>

  <div class="panel" style="margin-top:16px"><h3 class="ph">صور الأقسام</h3>
    <p class="muted" style="font-size:12.5px">صورة واحدة لكل قسم. ارفع من الموبايل أو حط لينك. سيبها فاضية لترجع للأيقونة.</p>
    <div class="cat-list">${PKW.S.cats.map((c) => `<div data-catrow="${PKW.esc(c.id)}" class="cat-row">
      <div class="cat-head">
        <span class="cat-thumb">${c.image ? `<img src="${PKW.esc(c.image)}" alt="">` : '<i>لا صورة</i>'}</span>
        <b class="cat-name">${PKW.esc(PKW.nm(c, "name"))}</b>
      </div>
      <input class="cat-url" data-caturl="${PKW.esc(c.id)}" value="${PKW.esc(c.image && !String(c.image).startsWith("data:") ? c.image : "")}" placeholder="assets/cats/${PKW.esc(c.id)}.jpg">
      <input type="file" accept="image/*" data-catfile="${PKW.esc(c.id)}" style="display:none">
      <div class="cat-actions">
        <button class="btn btn-line btn-sm" data-catup="${PKW.esc(c.id)}" type="button">ارفع صورة</button>
        <button class="btn btn-dark btn-sm" data-catsave="${PKW.esc(c.id)}" type="button">حفظ</button>
        <button class="btn btn-line btn-sm" data-catclear="${PKW.esc(c.id)}" type="button">مسح</button>
      </div>
    </div>`).join("")}</div></div>

  <div class="panel" style="margin-top:16px"><h3 class="ph">نصوص الصفحات</h3>
    <div class="field"><label>نص صفحة "من نحن"</label><textarea id="s_about" rows="4">${PKW.esc(s.aboutText || "")}</textarea></div>
    <div class="field"><label>نص صفحة "الاستبدال والاسترجاع"</label><textarea id="s_ret" rows="4">${PKW.esc(s.returnsText || "")}</textarea></div>
    <button class="btn btn-dark btn-sm" id="ptsave">حفظ النصوص</button></div>`;

  /* ---------- محرر دليل المقاسات ---------- */
  (function sizeGuideEditor() {
    const sel = document.getElementById("sgCat");
    const box = document.getElementById("sgTable");
    const st = document.getElementById("sgState");
    if (!sel) return;
    const g = JSON.parse(JSON.stringify((PKW.S.settings || {}).sizeGuide || {}));
    g.byCat = g.byCat || {};
    const rowsFor = (cat) => (cat ? (g.byCat[cat] || []) : (g.default || []));
    const paint = () => {
      const cat = sel.value;
      const rows = rowsFor(cat);
      box.innerHTML = `<table class="size-edit"><thead><tr><th>المقاس</th><th>الطول</th><th>الصدر</th><th>الوسط</th><th>الوزن</th><th></th></tr></thead>
        <tbody>${rows.map((r, i) => `<tr>
          <td><input data-sgf="${i}" data-k="size" value="${PKW.esc(r.size || "")}" placeholder="3-6"></td>
          <td><input data-sgf="${i}" data-k="len" value="${PKW.esc(r.len || "")}" inputmode="decimal"></td>
          <td><input data-sgf="${i}" data-k="chest" value="${PKW.esc(r.chest || "")}" inputmode="decimal"></td>
          <td><input data-sgf="${i}" data-k="waist" value="${PKW.esc(r.waist || "")}" inputmode="decimal"></td>
          <td><input data-sgf="${i}" data-k="weight" value="${PKW.esc(r.weight || "")}" inputmode="decimal"></td>
          <td><button class="btn btn-ghost btn-sm" data-sgdel="${i}" style="color:#b03a2e">×</button></td>
        </tr>`).join("") || `<tr><td colspan="6" class="muted">مفيش صفوف — المنتج هيوري الدليل العام.</td></tr>`}</tbody></table>
        <button class="btn btn-line btn-sm" id="sgAdd" style="margin-top:8px">+ صف</button>
        <button class="btn btn-gold btn-sm" id="sgSave" style="margin-top:8px">حفظ الدليل</button>`;
      box.querySelectorAll("[data-sgf]").forEach((el) => el.oninput = () => {
        const i = Number(el.dataset.sgf);
        const target = cat ? (g.byCat[cat] = g.byCat[cat] || []) : (g.default = g.default || []);
        target[i] = target[i] || {};
        target[i][el.dataset.k] = el.value.trim();
      });
      box.querySelectorAll("[data-sgdel]").forEach((el) => el.onclick = () => {
        const i = Number(el.dataset.sgdel);
        if (cat) g.byCat[cat].splice(i, 1); else g.default.splice(i, 1);
        paint();
      });
      document.getElementById("sgAdd").onclick = () => {
        const target = cat ? (g.byCat[cat] = g.byCat[cat] || []) : (g.default = g.default || []);
        target.push({ size: "", len: "", chest: "", waist: "", weight: "" });
        paint();
      };
      document.getElementById("sgSave").onclick = async () => {
        const clean = (arr) => (arr || []).filter((r) => r && String(r.size || "").trim());
        g.default = clean(g.default);
        Object.keys(g.byCat).forEach((k) => { g.byCat[k] = clean(g.byCat[k]); if (!g.byCat[k].length) delete g.byCat[k]; });
        try {
          await DB.collection("pkw_public").doc("config").set({ sizeGuide: { default: g.default || [], byCat: g.byCat } }, { merge: true });
          await log("حفظ دليل المقاسات", cat || "قالب عام");
          st.textContent = "اتحفظ — بيظهر في صفحة المنتج فورًا";
          st.style.color = "#1c7a4a";
          await PKW.loadCatalog(true);
        } catch (e) { st.textContent = "تعذر الحفظ: " + (e.message || e); st.style.color = "#8f2f22"; }
      };
    };
    sel.onchange = paint;
    paint();
  })();

  /* ---------- محرر شريط الأخبار ---------- */
  (function newsEditor() {
    const box = document.getElementById("newsList");
    const st = document.getElementById("newsState");
    if (!box) return;
    let items = Array.isArray((PKW.S.settings || {}).news) ? JSON.parse(JSON.stringify(PKW.S.settings.news)) : [];
    const paint = () => {
      box.innerHTML = items.length ? items.map((n, i) => `
        <div class="news-item" data-ni="${i}">
          <div class="news-row">
            <label class="pay-opt"><input type="checkbox" data-non="${i}" ${n.on === false ? "" : "checked"}><span>ظاهر</span></label>
            <div class="news-move">
              <button class="btn btn-ghost btn-sm" data-nup="${i}" ${i === 0 ? "disabled" : ""}>▲</button>
              <button class="btn btn-ghost btn-sm" data-ndown="${i}" ${i === items.length - 1 ? "disabled" : ""}>▼</button>
              <button class="btn btn-ghost btn-sm" data-ndel="${i}" style="color:#b03a2e">حذف</button>
            </div>
          </div>
          <div class="field"><label>النص</label><input data-ntext="${i}" value="${PKW.esc(n.text || "")}" placeholder="مثال: وصلنا مقاسات جديدة"></div>
          <div class="row2">
            <div class="field"><label>لينك (اختياري)</label><input data-nlink="${i}" value="${PKW.esc(n.link || "")}" placeholder="shop.html" dir="ltr"></div>
            <div class="field"><label>من تاريخ</label><input type="date" data-nfrom="${i}" value="${PKW.esc(n.from || "")}"></div>
          </div>
          <div class="field"><label>لحد تاريخ</label><input type="date" data-nto="${i}" value="${PKW.esc(n.to || "")}"></div>
        </div>`).join("") : `<div class="muted" style="font-size:12.5px">مفيش أخبار. الشريط مش هيظهر خالص.</div>`;
      box.querySelectorAll("[data-ntext]").forEach((el) => el.oninput = () => { items[Number(el.dataset.ntext)].text = el.value; });
      box.querySelectorAll("[data-nlink]").forEach((el) => el.oninput = () => { items[Number(el.dataset.nlink)].link = el.value; });
      box.querySelectorAll("[data-nfrom]").forEach((el) => el.onchange = () => { items[Number(el.dataset.nfrom)].from = el.value; });
      box.querySelectorAll("[data-nto]").forEach((el) => el.onchange = () => { items[Number(el.dataset.nto)].to = el.value; });
      box.querySelectorAll("[data-non]").forEach((el) => el.onchange = () => { items[Number(el.dataset.non)].on = el.checked; });
      box.querySelectorAll("[data-ndel]").forEach((el) => el.onclick = () => { items.splice(Number(el.dataset.ndel), 1); paint(); });
      box.querySelectorAll("[data-nup]").forEach((el) => el.onclick = () => { const i = Number(el.dataset.nup); if (i > 0) { [items[i - 1], items[i]] = [items[i], items[i - 1]]; paint(); } });
      box.querySelectorAll("[data-ndown]").forEach((el) => el.onclick = () => { const i = Number(el.dataset.ndown); if (i < items.length - 1) { [items[i + 1], items[i]] = [items[i], items[i + 1]]; paint(); } });
    };
    paint();
    document.getElementById("newsAdd").onclick = () => {
      items.push({ id: "n" + Date.now().toString(36), text: "", link: "", from: "", to: "", on: true });
      paint();
    };
    // الحفظ بيتم مع زرار حفظ الإعدادات: بنخزن القائمة في مكانها
    window.__newsItems = () => items;
  })();

  /* ---------- تنسيق الأطقم: اختيار شريك لكل منتج ---------- */
  (function pairEditor() {
    const sel = document.getElementById("pairBase");
    const list = document.getElementById("pairList");
    const st = document.getElementById("pairState");
    if (!sel) return;
    const all = PKW.S.allProducts;
    let pairs = Object.assign({}, (PKW.S.settings || {}).outfitPairs || {});
    const paint = () => {
      const base = sel.value;
      if (!base) { list.innerHTML = ""; st.textContent = ""; return; }
      const chosen = pairs[base] || [];
      list.innerHTML = `<div class="pair-grid">${all.filter((x) => x.id !== base).map((x) => `
        <label class="pair-opt"><input type="checkbox" data-pair="${PKW.esc(x.id)}" ${chosen.includes(x.id) ? "checked" : ""}>
          <span>${PKW.esc(x.name_ar)}</span><i>${PKW.money(x.price)}</i></label>`).join("")}</div>
        <button class="btn btn-gold btn-sm" id="pairSave" style="margin-top:10px">حفظ التنسيق للمنتج ده</button>
        <button class="btn btn-ghost btn-sm" id="pairClear" style="margin-top:10px">إلغاء التخصيص (يرجع للاقتراح التلقائي)</button>`;
      document.getElementById("pairSave").onclick = async () => {
        const ids = [...list.querySelectorAll("[data-pair]:checked")].map((i) => i.dataset.pair);
        pairs[base] = ids;
        await DB.collection("pkw_public").doc("config").set({ outfitPairs: pairs }, { merge: true });
        await log("حفظ تنسيق طقم", base + " → " + ids.length + " قطعة");
        st.textContent = "اتحفظ: " + ids.length + " قطعة مسموح تتجوز مع المنتج ده";
        st.style.color = "#1c7a4a";
        await PKW.loadCatalog(true);
      };
      document.getElementById("pairClear").onclick = async () => {
        delete pairs[base];
        await DB.collection("pkw_public").doc("config").set({ outfitPairs: pairs }, { merge: true });
        await log("إلغاء تنسيق طقم", base);
        st.textContent = "اتلغى التخصيص — رجع للاقتراح التلقائي";
        await PKW.loadCatalog(true);
        paint();
      };
    };
    sel.onchange = paint;
    st.textContent = Object.keys(pairs).length ? Object.keys(pairs).length + " منتج عندهم تنسيق مخصص" : "مفيش تخصيص — المتجر بيقترح لوحده";
  })();

  /* ---------- الأطقم الجاهزة ---------- */
  (function readyOutfits() {
    const box = document.getElementById("ofReady");
    if (!box) return;
    const all = PKW.S.allProducts;
    const load = async () => {
      try {
        const q = await DB.collection("pkw_outfits").get();
        const rows = q.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        box.innerHTML = rows.length ? rows.map((o) => `<div class="adm-row" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line)">
            <div><b>${PKW.esc(o.name_ar || "")}</b><div class="muted" style="font-size:12px">${(o.items || []).map((id) => { const x = all.find((y) => y.id === id); return PKW.esc(x ? x.name_ar : id); }).join(" · ")}</div></div>
            <div style="display:flex;gap:6px"><button class="btn btn-ghost btn-sm" data-oedit="${PKW.esc(o.id)}">تعديل</button>
            <button class="btn btn-ghost btn-sm" data-odel="${PKW.esc(o.id)}" style="color:#b03a2e">حذف</button></div></div>`).join("")
          : `<div>مفيش أطقم جاهزة لسه.</div>`;
        box.insertAdjacentHTML("beforeend", `<button class="btn btn-line btn-sm" id="ofNew" style="margin-top:10px">+ طقم جاهز جديد</button>`);
        document.getElementById("ofNew").onclick = () => outfitForm(null, all, load);
        box.querySelectorAll("[data-oedit]").forEach((b) => b.onclick = () => outfitForm(rows.find((r) => r.id === b.dataset.oedit), all, load));
        box.querySelectorAll("[data-odel]").forEach((b) => b.onclick = async () => {
          if (!confirm("حذف الطقم الجاهز؟")) return;
          await DB.collection("pkw_outfits").doc(b.dataset.odel).delete();
          await log("حذف طقم جاهز", b.dataset.odel);
          box.innerHTML = "جاري التحميل…"; load();
        });
      } catch (e) {
        box.innerHTML = `<div class="muted">تعذر تحميل الأطقم: ${PKW.esc(e.message || String(e))}</div>
          <div class="muted" style="font-size:12px;margin-top:6px">لو ظهر permission-denied، القواعد الجديدة (اللي فيها pkw_outfits) لسه محتاجة نشر.</div>`;
      }
    };
    load();
  })();

  (async function outfitStats() {
    const box = document.getElementById("of_stats");
    if (!box) return;
    try {
      const q = await DB.collection("pkw_outfit_events").where("type", "==", "add_all").limit(500).get();
      const rows = q.docs.map((d) => d.data()).filter((e) => Number(e.at_ms || Date.parse(e.at) || 0) > Date.now() - 30 * 86400000);
      const week = rows.filter((e) => Number(e.at_ms || Date.parse(e.at) || 0) > Date.now() - 7 * 86400000);
      const value = rows.reduce((n, e) => n + Number(e.total || 0), 0);
      const weekValue = week.reduce((n, e) => n + Number(e.total || 0), 0);
      box.textContent = "أطقم اتضافت للسلة: " + rows.length + " في 30 يوم (" + week.length + " في آخر 7 أيام) · قيمتها " + PKW.money(value) + " (" + PKW.money(weekValue) + " في 7 أيام)";
    } catch (e) {
      box.textContent = "تعذر قراءة الإحصائيات: " + (e.message || e);
    }
  })();
  const stateEl = document.getElementById("ssaveState");
  const saveBtn = document.getElementById("ssave");
  const setState = (txt, cls) => { if (stateEl) { stateEl.textContent = txt || ""; stateEl.className = "save-state" + (cls ? " " + cls : ""); } };
  const markDirty = (on) => {
    if (saveBtn) saveBtn.classList.toggle("dirty", on);
    const chip = document.getElementById("dirtyChip");
    if (chip) chip.classList.toggle("on", on);
    window.__admDirty = on;
  };
  if (pane.dataset.dirtyBound !== "1") {
    pane.dataset.dirtyBound = "1";
    pane.addEventListener("input", () => { markDirty(true); setState("فيه تغييرات لسه متحفظتش", ""); });
    pane.addEventListener("change", () => { markDirty(true); });
  }
  window.onbeforeunload = () => (window.__admDirty ? "فيه تغييرات لسه متحفظتش — تحب تسيب الصفحة؟" : undefined);

  saveBtn.onclick = async () => {
    saveBtn.disabled = true;
    saveBtn.textContent = "جاري الحفظ…";
    setState("بنجهز البيانات…", "");
    try {
    // بنكتب الحقول اللي اتغيرت بس مقارنة بالنسخة اللي الصفحة فتحت بيها،
    // عشان تاب قديم ميرجّعش إعدادات قديمة على إعدادات اتغيرت من تاب تاني
    const nextCfg = {
      store_ar: document.getElementById("s_ar").value, store_en: document.getElementById("s_en").value,
      desc_ar: document.getElementById("s_desc").value,
      whatsapp: document.getElementById("s_wa").value.replace(/[^0-9]/g, ""),
      facebook: document.getElementById("s_fb").value.trim(),
      instagram: document.getElementById("s_ig").value.trim(),
      tiktok: document.getElementById("s_tt").value.trim(),
      returnsDays: Number(document.getElementById("s_ret").value) || 14,
      shippingConfirmed: document.getElementById("s_shipok").checked,
      logo: document.getElementById("s_logo").value.trim(),
      bannerUrl: document.getElementById("s_banner").value.trim(),
      shipping: document.getElementById("s_ship").value === "" ? null : Number(document.getElementById("s_ship").value),
      newsOn: document.getElementById("s_news_on").checked,
      news: (typeof window.__newsItems === "function" ? window.__newsItems() : []).filter((n) => String(n.text || "").trim()),
      outfitOn: document.getElementById("s_of_on").checked,
      outfitDiscount: Number(document.getElementById("s_of_disc").value || 0),
      outfitCoupon: document.getElementById("s_of_code").value.trim().toUpperCase(),
      freeOver: Number(document.getElementById("s_free").value || 0),
      minOrder: Number(document.getElementById("s_min").value || 0),
      payments: { cod: document.getElementById("s_cod").checked, wallet: document.getElementById("s_wallet").checked },
      walletNumber: document.getElementById("s_wnum").value.replace(/[^0-9]/g, ""),
      currency: "EGP"
    };
    const baseCfg = PKW.S.settings || {};
    const patchCfg = {};
    Object.keys(nextCfg).forEach((k) => { if (JSON.stringify(nextCfg[k]) !== JSON.stringify(baseCfg[k])) patchCfg[k] = nextCfg[k]; });
    if (Object.keys(patchCfg).length) await DB.collection("pkw_public").doc("config").set(patchCfg, { merge: true });
    await log("حفظ إعدادات المتجر");
    await PKW.loadCatalog(true); PKW.toast("تم الحفظ");
    const t = new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
    saveBtn.textContent = "تم الحفظ";
    saveBtn.classList.remove("dirty");
    markDirty(false);
    setState("تم الحفظ في " + t, "ok");
    setTimeout(() => { saveBtn.textContent = "حفظ الإعدادات"; }, 2200);
    settingsPane(pane);
    return;
    } catch (e) {
      saveBtn.disabled = false;
      saveBtn.textContent = "حفظ الإعدادات";
      setState("مقدرناش نحفظ: " + arErr(e), "err");
    }
  };
  document.getElementById("gsave").onclick = async () => {
    const out = {};
    pane.querySelectorAll("[data-gov]").forEach((i) => { const v = Number(i.value); if (v > 0) out[i.dataset.gov] = v; });
    await DB.collection("pkw_public").doc("config").set({ govFees: out }, { merge: true });
    await log("حفظ أسعار الشحن"); await PKW.loadCatalog(true); PKW.toast("تم حفظ أسعار الشحن"); settingsPane(pane);
  };
  const mon = document.getElementById("mon"), moff = document.getElementById("moff");
  if (mon) mon.onclick = () => setMaintenance(true);
  if (moff) moff.onclick = () => setMaintenance(false);
  document.getElementById("ptsave").onclick = async () => {
    await DB.collection("pkw_public").doc("config").set({ aboutText: document.getElementById("s_about").value, returnsText: document.getElementById("s_ret").value }, { merge: true });
    await PKW.loadCatalog(true); PKW.toast("تم حفظ النصوص");
  };
  const setCatImage = async (id, val) => {
    await DB.collection("pkw_categories").doc(id).set({ image: val || null }, { merge: true });
    await PKW.loadCatalog(true); PKW.toast(val ? "تم حفظ صورة القسم" : "اتمسحت الصورة"); settingsPane(pane);
  };
  pane.querySelectorAll("[data-catsave]").forEach((b) => b.onclick = async () => {
    const id = b.dataset.catsave, inp = pane.querySelector(`[data-caturl="${id}"]`);
    b.disabled = true; try { await setCatImage(id, String(inp.value || "").trim()); } catch (e) { PKW.toast("مش قادر يحفظ"); } b.disabled = false;
  });
  pane.querySelectorAll("[data-catclear]").forEach((b) => b.onclick = async () => { try { await setCatImage(b.dataset.catclear, ""); } catch (e) { PKW.toast("مش قادر يمسح"); } });
  pane.querySelectorAll("[data-catup]").forEach((b) => b.onclick = () => { const f = pane.querySelector(`[data-catfile="${b.dataset.catup}"]`); if (f) f.click(); });
  pane.querySelectorAll("[data-catfile]").forEach((inp) => inp.onchange = async () => {
    const file = inp.files && inp.files[0]; if (!file) return;
    try { await setCatImage(inp.dataset.catfile, await shrinkImage(file, 900, 0.78)); } catch (e) { PKW.toast("مش قادر يرفع الصورة"); }
  });
}

async function staffPane(pane) {
  if (!ME.owner) return (pane.innerHTML = '<div class="panel">إدارة الفريق لصاحب المتجر بس.</div>');
  const list = await loadCol("pkw_staff");
  const PERMS = [["dashboard", "الأرقام"], ["products", "المنتجات"], ["orders", "الطلبات"], ["customers", "العملاء"], ["coupons", "الخصومات"], ["banners", "البانرات"], ["settings", "الإعدادات"], ["logs", "السجل"]];
  pane.innerHTML = `<div class="panel"><h3 class="ph">فريق المتجر (${list.length})</h3>
    <p class="muted" style="font-size:12.5px">ضيف إيميل الموظف واختار اللي يقدر يشوفه. الصلاحيات متطبقة في قاعدة البيانات نفسها، مش في الشاشة بس. حسابك الشخصي دايماً مالك كامل.</p>
    <div class="field"><label>إيميل الموظف</label><input id="se" type="email" placeholder="name@example.com"></div>
    <div class="field"><label>الاسم (اختياري)</label><input id="sn"></div>
    <div class="field"><label>الصلاحيات</label><div class="perm-grid">${PERMS.map(([k, l]) => `<label class="perm"><input type="checkbox" value="${k}" class="perm-cb" ${k === "orders" ? "checked" : ""}> ${l}</label>`).join("")}</div></div>
    <button class="btn btn-gold btn-sm" id="sadd">إضافة الموظف</button>
    <div class="adm-list" style="margin-top:14px">${list.map((s) => `<div class="adm-row">
      <div class="adm-row-main"><b>${PKW.esc(s.id)}</b><span class="status ${s.active === false ? "cancel" : "done"}">${s.active === false ? "موقوف" : "شغال"}</span></div>
      <div class="adm-row-sub">${(s.perms || []).map((p) => (PERMS.find(([k]) => k === p) || [, p])[1]).join(" · ") || "بدون صلاحيات"}</div>
      <div class="adm-actions"><button class="btn btn-ghost btn-sm" data-stoggle="${PKW.esc(s.id)}">${s.active === false ? "تشغيل" : "إيقاف"}</button>
        <button class="btn btn-ghost btn-sm" data-sdel="${PKW.esc(s.id)}" style="color:#b03a2e">حذف</button></div></div>`).join("") || '<div class="muted">مفيش موظفين</div>'}</div></div>`;
  document.getElementById("sadd").onclick = async () => {
    const email = document.getElementById("se").value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return PKW.toast("اكتب إيميل صحيح");
    const perms = [...pane.querySelectorAll(".perm-cb:checked")].map((c) => c.value);
    await DB.collection("pkw_staff").doc(email).set({ name: document.getElementById("sn").value.trim(), perms, active: true, addedBy: ME.email, addedAt: Date.now() }, { merge: true });
    await log("إضافة موظف", email); PKW.toast("تمت الإضافة — لازم الموظف يعمل حساب بنفس الإيميل"); staffPane(pane);
  };
  pane.querySelectorAll("[data-stoggle]").forEach((b) => b.onclick = async () => {
    const s = list.find((x) => x.id === b.dataset.stoggle);
    await DB.collection("pkw_staff").doc(s.id).set({ active: s.active === false }, { merge: true }); staffPane(pane);
  });
  pane.querySelectorAll("[data-sdel]").forEach((b) => b.onclick = async () => {
    if (!confirm("حذف الموظف من الفريق؟")) return;
    await DB.collection("pkw_staff").doc(b.dataset.sdel).delete(); await log("حذف موظف", b.dataset.sdel); staffPane(pane);
  });
}

async function logsPane(pane) {
  const list = (await loadCol("pkw_logs")).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 200);
  pane.innerHTML = `<div class="panel"><h3 class="ph">سجل العمليات (آخر ${list.length})</h3>
    <div class="adm-list">${list.map((l) => `<div class="adm-row">
      <div class="adm-row-main"><b>${PKW.esc(l.action)}</b><small class="muted nw">${new Date(l.at || Date.now()).toLocaleString("ar-EG")}</small></div>
      <div class="adm-row-sub">${PKW.esc(l.by || "")}${l.target ? " — " + PKW.esc(l.target) : ""}</div></div>`).join("") || '<div class="muted">مفيش عمليات مسجلة</div>'}</div></div>`;
}


const SIZE_PRESETS = ["مقاس واحد","0-3","3-6","6-9","9-12","12-18","1-2","2-3","3-4","4-5","5-6","6-7","7-8","8-9","10-12"];
function productForm(p) {
  const el = document.getElementById("editor");
  const v = p || { name_ar:"", name_en:"", cat:(PKW.S.cats[0]||{}).id||"", price:0, stock:0, sizes:[], colors:[], images:[], badge:"", desc_ar:"", desc_en:"" };
  const imgs = (v.images || []).slice();
  const sizes = (v.sizes || []).slice();
  el.innerHTML = `<div class="panel" style="max-width:720px"><h3 style="margin-top:0;font-size:17px">${p?"تعديل منتج":"منتج جديد"}</h3>

    <div class="field"><label>صور المنتج (من كاميرا الموبايل أو المعرض)</label>
      <div id="p_thumbs" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px"></div>
      <label class="btn btn-line btn-sm" style="display:inline-flex;align-items:center;gap:6px;cursor:pointer">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" style="width:18px;height:18px"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.4"/></svg>
        إضافة صور
        <input type="file" id="p_file" accept="image/*" multiple style="display:none">
      </label>
      <div class="muted" style="font-size:12px;margin-top:6px">الصورة الأولى هي الرئيسية اللي بتظهر في المتجر — رتّبهم بـ«قدّم» و«أخّر» أو اضغط «خليها رئيسية». الصور بتتصغّر أوتوماتيك عشان ترفع بسرعة على النت الضعيف.</div>
    </div>

    <div class="field"><label>اسم المنتج بالعربي *</label><input id="p_ar" value="${PKW.esc(v.name_ar||"")}" placeholder="مثال: طقم قطن بناتي"></div>
    <div class="field"><label>الاسم بالإنجليزي (اختياري)</label><input id="p_en" value="${PKW.esc(v.name_en||"")}" placeholder="Girls cotton set"></div>

    <div class="row2">
      <div class="field"><label>القسم</label><select id="p_cat">${PKW.S.cats.map((c)=>`<option value="${c.id}" ${v.cat===c.id?"selected":""}>${PKW.esc(PKW.nm(c,"name"))}</option>`).join("")}</select></div>
      <div class="field"><label>السعر (ج.م) *</label><input id="p_price" type="number" inputmode="decimal" value="${Number(v.price||0)}"></div>
    </div>
    <div class="row2">
      <div class="field"><label>سعر التكلفة (اختياري — لحساب الربح)</label><input id="p_cost" type="number" inputmode="decimal" value="${Number((p && COSTS[p.id]) || 0)}"></div>
      <div class="field"><label>الظهور في المتجر</label><select id="p_hidden"><option value="" ${!v.hidden?"selected":""}>ظاهر</option><option value="1" ${v.hidden?"selected":""}>مخفي</option></select></div>
    </div>
    <div class="row2">
      <div class="field"><label>المخزون</label><input id="p_stock" type="number" inputmode="numeric" value="${Number(v.stock||0)}">
        ${Number(v.stock||0) === 0
          ? `<button type="button" class="sold-btn on" id="p_soldout_btn" data-prev="8">رجّعه للمخزون</button>`
          : `<button type="button" class="sold-btn" id="p_soldout_btn" data-prev="">خلص من المخزون</button>`}</div>
      <div class="field"><label>شارة</label><select id="p_badge">${[["","بدون"],["new","جديد"],["best","الأكثر مبيعًا"],["offer","عرض"]].map(([k,l])=>`<option value="${k}" ${v.badge===k?"selected":""}>${l}</option>`).join("")}</select></div>
    </div>

    <div class="field"><label>المقاسات</label>
      <div id="p_sizes" class="sizes" style="margin-bottom:8px"></div>
      <input id="p_sizes_free" placeholder="أو اكتب مقاسات تانية بفاصلة">
    </div>

    <div class="field"><label>الألوان (اسم:كود بفاصلة، مثال: أسود:#111)</label><input id="p_colors" value="${PKW.esc((v.colors||[]).map((c)=>c.name_ar+":"+c.hex).join(","))}"></div>

    <div class="field"><label>الوصف بالعربي</label><textarea id="p_dar" rows="4" placeholder="اكتب الخامة والمقاس والتفاصيل اللي تهم الأم">${PKW.esc(v.desc_ar||"")}</textarea></div>
    <div class="field"><label>الوصف بالإنجليزي (اختياري)</label><textarea id="p_den" rows="3">${PKW.esc(v.desc_en||"")}</textarea></div>

    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">
      <button class="btn btn-gold" id="p_save">حفظ المنتج</button>
      <button class="btn btn-ghost" id="p_cancel">إلغاء</button>
    </div>
    <div id="p_size" class="muted" style="font-size:12px;margin-top:8px"></div>
  </div>`;

  function paintThumbs() {
    const box = document.getElementById("p_thumbs");
    box.innerHTML = imgs.map((src, i) => `
      <div style="width:86px">
        <div style="position:relative;width:86px;height:86px;border-radius:12px;overflow:hidden;border:1.5px solid ${i===0?"var(--gold)":"var(--line)"}">
          <img src="${PKW.esc(src)}" alt="صورة المنتج" style="width:100%;height:100%;object-fit:cover">
          <button data-rm="${i}" aria-label="حذف الصورة" style="position:absolute;top:2px;left:2px;width:22px;height:22px;border-radius:50%;border:0;background:rgba(0,0,0,.65);color:#fff;font-size:13px;line-height:1;cursor:pointer">×</button>
          ${i===0?'<span style="position:absolute;bottom:0;right:0;left:0;background:rgba(201,162,39,.95);color:#111;font-size:9px;text-align:center;font-weight:800">رئيسية</span>':""}
        </div>
        <div style="display:flex;gap:4px;margin-top:4px">
          <button class="btn btn-ghost btn-sm" data-up="${i}" ${i===0?"disabled":""} style="flex:1;padding:3px 0;font-size:11px" aria-label="قدّم الصورة">قدّم</button>
          <button class="btn btn-ghost btn-sm" data-down="${i}" ${i===imgs.length-1?"disabled":""} style="flex:1;padding:3px 0;font-size:11px" aria-label="أخّر الصورة">أخّر</button>
        </div>
        ${i>0?`<button class="btn btn-line btn-sm" data-cover="${i}" style="width:100%;margin-top:4px;padding:3px 0;font-size:11px">خليها رئيسية</button>`:""}
      </div>`).join("") || '<span class="muted" style="font-size:12.5px">لسه مفيش صور</span>';
    box.querySelectorAll("[data-rm]").forEach((b) => b.onclick = () => { imgs.splice(Number(b.dataset.rm), 1); paintThumbs(); });
    box.querySelectorAll("[data-up]").forEach((b) => b.onclick = () => {
      const i = Number(b.dataset.up); if (i < 1) return;
      const t = imgs[i - 1]; imgs[i - 1] = imgs[i]; imgs[i] = t; paintThumbs();
    });
    box.querySelectorAll("[data-down]").forEach((b) => b.onclick = () => {
      const i = Number(b.dataset.down); if (i >= imgs.length - 1) return;
      const t = imgs[i + 1]; imgs[i + 1] = imgs[i]; imgs[i] = t; paintThumbs();
    });
    box.querySelectorAll("[data-cover]").forEach((b) => b.onclick = () => {
      const i = Number(b.dataset.cover); if (i < 1) return;
      const pick = imgs.splice(i, 1)[0]; imgs.unshift(pick); paintThumbs();
    });
  }
  function paintSizes() {
    const all = Array.from(new Set(SIZE_PRESETS.concat(sizes)));
    document.getElementById("p_sizes").innerHTML = all.map((s) => `<button type="button" class="size-opt ${sizes.includes(s)?"on":""}" data-sz="${PKW.esc(s)}">${PKW.esc(s)}</button>`).join("");
    document.querySelectorAll("[data-sz]").forEach((b) => b.onclick = () => {
      const s = b.dataset.sz;
      if (sizes.includes(s)) sizes.splice(sizes.indexOf(s), 1); else sizes.push(s);
      paintSizes();
    });
  }
  paintThumbs(); paintSizes();

  document.getElementById("p_file").onchange = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    if (imgs.length + files.length > 6) return PKW.toast("الحد الأقصى 6 صور للمنتج");
    document.getElementById("p_size").textContent = "جاري تجهيز الصور…";
    for (const f of files) {
      try { imgs.push(await shrinkImage(f, 1100, 0.78)); } catch (err) {}
    }
    e.target.value = "";
    paintThumbs();
    document.getElementById("p_size").textContent = "";
    PKW.toast("تم إضافة الصور");
  };

  const soldBtn = document.getElementById("p_soldout_btn");
  if (soldBtn) soldBtn.onclick = () => {
    const st = document.getElementById("p_stock");
    if (Number(st.value || 0) > 0) {
      soldBtn.dataset.prev = st.value;
      st.value = "0";
      soldBtn.classList.add("on");
      soldBtn.textContent = "رجّعه للمخزون";
    } else {
      st.value = soldBtn.dataset.prev || "8";
      soldBtn.classList.remove("on");
      soldBtn.textContent = "خلص من المخزون";
    }
  };
  document.getElementById("p_cancel").onclick = () => el.innerHTML = "";
  document.getElementById("p_save").onclick = async () => {
    const free = document.getElementById("p_sizes_free").value.split(",").map((x)=>x.trim()).filter(Boolean);
    const id = p ? p.id : "pk-"+Date.now().toString(36);
    const doc = {
      name_ar: document.getElementById("p_ar").value.trim(),
      name_en: document.getElementById("p_en").value.trim(),
      cat: document.getElementById("p_cat").value,
      badge: document.getElementById("p_badge").value,
      price: Number(document.getElementById("p_price").value||0),
      stock: Number(document.getElementById("p_stock").value||0),
      hidden: document.getElementById("p_hidden").value === "1",
      sizes: Array.from(new Set(sizes.concat(free))),
      colors: document.getElementById("p_colors").value.split(",").map((x)=>x.trim()).filter(Boolean).map((x)=>{const parts=x.split(":");return {name_ar:parts[0],hex:(parts[1]||"#111").trim()};}),
      images: imgs,
      desc_ar: document.getElementById("p_dar").value.trim(),
      desc_en: document.getElementById("p_den").value.trim(),
      createdAt: p ? (p.createdAt || Date.now()) : Date.now()
    };
    if (!doc.name_ar) return PKW.toast("اكتب اسم المنتج");
    if (!doc.price || doc.price <= 0) return PKW.toast("اكتب سعر المنتج");
    if (!doc.images.length) return PKW.toast("ضيف صورة واحدة على الأقل");
    const bytes = new Blob([JSON.stringify(doc)]).size;
    if (bytes > 900000) return PKW.toast("الصور كبيرة — شيل صورة أو اتنين وجرب تاني");
    const btn = document.getElementById("p_save");
    btn.disabled = true; btn.textContent = "جاري الحفظ…";
    try {
      // سعر التكلفة بيروح لمجموعة مقفولة على الفريق، مش على المنتج العام
      const costVal = Number(document.getElementById("p_cost").value || 0);
      const costChanged = costVal !== Number(COSTS[id] || 0);
      // تعديل منتج موجود: بنكتب الحقول اللي اتغيرت بس، عشان تاب قديم ميرجّعش قيم قديمة
      let payload = doc;
      if (p) {
        payload = {};
        Object.keys(doc).forEach((k) => { if (JSON.stringify(doc[k]) !== JSON.stringify(p[k])) payload[k] = doc[k]; });
        if (!Object.keys(payload).length && !costChanged) { PKW.toast("مفيش تغييرات"); btn.disabled = false; btn.textContent = "حفظ المنتج"; return; }
      }
      if (Object.keys(payload).length) await DB.collection("pkw_products").doc(id).set(payload, { merge: true });
      if (costChanged) {
        if (costVal > 0) await DB.collection("pkw_costs").doc(id).set({ cost: costVal, updatedAt: Date.now() }, { merge: true });
        else { try { await DB.collection("pkw_costs").doc(id).delete(); } catch (e) {} }
        COSTS[id] = costVal;
      }
      await PKW.loadCatalog(true);
      PKW.toast("تم حفظ المنتج");
      el.innerHTML = "";
      paintPane();
    } catch (e) {
      PKW.toast("مقدرتش أحفظ: " + (e.code || e.message));
      btn.disabled = false; btn.textContent = "حفظ المنتج";
    }
  };
}

/* تصغير صورة من الموبايل قبل تخزينها (حد مستند Firestore 1MB) */
function shrinkImage(file, maxSide, quality) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = reject;
    fr.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        let w = img.width, h = img.height;
        const sc = Math.min(1, maxSide / Math.max(w, h));
        w = Math.round(w * sc); h = Math.round(h * sc);
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(c.toDataURL("image/jpeg", quality));
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

window.pagePaint = function () {};
PKW.onAuth(() => { route(); });
PKW.bootShell("admin.html");
