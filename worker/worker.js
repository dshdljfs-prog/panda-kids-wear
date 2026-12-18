// Panda Kids Wear — store assistant worker (Workers AI). Key stays server-side here.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
};
const MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct";
const FALLBACK = "@cf/meta/llama-3.1-8b-instruct-fast";

function json(o, status = 200) {
  return new Response(JSON.stringify(o), { status, headers: { ...CORS, "content-type": "application/json; charset=utf-8" } });
}

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    if (req.method === "GET") return json({ ok: true, service: "panda-store-assistant" });
    if (req.method !== "POST") return json({ error: "method" }, 405);

    let body = {};
    try { body = await req.json(); } catch (e) { return json({ error: "bad json" }, 400); }

    const message = String(body.message || "").trim().slice(0, 600);
    if (!message) return json({ error: "empty" }, 400);

    const catalog = Array.isArray(body.catalog) ? body.catalog.slice(0, 60) : [];
    const history = Array.isArray(body.history) ? body.history.slice(-6) : [];
    const shipping = String(body.shipping || "").slice(0, 200);
    const wa = String(body.whatsapp || "").slice(0, 20);

    const store = catalog.map((p) => ({
      name: p.n, cat: p.c, price: p.p, stock: p.s,
      sizes: Array.isArray(p.z) ? p.z.slice(0, 12) : [],
      colors: Array.isArray(p.col) ? p.col.slice(0, 8) : [],
      link: p.u,
    }));

    const system = [
      "انت مساعد متجر Panda Kids Wear (ملابس أطفال في مصر).",
      "اتكلم بالعامية المصرية، ردود قصيرة (سطرين لثلاثة)، وودود ومحترم.",
      "ممنوع تخترع أي معلومة. استخدم بس البيانات اللي تحت (المنتجات والأسعار والمخزون والمقاسات والشحن).",
      "لو السؤال عن حاجة مش موجودة في البيانات، أو عن الشحن لمحافظة معينة، أو عن الطلب/الاسترجاع، قول إنك مش متأكد وسيب العميل يكلمنا على واتساب.",
      "ممنوع تقول أسعار أو خصومات مش مكتوبة في البيانات. ممنوع تدّعي إن منتج متوفر لو المخزون صفر.",
      "متكررش نفس الكلام، ولو العميل سأل عن المقاس المناسب اسأله عن سن الطفل.",
      "اكتب كلام عادي بس: ممنوع لينكات، ممنوع HTML، ممنوع ماركداون أو نجوم. لو حبيت تذكر منتج قول اسمه وسعره بالكلام.",
      `بيانات المنتجات: ${JSON.stringify(store)}`,
      `الشحن: ${shipping || "بيتحدد حسب المحافظة وبيتأكد مع العميل قبل التسليم"}`,
      wa ? `واتساب المتجر: ${wa}` : "",
    ].filter(Boolean).join("\n");

    const messages = [{ role: "system", content: system }];
    for (const h of history) {
      const t = String(h.text || "").slice(0, 400);
      if (!t) continue;
      messages.push({ role: h.role === "user" ? "user" : "assistant", content: t });
    }
    messages.push({ role: "user", content: message });

    const ask = async (model) => {
      const out = await env.AI.run(model, { messages, max_tokens: 300, temperature: 0.4 });
      return String((out && out.response) || "").trim();
    };
    try {
      let reply = "";
      try { reply = await ask(MODEL); }
      catch (e1) {
        console.error("primary model failed", String((e1 && e1.message) || e1));
        reply = await ask(FALLBACK);
      }
      if (!reply) return json({ reply: null, handover: true, reason: "empty" });
      return json({ reply });
    } catch (e) {
      const msg = String((e && e.message) || e);
      console.error("ai failed", msg);
      const quota = /429|quota|neuron|limit|capacity|exceed|daily/i.test(msg);
      return json({ reply: null, handover: true, reason: quota ? "quota" : "error" }, 200);
    }
  },
};
