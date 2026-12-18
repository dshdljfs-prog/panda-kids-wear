/* شات باندا كيدز وير — الواجهة فقط. مش بيتفعّل غير لما يكون فيه Worker شغال مربوط بالذكاء الاصطناعي.
   لو WORKER_URL فاضي، الموديول مبيعملش أي حاجة (مفيش زرار ولا واجهة)، عشان مفيش زرار بيكدب. */
(function () {
  const WORKER_URL = "https://panda-assistant.bod01276461885.workers.dev"; // مثال: https://panda-assistant.<account>.workers.dev
  if (!WORKER_URL) return;

  const AR = () => (PKW.S.lang || "ar") === "ar";
  const T = {
    open: () => (AR() ? "كلّم الباندا" : "Chat with Panda"),
    title: () => (AR() ? "باندا كيدز وير" : "Panda Kids Wear"),
    ph: () => (AR() ? "اسأل عن مقاس أو سعر…" : "Ask about a size or price…"),
    send: () => (AR() ? "إرسال" : "Send"),
    wa: () => (AR() ? "كلّمنا على واتساب" : "Message us on WhatsApp"),
    fail: () => (AR() ? "مش قادر أرد دلوقتي — كلّمنا على واتساب وهنساعدك." : "I can't answer right now — message us on WhatsApp."),
  };

  const history = [];
  let typing = false;

  function catalogSnapshot() {
    return (PKW.S.products || []).slice(0, 60).map((p) => ({
      n: PKW.nm(p, "name"), c: PKW.catName(p.cat), p: Number(p.price), s: Number(p.stock || 0),
      z: p.sizes || [], col: (p.colors || []).map((c) => c.name_ar), u: PKW.productUrl(p),
    }));
  }

  function clean(t) {
    return String(t || "")
      .replace(/<[^>]*>/g, " ")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/[*_`#]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }
  function el(tag, cls, html) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }

  function mount() {
    const btn = el("button", "panda-chat-btn", '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 12a8 8 0 0 1-8 8H7l-4 3V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z"/></svg>');
    btn.setAttribute("aria-label", T.open());
    const panel = el("section", "panda-chat hide");
    panel.innerHTML = `
      <header><div class="pc-panda" id="pcPanda" aria-hidden="true"></div><b>${T.title()}</b><button class="pc-x" aria-label="close">×</button></header>
      <div class="pc-body" id="pcBody"></div>
      <form class="pc-form"><input id="pcInput" placeholder="${T.ph()}" autocomplete="off"><button type="submit">${T.send()}</button></form>`;
    document.body.appendChild(btn);
    document.body.appendChild(panel);

    const body = panel.querySelector("#pcBody");
    const input = panel.querySelector("#pcInput");

    const bubble = (who, text) => {
      const b = el("div", "pc-msg " + who);
      b.textContent = text;
      body.appendChild(b);
      body.scrollTop = body.scrollHeight;
      return b;
    };

    // كتابة تدريجية + إشارة لتحريك الفم من النص (الماسكوت بيسمع الحدث ده)
    async function typeOut(node, text) {
      typing = true;
      node.textContent = "";
      for (let i = 0; i < text.length; i++) {
        node.textContent += text[i];
        if (i % 2 === 0) { window.dispatchEvent(new CustomEvent("panda-speak", { detail: { char: text[i] } })); say("speak"); }
        body.scrollTop = body.scrollHeight;
        await new Promise((r) => setTimeout(r, 18));
      }
      typing = false;
      window.dispatchEvent(new CustomEvent("panda-speak-end"));
    }

    async function ask(text) {
      bubble("me", text);
      history.push({ role: "user", text });
      const think = bubble("bot", "…");
      say("think");
      try {
        const res = await fetch(WORKER_URL, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ message: text, history: history.slice(-6), catalog: catalogSnapshot(), whatsapp: PKW.waNum() }),
        });
        const data = await res.json();
        think.remove();
        if (data && data.reply) {
          const n = bubble("bot", "");
          await typeOut(n, clean(data.reply));
          say("done");
          history.push({ role: "assistant", text: data.reply });
        } else {
          const n = bubble("bot", "");
          await typeOut(n, T.fail());
          const a = el("a", "pc-wa", T.wa());
          a.href = PKW.waGeneral(); a.target = "_blank"; a.rel = "noopener";
          body.appendChild(a);
        }
      } catch (e) {
        think.remove();
        const n = bubble("bot", "");
        await typeOut(n, T.fail());
        const a = el("a", "pc-wa", T.wa());
        a.href = PKW.waGeneral(); a.target = "_blank"; a.rel = "noopener";
        body.appendChild(a);
      }
    }

    let mascot = null, mascotTried = false;
    const loadMascot = () => {
      if (mascotTried) return;
      mascotTried = true;
      const slot = document.getElementById("pcPanda");
      if (!slot) return;
      import("./panda-3d.js").then((m) => { m.mount(slot); mascot = m; }).catch(() => {});
    };
    const say = (name) => { if (mascot) mascot.react(name); };

    btn.onclick = () => {
      panel.classList.toggle("hide");
      if (!panel.classList.contains("hide")) { loadMascot(); input.focus(); }
    };
    panel.querySelector(".pc-x").onclick = () => panel.classList.add("hide");
    panel.querySelector(".pc-form").onsubmit = (e) => {
      e.preventDefault();
      const v = input.value.trim();
      if (!v || typing) return;
      input.value = "";
      ask(v);
    };
    if (!body.children.length) bubble("bot", AR() ? "أهلاً! اسألني عن مقاس أو سعر أو متاح إيه." : "Hi! Ask me about a size, a price or what's in stock.");
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
})();
