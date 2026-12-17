
/* لوحة التحكم: مفيش أي بيانات بتتحمّل قبل تسجيل دخول صاحب المتجر + كلمة سر اللوحة.
   الحماية الحقيقية في قواعد Firestore: كل الكولكشنز الإدارية مقفولة على الأدمن بس. */
const DB = PKW.db;
let tab = (location.hash || "#overview").slice(1) || "overview", unlocked = false;

async function sha(t) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
const root = () => document.getElementById("root");

function gateView(msg) {
  root().innerHTML = `<div class="gate"><div class="panel">
    <div class="lock"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" style="width:26px;height:26px;color:var(--gold3)"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></div>
    <h3 style="margin:0 0 6px;text-align:center">دخول الإدارة</h3>
    <p class="muted" style="font-size:13px;text-align:center;margin:0 0 16px">الصفحة دي لصاحب المتجر بس. لازم تسجيل دخول بحساب الإدارة الأول.</p>
    <button class="btn btn-gold" id="g" style="width:100%">تسجيل الدخول بحساب جوجل</button>
    <div id="err" class="muted" style="font-size:12.5px;margin-top:10px;text-align:center">${PKW.esc(msg || "")}</div>
  </div></div>`;
  document.getElementById("g").onclick = () => {
    document.getElementById("err").textContent = "جاري فتح تسجيل الدخول…";
    PKW.signInGoogle().catch((e) => { document.getElementById("err").textContent = "تعذر الدخول: " + (e.code || e.message); });
  };
}
function notAdminView(email) {
  root().innerHTML = `<div class="gate"><div class="panel">
    <div class="lock"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" style="width:26px;height:26px;color:#b03a2e"><circle cx="12" cy="12" r="8"/><path d="M6.5 6.5l11 11"/></svg></div>
    <h3 style="text-align:center;margin:0 0 6px">الحساب ده مش حساب إدارة</h3>
    <p class="muted" style="font-size:13px;text-align:center">${PKW.esc(email || "")} مسجل حالياً ومش من حسابات إدارة المتجر.</p>
    <button class="btn btn-line" id="out" style="width:100%">تسجيل الخروج</button></div></div>`;
  document.getElementById("out").onclick = () => PKW.signOut();
}
function passwordView(cfg, setupMode) {
  root().innerHTML = `<div class="gate"><div class="panel">
    <div class="lock"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" style="width:26px;height:26px;color:var(--gold3)"><circle cx="8" cy="8" r="4"/><path d="M11 11l9 9"/><path d="M16 16l2-2"/></svg></div>
    <h3 style="text-align:center;margin:0 0 6px">${setupMode ? "ضبط كلمة سر اللوحة" : "كلمة سر اللوحة"}</h3>
    <p class="muted" style="font-size:13px;text-align:center;margin:0 0 16px">${setupMode ? "أول مرة: اختار كلمة سر للوحة التحكم (غير كلمة سر جوجل)." : "اكتب كلمة سر اللوحة للمتابعة."}</p>
    <div class="field"><label>كلمة السر</label><input id="pw" type="password" autocomplete="current-password"></div>
    ${setupMode ? '<div class="field"><label>تأكيد كلمة السر</label><input id="pw2" type="password"></div>' : ""}
    <button class="btn btn-gold" id="ok" style="width:100%">دخول</button>
    <button class="btn btn-line" id="out" style="width:100%;margin-top:8px">تسجيل الخروج</button>
    <div id="err" class="muted" style="font-size:12.5px;margin-top:10px;text-align:center"></div>
  </div></div>`;
  document.getElementById("out").onclick = () => { sessionStorage.removeItem("pkw_panel"); PKW.signOut(); };
  document.getElementById("ok").onclick = async () => {
    const pw = document.getElementById("pw").value;
    const err = document.getElementById("err");
    if (pw.length < 6) return (err.textContent = "كلمة السر لازم 6 حروف على الأقل");
    if (setupMode) {
      if (pw !== document.getElementById("pw2").value) return (err.textContent = "الكلمتين مش متطابقين");
      const salt = Math.random().toString(36).slice(2);
      const hash = await sha(salt + ":" + pw);
      try {
        await DB.collection("pkw_admin").doc("panel").set({ salt, hash, updatedAt: Date.now() });
        sessionStorage.setItem("pkw_panel", hash);
        unlocked = true; shell();
      } catch (e) { err.textContent = "مقدرتش أحفظ كلمة السر: " + e.message; }
      return;
    }
    const hash = await sha(cfg.salt + ":" + pw);
    if (hash !== cfg.hash) return (err.textContent = "كلمة السر غير صحيحة");
    sessionStorage.setItem("pkw_panel", hash);
    unlocked = true; shell();
  };
}

