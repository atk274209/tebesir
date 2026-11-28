/* Tebeşir — belge modeli, sayfa düzeni ve geri al / yinele */
(function (TB) {
  'use strict';
  const U = TB.U;
  const M = (TB.M = {});

  M.FRAME = { w: 1920, h: 1080 };

  // Hazır sayfa boyutları (dünya birimi; 1 cm = 40 birim)
  M.PAGE_SIZES = [
    { id: 'board', name: 'Tahta (16:9)', w: 1920, h: 1080 },
    { id: 'a4p', name: 'A4 dikey', w: 1240, h: 1754 },
    { id: 'a4l', name: 'A4 yatay', w: 1754, h: 1240 },
    { id: 'square', name: 'Kare', w: 1400, h: 1400 },
    { id: 'letter', name: 'Mektup', w: 1275, h: 1650 },
  ];

  M.LAYOUTS = [
    { id: 'vertical', name: 'Alt alta' },
    { id: 'horizontal', name: 'Yan yana' },
    { id: 'infinite', name: 'Sonsuz tuval' },
  ];

  M.BG_COLORS = [
    { id: 'white', name: 'Beyaz', color: '#ffffff' },
    { id: 'cream', name: 'Krem', color: '#fbf6e9' },
    { id: 'green', name: 'Yeşil tahta', color: '#1f4d3a' },
    { id: 'black', name: 'Kara tahta', color: '#1c1f24' },
    { id: 'navy', name: 'Lacivert', color: '#172a45' },
  ];

  M.PATTERNS = [
    { id: 'blank', name: 'Boş' },
    { id: 'lines', name: 'Çizgili' },
    { id: 'grid', name: 'Kareli' },
    { id: 'dots', name: 'Noktalı' },
    { id: 'fourline', name: 'Dört çizgi' },
    { id: 'music', name: 'Nota' },
    { id: 'coord', name: 'Koordinat' },
    { id: 'cornell', name: 'Cornell' },
    { id: 'isometric', name: 'İzometrik' },
  ];

  M.defaultLayers = () => [{ id: 'L1', name: 'Katman 1', visible: true, locked: false }];

  M.newPage = (opts = {}) => {
    const p = {
      id: U.uid(),
      bg: { color: opts.color || '#ffffff', pattern: opts.pattern || 'blank' },
      backdrop: opts.backdrop || null, // {kind:'pdf', asset, page, w, h, rot} | {kind:'image', src, w, h, rot}
      size: opts.size ? { w: opts.size.w, h: opts.size.h } : null,
      objects: opts.objects || [],
      layers: opts.layers || M.defaultLayers(),
      curLayer: 'L1',
      view: null,
    };
    if (p.backdrop) p.size = { w: p.backdrop.w, h: p.backdrop.h };
    if (!p.size) p.size = { w: M.FRAME.w, h: M.FRAME.h };
    return p;
  };

  M.newDoc = (opts = {}) => ({
    app: 'tebesir',
    version: 2,
    id: U.uid(),
    title: opts.title || 'Ders ' + U.fmtDate(),
    created: Date.now(),
    updated: Date.now(),
    current: 0,
    layout: opts.layout || 'vertical',
    pageSize: opts.pageSize || { w: M.FRAME.w, h: M.FRAME.h },
    pages: [M.newPage({ size: opts.pageSize, ...(opts.page || {}) })],
    outline: [], // [{id, title, page: pageId}]
    folder: opts.folder || '',
    fav: false,
    view: null,
    assets: {}, // id -> {type:'pdf'|'audio', name, data: Uint8Array, mime?, duration?}
  });

  M.pageSize = (page) => page.size || (page.backdrop ? { w: page.backdrop.w, h: page.backdrop.h } : M.FRAME);
  M.isContinuous = (doc) => doc && doc.layout !== 'infinite';

  /* ---------- Katmanlar ---------- */
  M.layerOf = (page, o) => {
    const id = o.layer || 'L1';
    return page.layers.find((l) => l.id === id) || page.layers[0];
  };
  M.visibleObjects = (page) => {
    if (page.layers.length === 1 && page.layers[0].visible) return page.objects;
    const vis = new Set(page.layers.filter((l) => l.visible).map((l) => l.id));
    const order = new Map(page.layers.map((l, i) => [l.id, i]));
    return page.objects
      .filter((o) => vis.has(o.layer || 'L1'))
      .map((o, i) => [o, i])
      .sort((a, b) => (order.get(a[0].layer || 'L1') - order.get(b[0].layer || 'L1')) || a[1] - b[1])
      .map((x) => x[0]);
  };
  // düzenlenebilir (görünür ve kilitsiz katmandaki) nesne mi?
  M.editable = (page, o) => {
    const l = M.layerOf(page, o);
    return l && l.visible && !l.locked;
  };
  M.curLayer = (page) => page.layers.find((l) => l.id === page.curLayer) || page.layers[0];

  /* ---------- Geçmiş (belge genelinde) ----------
     Nesneler değişmez kabul edilir: her değişiklik yeni bir dizi üretir.
     Geçmiş, hangi sayfanın önceki nesne dizisine döneceğini tutar. */
  const hist = new WeakMap();
  const H = () => {
    const doc = TB.app && TB.app.doc;
    if (!doc) return { undo: [], redo: [] };
    let h = hist.get(doc);
    if (!h) hist.set(doc, (h = { undo: [], redo: [] }));
    return h;
  };
  const LIMIT = 200;

  M.commit = (page, newObjects, before) => {
    const h = H();
    // yeni nesnelere sayfanın etkin katmanını ver
    // yalnızca yeni eklenen nesneler etkin katmana girer (taşınan / düzenlenen nesneler yerinde kalır)
    const lay = page.curLayer || 'L1';
    if (lay !== 'L1') {
      const old = new Set(page.objects.map((o) => o.id));
      for (const o of newObjects) if (!o.layer && !old.has(o.id)) o.layer = lay;
    }
    h.undo.push({ page, objs: before || page.objects });
    if (h.undo.length > LIMIT) h.undo.shift();
    h.redo.length = 0;
    page.objects = newObjects;
    TB.app && TB.app.changed();
  };
  M.canUndo = () => H().undo.length > 0;
  M.canRedo = () => H().redo.length > 0;
  M.undo = () => {
    const h = H();
    const e = h.undo.pop();
    if (!e) return null;
    h.redo.push({ page: e.page, objs: e.page.objects });
    e.page.objects = e.objs;
    TB.app && TB.app.changed();
    return e.page;
  };
  M.redo = () => {
    const h = H();
    const e = h.redo.pop();
    if (!e) return null;
    h.undo.push({ page: e.page, objs: e.page.objects });
    e.page.objects = e.objs;
    TB.app && TB.app.changed();
    return e.page;
  };
  M.forgetHistory = (doc) => hist.delete(doc);

  M.clonePage = (page) => {
    const p = JSON.parse(JSON.stringify({ ...page, view: null }));
    p.id = U.uid();
    p.objects = p.objects.map((o) => ({ ...o, id: U.uid() }));
    return p;
  };

  /* ---------- Serileştirme ---------- */
  // Büyük ikili verinin (PDF, ses) base64 hâli bir kez hesaplanır
  const b64Cache = new WeakMap();
  const b64Of = (bytes) => {
    let v = b64Cache.get(bytes);
    if (!v) b64Cache.set(bytes, (v = U.bytesToBase64(bytes)));
    return v;
  };

  M.toFile = (doc) => {
    const assets = {};
    for (const k in doc.assets) {
      const a = doc.assets[k];
      assets[k] = { ...a, data: undefined, b64: b64Of(a.data) };
    }
    return JSON.stringify({
      app: 'tebesir',
      version: 2,
      title: doc.title,
      created: doc.created,
      updated: doc.updated,
      current: doc.current,
      layout: doc.layout,
      pageSize: doc.pageSize,
      outline: doc.outline,
      folder: doc.folder,
      fav: doc.fav,
      trashed: doc.trashed || null,
      pages: doc.pages.map((p) => ({ ...p, view: null })),
      assets,
    });
  };

  M.fromFile = (text) => {
    const raw = JSON.parse(text);
    if (!raw || raw.app !== 'tebesir' || !Array.isArray(raw.pages)) throw new Error('Geçersiz Tebeşir dosyası');
    const assets = {};
    for (const k in raw.assets || {}) {
      const a = raw.assets[k];
      assets[k] = { ...a, b64: undefined, data: U.base64ToBytes(a.b64) };
    }
    return M.normalize({ ...raw, id: U.uid(), assets });
  };

  // Eski (1. sürüm) belgeleri yeni düzene uyarlar
  M.normalize = (d) => {
    const layout = d.layout || 'vertical';
    const doc = {
      app: 'tebesir',
      version: 2,
      id: d.id || U.uid(),
      title: d.title || 'Ders',
      created: d.created || Date.now(),
      updated: d.updated || Date.now(),
      current: d.current || 0,
      layout,
      pageSize: d.pageSize || { w: M.FRAME.w, h: M.FRAME.h },
      outline: Array.isArray(d.outline) ? d.outline : [],
      folder: d.folder || '',
      fav: !!d.fav,
      trashed: d.trashed || null,
      view: d.view || null,
      pages: (d.pages || []).map((p) => {
        const page = {
          id: p.id || U.uid(),
          bg: p.bg || { color: '#ffffff', pattern: 'blank' },
          backdrop: p.backdrop || null,
          size: p.size || null,
          objects: Array.isArray(p.objects) ? p.objects : [],
          layers: Array.isArray(p.layers) && p.layers.length ? p.layers : M.defaultLayers(),
          curLayer: p.curLayer || 'L1',
          view: p.view || null,
        };
        if (page.backdrop) page.size = { w: page.backdrop.w, h: page.backdrop.h };
        if (!page.size) {
          // 1. sürüm sayfaları sonsuzdu: içerik çerçeveden taşıyorsa sayfayı büyüt
          let w = M.FRAME.w, h = M.FRAME.h;
          const bb = TB.R && page.objects.length ? TB.R.bboxAll(page.objects) : null;
          if (bb && layout !== 'infinite') {
            const dx = bb.x < 0 ? -bb.x + 40 : 0, dy = bb.y < 0 ? -bb.y + 40 : 0;
            if (dx || dy) page.objects = page.objects.map((o) => TB.R.transform(o, dx, dy));
            w = Math.max(w, Math.ceil(bb.x + bb.w + dx + 40));
            h = Math.max(h, Math.ceil(bb.y + bb.h + dy + 40));
          }
          page.size = { w, h };
        }
        return page;
      }),
      assets: d.assets || {},
    };
    if (!doc.pages.length) doc.pages.push(M.newPage({ size: doc.pageSize }));
    doc.current = U.clamp(doc.current, 0, doc.pages.length - 1);
    return doc;
  };
})(window.TB);
