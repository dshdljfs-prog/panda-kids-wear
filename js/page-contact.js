const waCard = document.getElementById("waCard");
if (waCard) waCard.href = PKW.waGeneral();
  const retEl = document.getElementById("retLine");
  if (retEl) {
    const n = Number((PKW.S.settings || {}).returnsDays) || 14;
    retEl.textContent = (PKW.S.lang === "ar" ? "خلال " + n + " يوم بشرط عدم الاستخدام" : "within " + n + " days, unused");
  }


document.getElementById("c_btn").onclick = () => {
  const name = document.getElementById("c_name").value.trim();
  const msg = document.getElementById("c_msg").value.trim();
  const link = PKW.waLink((name ? "الاسم: " + name + "\n" : "") + msg);
  if (!link) { document.getElementById("c_note").textContent = "رقم واتساب المتجر هيتضاف قريب — تقدر تراسلنا من صفحة المنتج."; return; }
  window.open(link, "_blank");
};
document.getElementById("c_send").onclick = async () => {
  const name = document.getElementById("c_name").value.trim();
  const text = document.getElementById("c_msg").value.trim();
  const phone = (document.getElementById("c_phone").value || "").trim();
  const note = document.getElementById("c_note");
  if (text.length < 5) { note.textContent = "اكتب شكوتك بتفصيل أكتر."; return; }
  if (!name) { note.textContent = "اكتب اسمك الأول."; return; }
  note.textContent = "بنبعت...";
  try {
    let idToken = null;
    try { if (PKW.S.user) idToken = await PKW.S.user.getIdToken(); } catch (e) {}
    const res = await fetch("https://panda-orders.bod01276461885.workers.dev/complaint", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idToken: idToken, uid: (PKW.S.user && PKW.S.user.uid) || null, name, phone, text }),
    });
    const out = await res.json().catch(() => ({}));
    if (res.ok && out.ok) { note.textContent = "وصلتنا شكوتك — هنرد عليك في أقرب وقت. رقم الشكوى: " + out.id; document.getElementById("c_msg").value = ""; }
    else note.textContent = out.reason || "مقدرناش نبعت، جرب تاني.";
  } catch (e) { note.textContent = "مفيش اتصال — جرب تاني."; }
};
PKW.boot("contact.html");

/* فيسبوك المتجر */
(function () {
  const card = document.getElementById("fbCard");
  if (!card) return;
  const url = String((PKW.S.settings || {}).facebook || "https://www.facebook.com/pandakids53");
  card.href = url;
  card.setAttribute("target", "_blank");
  card.setAttribute("rel", "noopener");
})();

/* إنستجرام وتيك توك من الإعدادات */
(function () {
  const set = PKW.S.settings || {};
  const ig = document.getElementById("igCard");
  const tt = document.getElementById("ttCard");
  if (ig) ig.href = String(set.instagram || "https://www.instagram.com/2pandamini").trim();
  if (tt) tt.href = String(set.tiktok || "https://www.tiktok.com/@pandakidswear0").trim();
  if (ig && !String(set.instagram || "https://www.instagram.com/2pandamini").trim()) ig.remove();
  if (tt && !String(set.tiktok || "https://www.tiktok.com/@pandakidswear0").trim()) tt.remove();
})();
