
const params = new URLSearchParams(location.search);
const pageCat = document.body.dataset.cat || "";
let state = { cat: params.get("cat") || "", badge: params.get("badge") || "", q: params.get("q") || "",
  sort: params.get("sort") || "new", size: params.get("size") || "", color: params.get("color") || "", price: params.get("price") || "" };
function syncURL(push) {
  const u = new URL(location.href), q = u.searchParams;
  const put = (k, v) => { if (v) q.set(k, v); else q.delete(k); };
  ["badge", "q", "size", "color", "price"].forEach((k) => put(k, state[k]));
  if (!pageCat) put("cat", state.cat); else q.delete("cat");
  q.set("sort", state.sort);
  const next = u.pathname + "?" + q.toString();
  if (push) location.href = next; else history.replaceState({ shop: state }, "", next);
}
function fromURL() {
  const p = new URLSearchParams(location.search);
  state = { cat: p.get("cat") || pageCat, badge: p.get("badge") || "", q: p.get("q") || "",
    sort: p.get("sort") || "new", size: p.get("size") || "", color: p.get("color") || "", price: p.get("price") || "" };
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  set("q", state.q); set("sort", state.sort); set("sizeF", state.size); set("colorF", state.color); set("priceF", state.price);
}
function render() {
  const S = PKW.S;
  document.getElementById("catChips").innerHTML =
    `<button class="chip ${state.cat === "" ? "on" : ""}" data-cat="">${PKW.t("all")}</button>` +
    S.cats.map((c) => `<button class="chip ${state.cat === c.id ? "on" : ""}" data-cat="${c.id}">${PKW.esc(PKW.nm(c, "name"))}</button>`).join("");
  let list = S.products.slice();
  if (state.cat) list = list.filter((p) => p.cat === state.cat);
  if (state.badge === "new") list = list.filter((p) => p.badge === "new");
  if (state.q) { const q = state.q.toLowerCase(); list = list.filter((p) => (PKW.nm(p, "name") + " " + (p.name_ar || "") + " " + (p.name_en || "")).toLowerCase().includes(q)); }
  if (state.size) list = list.filter((p) => (p.sizes || []).includes(state.size));
  if (state.color) list = list.filter((p) => (p.colors || []).some((c) => c.name_ar === state.color || c.hex === state.color));
  if (state.price) { const [a, b] = state.price.split("-").map(Number); list = list.filter((p) => p.price >= a && p.price <= b); }
  if (state.sort === "low") list.sort((a, b) => a.price - b.price);
  else if (state.sort === "high") list.sort((a, b) => b.price - a.price);
  else if (state.sort === "rating") list.sort((a, b) => (b.rating || 0) - (a.rating || 0));
  else list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  document.getElementById("grid").innerHTML = list.map(PKW.card).join("");
  const filtered = !!(state.cat || state.badge || state.q || state.size || state.color || state.price);
  const emptyEl = document.getElementById("empty");
  emptyEl.classList.toggle("hide", list.length > 0);
  const ar = PKW.S.lang === "ar";
  emptyEl.textContent = filtered
    ? (ar ? "مفيش منتجات مطابقة للفلترة دي" : "No products match these filters")
    : (ar ? "مفيش منتجات في المتجر دلوقتي — تابعنا قريب" : "No products in the store yet");
  document.getElementById("count").textContent = list.length + (PKW.S.lang === "ar" ? " منتج" : " products");
  const ct = S.cats.find((c) => c.id === state.cat);
  document.getElementById("shopTitle").textContent = ct ? PKW.nm(ct, "name") : PKW.t("shop");
  PKW.bindCards(document);
  const onChip = document.querySelector("#catChips .chip.on");
  if (onChip) requestAnimationFrame(() => { try { onChip.scrollIntoView({ inline: "center", block: "nearest" }); } catch (e) {} });
  document.querySelectorAll("[data-cat]").forEach((b) => b.onclick = () => {
    state.cat = b.dataset.cat;
    const target = state.cat ? "cat-" + state.cat + ".html" : "shop.html";
    const q = new URLSearchParams();
    ["badge", "q", "size", "color", "price"].forEach((k) => { if (state[k]) q.set(k, state[k]); });
    if (state.sort && state.sort !== "new") q.set("sort", state.sort);
    const qs = q.toString();
    location.href = target + (qs ? "?" + qs : "");
  });
}
function fillFilters() {
  const sizes = new Set(), colors = new Map();
  PKW.S.products.forEach((p) => { (p.sizes || []).forEach((s) => sizes.add(s)); (p.colors || []).forEach((c) => colors.set(c.name_ar, c.hex)); });
  const sf = document.getElementById("sizeF");
  sf.innerHTML = `<option value="">${PKW.S.lang === "ar" ? "كل المقاسات" : "All sizes"}</option>` + [...sizes].map((s) => `<option value="${s}">${s}</option>`).join("");
  const cf = document.getElementById("colorF");
  cf.innerHTML = `<option value="">${PKW.S.lang === "ar" ? "كل الألوان" : "All colours"}</option>` + [...colors.keys()].map((k) => `<option value="${k}">${k}</option>`).join("");
}
window.pagePaint = function () { if (!PKW.S.products.length) return; fillFilters(); fromURL(); render(); restoreShopScroll(); };
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
window.addEventListener("popstate", () => { fromURL(); render(); });
document.addEventListener("click", (e) => {
  const a = e.target.closest('a[href*="product.html"]');
  if (a) sessionStorage.setItem("pkw_shop_scroll", JSON.stringify({ y: window.scrollY, url: location.search }));
});
function restoreShopScroll() {
  let st = null;
  try { st = JSON.parse(sessionStorage.getItem("pkw_shop_scroll") || "null"); } catch (e) {}
  if (!st || st.url !== location.search || !st.y) return;
  sessionStorage.removeItem("pkw_shop_scroll");
  let tries = 0;
  const tick = () => {
    window.scrollTo(0, st.y);
    tries++;
    if (Math.abs(window.scrollY - st.y) > 4 && tries < 24) setTimeout(tick, 150);
  };
  setTimeout(tick, 60);
}
window.restoreShopScroll = restoreShopScroll;
document.getElementById("q").value = state.q;
let qT; document.getElementById("q").oninput = (e) => { state.q = e.target.value; render(); clearTimeout(qT); qT = setTimeout(() => syncURL(false), 400); };
document.getElementById("sort").value = state.sort;
document.getElementById("sort").onchange = (e) => { state.sort = e.target.value; syncURL(true); render(); };
document.getElementById("sizeF").onchange = (e) => { state.size = e.target.value; syncURL(true); render(); };
document.getElementById("colorF").onchange = (e) => { state.color = e.target.value; syncURL(true); render(); };
document.getElementById("priceF").onchange = (e) => { state.price = e.target.value; syncURL(true); render(); };
PKW.boot("shop.html");
