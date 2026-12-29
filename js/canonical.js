/* Self-referencing canonical for the dynamic product page (/product?id=...).
   Kept in a separate file because the page CSP blocks inline scripts. */
(function () {
  try {
    var id = new URLSearchParams(window.location.search).get('id');
    if (!id) return;
    var href = 'https://pandakidswear.pages.dev/product?id=' + encodeURIComponent(id);
    var link = document.querySelector('link[rel="canonical"]');
    if (!link) {
      link = document.createElement('link');
      link.setAttribute('rel', 'canonical');
      document.head.appendChild(link);
    }
    link.setAttribute('href', href);
  } catch (e) {}
})();
