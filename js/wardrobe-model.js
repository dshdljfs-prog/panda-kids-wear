/* Pure helpers shared with wardrobe tests. */
(function (g) {
  'use strict';
  const validId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(id);
  const priceOf = (p) => p && typeof p.price === 'number' && Number.isFinite(p.price) && p.price >= 0 && p.price <= 100000 ? p.price : null;
  const sizesOf = (p) => p && Array.isArray(p.sizes) ? [...new Set(p.sizes.map(String).filter((x) => x && x.length <= 32))] : [];
  const encodeShare = (ids) => {
    const clean = [...new Set(ids)];
    return clean.length >= 2 && clean.length <= 8 && clean.every(validId) ? '#look=' + clean.join('.') : '';
  };
  const decodeShare = (hash) => {
    if (!hash.startsWith('#look=') || hash.length > 654) return [];
    const ids = hash.slice(6).split('.');
    return encodeShare(ids) === hash ? ids : [];
  };
  const hasDrop = (save, p) => priceOf(p) !== null && typeof save.seenPrice === 'number' && priceOf(p) < save.seenPrice;
  const groups = [
    ['outer', /هودي|هودى|جاكيت|معطف|كارديجان|hoodie|jacket|coat|cardigan|sweatshirt/i],
    ['shoes', /حذاء|شوز|صندل|جزمة|كوتشي|shoe|sandal|sneaker|flats|boot/i],
    ['accessory', /إكسسوار|اكسسوار|طاقية|قبعة|جورب|شراب|مريلة|accessor|hat|sock|\bcap\b|\bbib\b/i],
    ['full', /فستان|بيجام[اة]|طقم|أوفرول|اوفرول|dress|pajama|pyjama|\bset\b|romper|onesie/i],
    ['bottom', /بنطلون|شورت|تنورة|جيب[ةه]|ليقنز|pants|jeans|skirt|shorts|jogger|leggings/i],
    ['top', /تي[ ش-]*شيرت|بلوزة|قميص|بودي|tee|shirt|blouse|\btop\b/i]
  ];
  const group = (p) => {
    const s = [p.name_ar, p.name_en, p.cat].join(' ');
    return (groups.find(([, rx]) => rx.test(s)) || ['other'])[0];
  };
  const colors = (p) => (Array.isArray(p.colors) ? p.colors : []).flatMap((c) => c && typeof c === 'object' ? [c.name_ar, c.name_en, c.name, c.hex] : [c]).filter(Boolean).map((x) => String(x).trim().toLowerCase());
  const neutral = /أسود|اسود|أبيض|ابيض|بيج|كريم|رمادي|black|white|beige|cream|gray|grey|navy/i;
  const suggestion = (active, products, excluded, limit = 4) => {
    if (!active.length) return [];
    const slots = new Set(active.map(group));
    const used = new Set([...active.map((p) => p.id), ...excluded]);
    const A = active.flatMap(colors);
    const size = active.flatMap(sizesOf);
    return products.filter((p) => !p.hidden && validId(p.id) && !used.has(p.id) && Number(p.stock) > 0)
      .map((p) => {
        const g = group(p);
        if (g === 'other' || slots.has(g) || (g === 'full' && (slots.has('top') || slots.has('bottom'))) || (slots.has('full') && (g === 'top' || g === 'bottom'))) return null;
        const C = colors(p);
        const ps = sizesOf(p);
        let score = 0;
        if ((g === 'bottom' && slots.has('top')) || (g === 'top' && slots.has('bottom'))) score += 8;
        if (C.some((c) => A.includes(c))) score += 4;
        else if (C.some((c) => neutral.test(c)) || A.some((c) => neutral.test(c))) score += 2;
        if (ps.some((s) => size.includes(s))) score += 3;
        if (active.some((q) => q.cat && q.cat === p.cat)) score += 2;
        return {p, score};
      }).filter(Boolean).sort((a, b) => b.score - a.score || a.p.id.localeCompare(b.p.id)).slice(0, limit).map((x) => x.p);
  };
  const api = {validId,priceOf,sizesOf,encodeShare,decodeShare,hasDrop,suggestion};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else g.PKWWardrobeModel = api;
})(globalThis);
