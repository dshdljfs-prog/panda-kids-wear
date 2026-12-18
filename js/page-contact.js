const waCard = document.getElementById("waCard");
if (waCard) waCard.href = PKW.waGeneral();


document.getElementById("c_btn").onclick = () => {
  const name = document.getElementById("c_name").value.trim();
  const msg = document.getElementById("c_msg").value.trim();
  const link = PKW.waLink((name ? "الاسم: " + name + "\n" : "") + msg);
  if (!link) { document.getElementById("c_note").textContent = "رقم واتساب المتجر هيتضاف قريب — تقدر تراسلنا من صفحة المنتج."; return; }
  window.open(link, "_blank");
};
PKW.boot("contact.html");
