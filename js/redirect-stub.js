/* صفحات قديمة بتحوّل الزائر للصفحة الصح — العنوان جاي من data-to على نفس السكربت */
(function () {
  var s = document.currentScript;
  var to = s && s.getAttribute("data-to");
  if (to) { try { location.replace(to); } catch (e) {} }
})();
