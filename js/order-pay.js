/* استكمال دفع طلب مزاد من صفحة الدفع: checkout.html?order=PKW-XXXX
   الطلب والسعر بيتقروا من السيرفر بتوكن صاحب الطلب — مفيش أي حساب سعر في المتصفح. */
(function () {
  var code = (new URLSearchParams(location.search).get("order") || "").trim().toUpperCase();
  if (!code) return;
  var API = "https://panda-orders.bod01276461885.workers.dev";
  var order = null;
  var busy = false;
  var el = function (id) { return document.getElementById(id); };
  function msg(t, bad) {
    var b = el("authMsg");
    if (b) { b.textContent = t; b.style.color = bad ? "#b03a2e" : ""; b.classList.remove("hide"); }
  }
  function lock(t) {
    var btn = el("submit");
    if (btn) { btn.disabled = true; btn.textContent = t || "مقدرناش نكمّل الطلب"; }
  }
  function hideNormal() {
    var g = el("gbtn"); if (g) g.classList.add("hide");
    var sb = el("saveBox"); if (sb) sb.classList.add("hide");
    var wn = el("walletNote"); if (wn) wn.classList.add("hide");
    document.querySelectorAll('input[name=pay]').forEach(function (i) {
      var p = i.closest(".panel"); if (p) p.classList.add("hide");
    });
  }
  function paintOrder() {
    var box = el("summary");
    if (!box) return;
    if (!order) {
      box.innerHTML = '<h3 style="margin-top:0">طلب مزاد</h3><p class="muted" style="font-size:13px">بنجيب تفاصيل الطلب...</p>';
      return;
    }
    var items = (order.items || []).map(function (it) {
      return '<div style="display:flex;justify-content:space-between;gap:10px;padding:7px 0;font-size:13px;border-bottom:1px solid var(--line)">' +
        "<span>" + PKW.esc(it.name || "منتج") + (it.size ? " · " + PKW.esc(it.size) : "") + " × " + it.qty + "</span>" +
        "<b>" + PKW.money(Number(it.price || 0) * Number(it.qty || 1)) + "</b></div>";
    }).join("");
    box.innerHTML = '<h3 style="margin-top:0">طلب مزاد — ' + PKW.esc(order.code) + "</h3>" +
      '<div class="muted" style="font-size:12.5px;margin-bottom:8px">السعر جاي من المزاد وثابت — مش بيتحسب هنا ومش بيتعدل.</div>' +
      items +
      '<div style="display:flex;justify-content:space-between;padding:14px 0;border-top:1px solid var(--line);margin-top:6px;font-size:19px"><b>الإجمالي</b><b>' + PKW.money(order.total) + "</b></div>" +
      '<div class="muted" style="font-size:12.5px">الدفع عند الاستلام.</div>';
  }
  function fill() {
    var c = order.customer || {};
    var set = function (id, v) { var n = el(id); if (n && v) n.value = v; };
    set("f_name", c.name);
    set("f_phone", c.phone);
    set("f_addr", c.address);
    set("f_notes", c.notes);
    var g = el("f_gov");
    if (g && c.gov) {
      if (!g.options.length && PKW.govs) g.innerHTML = PKW.govs.map(function (x) { return "<option>" + x + "</option>"; }).join("");
      g.value = c.gov;
    }
  }
  function showDone() {
    var wrap = el("wrap"), done = el("done");
    if (wrap) wrap.classList.add("hide");
    if (done) done.classList.remove("hide");
    var c = el("code"); if (c) c.textContent = order.code;
    var wa = el("waOrderBtn"); if (wa && PKW.waOrder) wa.href = PKW.waOrder(order.code);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  async function load() {
    var u = (PKW.S && PKW.S.user) || (PKW.auth && PKW.auth.currentUser) || null;
    if (!u) { msg("ادخل بحسابك الأول عشان تكمّل الطلب — نفس الحساب اللي كسب المزاد.", true); lock(); return; }
    msg("بنجيب تفاصيل طلبك...");
    var token;
    try { token = await u.getIdToken(); } catch (e) { msg("مش قادرين نتأكد من حسابك، حدّث الصفحة.", true); lock(); return; }
    var d = {};
    try {
      var r = await fetch(API + "/order-view", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idToken: token, code: code }) });
      d = await r.json().catch(function () { return {}; });
    } catch (e) { d = {}; }
    if (!d || !d.ok) {
      msg((d && d.reason) || "مش قادرين نجيب الطلب دلوقتي — جرّب تحديث الصفحة.", true);
      paintOrder();
      lock();
      return;
    }
    order = d.order;
    hideNormal();
    if (order.status === "cancelled") { msg("الطلب ده اتلغى — كلّمنا على واتساب لو محتاج مساعدة.", true); paintOrder(); lock("الطلب ملغي"); return; }
    if (order.status !== "new") { msg("الطلب ده متأكد قبل كده ✅"); paintOrder(); showDone(); return; }
    fill();
    paintOrder();
    msg("راجع بياناتك وكمّلها، وبعدها أكّد الطلب.");
  }
  async function submit() {
    if (busy || !order) return;
    var name = (el("f_name").value || "").trim();
    var phone = (el("f_phone").value || "").trim();
    var gov = el("f_gov").value || "";
    var addr = (el("f_addr").value || "").trim();
    var notes = (el("f_notes").value || "").trim();
    if (name.length < 3) return PKW.toast("اكتب اسمك بالكامل");
    if (!/^01[0-9]{9}$/.test(phone)) return PKW.toast("رقم الموبايل مش صحيح (11 رقم يبدأ ب 01)");
    if (!gov) return PKW.toast("اختار المحافظة");
    if (addr.length < 8) return PKW.toast("اكتب عنوان أوضح");
    busy = true;
    var btn = el("submit"); btn.disabled = true; btn.textContent = "جاري التأكيد...";
    try {
      var u = (PKW.S && PKW.S.user) || PKW.auth.currentUser;
      var token = await u.getIdToken();
      var r = await fetch(API + "/order-complete", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken: token, code: order.code, customer: { name: name, phone: phone, gov: gov, address: addr, notes: notes } })
      });
      var d = await r.json().catch(function () { return {}; });
      if (!d || !d.ok) {
        PKW.toast((d && d.reason) || "حصلت مشكلة، جرّب تاني");
        btn.disabled = false; btn.textContent = "تأكيد الطلب (دفع عند الاستلام)";
        busy = false;
        return;
      }
      order = d.order || order;
      msg("تم تأكيد طلبك ✅ — هنتواصل معاك لتأكيد الشحن.");
      showDone();
    } catch (e) {
      PKW.toast("حصلت مشكلة في الاتصال، جرّب تاني");
      btn.disabled = false; btn.textContent = "تأكيد الطلب (دفع عند الاستلام)";
      busy = false;
    }
  }
  /* شيل أي معالج قديم على زر التأكيد، وبعدها اربط معالج الطلب */
  function wire() {
    var btn = el("submit");
    if (!btn) return;
    var fresh = btn.cloneNode(true);
    btn.parentNode.replaceChild(fresh, btn);
    fresh.textContent = "تأكيد الطلب (دفع عند الاستلام)";
    fresh.disabled = true;
    fresh.addEventListener("click", submit);
  }
  var prevPaint = window.pagePaint;
  window.pagePaint = function () {
    if (typeof prevPaint === "function") { try { prevPaint(); } catch (e) {} }
    hideNormal();
    paintOrder();
    if (order && order.status === "new") { var b = el("submit"); if (b) b.disabled = false; }
  };
  PKW.onAuth(function (u) {
    hideNormal();
    wire();
    if (u) load();
    else { msg("ادخل بحسابك الأول عشان تكمّل الطلب — نفس الحساب اللي كسب المزاد.", true); lock(); paintOrder(); }
  });
})();
