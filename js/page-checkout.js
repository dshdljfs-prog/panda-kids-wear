
let coupon = null;
try { coupon = JSON.parse(sessionStorage.getItem("pkw_coupon") || "null"); } catch (e) {}
// منتجات المعاينة (demo:true) مش بتتباع: بنمنع كتابة الطلب من الأصل، مش بس الزرار
function demoLines(lines) { return (lines || []).filter((l) => l.p && l.p.demo === true); }
function demoNotice(n) {
 const ar = PKW.S.lang === "ar";
 return `<div style="background:#fff4e5;border:1px solid #e0b071;color:#7a4a00;border-radius:12px;padding:10px 12px;font-size:13px;font-weight:700;margin:0 0 10px">${
  ar ? "في " + n + " منتج تجريبي (معاينة) في السلة — المنتجات دي مش متاحة للطلب لسه. شيلها من السلة عشان تكمل الطلب."
     : n + " preview item(s) in your cart can't be ordered yet. Remove them from the cart to continue."}</div>`;
}
function render() {
 const T = PKW.cartTotals(coupon);
 if (coupon && coupon.type === "shipping") { T.ship = 0; T.total = Math.max(0, T.sub - T.disc); }
 const demo = demoLines(T.lines);
 const sb0 = document.getElementById("submit");
 if (sb0) sb0.disabled = demo.length > 0;
 document.getElementById("summary").innerHTML = `
  <h3 style="margin-top:0">${PKW.t("cart")}</h3>
  ${demo.length ? demoNotice(demo.length) : ""}
  ${T.lines.map((l) => `<div style="display:flex;justify-content:space-between;gap:10px;padding:7px 0;font-size:13px;border-bottom:1px solid var(--line)">
   <span>${PKW.esc(PKW.nm(l.p, "name"))} × ${l.qty}</span><b>${PKW.money(l.line)}</b></div>`).join("")}
  <div style="display:flex;justify-content:space-between;padding:8px 0"><span>${PKW.t("subtotal")}</span><b>${PKW.money(T.sub)}</b></div>
  <div style="display:flex;justify-content:space-between;padding:8px 0"><span>${PKW.t("shipping")}</span><b>${T.ship === null || T.ship === undefined ? "يتحدد عند التأكيد" : (T.ship === 0 ? "مجاني" : PKW.money(T.ship))}</b></div>
  ${T.disc ? `<div style="display:flex;justify-content:space-between;padding:8px 0;color:#1c6b3a"><span>${PKW.t("discount")}</span><b>-${PKW.money(T.disc)}</b></div>` : ""}
  <div style="display:flex;justify-content:space-between;padding:14px 0;border-top:1px solid var(--line);margin-top:6px;font-size:19px"><b>${PKW.t("total")}</b><b>${PKW.money(T.total)}</b></div>`;
 const g = document.getElementById("f_gov");
 if (!g.options.length) g.innerHTML = PKW.govs.map((x) => `<option>${x}</option>`).join("");
}
window.pagePaint = function () { if (!PKW.S.products.length) return; render(); applyPayMethods(); paintPayNotes(); refreshAuthBox(); };
PKW.onAuth(() => { refreshAuthBox(); });
function walletEnabled() {
  const s = PKW.S.settings || {};
  const num = String(s.walletNumber || "").replace(/[^0-9]/g, "");
  return !!(s.payments && s.payments.wallet) && num.length >= 10;
}
function applyPayMethods() {
  let opt = document.getElementById("walletOpt");
  const on = walletEnabled();
  if (!opt && on) {
    // خيار المحفظة بيتضاف بس لما الإدارة تفعّله وتحط رقم المحفظة
    const wrap = document.querySelector('input[name=pay][value=cod]').closest("div");
    const lbl = document.createElement("label");
    lbl.className = "panel";
    lbl.id = "walletOpt";
    lbl.style.cssText = "display:flex;gap:10px;align-items:center;cursor:pointer;padding:14px";
    lbl.innerHTML = '<input type="radio" name="pay" value="wallet"><b style="font-size:14px">' +
      (PKW.S.lang === "ar" ? "فودافون كاش / محفظة إلكترونية" : "Vodafone Cash / mobile wallet") + "</b>";
    wrap.appendChild(lbl);
    lbl.querySelector("input").onchange = paintPayNotes;
    opt = lbl;
  }
  if (!opt) return;
  opt.classList.toggle("hide", !on);
  if (!on) {
    const r = opt.querySelector("input");
    if (r) { r.checked = false; r.disabled = true; }
    const cod = document.querySelector('input[name=pay][value=cod]');
    if (cod) cod.checked = true;
  }
}
function paintPayNotes() {
 const v = (document.querySelector('input[name=pay]:checked') || {}).value;
 document.getElementById("walletNote").classList.toggle("hide", v !== "wallet");
}
document.querySelectorAll('input[name=pay]').forEach((r) => r.onchange = paintPayNotes);

