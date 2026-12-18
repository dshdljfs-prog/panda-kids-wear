/* الحظر: البوت بيكتب الصفوف، والموقع بينفذ.
   مفتاح الصف = القيمة نفسها: uid أو رقم الموبايل (01xxxxxxxxx) أو الإيميل بحروف صغيرة.
   العميل بيقرأ صف حسابه هو بس؛ الحظر بالموبايل/الإيميل بيتطبق في القواعد وقت كتابة الطلب. */
(function () {
  const COL = "pkw_bans";
  const MSG = "حسابك موقوف — كلّمنا على واتساب";

  function active(data) {
    if (!data) return false;
    const until = Number(data.until || 0);
    return !until || until > Date.now();
  }

  async function self() {
    const u = window.PKW && PKW.S && PKW.S.user;
    if (!u) return null;
    try {
      const d = await PKW.db.collection(COL).doc(u.uid).get();
      return d.exists && active(d.data()) ? Object.assign({ id: d.id }, d.data()) : null;
    } catch (e) { return null; }
  }

  async function blocked() {
    const me = await self();
    return me ? { banned: true, reason: me.reason || "", message: MSG } : { banned: false };
  }

  window.PKW = window.PKW || {};
  PKW.bans = { self: self, blocked: blocked, active: active, message: MSG };
})();
