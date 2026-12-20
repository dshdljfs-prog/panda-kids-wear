/* تحويل الموقع القديم (جيت هاب) للدومين الجديد على Cloudflare Pages.
   مفتاح الإلغاء: خلي PKW_REDIRECT_ON = false هنا، أو حط window.PKW_REDIRECT_OFF = true
   قبل تحميل الملف — الموقع القديم يرجع يشتغل كامل زي ما هو في ثانية. */
var PKW_REDIRECT_ON = true;
var PKW_NEW_SITE = "https://panda-kids-wear.pages.dev";
(function () {
  try {
    if (!PKW_REDIRECT_ON || window.PKW_REDIRECT_OFF) return;
    if (!/(^|\.)dshdljfs-prog\.github\.io$/i.test(location.hostname)) return;
    var path = location.pathname.replace(/^\/panda-kids-wear/i, "");
    if (!path || path === "/") path = "/";
    path = path.replace(/\/index\.html$/i, "/").replace(/\.html$/i, "");
    if (path === "") path = "/";
    location.replace(PKW_NEW_SITE + path + location.search + location.hash);
  } catch (e) {}
})();