async function route() {
  const u = PKW.S.user;
  if (!u) return gateView("");
  if (!PKW.isAdmin()) return notAdminView(u.email);
  let cfg = null;
  try {
    const d = await DB.collection("pkw_admin").doc("panel").get();
    cfg = d.exists ? d.data() : null;
  } catch (e) {
    return gateView("مش قادر أتحقق من صلاحيات اللوحة. تأكد إنك داخل بحساب صاحب المتجر.");
  }
  if (!cfg) return passwordView(null, true);
  if (sessionStorage.getItem("pkw_panel") === cfg.hash) { unlocked = true; return shell(); }
  return passwordView(cfg, false);
}

function shell() {
  if (!unlocked) return route();
  root().innerHTML = `
  <div class="adm">
    <aside>
      ${[["overview","نظرة عامة"],["products","المنتجات"],["orders","الطلبات"],["coupons","الكوبونات"],["settings","إعدادات المتجر"],["import","استيراد بيانات"]]
        .map(([k,l]) => `<button data-tab="${k}" class="${tab===k?"on":""}">${l}</button>`).join("")}
      <button id="out" style="color:#b03a2e">تسجيل الخروج</button>
    </aside>
    <div id="pane"><div class="panel">جاري تحميل بيانات المتجر…</div></div>
  </div>`;
  document.querySelectorAll("[data-tab]").forEach((b) => b.onclick = () => { tab = b.dataset.tab; history.replaceState(null, "", "#" + tab); shell(); });
  document.getElementById("out").onclick = () => { sessionStorage.removeItem("pkw_panel"); PKW.signOut(); };
  PKW.loadCatalog(true).then(() => paintPane()).catch((e) => {
    document.getElementById("pane").innerHTML = `<div class="panel">تعذر تحميل البيانات: ${PKW.esc(e.message)}</div>`;
  });
}
async function loadOrders() {
  try { const q = await DB.collection("pkw_orders").get();
    return q.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt||0)-(a.createdAt||0));
  } catch (e) { return []; }
}
function orderRow(o, withStatus) {
  const st = PKW.t("orderStatus")[o.status] || o.status;
  const cls = o.status==="new"?"new":o.status==="shipped"?"ship":o.status==="delivered"?"done":o.status==="cancelled"?"cancel":"";
  const c = o.customer || {};
  return `<div style="padding:12px 0;border-bottom:1px solid var(--line)">
    <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center">
      <div><b style="font-size:13.5px">${PKW.esc(o.code||o.id)}</b>
        <div class="muted" style="font-size:12px">${PKW.esc(c.name||"")} · ${PKW.esc(c.phone||"")} · ${PKW.esc(c.gov||"")}</div>
        <div class="muted" style="font-size:12px">${new Date(o.createdAt||Date.now()).toLocaleString("ar-EG")}</div></div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="status ${cls}">${st}</span><b>${PKW.money(o.total)}</b>
        ${withStatus ? `<select data-status="${PKW.esc(o.id)}" style="padding:7px 10px;border-radius:9px;border:1.5px solid var(--line)">
          ${[["new","جديد"],["confirmed","تم التأكيد"],["shipped","تم الشحن"],["delivered","تم التسليم"],["cancelled","ملغي"]].map(([k,l])=>`<option value="${k}" ${o.status===k?"selected":""}>${l}</option>`).join("")}</select>`:""}
      </div></div>
    <div class="muted" style="font-size:12.5px;margin-top:6px">${(o.items||[]).map((i)=>PKW.esc(i.name)+" ×"+i.qty).join(" · ")}</div>
    <div class="muted" style="font-size:12px">${PKW.esc(c.address||"")}${c.notes?" — "+PKW.esc(c.notes):""} · ${o.payment==="wallet"?"فودافون كاش":"الدفع عند الاستلام"}</div></div>`;
}
async function paintPane() {
  const pane = document.getElementById("pane");
  if (tab === "overview") {
    const orders = await loadOrders();
    const rev = orders.filter((o)=>o.status!=="cancelled").reduce((n,o)=>n+Number(o.total||0),0);
    const today = orders.filter((o)=>Date.now()-(o.createdAt||0)<864e5).length;
    pane.innerHTML = `<div class="stat-grid">
      <div class="stat"><b>${orders.length}</b><span>إجمالي الطلبات</span></div>
      <div class="stat"><b>${today}</b><span>طلبات آخر 24 ساعة</span></div>
      <div class="stat"><b>${PKW.money(rev)}</b><span>إجمالي المبيعات</span></div>
      <div class="stat"><b>${PKW.S.products.length}</b><span>منتج في المتجر</span></div></div>
      <div class="panel" style="margin-top:16px"><h3 style="margin-top:0;font-size:16px">أحدث الطلبات</h3>
      ${orders.slice(0,6).map((o)=>orderRow(o)).join("") || '<div class="muted">مفيش طلبات لسه</div>'}</div>`;
  }
  if (tab === "products") {
    pane.innerHTML = `<div class="panel">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <h3 style="margin:0;font-size:16px">المنتجات (${PKW.S.products.length})</h3>
        <button class="btn btn-gold btn-sm" id="newp">+ منتج جديد</button></div>
      <div class="tbl-wrap" style="margin-top:12px"><table class="tbl"><thead><tr><th></th><th>الاسم</th><th>القسم</th><th>السعر</th><th>المخزون</th><th></th></tr></thead><tbody>
      ${PKW.S.products.map((p)=>`<tr><td><img src="${PKW.esc((p.images||[])[0]||"")}" style="width:44px;height:44px;border-radius:8px;object-fit:cover"></td>
        <td>${PKW.esc(p.name_ar)}<div class="muted" style="font-size:11px">${PKW.esc(p.name_en||"")}</div></td>
        <td>${PKW.esc(PKW.catName(p.cat))}</td><td>${PKW.money(p.price)}</td><td>${p.stock||0}</td>
        <td style="white-space:nowrap"><button class="btn btn-ghost btn-sm" data-edit="${p.id}">تعديل</button>
        <button class="btn btn-ghost btn-sm" data-del="${p.id}" style="color:#b03a2e">حذف</button></td></tr>`).join("")}
      </tbody></table></div></div><div id="editor" style="margin-top:16px"></div>`;
    document.getElementById("newp").onclick = () => productForm(null);
    document.querySelectorAll("[data-edit]").forEach((b)=>b.onclick=()=>productForm(PKW.product(b.dataset.edit)));
    document.querySelectorAll("[data-del]").forEach((b)=>b.onclick=async()=>{
      if(!confirm("تأكيد حذف المنتج؟")) return;
      await DB.collection("pkw_products").doc(b.dataset.del).delete();
      await PKW.loadCatalog(true); paintPane();
    });
  }
  if (tab === "orders") {
    const orders = await loadOrders();
    pane.innerHTML = `<div class="panel"><h3 style="margin-top:0;font-size:16px">الطلبات (${orders.length})</h3>
      <div>${orders.map((o)=>orderRow(o,true)).join("") || '<div class="muted">مفيش طلبات</div>'}</div></div>`;
    document.querySelectorAll("[data-status]").forEach((s)=>s.onchange=async()=>{
      await DB.collection("pkw_orders").doc(s.dataset.status).update({ status: s.value, updatedAt: Date.now() });
      PKW.toast("تم تحديث حالة الطلب");
    });
  }
  if (tab === "coupons") {
    const q = await DB.collection("pkw_coupons").get();
    pane.innerHTML = `<div class="panel"><h3 style="margin-top:0;font-size:16px">كوبونات الخصم</h3>
      <div class="row2"><div class="field"><label>الكود</label><input id="cc" placeholder="PANDA10"></div>
      <div class="field"><label>النوع</label><select id="ct"><option value="percent">نسبة %</option><option value="fixed">مبلغ ثابت</option></select></div></div>
      <div class="row2"><div class="field"><label>القيمة</label><input id="cv" type="number" placeholder="10"></div>
      <div class="field"><label>أقل قيمة للطلب</label><input id="cm" type="number" placeholder="0"></div></div>
      <button class="btn btn-gold btn-sm" id="cadd">إضافة الكوبون</button>
      <div style="margin-top:14px">${q.docs.map((d)=>{const v=d.data();return `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 0;border-bottom:1px solid var(--line);flex-wrap:wrap">
        <div><b>${PKW.esc(d.id)}</b> <span class="muted" style="font-size:12px">${v.type==="percent"?v.value+"%":PKW.money(v.value)}${v.minOrder?" · أقل "+PKW.money(v.minOrder):""}</span></div>
        <div><button class="btn btn-ghost btn-sm" data-ctoggle="${d.id}" data-on="${v.active===false?"1":"0"}">${v.active===false?"تشغيل":"إيقاف"}</button>
        <button class="btn btn-ghost btn-sm" data-cdel="${d.id}" style="color:#b03a2e">حذف</button></div></div>`;}).join("") || '<div class="muted">مفيش كوبونات</div>'}</div></div>`;
    document.getElementById("cadd").onclick = async () => {
      const code = document.getElementById("cc").value.trim().toUpperCase();
      if (!code) return PKW.toast("اكتب الكود");
      await DB.collection("pkw_coupons").doc(code).set({ type: document.getElementById("ct").value, value: Number(document.getElementById("cv").value||0), minOrder: Number(document.getElementById("cm").value||0), active: true, createdAt: Date.now() });
      PKW.toast("تمت الإضافة"); paintPane();
    };
    document.querySelectorAll("[data-cdel]").forEach((b)=>b.onclick=async()=>{ await DB.collection("pkw_coupons").doc(b.dataset.cdel).delete(); paintPane(); });
    document.querySelectorAll("[data-ctoggle]").forEach((b)=>b.onclick=async()=>{ await DB.collection("pkw_coupons").doc(b.dataset.ctoggle).update({ active: b.dataset.on==="1" }); paintPane(); });
  }
  if (tab === "settings") {
    const s = PKW.S.settings || {};
    pane.innerHTML = `<div class="panel"><h3 style="margin-top:0;font-size:16px">إعدادات المتجر</h3>
      <div class="row2"><div class="field"><label>اسم المتجر (عربي)</label><input id="s_ar" value="${PKW.esc(s.store_ar||"")}"></div>
      <div class="field"><label>Store name (EN)</label><input id="s_en" value="${PKW.esc(s.store_en||"")}"></div></div>
      <div class="field"><label>رقم واتساب المتجر (بكود الدولة، مثال 201000000000)</label><input id="s_wa" value="${PKW.esc(s.whatsapp||"")}" placeholder="201000000000"></div>
      <div class="row2"><div class="field"><label>سعر الشحن</label><input id="s_ship" type="number" value="${Number(s.shipping||0)}"></div>
      <div class="field"><label>شحن مجاني فوق</label><input id="s_free" type="number" value="${Number(s.freeOver||0)}"></div></div>
      <div class="field"><label>عنوان إنستاباي للتحويل (مثال: name@instapay أو 010xxxxxxxx)</label><input id="s_ip" value="${PKW.esc(s.instapay||"")}" placeholder="01000000000 أو name@instapay"></div>
      <div class="field"><label>شريط الإعلان (عربي)</label><input id="s_ann" value="${PKW.esc(s.announce_ar||"")}"></div>
      <button class="btn btn-gold" id="ssave">حفظ الإعدادات</button>
      <p class="muted" style="font-size:12.5px;margin-top:12px">الإعدادات دي هي اللي المتجر بيقراها (شحن، إعلان، رقم واتساب). مفيش فيها أي بيانات عملاء.</p></div>`;
    document.getElementById("ssave").onclick = async () => {
      await DB.collection("pkw_public").doc("config").set({
        store_ar: document.getElementById("s_ar").value, store_en: document.getElementById("s_en").value,
        whatsapp: document.getElementById("s_wa").value.replace(/[^0-9]/g,""),
        shipping: Number(document.getElementById("s_ship").value||0), freeOver: Number(document.getElementById("s_free").value||0),
        announce_ar: document.getElementById("s_ann").value,
        instapay: String(document.getElementById("s_ip").value || "").trim(), currency: "EGP" }, { merge: true });
      await PKW.loadCatalog(true); PKW.toast("تم الحفظ");
    };
  }
  if (tab === "import") {
    pane.innerHTML = `<div class="panel"><h3 style="margin-top:0;font-size:16px">استيراد بيانات المتجر</h3>
      <p class="muted" style="font-size:13px">الصق JSON فيه products / categories / settings.</p>
      <div class="field"><label>ملف JSON</label><textarea id="imp" rows="8"></textarea></div>
      <button class="btn btn-gold" id="impBtn">استيراد</button>
      <div id="impOut" class="muted" style="font-size:12.5px;margin-top:10px"></div></div>`;
    document.getElementById("impBtn").onclick = async () => {
      const out = document.getElementById("impOut");
      try {
        const data = JSON.parse(document.getElementById("imp").value);
        let n=0,m=0;
        for (const c of (data.categories||[])) { await DB.collection("pkw_categories").doc(c.id).set(c,{merge:true}); m++; }
        for (const p of (data.products||[])) { await DB.collection("pkw_products").doc(p.id).set({...p, createdAt: p.createdAt||Date.now()},{merge:true}); n++; }
        if (data.settings) await DB.collection("pkw_public").doc("config").set(data.settings,{merge:true});
        await PKW.loadCatalog(true);
        out.textContent = `تم استيراد ${n} منتج و ${m} قسم`;
      } catch (e) { out.textContent = "خطأ: " + e.message; }
    };
  }
}
function productForm(p) {
  const el = document.getElementById("editor");
  const v = p || { name_ar:"", name_en:"", cat:(PKW.S.cats[0]||{}).id||"", price:0, oldPrice:0, stock:0, sizes:[], colors:[], images:[], badge:"", desc_ar:"", desc_en:"" };
  el.innerHTML = `<div class="panel"><h3 style="margin-top:0;font-size:16px">${p?"تعديل منتج":"منتج جديد"}</h3>
    <div class="row2"><div class="field"><label>الاسم عربي</label><input id="p_ar" value="${PKW.esc(v.name_ar||"")}"></div>
    <div class="field"><label>Name (EN)</label><input id="p_en" value="${PKW.esc(v.name_en||"")}"></div></div>
    <div class="row2"><div class="field"><label>القسم</label><select id="p_cat">${PKW.S.cats.map((c)=>`<option value="${c.id}" ${v.cat===c.id?"selected":""}>${PKW.esc(PKW.nm(c,"name"))}</option>`).join("")}</select></div>
    <div class="field"><label>شارة</label><select id="p_badge">${[["","بدون"],["new","جديد"],["best","الأكثر مبيعاً"],["offer","عرض"]].map(([k,l])=>`<option value="${k}" ${v.badge===k?"selected":""}>${l}</option>`).join("")}</select></div></div>
    <div class="row2"><div class="field"><label>السعر</label><input id="p_price" type="number" value="${Number(v.price||0)}"></div>
    <div class="field"><label>السعر قبل الخصم</label><input id="p_old" type="number" value="${Number(v.oldPrice||0)}"></div></div>
    <div class="row2"><div class="field"><label>المخزون</label><input id="p_stock" type="number" value="${Number(v.stock||0)}"></div>
    <div class="field"><label>المقاسات (بفاصلة)</label><input id="p_sizes" value="${PKW.esc((v.sizes||[]).join(","))}"></div></div>
    <div class="field"><label>الألوان (اسم:كود بفاصلة)</label><input id="p_colors" value="${PKW.esc((v.colors||[]).map((c)=>c.name_ar+":"+c.hex).join(","))}"></div>
    <div class="field"><label>صور المنتج (روابط بفاصلة)</label><input id="p_imgs" value="${PKW.esc((v.images||[]).join(","))}">
      <div style="margin-top:8px;font-size:12.5px" class="muted">أو ارفع صورة من جهازك: <input type="file" id="p_file" accept="image/*"></div></div>
    <div class="row2"><div class="field"><label>وصف عربي</label><textarea id="p_dar" rows="3">${PKW.esc(v.desc_ar||"")}</textarea></div>
    <div class="field"><label>Description EN</label><textarea id="p_den" rows="3">${PKW.esc(v.desc_en||"")}</textarea></div></div>
    <button class="btn btn-gold" id="p_save">حفظ المنتج</button>
    <button class="btn btn-ghost" id="p_cancel" style="margin-inline-start:8px">إلغاء</button></div>`;
  document.getElementById("p_cancel").onclick = () => el.innerHTML = "";
  document.getElementById("p_file").onchange = (e) => {
    const f = e.target.files[0]; if (!f) return;
    const img = new Image(), fr = new FileReader();
    fr.onload = () => { img.onload = () => {
      const c = document.createElement("canvas"), max = 700;
      const sc = Math.min(1, max/Math.max(img.width,img.height));
      c.width = img.width*sc; c.height = img.height*sc;
      c.getContext("2d").drawImage(img,0,0,c.width,c.height);
      const inp = document.getElementById("p_imgs");
      inp.value = inp.value ? inp.value+","+c.toDataURL("image/jpeg",0.82) : c.toDataURL("image/jpeg",0.82);
      PKW.toast("تم تحميل الصورة");
    }; img.src = fr.result; };
    fr.readAsDataURL(f);
  };
  document.getElementById("p_save").onclick = async () => {
    const id = p ? p.id : "pk-"+Date.now().toString(36);
    const doc = {
      name_ar: document.getElementById("p_ar").value.trim(), name_en: document.getElementById("p_en").value.trim(),
      cat: document.getElementById("p_cat").value, badge: document.getElementById("p_badge").value,
      price: Number(document.getElementById("p_price").value||0), oldPrice: Number(document.getElementById("p_old").value||0)||null,
      stock: Number(document.getElementById("p_stock").value||0),
      sizes: document.getElementById("p_sizes").value.split(",").map((s)=>s.trim()).filter(Boolean),
      colors: document.getElementById("p_colors").value.split(",").map((s)=>s.trim()).filter(Boolean).map((s)=>{const [n,h]=s.split(":");return {name_ar:n,hex:h||"#111"};}),
      images: document.getElementById("p_imgs").value.split(",").map((s)=>s.trim()).filter(Boolean),
      desc_ar: document.getElementById("p_dar").value, desc_en: document.getElementById("p_den").value,
      rating: p?(p.rating||5):5, ratingCount: p?(p.ratingCount||0):0,
      createdAt: p?(p.createdAt||Date.now()):Date.now()
    };
    if (!doc.name_ar) return PKW.toast("اكتب اسم المنتج");
    await DB.collection("pkw_products").doc(id).set(doc,{merge:true});
    await PKW.loadCatalog(true); PKW.toast("تم الحفظ"); paintPane();
  };
}
window.pagePaint = function () {};
PKW.onAuth(() => { route(); });
PKW.bootShell("admin.html");
