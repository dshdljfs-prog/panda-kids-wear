/* PANDA admin: owner-only report of active wardrobe saves, no customer details displayed. */
(function () {
  'use strict';
  const P = window.PKW;
  const safely = (x) => P.esc(x);
  window.PKWWardrobeAdmin = {render};
  function render(pane) {
    pane.innerHTML = `<section class="panel"><h2 class="ph">دولاب باندا الذكي</h2><p class="muted">المنتجات الأكثر حفظًا دلوقتي. كل حساب بيتحسب مرة واحدة لكل منتج، والحذف من الدولاب بيشيل الإضافة من العدد.</p><button type="button" data-wd-refresh class="btn btn-line btn-sm">حدّث التقرير</button><div data-wd-results role="status" aria-live="polite"></div></section>`;
    const reload = pane.querySelector('[data-wd-refresh]'), result = pane.querySelector('[data-wd-results]');
    reload.onclick = load; load();
    async function load() {
      if (!P.isAdmin()) { result.textContent = 'التقرير ده متاح لمالك المتجر بس.'; return; }
      reload.disabled = true; result.textContent = 'جاري قراءة الإضافات من السيرفر…';
      try {
        const counts = new Map(), pageSize = 250, maxSaves = 5000;
        const q = P.db.collection('pkw_wardrobe_saves').orderBy(firebase.firestore.FieldPath.documentId());
        let seen = 0, cursor = null;
        while (result.isConnected && P.isAdmin()) {
          const query = (cursor ? q.startAfter(cursor) : q).limit(pageSize);
          const page = await query.get({source:'server'});
          if (!result.isConnected || !P.isAdmin()) return;
          if (seen + page.size > maxSaves) { result.textContent = 'فيه أكتر من ٥٠٠٠ إضافة. التقرير وقف عشان مايعرضش ترتيب ناقص أو يستهلك حصة المتجر المجانية.'; return; }
          for (const d of page.docs) {
            const id = d.data().productId;
            if (typeof id === 'string' && id) counts.set(id, (counts.get(id) || 0) + 1);
          }
          seen += page.size;
          if (page.size < pageSize) break;
          cursor = page.docs.at(-1);
        }
        const products = new Map((P.S.allProducts || P.S.products || []).map((p) => [p.id,p]));
        const rows = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 50);
        result.innerHTML = rows.length ? `<p>عدد الإضافات الحالية: <strong>${seen.toLocaleString('ar-EG')}</strong>${counts.size > 50 ? ' · أعلى ٥٠ منتج' : ''}</p><div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse"><thead><tr><th scope="col" style="text-align:start;padding:8px;background:#f7f0e2">المنتج</th><th scope="col" style="text-align:end;width:30%;padding:8px;background:#f7f0e2">عدد الدولايب</th></tr></thead><tbody>${rows.map(([id, n]) => {
          const p = products.get(id);
          return `<tr><td style="padding:8px;border-bottom:1px solid #eee3cd">${safely(p ? p.name_ar || p.name_en || id : id)}${!p || p.hidden ? ' <small class="muted">(مش متاح حاليًا)</small>' : ''}</td><td style="padding:8px;text-align:end;border-bottom:1px solid #eee3cd;font-weight:800">${n.toLocaleString('ar-EG')}</td></tr>`;
        }).join('')}</tbody></table></div>` : '<p class="muted">لسه مفيش منتجات محفوظة في دولاب أي عميل.</p>';
      } catch (e) {
        if (result.isConnected) result.textContent = String(e?.code || '').endsWith('permission-denied') ? 'الدولاب مش متفعّل على السيرفر لسه. مفيش أرقام نقدر نأكدها.' : 'مقدرناش نحمّل التقرير من السيرفر. جرّب تاني.';
      } finally { reload.disabled = false; }
    }
  }
})();