// google sign-in for customers
async function refreshAuthBox() {
  const box = document.getElementById("authBox"), msg = document.getElementById("authMsg"), btn = document.getElementById("gbtn");
  if (!box) return;
  if (PKW.S.user) {
    const email = PKW.S.user.email || "";
    msg.textContent = "مسجّل دخول" + (email ? " — " + email : "") + ". طلبك هيتحفظ في حسابك.";
    btn.textContent = "تسجيل الخروج";
    btn.onclick = async () => { await PKW.signOut(); refreshAuthBox(); };
    const sb = document.getElementById("saveBox");
    if (sb) sb.classList.remove("hide");
    try {
      const prof = await PKW.getProfile();
      const setIf = (id, v) => { const el = document.getElementById(id); if (el && !el.value && v) el.value = v; };
      const nmEl = document.getElementById("f_name");
      if (nmEl && !nmEl.value && prof && prof.name) nmEl.value = prof.name;
      if (nmEl && !nmEl.value && PKW.S.user.displayName) nmEl.value = PKW.S.user.displayName;
      const ship = await PKW.getShip();
      if (ship) {
        setIf("f_name", ship.name); setIf("f_phone", ship.phone);
        setIf("f_addr", ship.address); setIf("f_notes", ship.notes);
        const g = document.getElementById("f_gov");
        if (g && ship.gov) { if (!g.options.length) g.innerHTML = PKW.govs.map((x) => `<option>${x}</option>`).join(""); if (PKW.govs.includes(ship.gov)) g.value = ship.gov; }
      }
    } catch (e) {}
  } else {
    const sb = document.getElementById("saveBox");
    if (sb) sb.classList.add("hide");
    ["f_name", "f_phone", "f_addr", "f_notes"].forEach((id) => { const el = document.getElementById(id); if (el) el.value = ""; });
    const gs = document.getElementById("f_gov"); if (gs) gs.selectedIndex = 0;
    msg.textContent = "ادخل بحساب جوجل وبياناتك هتتعبّى لوحدها، وتقدر تتابع طلبك من حسابك.";
    btn.textContent = "الدخول بحساب جوجل";
    btn.onclick = async () => {
      btn.disabled = true;
      try { await PKW.signInGoogle(); await refreshAuthBox(); }
      catch (e) { PKW.toast((e && e.code === "auth/popup-closed-by-user") ? "تم إلغاء الدخول" : "تعذر الدخول بجوجل، جرب تاني"); }
      btn.disabled = false;
    };
  }
}
document.getElementById("submit").onclick = async () => {
 const name = document.getElementById("f_name").value.trim();
 const phone = document.getElementById("f_phone").value.trim();
 const gov = document.getElementById("f_gov").value;
 const addr = document.getElementById("f_addr").value.trim();
 const notes = document.getElementById("f_notes").value.trim();
 let payment = (document.querySelector('input[name=pay]:checked') || { value: "cod" }).value;
 if (payment === "wallet" && !walletEnabled()) payment = "cod";
 const hp = document.getElementById("f_hp");
 if (hp && hp.value) { PKW.toast("تعذر إرسال الطلب"); return; }
 if (name.length < 3) return PKW.toast("اكتب اسمك بالكامل");
 if (!/^01[0-9]{9}$/.test(phone)) return PKW.toast("رقم الموبايل مش صحيح (11 رقم يبدأ ب 01)");
 if (addr.length < 8) return PKW.toast("اكتب عنوان أوضح");
 const T = PKW.cartTotals(coupon);
 if (coupon && coupon.type === "shipping") { T.ship = 0; T.total = Math.max(0, T.sub - T.disc); }
 if (!T.lines.length) return PKW.toast("السلة فاضية");
 const outLines = T.lines.filter((l) => Number((l.p || {}).stock || 0) <= 0);
 if (outLines.length) {
  const nm = PKW.nm(outLines[0].p, "name");
  return PKW.toast(PKW.S.lang === "ar" ? "«" + nm + "» خلص من المخزون — شيله من السلة عشان تكمل" : nm + " is sold out - remove it from the cart to continue");
 }
 const overLines = T.lines.filter((l) => Number((l.p || {}).stock || 0) > 0 && l.qty > Number(l.p.stock));
 if (overLines.length) {
  const l0 = overLines[0];
  return PKW.toast(PKW.S.lang === "ar" ? "المتاح من «" + PKW.nm(l0.p, "name") + "» " + PKW.arNum(Number(l0.p.stock)) + " بس" : "Only " + Number(l0.p.stock) + " of " + PKW.nm(l0.p, "name") + " available");
 }
 const demoInCart = demoLines(T.lines);
 if (demoInCart.length) {
  render();
  return PKW.toast(PKW.S.lang === "ar" ? "في منتجات تجريبية في السلة — مش متاحة للطلب لسه" : "Preview items in the cart can't be ordered yet");
 }
 if (coupon && coupon.id) {
  // الكوبون لازم يكون لسه موجود ومش مستخدم وقت التأكيد
  const fresh = await PKW.getCoupon(coupon.id);
  if (!fresh) {
   coupon = null; sessionStorage.removeItem("pkw_coupon"); render();
   return PKW.toast(PKW.S.lang === "ar" ? "الكود ده مستخدم قبل كده أو منتهي — اتشال من الطلب" : "This code was already used or expired - removed from the order");
  }
  if (PKW.S.user) {
   const mine = await PKW.myOrders();
   if (mine.some((o) => String(o.coupon || "").toUpperCase() === String(coupon.id).toUpperCase())) {
    return PKW.toast(PKW.S.lang === "ar" ? "الكود ده استخدم قبل كده في طلب" : "This code was already used in an order");
   }
  }
 }
 const minOrder = Number((PKW.S.settings || {}).minOrder || 0);
 if (minOrder > 0 && T.sub < minOrder) return PKW.toast("أقل قيمة للطلب " + PKW.money(minOrder) + " — ضيف منتجات تانية");
 const btn = document.getElementById("submit"); btn.disabled = true; btn.textContent = "جاري التأكيد...";
 try {
  const order = await PKW.submitOrder({
   name, phone, gov, address: addr, notes, payment,
   items: T.lines.map((l) => ({ id: l.id, name: PKW.nm(l.p, "name"), size: l.size, color: l.color, qty: l.qty, price: Number(l.p.price) })),
   subtotal: T.sub, shipping: T.ship, discount: T.disc, total: T.total, coupon: coupon ? coupon.id : ""
  });
  const sv = document.getElementById("f_save");
  if (PKW.S.user && sv && sv.checked) {
    try { await PKW.saveShip({ name, phone, gov, address: addr, notes }); } catch (e) { console.error(e); }
  }
  // كوبون العجلة بيتعلّم مستخدم لصاحبه بس (ده اللي القواعد بتسمح بيه)،
  // كوبون اللوحة بيبقى كود دعائي بيتستخدم لكل عميل مرة واحدة (المنع في السلة بالطلبات السابقة)
  if (coupon && coupon.id && coupon.ownerUid && PKW.S.user && String(coupon.ownerUid) === String(PKW.S.user.uid)) {
   try { await PKW.db.collection("pkw_coupons").doc(coupon.id).set({ used: true, usedAt: Date.now(), usedOrder: order.code }, { merge: true }); }
   catch (e) { console.error("coupon mark used", e); }
  }
  localStorage.setItem("pkw_last_order", order.code);
  PKW.S.cart = []; PKW.saveCart(); sessionStorage.removeItem("pkw_coupon");
  document.getElementById("wrap").classList.add("hide");
  document.getElementById("done").classList.remove("hide");
  document.getElementById("code").textContent = order.code;
  const wob = document.getElementById("waOrderBtn");
  if (wob) wob.href = PKW.waOrder(order.code);
  window.scrollTo({ top: 0, behavior: "smooth" });
 } catch (e) {
  console.error(e);
  if (e && e.banMessage) PKW.toast(e.banMessage);
  else if (e && e.reason) PKW.toast(e.reason);
  else PKW.toast("حصلت مشكلة في إرسال الطلب، جرب تاني");
  btn.disabled = false; btn.textContent = "تأكيد الطلب";
 }
};
// كوبون قديم محفوظ في الجلسة ومستخدم/منتهي يتشال أول ما الصفحة تفتح
if (coupon && coupon.id) {
 PKW.getCoupon(coupon.id).then((fresh) => {
  if (!fresh) { coupon = null; sessionStorage.removeItem("pkw_coupon"); render(); }
 }).catch(() => {});
}
PKW.boot("checkout.html");
