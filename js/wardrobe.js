/* Panda Smart Wardrobe: private Firestore state, transient outfit draft, public share links. */
(function () {
  'use strict';
  const P = window.PKW, M = window.PKWWardrobeModel;
  const shell = document.getElementById('wd-content'), feedback = document.getElementById('wd-status');
  const ar = document.documentElement.lang === 'ar', L = (a, b) => ar ? a : b;
  const esc = (x) => P.esc(x);
  const F = firebase.firestore.FieldValue;
  const unavailable = L('الدولاب مش متفعّل على السيرفر لسه', 'Wardrobe is not enabled on the server yet');
  const loading = L('جاري التحميل…', 'Loading…');
  const serverError = L('مقدرناش نحمّل البيانات من السيرفر. جرّب تاني.', 'We could not load from the server. Try again.');
  const asset = (s) => (ar ? '' : '../') + 'assets/' + s;
  const publicCol = () => P.db.collection('pkw_products');
  const saveCol = () => P.db.collection('pkw_wardrobe_saves');
  const outfitCol = (u) => P.db.collection('pkw_wardrobes').doc(u).collection('outfits');
  const saveId = (u, id) => u + '~' + id;
  const mk = (act, label, id = '', cls = 'btn-line', disabled = false) => `<button type="button" class="btn ${cls}" data-wd-act="${act}"${id ? ` data-id="${esc(id)}"` : ''}${disabled ? ' disabled' : ''}>${label}</button>`;
  const link = (href, label, cls = 'btn-line') => `<a class="btn ${cls}" href="${esc(href)}">${label}</a>`;
  const name = (p) => p ? P.nm(p, 'name') || p.id : L('قطعة مش متاحة دلوقتي', 'Piece currently unavailable');
  const msg = (s = '') => { feedback.textContent = s; };
  const s = { user: undefined, saves: null, outfits: null, catalog: null, catalogError: false, catalogOnline: false, privateError: '', draft: [], edit: null, title: '', filter: '', show: 12, share: '', busy: false, session: 0 };
  let stopSaves, stopOutfits, stopCatalog;
  const catalogItems = () => [...(s.catalog || new Map()).values()];
  const canWrite = () => s.user && s.saves && s.outfits && !s.privateError && !s.busy;
  const outfitPieces = () => s.draft.flatMap((x) => { const p = s.catalog?.get(x.productId); return p ? [x.size ? {...p, sizes:[x.size]} : p] : []; });
  const notices = () => s.catalogOnline ? [...(s.saves || new Map())].filter(([id, d]) => M.hasDrop(d, s.catalog?.get(id))) : [];
  const idUrl = (id) => 'product.html?id=' + encodeURIComponent(id);
  function switchLink() {
    const b = document.getElementById('langBtn');
    if (b) b.onclick = () => { location.href = (ar ? 'en/' : '../') + 'wardrobe.html' + location.hash; };
  }
  function image(p) {
    const raw = Array.isArray(p?.images) ? p.images[0] : '';
    const fallback = asset('hero-panda.svg');
    if (typeof raw !== 'string' || !raw) return fallback;
    if (/^data:image\/(?:png|jpe?g|webp|gif|avif);base64,[A-Za-z0-9+/=]+$/i.test(raw)) return raw;
    try {
      const siteRoot = new URL(ar ? './' : '../', location.href);
      const url = new URL(raw.replace(/^\.\.\//, ''), siteRoot);
      return url.origin === siteRoot.origin && url.pathname.startsWith(siteRoot.pathname) ? url.href : fallback;
    } catch (_) { return fallback; }
  }
  function card(id, where, oldPrice) {
    const p = s.catalog?.get(id), sizes = M.sizesOf(p), price = M.priceOf(p);
    const isSaved = s.saves?.has(id), inDraft = s.draft.some((x) => x.productId === id), disabled = !canWrite() || !s.catalogOnline;
    let buttons = '', details = '';
    if (where === 'saved') {
      buttons += mk('draft', inDraft ? L('ضمن الطقم', 'In outfit') : L('ضيف للطقم', 'Add to outfit'), id, 'btn-gold', inDraft || !p || !canWrite() || s.draft.length >= 8);
      buttons += mk('unsave', L('إزالة', 'Remove'), id, 'btn-line', !canWrite());
    }
    if ((where === 'catalog' || where === 'suggestion') && p) {
      buttons += mk('save', isSaved ? L('✓ محفوظة', '✓ Saved') : L('احفظ في الدولاب', 'Save to wardrobe'), id, 'btn-line', disabled || isSaved || price === null);
      if (where === 'suggestion') buttons += mk('draft', L('ضيف للطقم', 'Add to outfit'), id, 'btn-gold', !canWrite() || inDraft || s.draft.length >= 8);
    }
    if (where === 'draft') {
      const choice = s.draft.find((x) => x.productId === id)?.size || '';
      const options = [...new Set((choice ? [choice] : []).concat(sizes))];
      details = `<select data-size-for="${esc(id)}" aria-label="${esc(L('المقاس: ', 'Size: ') + name(p))}"><option value="">${L('بدون اختيار مقاس', 'No size selected')}</option>${options.map((size) => `<option value="${esc(size)}"${choice === size ? ' selected' : ''}>${esc(size)}</option>`).join('')}</select>`;
      buttons += mk('undraft', L('شيل من الطقم', 'Remove from outfit'), id);
    }
    if (where === 'drop') buttons += mk('ack', L('شفت التخفيض', 'Mark as seen'), id, 'btn-line', disabled);
    const href = where === 'shared' || p ? idUrl(id) : '';
    const body = `<img src="${esc(image(p))}" alt="" width="180" height="135" loading="lazy" data-wd-img>`;
    return `<article class="wd-card"><${href && p ? 'a href="' + esc(href) + '"' : 'div'} class="wd-card-media"${href && p ? ' aria-label="' + esc(name(p)) + '"' : ''}>${body}</${href && p ? 'a' : 'div'}>
      <div class="wd-card-body"><h3>${p ? `<a href="${esc(idUrl(id))}">${esc(name(p))}</a>` : esc(name(p))}</h3>
      ${price !== null ? `<b>${oldPrice != null ? `<s>${esc(P.money(oldPrice))}</s>` : ''}${esc(P.money(price))}</b>` : ''}
      ${sizes.length ? `<span class="wd-meta">${L('المقاسات:', 'Sizes:')} <span class="wd-sizing">${sizes.map((sz) => `<bdi dir="auto">${esc(sz)}</bdi>`).join('')}</span></span>` : ''}
      ${details}${buttons ? `<div class="wd-actions">${buttons}</div>` : ''}</div></article>`;
  }
  const grid = (html) => `<div class="wd-grid">${html.join('')}</div>`;
  const retry = () => mk('retry', L('جرّب تاني', 'Try again'));
  const noticeCopy = L('التنبيه بيظهر هنا لما تفتح الدولاب أو والسعر بيتحدّث وهو مفتوح. بنقارن بسعر الحفظ أو آخر تخفيض شفته. مفيش إشعار لما الصفحة تكون مقفولة.', 'We show alerts here when you open the wardrobe or a price changes while it is open. We compare against the saved price or the last drop you marked as seen. No notifications are sent when the page is closed.');
  function shared(ids) {
    if (!location.hash.startsWith('#look=')) return '';
    return `<section class="wd-panel"><h2>${L('طقم اتشارك معاك', 'An outfit shared with you')}</h2><p class="wd-muted">${L('تقدر تشوف القطع وأسعارها الحالية من غير تسجيل دخول.', 'See the pieces and their current prices without signing in.')}</p>
      ${!ids.length ? `<p>${L('لينك الطقم مش صالح.', 'This outfit link is not valid.')}</p>` : s.catalogError ? `<p>${serverError}</p>${retry()}` : !s.catalog ? `<p>${loading}</p>` : grid(ids.map((id) => card(id, 'shared')))}
      </section>`;
  }
  function render() {
    const old = document.activeElement;
    const key = old && shell.contains(old) ? {id: old.id, act: old.dataset.wdAct, item: old.dataset.id, size: old.dataset.sizeFor, caret: old.type === 'search' || old.name === 'outfit-title' ? [old.selectionStart,old.selectionEnd] : null} : null;
    let view = shared(M.decodeShare(location.hash));
    if (s.user === undefined) view += `<section class="wd-panel">${loading}</section>`;
    else if (!s.user) view += `<section class="wd-panel wd-account"><h2>${L('دولابك يبدأ من هنا', 'Your wardrobe starts here')}</h2><p>${L('سجّل دخولك بحساب المتجر عشان تحفظ القطع والأطقم وترجعلها من أي جهاز.', 'Sign in to save pieces and outfits and find them on any device.')}</p><div class="wd-actions">${link('account.html', L('سجّل الدخول', 'Sign in'), 'btn-gold')}${link('shop.html', L('تصفّح المتجر', 'Browse the store'))}</div></section>`;
    else if (s.privateError) view += `<section class="wd-panel wd-alert" role="alert"><h2>${s.privateError === 'rules' ? unavailable : serverError}</h2><p>${L('مفيش حاجة اتحفظت على المتصفح بدل السيرفر.', 'Nothing was saved to this browser in place of the server.')}</p>${retry()}</section>`;
    else if (!s.saves || !s.outfits) view += `<section class="wd-panel"><p>${loading}</p>${!navigator.onLine ? `<p>${L('اتصل بالإنترنت عشان تفتح دولاب حسابك.', 'Connect to the internet to open your account wardrobe.')}</p>${retry()}` : ''}</section>`;
    else {
      const n = notices();
      const ss = [...s.saves.keys()];
      const suggestions = M.suggestion(outfitPieces().length ? outfitPieces() : ss.slice(0, 1).map((id) => s.catalog?.get(id)).filter(Boolean), catalogItems(), s.draft.map((x) => x.productId));
      const term = s.filter.trim().toLowerCase();
      const results = catalogItems().filter((p) => !term || [p.name_ar, p.name_en, P.catName(p.cat)].some((v) => String(v || '').toLowerCase().includes(term)));
      view += `<section class="wd-panel${n.length ? ' wd-alert' : ''}" aria-labelledby="wd-drop"><div class="wd-header-row"><h2 id="wd-drop">${L('تنبيهات تخفيض السعر', 'Price-drop alerts')}</h2>${n.length ? `<span class="wd-qty">${n.length}</span>` : ''}</div><p class="wd-hint">${noticeCopy}</p>
        ${n.length ? grid(n.map(([id, d]) => card(id, 'drop', d.seenPrice))) : `<p class="wd-empty">${s.catalogOnline ? L('مفيش تخفيضات جديدة على القطع المحفوظة.', 'No new drops on saved pieces.') : L('التنبيهات محتاجة سعر مؤكد من المتجر.', 'Alerts need a confirmed live price.')}</p>`}</section>`;
      view += `<section class="wd-panel" aria-labelledby="wd-saves"><div class="wd-header-row"><h2 id="wd-saves">${L('القطع المحفوظة', 'Saved pieces')}</h2><span class="wd-qty">${ss.length}</span></div>
        ${ss.length && s.catalog ? grid(ss.map((id) => card(id, 'saved'))) : `<p class="wd-empty">${ss.length ? loading : L('لسه مفيش قطع. اختار أي قطعة من الكتالوج اللي تحت واحفظها هنا.', 'No pieces yet. Pick any item from the catalogue below and save it here.')}</p>`}</section>`;
      view += `<section class="wd-panel wd-draft" aria-labelledby="wd-draft"><div class="wd-header-row"><h2 id="wd-draft">${s.edit !== null ? L('عدّل الطقم', 'Edit outfit') : L('نسّق طقم', 'Build an outfit')}</h2><span class="wd-qty">${s.draft.length}/8</span></div><p class="wd-muted">${L('اختار قطعتين على الأقل، والمقاس اختياري لكل قطعة.', 'Choose at least two pieces. A size is optional for each.')}</p>
        ${s.draft.length ? grid(s.draft.map((x) => card(x.productId, 'draft'))) : ''}
        <form class="wd-actions" data-wd-form="outfit"><input id="wd-title" name="outfit-title" maxlength="60" value="${esc(s.title)}" placeholder="${L('اسم الطقم', 'Outfit name')}" aria-label="${L('اسم الطقم', 'Outfit name')}" required><button class="btn btn-gold" type="submit"${s.draft.length < 2 || !canWrite() ? ' disabled' : ''}>${L('احفظ الطقم', 'Save outfit')}</button><span>${s.edit !== null || s.draft.length ? mk('clear', L('ابدأ من جديد', 'Start over')) : ''}</span></form>
        </section>`;
      view += `<section class="wd-panel"><h2>${L('اقتراحات تكمّل الطقم', 'Suggestions to finish the outfit')}</h2><p class="wd-muted">${L('بنقترح قطع متاحة حسب نوع اللبس واللون والمقاس.', 'We suggest in-stock pieces based on garment type, colour and size.')}</p>${suggestions.length ? grid(suggestions.map((p) => card(p.id, 'suggestion'))) : `<p class="wd-empty">${outfitPieces().length || ss.length ? L('مفيش قطع مناسبة متاحة في الكتالوج دلوقتي.', 'No matching pieces are currently available.') : L('ضيف قطعة عشان تظهر الاقتراحات.', 'Add a piece to see suggestions.')}</p>`}</section>`;
      view += `<section class="wd-panel"><h2>${L('أطقمي', 'My outfits')}</h2><p class="wd-hint">${L('لينك المشاركة فيه القطع بس، من غير بيانات حسابك أو اسم الطقم أو المقاسات اللي اخترتها. أي حد معاه اللينك يقدر يفتحه.', 'Share links include pieces only, with no account details, outfit name or chosen sizes. Anyone with the link can open it.')}</p>
        ${s.outfits.size ? `<ul class="wd-list">${[...s.outfits].map(([id, o]) => `<li><h3>${esc(o.title)}</h3><p class="wd-meta">${o.items.map((it) => esc(name(s.catalog?.get(it.productId))) + (it.size ? ' (' + esc(it.size) + ')' : '')).join(' · ')}</p><div class="wd-actions">${mk('edit', L('تعديل', 'Edit'), id)}${mk('share', L('شارك الطقم', 'Share outfit'), id, 'btn-gold')}${mk('delete', L('حذف الطقم', 'Delete outfit'), id, 'btn-line', !canWrite())}</div></li>`).join('')}</ul>` : `<p class="wd-empty">${L('لسه مفيش أطقم محفوظة.', 'No saved outfits yet.')}</p>`}
        ${s.share ? `<label class="wd-actions">${L('انسخ اللينك وابعته لصاحبك:', 'Copy this link and send it to a friend:')}<input id="wd-share" class="wd-share-field" value="${esc(s.share)}" readonly></label>` : ''}</section>`;
      view += `<section class="wd-panel"><h2>${L('ضيف قطع من المتجر', 'Add pieces from the store')}</h2><input id="wd-search" type="search" maxlength="120" value="${esc(s.filter)}" placeholder="${L('دور على قطعة', 'Find a piece')}" aria-label="${L('دور على قطعة', 'Find a piece')}">
        ${s.catalogError ? `<p>${serverError}</p>${retry()}` : !s.catalog ? `<p>${loading}</p>` : results.length ? grid(results.slice(0, s.show).map((p) => card(p.id, 'catalog'))) + (results.length > s.show ? `<p>${mk('more', L('عرض قطع أكتر', 'Show more'))}</p>` : '') : `<p class="wd-empty">${catalogItems().length ? L('مفيش قطع مطابقة للبحث.', 'No matches for that search.') : L('مفيش منتجات في المتجر دلوقتي.', 'There are no products in the store right now.')}</p>`}</section>`;
    }
    shell.innerHTML = view;
    shell.querySelectorAll('img[data-wd-img]').forEach((img) => img.addEventListener('error', () => { if (img.getAttribute('src') !== asset('hero-panda.svg')) img.src = asset('hero-panda.svg'); }, {once:true}));
    if (key) {
      const node = key.id ? document.getElementById(key.id) : [...shell.querySelectorAll('[data-wd-act],[data-size-for]')].find((el) => key.size ? el.dataset.sizeFor === key.size : el.dataset.wdAct === key.act && el.dataset.id === key.item);
      if (node && !node.disabled) { node.focus({preventScroll:true}); if (key.caret?.[0] != null) node.setSelectionRange(...key.caret); }
    }
  }
  const denied = (e) => typeof e?.code === 'string' && e.code.endsWith('permission-denied');
  const unauth = (e) => typeof e?.code === 'string' && e.code.endsWith('unauthenticated');
  const failPrivate = (error, token) => {
    if (s.session !== token) return;
    s.saves = s.outfits = null;
    if (unauth(error)) {
      ++s.session;
      stopSaves?.(); stopOutfits?.(); stopSaves = stopOutfits = undefined;
      s.user = null; P.S.user = null; s.privateError = '';
      resetDraft(); s.share = ''; s.busy = false; s.filter = ''; s.show = 12; msg();
      if (!location.hash.startsWith('#look=')) {
        stopCatalog?.(); stopCatalog = undefined;
        s.catalog = null; s.catalogOnline = false; s.catalogError = false;
      }
      render(); return;
    }
    s.privateError = denied(error) ? 'rules' : 'other';
    render();
  };
  function listenPrivate() {
    stopSaves?.(); stopOutfits?.();
    const token = ++s.session, user = s.user;
    s.saves = s.outfits = null; s.privateError = '';
    if (!user) return render();
    const consume = (key, parse) => (snapshot) => {
      if (s.session !== token || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites || s.privateError) return;
      s[key] = new Map(snapshot.docs.map(parse).filter(Boolean));
      render();
    };
    const err = (e) => failPrivate(e, token);
    stopSaves = saveCol().where('uid', '==', user.uid).onSnapshot({includeMetadataChanges:true}, consume('saves', (d) => {
      const x = d.data(); return M.validId(x.productId) ? [x.productId, x] : null;
    }), err);
    stopOutfits = outfitCol(user.uid).onSnapshot({includeMetadataChanges:true}, consume('outfits', (d) => {
      const x = d.data(); return Array.isArray(x.items) && typeof x.title === 'string' ? [d.id, x] : null;
    }), err);
    render();
  }
  function listenCatalog() {
    stopCatalog?.(); s.catalogError = false; s.catalogOnline = false;
    stopCatalog = publicCol().onSnapshot({includeMetadataChanges:true}, (q) => {
      if (q.metadata.fromCache) { s.catalogOnline = false; render(); return; }
      s.catalogOnline = true; s.catalogError = false;
      s.catalog = new Map(q.docs.map((d) => ({...d.data(), id:d.id})).filter((p) => !p.hidden && M.validId(p.id)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).map((p) => [p.id, p]));
      render();
    }, () => { s.catalogError = true; s.catalogOnline = false; render(); });
  }
  async function write(work, ok) {
    if (!canWrite()) return;
    if (!navigator.onLine) return msg(L('الاتصال مقطوع. وصل الإنترنت وحاول تاني.', 'You are offline. Reconnect and try again.'));
    const token = s.session, uid = s.user.uid;
    s.busy = true; msg(L('جاري الحفظ على السيرفر…', 'Saving on the server…')); render();
    try {
      await P.db.runTransaction(async (tx) => {
        if (s.user?.uid !== uid || s.session !== token) throw Error('session-changed');
        await work(tx, uid);
        if (s.user?.uid !== uid || s.session !== token) throw Error('session-changed');
      });
      if (token === s.session) { ok?.(); msg(L('تم على السيرفر ✓', 'Saved on the server ✓')); }
    } catch (e) {
      if (token === s.session) {
        if (e?.message === 'outfits-full') msg(L('وصلت للحد: ٢٠ طقم. احذف طقم قبل ما تحفظ طقم جديد.', 'You have 20 outfits. Delete one before saving a new one.'));
        else if (e?.message === 'unavailable-piece') msg(L('القطعة أو السعر اتغيّر. حدّث الصفحة وجرّب تاني.', 'The piece or price changed. Refresh and try again.'));
        else if (e?.message === 'missing-outfit') msg(L('الطقم اتمسح من جهاز تاني. ابدأ طقم جديد.', 'This outfit was deleted on another device. Start a new outfit.'));
        else msg(denied(e) ? unavailable : L('التغيير متحفظش على السيرفر. جرّب تاني.', 'This change was not saved to the server. Try again.'));
      }
    } finally { if (token === s.session) { s.busy = false; render(); } }
  }
  async function savePiece(id, ack) {
    if (!s.catalogOnline || !M.validId(id)) return;
    await write(async (tx, uid) => {
      const ref = saveCol().doc(saveId(uid, id));
      const [doc, live] = await Promise.all([tx.get(ref), tx.get(publicCol().doc(id))]);
      const p = live.exists ? live.data() : null, price = M.priceOf(p);
      if (!p || p.hidden || price === null) throw Error('unavailable-piece');
      if (!doc.exists && !ack) tx.set(ref, {uid, productId:id, seenPrice:price, savedAt:F.serverTimestamp()});
      if (doc.exists && ack && M.hasDrop(doc.data(), p)) tx.update(ref, {seenPrice:price});
    });
  }
  const resetDraft = () => { s.draft = []; s.edit = null; s.title = ''; };
  async function saveOutfit() {
    if (!canWrite() || s.draft.length < 2) return;
    const title = s.title.trim(), items = s.draft.map((x) => ({...x})), edit = s.edit;
    if (!title) return msg(L('اكتب اسم للطقم الأول.', 'Give your outfit a name first.'));
    const candidates = [...Array(20)].map((_, i) => String(i)).filter((id) => !s.outfits.has(id));
    await write(async (tx, uid) => {
      const col = outfitCol(uid);
      if (edit !== null) {
        const ref = col.doc(edit), doc = await tx.get(ref);
        if (!doc.exists) throw Error('missing-outfit');
        tx.update(ref, {title, items, updatedAt:F.serverTimestamp()});
      } else {
        for (const id of candidates) {
          const ref = col.doc(id), doc = await tx.get(ref);
          if (!doc.exists) { tx.set(ref, {title, items, updatedAt:F.serverTimestamp()}); return; }
        }
        throw Error('outfits-full');
      }
    }, resetDraft);
  }
  async function shareOutfit(id) {
    const hash = M.encodeShare((s.outfits?.get(id)?.items || []).map((x) => x.productId));
    if (!hash) return msg(L('الطقم لازم يكون فيه قطعتين مختلفتين عشان تشاركه.', 'Add two different pieces before sharing this outfit.'));
    const url = new URL(location.pathname + hash, location.origin).href;
    s.share = url; render();
    try {
      if (navigator.share) { await navigator.share({title:L('طقم من باندا', 'A Panda outfit'), url}); return; }
      if (navigator.clipboard) { await navigator.clipboard.writeText(url); msg(L('لينك الطقم اتنسخ.', 'Outfit link copied.')); return; }
    } catch (_) {}
    const field = document.getElementById('wd-share'); field?.focus(); field?.select();
  }
  shell.addEventListener('click', (event) => {
    const b = event.target.closest('[data-wd-act]'); if (!b || b.disabled) return;
    const {wdAct:act, id} = b.dataset;
    msg();
    if (act === 'retry') { s.busy = false; listenPrivate(); listenCatalog(); }
    if (act === 'more') { s.show += 12; render(); }
    if (act === 'clear') { resetDraft(); render(); }
    if (act === 'save') savePiece(id, false);
    if (act === 'ack') savePiece(id, true);
    if (act === 'unsave') write(async (tx, uid) => { tx.delete(saveCol().doc(saveId(uid, id))); });
    if (act === 'draft' && canWrite() && s.catalog?.has(id) && !s.draft.some((x) => x.productId === id) && s.draft.length < 8) { s.draft.push({productId:id,size:''}); render(); }
    if (act === 'undraft') { s.draft = s.draft.filter((x) => x.productId !== id); render(); }
    if (act === 'edit' && s.outfits?.has(id)) {
      const o = s.outfits.get(id); s.edit = id; s.draft = o.items.map((it) => ({...it})); s.title = o.title; render(); document.getElementById('wd-title')?.focus();
    }
    if (act === 'delete' && s.outfits?.has(id) && confirm(L('تحذف الطقم من دولابك؟ اللينكات اللي شاركتها قبل كده ممكن تفضل تفتح.', 'Remove this outfit? Links you already shared may still open.'))) {
      write(async (tx, uid) => { tx.delete(outfitCol(uid).doc(id)); }, () => { if (s.edit === id) resetDraft(); });
    }
    if (act === 'share') shareOutfit(id);
  });
  shell.addEventListener('submit', (event) => { if (event.target.dataset.wdForm === 'outfit') { event.preventDefault(); saveOutfit(); } });
  shell.addEventListener('input', (event) => {
    const el = event.target;
    if (el.id === 'wd-search') { s.filter = el.value; s.show = 12; render(); }
    if (el.name === 'outfit-title') s.title = el.value;
    if (el.dataset.sizeFor) { const x = s.draft.find((p) => p.productId === el.dataset.sizeFor); if (x) x.size = el.value; }
  });
  window.addEventListener('hashchange', render);
  window.addEventListener('offline', () => { s.catalogOnline = false; render(); });
  window.addEventListener('online', () => { if (s.catalogError) listenCatalog(); render(); });
  P.S.lang = ar ? 'ar' : 'en';
  P.bootShell('wardrobe'); switchLink();
  P.auth.onAuthStateChanged(async (u) => {
    if (s.user !== undefined && s.user?.uid === u?.uid) return;
    s.user = u || null; P.S.user = s.user; resetDraft(); s.share = ''; s.busy = false; msg();
    stopSaves?.(); stopOutfits?.(); stopCatalog?.(); s.saves = s.outfits = null; s.catalog = null; s.catalogError = false; s.catalogOnline = false; s.privateError = '';
    const token = ++s.session;
    render();
    try {
      const config = await P.db.collection('pkw_public').doc('config').get();
      if (token !== s.session) return;
      if (config.exists) P.S.settings = config.data();
      if (P.S.settings?.maintenance === true && !(await P.isStaff())) { if (token === s.session) location.replace('maintenance.html'); return; }
      if (token !== s.session) return;
      P.header('wardrobe.html'); switchLink(); P.footer(); P.paint();
    } catch (_) { /* Permissions for private data are checked separately. */ }
    if (token === s.session) { listenPrivate(); if (u || location.hash.startsWith('#look=')) listenCatalog(); }
  });
  window.addEventListener('hashchange', () => { if (!s.user && !s.catalog && location.hash.startsWith('#look=')) listenCatalog(); });
})();
