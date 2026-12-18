
let mode = "login";
function authView() {
  document.getElementById("root").innerHTML = `
  <div style="max-width:440px;margin:0 auto">
    <div class="panel">
      <div class="admin-tabs">
        <button class="${mode === "login" ? "on" : ""}" data-mode="login">${PKW.t("login")}</button>
        <button class="${mode === "signup" ? "on" : ""}" data-mode="signup">${PKW.t("signup")}</button>
      </div>
      <button class="btn btn-line" id="gbtn" type="button" style="width:100%;margin-bottom:14px">الدخول بحساب جوجل</button>
      <p class="muted center" style="font-size:12px;margin:0 0 12px">أو بالبريد الإلكتروني</p>
      <div class="field"><label>${PKW.t("email")}</label><input id="em" type="email" autocomplete="email"></div>
      <div class="field"><label>${PKW.t("password")}</label><input id="pw" type="password" autocomplete="current-password"></div>
      <button class="btn btn-gold" id="go" style="width:100%">${mode === "login" ? PKW.t("login") : PKW.t("signup")}</button>
      <p class="muted" style="font-size:12.5px;margin:12px 0 0">${PKW.S.lang === "ar" ? "بتسجيلك بتقدر تتابع طلباتك وتحفظ المفضلة والعناوين. متابعة الطلبات متاحة بعد تسجيل الدخول." : "Sign in to track your orders, save favourites and addresses."}</p>
    </div>
      </div>`;
  document.querySelectorAll("[data-mode]").forEach((b) => b.onclick = () => { mode = b.dataset.mode; authView(); });
  const gb = document.getElementById("gbtn");
  if (gb) gb.onclick = async () => {
    gb.disabled = true;
    try { await PKW.signInGoogle(); PKW.toast("✓"); }
    catch (e) { PKW.toast((e && e.code === "auth/popup-closed-by-user") ? "تم إلغاء الدخول" : "تعذر الدخول بجوجل، جرب تاني"); }
    gb.disabled = false;
  };
  document.getElementById("go").onclick = async () => {
    const em = document.getElementById("em").value.trim(), pw = document.getElementById("pw").value;
    try {
      if (mode === "login") await PKW.signIn(em, pw); else await PKW.signUp(em, pw);
      PKW.toast("✓");
    } catch (e) {
      const m = (e.code || "").includes("wrong-password") || (e.code || "").includes("invalid-credential") ? "البريد أو كلمة السر غير صحيحة"
        : (e.code || "").includes("email-already-in-use") ? "البريد مستخدم بالفعل — سجّل دخول"
        : (e.code || "").includes("weak-password") ? "كلمة السر لازم 6 حروف على الأقل"
        : (e.code || "").includes("invalid-email") ? "البريد غير صحيح" : "حصلت مشكلة، جرب تاني";
      PKW.toast(m);
    }
  };
  document.getElementById("tbtn").onclick = doTrack;
}
async function doTrack() {
  const code = document.getElementById("tcode").value.trim();
  const box = document.getElementById("tres");
  if (!code) return;
  box.innerHTML = "…";
  try {
    const o = await PKW.trackOrder(code);
    if (!o) { box.innerHTML = `<span class="muted">${PKW.S.lang === "ar" ? "مفيش طلب بالرقم ده" : "No order with that number"}</span>`; return; }
    box.innerHTML = orderCard(o, true);
  } catch (e) { box.innerHTML = `<span class="muted">${PKW.S.lang === "ar" ? "حصلت مشكلة في البحث" : "Lookup failed"}</span>`; }
}
const TL = [["new", "تم استلام الطلب"], ["preparing", "قيد التجهيز"], ["shipped", "تم الشحن"], ["delivered", "تم التسليم"]];
function orderTimeline(o) {
  if (o.status === "cancelled") {
    return `<div class="tl"><div class="step on"><span class="dot"></span><div><b>الطلب ملغي</b><small>${o.updatedAt ? new Date(o.updatedAt).toLocaleString("ar-EG") : ""}</small></div></div></div>`;
  }
  const hist = Array.isArray(o.history) ? o.history : [];
  const idx = Math.max(0, TL.findIndex(([k]) => k === o.status));
  return `<div class="tl">${TL.map(([k, label], i) => {
    const h = hist.filter((x) => x && x.status === k).pop();
    const at = h ? new Date(h.at).toLocaleString("ar-EG") : (i === 0 && o.createdAt ? new Date(o.createdAt).toLocaleString("ar-EG") : "");
    return `<div class="step ${i <= idx ? "on" : ""}"><span class="dot"></span><div><b>${label}</b><small>${i <= idx ? (at || "") : ""}</small></div></div>`;
  }).join("")}</div>`;
}
function orderCard(o, compact) {
  const st = PKW.t("orderStatus")[o.status] || o.status;
  const cls = o.status === "new" ? "new" : o.status === "shipped" ? "ship" : o.status === "delivered" ? "done" : o.status === "cancelled" ? "cancel" : "";
  return `<div class="panel" style="margin-bottom:12px">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      <div><b style="font-size:14px">${PKW.esc(o.code || o.id)}</b>
      <div class="muted" style="font-size:12px">${new Date(o.createdAt || Date.now()).toLocaleDateString("ar-EG")} · ${o.items ? o.items.length : 0} ${PKW.S.lang === "ar" ? "منتج" : "items"}</div></div>
      <div style="text-align:end"><span class="status ${cls}">${st}</span><div style="font-weight:900;margin-top:4px">${PKW.money(o.total)}</div></div>
    </div>
    ${compact ? "" : `<div style="margin-top:10px;font-size:13px" class="muted">${(o.items || []).map((i) => PKW.esc(i.name) + " × " + i.qty).join(" · ")}</div>`}
    ${compact ? "" : orderTimeline(o)}
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px">
      <a href="${PKW.waOrder(o.code)}" target="_blank" rel="noopener" class="muted" style="font-size:12.5px;font-weight:700;color:var(--gold3)">اسأل عن الطلب على واتساب</a>
      ${compact ? "" : `<button class="btn btn-line btn-sm" data-reorder="${PKW.esc(o.id)}">أعد الطلب</button>`}
    </div>
  </div>`;
}
async function userView() {
  const u = PKW.S.user;
  const prof = (await PKW.getProfile()) || {};
  const orders = await PKW.myOrders();
  const favs = PKW.S.products.filter((p) => PKW.favs().includes(p.id));
  document.getElementById("root").innerHTML = `
  <div style="display:grid;grid-template-columns:1fr 1.5fr;gap:22px;align-items:start">
    <div>
      <div class="panel">
        <h3 style="margin-top:0;font-size:16px">${PKW.t("profile")}</h3>
        <div class="muted" style="font-size:12.5px;margin-bottom:12px">${PKW.esc(u.email)}</div>
        <div class="field"><label>${PKW.t("name")}</label><input id="p_name" value="${PKW.esc(prof.name || u.displayName || "")}"></div>
        <div class="field"><label>${PKW.t("phone")}</label><input id="p_phone" value="${PKW.esc(prof.phone || "")}" inputmode="tel"></div>
        <div class="field"><label>${PKW.t("address")}</label><textarea id="p_addr" rows="2">${PKW.esc(prof.address || "")}</textarea></div>
        <div class="field"><label>${PKW.t("gov")}</label><select id="p_gov">${PKW.govs.map((g) => `<option ${prof.gov === g ? "selected" : ""}>${g}</option>`).join("")}</select></div>
        <button class="btn btn-dark" id="psave" style="width:100%">${PKW.t("save")}</button>
        <button class="btn btn-line" id="out" style="width:100%;margin-top:8px">${PKW.t("logout")}</button>
      </div>
      <div class="panel" style="margin-top:16px">
        <h3 style="margin-top:0;font-size:15px">بيانات التوصيل المحفوظة</h3>
        <p class="muted" style="font-size:12.5px;margin:0 0 12px">بتتعبّى لوحدها وقت الطلب. تقدر تعدّلها قبل تأكيد أي طلب.</p>
        <div class="field"><label>${PKW.t("name")}</label><input id="s_name" value="${PKW.esc((prof.ship && prof.ship.name) || "")}" autocomplete="name"></div>
        <div class="field"><label>${PKW.t("phone")}</label><input id="s_phone" value="${PKW.esc((prof.ship && prof.ship.phone) || "")}" inputmode="tel" autocomplete="tel"></div>
        <div class="field"><label>${PKW.t("gov")}</label><select id="s_gov">${PKW.govs.map((g) => `<option ${prof.ship && prof.ship.gov === g ? "selected" : ""}>${g}</option>`).join("")}</select></div>
        <div class="field"><label>${PKW.t("address")}</label><textarea id="s_addr" rows="3">${PKW.esc((prof.ship && prof.ship.address) || "")}</textarea></div>
        <div class="field"><label>ملاحظات التوصيل (اختياري)</label><input id="s_notes" value="${PKW.esc((prof.ship && prof.ship.notes) || "")}"></div>
        <button class="btn btn-gold" id="ssave" style="width:100%">حفظ بيانات التوصيل</button>
        <button class="btn btn-line" id="sclear" style="width:100%;margin-top:8px">مسح البيانات المحفوظة</button>
      </div>
      <div class="panel" style="margin-top:16px">
        <h3 style="margin-top:0;font-size:15px">عناوين التوصيل</h3>
        <p class="muted" style="font-size:12.5px;margin:0 0 10px">تقدر تحفظ أكتر من عنوان (البيت، الشغل، بيت العيلة) وتختار واحد وقت الطلب.</p>
        <div id="addrList">${((prof.addresses) || []).map((a, i) => `<div class="row-line" style="align-items:flex-start">
          <div><b style="font-size:13px">${PKW.esc(a.label || "عنوان")}${a.isDefault ? ' <span class="status done">افتراضي</span>' : ""}</b>
            <div class="muted" style="font-size:12px">${PKW.esc(a.name || "")} · ${PKW.esc(a.phone || "")} · ${PKW.esc(a.gov || "")}<br>${PKW.esc(a.address || "")}</div></div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            ${a.isDefault ? "" : `<button class="btn btn-ghost btn-sm" data-addrdef="${i}">افتراضي</button>`}
            <button class="btn btn-ghost btn-sm" data-addrdel="${i}" style="color:#b03a2e">حذف</button>
          </div></div>`).join("") || '<div class="muted" style="font-size:12.5px">لسه مفيش عناوين محفوظة</div>'}</div>
        <div class="field" style="margin-top:10px"><label>اسم العنوان</label><input id="a_label" placeholder="البيت / الشغل"></div>
        <div class="row2"><div class="field"><label>اسم المستلم</label><input id="a_name"></div>
          <div class="field"><label>الموبايل</label><input id="a_phone" inputmode="tel"></div></div>
        <div class="field"><label>المحافظة</label><select id="a_gov">${PKW.govs.map((g) => `<option>${g}</option>`).join("")}</select></div>
        <div class="field"><label>العنوان بالتفصيل</label><textarea id="a_addr" rows="2"></textarea></div>
        <button class="btn btn-line btn-sm" id="a_add">إضافة عنوان</button>
      </div>
      <div class="panel" style="margin-top:16px">
        <h3 style="margin-top:0;font-size:15px">${PKW.t("track")}</h3>
        <div style="display:flex;gap:8px"><input id="tcode" placeholder="PKW-XXXXXXXX" style="flex:1;padding:12px;border:1.5px solid var(--line);border-radius:11px"><button class="btn btn-dark btn-sm" id="tbtn">${PKW.t("track")}</button></div>
        <div id="tres" style="margin-top:12px"></div>
      </div>
    </div>
    <div>
      <div class="panel">
        <h3 style="margin-top:0;font-size:16px">${PKW.t("myOrders")} (${orders.length})</h3>
        <div id="orders">${orders.length ? orders.map((o) => orderCard(o)).join("") : `<div class="muted">${PKW.S.lang === "ar" ? "لسه مفيش طلبات" : "No orders yet"}</div>`}</div>
      </div>
      <div class="panel" style="margin-top:16px" id="pushBox"></div>
      <div class="panel" style="margin-top:16px" id="notifBox"></div>
      <div class="panel" style="margin-top:16px" id="favs">
        <h3 style="margin-top:0;font-size:16px">${PKW.t("favorites")} (${favs.length})</h3>
        ${favs.length ? `<div class="grid" style="grid-template-columns:repeat(3,1fr)">${favs.map(PKW.card).join("")}</div>` : `<div class="muted">${PKW.S.lang === "ar" ? "ضيف منتجات للمفضلة بضغطة القلب" : "Tap the heart on any product"}</div>`}
      </div>
    </div>
  </div>`;
  if (PKW.push) PKW.push.render(document.getElementById("pushBox"));
  if (PKW.bans) PKW.bans.self().then((b) => {
    if (!b) return;
    const box = document.getElementById("pushBox");
    const note = document.createElement("div");
    note.className = "panel";
    note.style.cssText = "margin-top:16px;border:1.5px solid #b03a2e;background:#fdf3f1";
    note.innerHTML = '<b style="color:#b03a2e;font-size:14px">' + PKW.bans.message + '</b>' +
      (b.reason ? '<p class="muted" style="margin:6px 0 0;font-size:12.5px">' + PKW.esc(b.reason) + '</p>' : "");
    if (box && box.parentNode) box.parentNode.insertBefore(note, box);
  });
  document.getElementById("psave").onclick = async () => {
    await PKW.saveProfile({
      name: document.getElementById("p_name").value.trim(),
      phone: document.getElementById("p_phone").value.trim(),
      address: document.getElementById("p_addr").value.trim(),
      gov: document.getElementById("p_gov").value,
      email: u.email, uid: u.uid, updatedAt: Date.now()
    });
    PKW.toast("تم الحفظ ✓");
  };
  document.getElementById("ssave").onclick = async () => {
    const nm = document.getElementById("s_name").value.trim();
    const ph = document.getElementById("s_phone").value.trim();
    if (nm.length < 3) return PKW.toast("اكتب الاسم بالكامل");
    if (ph && !/^01[0-9]{9}$/.test(ph)) return PKW.toast("رقم الموبايل مش صحيح (11 رقم يبدأ ب 01)");
    try {
      await PKW.saveShip({
        name: nm, phone: ph,
        gov: document.getElementById("s_gov").value,
        address: document.getElementById("s_addr").value.trim(),
        notes: document.getElementById("s_notes").value.trim()
      });
      PKW.toast("تم حفظ بيانات التوصيل");
    } catch (e) { console.error(e); PKW.toast("مش قادر يحفظ دلوقتي، جرب تاني"); }
  };
  document.getElementById("sclear").onclick = async () => {
    try {
      await PKW.clearShip();
      ["s_name", "s_phone", "s_addr", "s_notes"].forEach((id) => { document.getElementById(id).value = ""; });
      PKW.toast("اتمسحت البيانات المحفوظة");
    } catch (e) { console.error(e); PKW.toast("حصلت مشكلة، جرب تاني"); }
  };
  (async () => {
    try {
      const [all, mine] = await Promise.all([
        PKW.db.collection("pkw_notifications").where("to", "==", "all").get(),
        PKW.db.collection("pkw_notifications").where("to", "==", u.uid).get()
      ]);
      const list = all.docs.concat(mine.docs).map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 20);
      const box = document.getElementById("notifBox");
      if (!box || !list.length) return;
      box.innerHTML = `<h3 style="margin-top:0;font-size:15px">إشعارات (${list.length})</h3>` +
        list.map((n) => `<div class="row-line"><div><b style="font-size:13px">${PKW.esc(n.title || "")}</b><div class="muted" style="font-size:12.5px">${PKW.esc(n.body || "")}</div></div><small class="muted nw">${new Date(n.createdAt || Date.now()).toLocaleDateString("ar-EG")}</small></div>`).join("");
      box.classList.remove("hide");
    } catch (e) {}
  })();
  document.querySelectorAll("[data-reorder]").forEach((b) => b.onclick = async () => {
    const o = orders.find((x) => x.id === b.dataset.reorder);
    if (!o) return;
    const added = [];
    (o.items || []).forEach((i) => {
      const p = PKW.product(i.id);
      if (!p || Number(p.stock) === 0) return;
      const size = (p.sizes || []).includes(i.size) ? i.size : ((p.sizes || [])[0] || "");
      const color = ((p.colors || []).find((c) => c.name_ar === i.color) || {}).name_ar || ((p.colors || [])[0] || {}).name_ar || "";
      PKW.addToCart(p.id, size, color, Number(i.qty) || 1);
      added.push(PKW.nm(p, "name"));
    });
    if (!added.length) return PKW.toast("المنتجات دي مش متاحة دلوقتي");
    PKW.toast("اتضاف للسلة: " + added.length + " منتج");
    setTimeout(() => (location.href = "cart.html"), 700);
  });
  const saveAddrs = async (list) => { await PKW.saveProfile({ addresses: list }); await PKW.toast("تم حفظ العناوين"); userView(); };
  document.getElementById("a_add").onclick = async () => {
    const a = {
      label: document.getElementById("a_label").value.trim() || "عنوان",
      name: document.getElementById("a_name").value.trim(),
      phone: document.getElementById("a_phone").value.trim(),
      gov: document.getElementById("a_gov").value,
      address: document.getElementById("a_addr").value.trim(),
      isDefault: !((prof.addresses || []).length)
    };
    if (a.name.length < 3) return PKW.toast("اكتب اسم المستلم");
    if (!/^01[0-9]{9}$/.test(a.phone)) return PKW.toast("رقم الموبايل مش صحيح (11 رقم يبدأ ب 01)");
    if (a.address.length < 8) return PKW.toast("اكتب عنوان أوضح");
    await saveAddrs((prof.addresses || []).concat([a]));
  };
  document.querySelectorAll("[data-addrdel]").forEach((b) => b.onclick = async () => {
    const list = (prof.addresses || []).filter((_, i) => i !== Number(b.dataset.addrdel));
    await saveAddrs(list);
  });
  document.querySelectorAll("[data-addrdef]").forEach((b) => b.onclick = async () => {
    const idx = Number(b.dataset.addrdef);
    const list = (prof.addresses || []).map((a, i) => ({ ...a, isDefault: i === idx }));
    await saveAddrs(list);
  });
  document.getElementById("out").onclick = () => PKW.signOut();
  document.getElementById("tbtn").onclick = doTrack;
  PKW.bindCards(document);
}
window.pagePaint = function () {
  if (!PKW.S.ready) return;
  if (PKW.S.user) userView(); else authView();
};
PKW.onAuth(() => {});
PKW.boot("account.html");
