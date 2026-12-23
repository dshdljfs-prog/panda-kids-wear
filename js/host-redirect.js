/* تحويل الموقع القديم للرابط الرسمي الجديد.
   مفتاح الإلغاء: خلي PKW_REDIRECT_ON = false هنا، أو حط window.PKW_REDIRECT_OFF = true
   قبل تحميل الملف — النسخة القديمة ترجع تشتغل زي ما هي في ثانية. */
var PKW_REDIRECT_ON = true;
var PKW_NEW_SITE = "https://pandakidswear.pages.dev";
(function () {
  try {
    if (!PKW_REDIRECT_ON || window.PKW_REDIRECT_OFF) return;
    var h = location.hostname;
    var isOldGithub = /(^|\.)dshdljfs-prog\.github\.io$/i.test(h);
    var isOldPages = /^panda-kids-wear\.pages\.dev$/i.test(h);
    if (!isOldGithub && !isOldPages) return;
    if (location.pathname.indexOf("/panda-kids-wear") === 0 && location.pathname.charAt(15) === "/") {
      var path = location.pathname.replace(/^\/panda-kids-wear/i, "");
      location.replace(PKW_NEW_SITE + (path || "/") + location.search + location.hash);
      return;
    }
    location.replace(PKW_NEW_SITE + location.pathname + location.search + location.hash);
  } catch (e) {}
})();
