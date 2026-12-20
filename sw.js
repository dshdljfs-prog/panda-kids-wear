/* Panda Kids Wear service worker.
   Push notifications only. There is deliberately no fetch handler: the store has no
   offline cache today, and adding one would risk serving stale pages to customers. */

/* نسخة الـsw: بتتغير مع أي تعديل عشان كل جهاز يسحب النسخة الجديدة أول ما يفتح.
   مفيش أي كاش للصفحات هنا — الصفحات بتتجاب من الشبكة على طول، والكاش للأصول بس لو حبينا نضيفه بعدين. */
const VERSION = "pkw-sw-2026-12-20-2";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("message", (e) => { if (e && e.data === "version") { try { e.source.postMessage({ version: VERSION }); } catch (err) {} } });

self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = { body: event.data ? event.data.text() : "" }; }
  const n = (d && typeof d.notification === "object" && d.notification) ? d.notification : {};
  const title = d.title || n.title || "Panda Kids Wear";
  const body = d.body || n.body || "";
  const url = d.url || d.link || (d.data && (d.data.url || d.data.link)) || (n.data && n.data.url) || "./";
  const tag = d.tag || n.tag || "panda";
  event.waitUntil(self.registration.showNotification(title, {
    body: body,
    tag: tag,
    icon: "assets/logo.svg",
    badge: "assets/logo.svg",
    dir: "rtl",
    lang: "ar",
    data: { url: url }
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || "./";
  event.waitUntil((async () => {
    let abs = target;
    try { abs = new URL(target, self.location.origin).href; } catch (e) {}
    const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of list) { if (c.url === abs && "focus" in c) return c.focus(); }
    for (const c of list) {
      if (c.url.indexOf(self.location.origin) === 0 && "focus" in c) {
        try { await c.navigate(abs); } catch (e) {}
        return c.focus();
      }
    }
    if (self.clients.openWindow) return self.clients.openWindow(abs);
  })());
});
