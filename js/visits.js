/* عدّاد زيارات خفيف: صف واحد لكل جهاز، كتابة واحدة في أول كل جلسة. مفيش IP ومفيش سجل صفحات. */
(function () {
  const KEY = "pkw_device";
  const SESSION = "pkw_visit_sent";

  function deviceId() {
    let id = null;
    try { id = localStorage.getItem(KEY); } catch (e) {}
    if (id && /^[A-Za-z0-9_-]{10,40}$/.test(id)) return id;
    const rnd = (window.crypto && crypto.getRandomValues) ? Array.from(crypto.getRandomValues(new Uint8Array(9))).map((b) => b.toString(36)).join("") : String(Math.random()).slice(2, 14);
    id = "d" + Date.now().toString(36) + rnd.replace(/[^A-Za-z0-9]/g, "").slice(0, 12);
    try { localStorage.setItem(KEY, id); } catch (e) {}
    return id;
  }

  async function beat() {
    try { if (sessionStorage.getItem(SESSION)) return; } catch (e) {}
    if (!window.PKW || !PKW.db || !PKW.S || !PKW.S.ready) return;
    const id = deviceId();
    const now = Date.now();
    const uid = (PKW.S.user && PKW.S.user.uid) || null;
    const ref = PKW.db.collection("pkw_visits").doc(id);
    try {
      const snap = await ref.get();
      if (snap.exists) {
        const d = snap.data() || {};
        await ref.set({ lastSeenAt: now, visits: Number(d.visits || 0) + 1, uid: uid || d.uid || null }, { merge: true });
      } else {
        await ref.set({ deviceId: id, uid: uid, firstSeenAt: now, lastSeenAt: now, visits: 1, ua: (navigator.userAgent || "").slice(0, 300) });
      }
      try { sessionStorage.setItem(SESSION, "1"); } catch (e) {}
    } catch (e) {
      try { console.warn("[panda-visits]", e && (e.code || e.name)); } catch (x) {}
    }
  }

  function start() { setTimeout(beat, 2500); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
