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
