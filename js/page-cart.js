
let coupon = null;
function render() {
  const S = PKW.S, L = PKW.cartLines(), T = PKW.cartTotals(coupon);
  document.getElementById("lines").innerHTML = L.length ? L.map((l) => `
    <div style="display:flex;gap:12px;align-items:center;padding:12px 0;border-bottom:1px solid var(--line);flex-wrap:wrap">
      <img src="${PKW.esc((l.p.images || [])[0] || "")}" alt="${PKW.esc(PKW.altText(l.p))}" style="width:76px;height:76px;border-radius:12px;object-fit:cover;background:var(--cream2)">
      <div style="flex:1 1 150px;min-width:0">
        <a href="${PKW.productUrl(l.p)}" style="font-weight:800;font-size:14px">${PKW.esc(PKW.nm(l.p, "name"))}</a>
        <div class="muted" style="font-size:12px">${PKW.t("size")}: ${PKW.esc(l.size || "-")} · ${PKW.t("color")}: ${PKW.esc(l.color || "-")}</div>
        <div style="font-weight:800;margin-top:4px">${PKW.money(l.p.price)}</div>
        ${PKW.soldOut(l.p) ? `<div class="line-out">${PKW.S.lang === "ar" ? "المنتج ده خلص من المخزون — شيله عشان تكمل الطلب" : "This item is sold out - remove it to continue"}</div>` : (Number(l.p.stock || 0) <= 5 ? `<div class="line-low">${PKW.stockLabel(l.p)}</div>` : "")}
      </div>
      <div class="qty"><button data-dec="${l.key}">−</button><span>${l.qty}</span><button data-inc="${l.key}"${Number(l.p.stock || 0) > 0 && l.qty >= Number(l.p.stock) ? " disabled" : ""}>+</button></div>
      <button data-del="${l.key}" style="color:#b03a2e;font-size:13px;font-weight:800">${PKW.t("remove")}</button>
    </div>`).join("") : "";
  document.getElementById("summary").innerHTML = `
    <h3 style="margin-top:0">${PKW.t("total")}</h3>
    <div style="display:flex;justify-content:space-between;padding:6px 0"><span>${PKW.t("subtotal")}</span><b>${PKW.money(T.sub)}</b></div>
    <div style="display:flex;justify-content:space-between;padding:6px 0"><span>${PKW.t("shipping")}</span><b>${T.ship === null || T.ship === undefined ? (S.lang === "ar" ? "يتحدد عند التأكيد" : "Confirmed on order") : (T.ship === 0 ? (S.lang === "ar" ? "مجاني" : "Free") : PKW.money(T.ship))}</b></div>
    ${T.disc ? `<div style="display:flex;justify-content:space-between;padding:6px 0;color:#1c6b3a"><span>${PKW.t("discount")} ${coupon ? "(" + PKW.esc(coupon.id) + ")" : ""}</span><b>-${PKW.money(T.disc)}</b></div>` : ""}
    <div style="display:flex;justify-content:space-between;padding:14px 0;border-top:1px solid var(--line);margin-top:8px;font-size:19px"><b>${PKW.t("total")}</b><b>${PKW.money(T.total)}</b></div>
    <div class="field" style="margin-top:10px"><label>${PKW.t("coupon")}</label>
      <div style="display:flex;gap:8px"><input id="cp" placeholder="PANDA10" value="${coupon ? coupon.id : ""}"><button class="btn btn-ghost btn-sm" id="cpBtn">${PKW.t("apply")}</button></div></div>
    <a class="btn btn-gold" style="width:100%;margin-top:8px" href="checkout.html">${PKW.t("checkout")}</a>
    <a class="btn btn-line" style="width:100%;margin-top:8px" href="shop.html">${PKW.t("continue")}</a>`;
  document.getElementById("empty").classList.toggle("hide", L.length > 0);
  document.getElementById("cartWrap").classList.toggle("hide", L.length === 0);
  document.querySelectorAll("[data-inc]").forEach((b) => b.onclick = () => { const l = S.cart.find((x) => x.key === b.dataset.inc); PKW.setQty(l.key, l.qty + 1); render(); });
  // سقف الكمية على المخزون، وأي سطر بقى فوق المخزون بيتظبط لوحده
  S.cart.forEach((l) => { const p = PKW.product(l.id) || {}; const st = Number(p.stock || 0); if (st > 0 && l.qty > st) PKW.setQty(l.key, st); });
  document.querySelectorAll("[data-dec]").forEach((b) => b.onclick = () => { const l = S.cart.find((x) => x.key === b.dataset.dec); PKW.setQty(l.key, l.qty - 1); render(); });
  document.querySelectorAll("[data-del]").forEach((b) => b.onclick = () => { PKW.removeLine(b.dataset.del); render(); });
  const cb = document.getElementById("cpBtn");
  if (cb) cb.onclick = async () => {
    const code = document.getElementById("cp").value;
    const c = await PKW.getCoupon(code);
    if (!c) return PKW.toast(PKW.S.lang === "ar" ? "الكود غير صحيح أو منتهي أو مستخدم قبل كده" : "Invalid, expired or already-used code");
    if (c.minOrder && PKW.cartTotals().sub < c.minOrder) return PKW.toast((PKW.S.lang === "ar" ? "أقل مبلغ للكود " : "Minimum order ") + PKW.money(c.minOrder));
    if (PKW.S.user) {
      // نفس العميل ميقدرش يستخدم نفس الكود في طلب تاني
      try {
        const mine = await PKW.myOrders();
        if (mine.some((o) => String(o.coupon || "").toUpperCase() === String(c.id).toUpperCase())) return PKW.toast(PKW.S.lang === "ar" ? "الكود ده استخدم قبل كده في طلب" : "This code was already used in an order");
      } catch (e) {}
    }
    coupon = c; sessionStorage.setItem("pkw_coupon", JSON.stringify(c)); render();
    PKW.toast(PKW.S.lang === "ar" ? "تم تطبيق الكود ✓" : "Coupon applied ✓");
  };
}
try { coupon = JSON.parse(sessionStorage.getItem("pkw_coupon") || "null"); } catch (e) {}
window.pagePaint = function () { if (!PKW.S.products.length) return; render(); };
PKW.boot("cart.html");
