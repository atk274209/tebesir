/* Tebeşir — kenar çubuğu sekmeleri (ana hat, yorumlar, katmanlar, arama),
   PDF metin katmanı (vurgula / altını çiz / üstünü çiz) ve arama */
(function (TB) {
  'use strict';
  const U = TB.U, R = TB.R, M = TB.M;
  const h = U.h;
  const I = (n, s) => TB.icon(n, s);
  const app = () => TB.app;
  const board = () => TB.app.board;
  const SB = (TB.Sidebar = {});

  /* ======================= PDF metin katmanı ======================= */
  const PT = (TB.PdfText = { cache: new Map(), ready: new Map() });
  const ptKey = (b) => b.asset + ':' + b.page;
  // Yüklendiyse metin parçalarını hemen döndür
  PT.sync = (page) => {
    const b = page.backdrop;
    return b && b.kind === 'pdf' ? PT.ready.get(ptKey(b)) || null : null;
  };
  // Bir PDF sayfasındaki metin parçaları (sayfa koordinatlarında)
  PT.items = (page) => {
    const b = page.backdrop;
    if (!b || b.kind !== 'pdf' || (b.rot || 0) % 360) return Promise.resolve([]);
    const key = ptKey(b);
    let p = PT.cache.get(key);
    if (!p) {
      p = (async () => {
        const pdf = await R.getPdf(b.asset);
        const pg = await pdf.getPage(b.page);
        const vp1 = pg.getViewport({ scale: 1 });
        const vp = pg.getViewport({ scale: b.w / vp1.width });
        const tc = await pg.getTextContent();
        const out = [];
        for (const it of tc.items) {
          if (!it.str || !it.str.trim()) continue;
          const t = window.pdfjsLib.Util.transform(vp.transform, it.transform);
          const fh = Math.hypot(t[2], t[3]) || 10;
          const w = it.width * vp.scale;
          out.push({ str: it.str, x: t[4], y: t[5] - fh * 0.88, w: Math.max(w, 2), h: fh * 1.12 });
        }
        PT.ready.set(key, out);
        return out;
      })().catch(() => []);
      PT.cache.set(key, p);
    }
    return p;
  };
  PT.forget = () => {
    PT.cache.clear();
    PT.ready.clear();
  };

  // Metin parçalarını satır satır birleştir
  const mergeLines = (items) => {
    const out = [];
    for (const r of items) {
      const last = out[out.length - 1];
      if (last && Math.abs(last.y - r.y) < r.h * 0.4 && r.x >= last.x - 2 && r.x - (last.x + last.w) < r.h * 1.5) {
        const x1 = Math.max(last.x + last.w, r.x + r.w);
        last.y = Math.min(last.y, r.y);
        last.h = Math.max(last.h, r.h);
        last.w = x1 - last.x;
      } else out.push({ x: r.x, y: r.y, w: r.w, h: r.h });
    }
    return out.map((r) => ({ x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10, w: Math.round(r.w * 10) / 10, h: Math.round(r.h * 10) / 10 }));
  };

  // Fosforlu "PDF metni" modundayken kullanılan araç
  class TextMarkTool {
    constructor() {
      this.s = null;
    }
    _nearest(items, x, y) {
      let best = -1, bd = Infinity;
      for (let i = 0; i < items.length; i++) {
        const r = items[i];
        const dx = x < r.x ? r.x - x : x > r.x + r.w ? x - r.x - r.w : 0;
        const dy = y < r.y ? r.y - y : y > r.y + r.h ? y - r.y - r.h : 0;
        const d = dx + dy * 2;
        if (d < bd) { bd = d; best = i; }
      }
      return bd < 60 / board().view.z ? best : -1;
    }
    down(p) {
      const page = board().page;
      this.s = { id: p.id, page, items: null, a: -1, b: -1, x: p.x, y: p.y };
      const ready = PT.sync(page);
      if (ready) {
        this.s.items = ready;
        this.s.a = this.s.b = this._nearest(ready, p.x, p.y);
        board().requestRender('live');
        return;
      }
      PT.items(page).then((items) => {
        if (!this.s || this.s.page !== page) return;
        this.s.items = items;
        this.s.a = this._nearest(items, this.s.x, this.s.y);
        this.s.b = this.s.a;
        board().requestRender('live');
      });
    }
    move(p) {
      const s = this.s;
      if (!s || s.id !== p.id) return;
      s.x2 = p.x;
      s.y2 = p.y;
      if (s.items && s.a >= 0) {
        const j = this._nearest(s.items, p.x, p.y);
        if (j >= 0) s.b = j;
        board().requestRender('live');
      }
    }
    _range() {
      const s = this.s;
      if (!s || !s.items || s.a < 0) return [];
      const i0 = Math.min(s.a, s.b), i1 = Math.max(s.a, s.b);
      return s.items.slice(i0, i1 + 1);
    }
    up(p) {
      const s = this.s;
      if (!s || s.id !== p.id) return;
      const items = this._range();
      this.s = null;
      board().requestRender('live');
      if (!items.length) {
        if (s.items && !s.items.length) app().ui.toast('Bu PDF sayfasında seçilebilir metin yok (taranmış sayfa olabilir)');
        return;
      }
      const st = app().state;
      const style = st.markStyle || 'hl';
      const o = { id: U.uid(), type: 'mark', style, color: style === 'hl' ? st.hlColor : style === 'under' ? '#1e66f5' : '#e53935', rects: mergeLines(items), text: items.map((r) => r.str).join(' ').replace(/\s+/g, ' ').trim() };
      const page = board().page;
      M.commit(page, [...page.objects, o]);
      board().requestRender('main');
    }
    cancel() {
      this.s = null;
    }
    drawLive(ctx) {
      const items = this._range();
      if (!items.length) return false;
      ctx.fillStyle = 'rgba(37,99,235,0.22)';
      for (const r of mergeLines(items)) ctx.fillRect(r.x, r.y, r.w, r.h);
      return false;
    }
  }
  SB.TextMarkTool = TextMarkTool;

  /* ======================= Bulunanı kısa süre parlat ======================= */
  SB.flashTool = {
    f: null,
    drawLive(ctx, b) {
      const f = this.f;
      if (!f) return false;
      if (f.page !== TB.app.doc.pages[TB.app.doc.current]) return false;
      const age = performance.now() - f.t;
      if (age > 1800) {
        this.f = null;
        return false;
      }
      const a = 1 - age / 1800;
      ctx.strokeStyle = `rgba(245,158,11,${a})`;
      ctx.lineWidth = 4 / b.view.z;
      ctx.fillStyle = `rgba(253,216,53,${0.35 * a})`;
      const r = U.padRect(f.rect, 6 / b.view.z);
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeRect(r.x, r.y, r.w, r.h);
      return true;
    },
    down() {}, move() {}, up() {}, cancel() {},
  };
  SB.flash = (pageIndex, rect) => {
    const A = app();
    A.goto(pageIndex);
    const b = board();
    if (rect) {
      // bulunan yeri ekranın ortasına getir
      const [sx, sy] = b.toScreen(rect.x + rect.w / 2, rect.y + rect.h / 2);
      b.panBy(b.W / 2 - sx, b.H / 2 - sy);
      SB.flashTool.f = { page: A.doc.pages[pageIndex], rect, t: performance.now() };
      b.requestRender('live');
    }
  };

  /* ======================= PDF ana hattını içe aktar ======================= */
  SB.importPdfOutline = async (pdf, doc, pages) => {
    try {
      const ol = await pdf.getOutline();
      if (!ol || !ol.length) return 0;
      let n = 0;
      const walk = async (items, level) => {
        for (const it of items) {
          let dest = it.dest;
          try {
            if (typeof dest === 'string') dest = await pdf.getDestination(dest);
            if (Array.isArray(dest) && dest[0]) {
              const idx = typeof dest[0] === 'number' ? dest[0] : await pdf.getPageIndex(dest[0]);
              if (pages[idx]) {
                doc.outline.push({ id: U.uid(), title: (it.title || '').trim() || `Sayfa ${idx + 1}`, page: pages[idx].id, level });
                n++;
              }
            }
          } catch (e) { /* bozuk hedefi atla */ }
          if (it.items && it.items.length && level < 4) await walk(it.items, level + 1);
        }
      };
      await walk(ol, 0);
      return n;
    } catch (e) {
      return 0;
    }
  };

  /* ======================= Sekmeler ======================= */
  const pageIndexById = (id) => app().doc.pages.findIndex((p) => p.id === id);

  SB.render = (tab, el) => {
    el.innerHTML = '';
    if (tab === 'outline') SB.renderOutline(el);
    else if (tab === 'notes') SB.renderNotes(el);
    else if (tab === 'layers') SB.renderLayers(el);
    else if (tab === 'search') SB.renderSearch(el);
  };

  // ---- Ana hat (yer imleri) ----
  SB.renderOutline = (el) => {
    const A = app(), doc = A.doc, ui = A.ui;
    const list = h('div', { class: 'sb-list' });
    if (!doc.outline.length) list.appendChild(h('p', { class: 'muted' }, 'Ana hat boş. Önemli sayfaları buraya ekleyin; PDF içe aktarınca PDF\'in kendi içindekiler listesi de buraya gelir.'));
    doc.outline.forEach((e, k) => {
      const i = pageIndexById(e.page);
      if (i < 0) return;
      list.appendChild(h('div', { class: 'sb-item', style: { paddingLeft: 8 + (e.level || 0) * 16 + 'px' } },
        h('button', { class: 'sb-main', onclick: () => A.goto(i) }, h('span', { class: 'sb-title' }, e.title), h('span', { class: 'sb-pg' }, String(i + 1))),
        h('button', { class: 'tbtn small', title: 'Adını değiştir', 'aria-label': 'Adını değiştir', html: I('edit', 16), onclick: async () => {
          const v = await ui.prompt('Ana hat başlığı', e.title);
          if (v && v.trim()) { e.title = v.trim(); A.changed(); SB.render('outline', el); }
        } }),
        h('button', { class: 'tbtn small', title: 'Sil', 'aria-label': 'Sil', html: I('trash', 16), onclick: () => { doc.outline.splice(k, 1); A.changed(); SB.render('outline', el); } })));
    });
    const add = h('button', { class: 'btn primary wide', html: I('bookmark', 18) + '<span>Bu sayfayı ana hatta ekle</span>', onclick: async () => {
      const v = await ui.prompt('Ana hat başlığı', `Sayfa ${doc.current + 1}`);
      if (v && v.trim()) {
        const pid = doc.pages[doc.current].id;
        // sayfa sırasına göre yerleştir
        const pos = doc.outline.findIndex((x) => pageIndexById(x.page) > doc.current);
        const entry = { id: U.uid(), title: v.trim(), page: pid, level: 0 };
        if (pos < 0) doc.outline.push(entry);
        else doc.outline.splice(pos, 0, entry);
        A.changed();
        SB.render('outline', el);
      }
    } });
    // çift yönlü bağlantılar
    const page = doc.pages[doc.current];
    const back = TB.Insert.backlinks(page.id);
    const outLinks = page.objects.filter((o) => o.type === 'link');
    const links = h('div', { class: 'sb-list' });
    if (!back.length && !outLinks.length) links.appendChild(h('p', { class: 'muted' }, 'Bu sayfada bağlantı yok. Ekle → Bağlantı ile sayfalar arasında bağlantı kurabilirsiniz.'));
    for (const b of back)
      links.appendChild(h('button', { class: 'sb-main sb-row', onclick: () => SB.flash(b.page, R.bbox(b.obj)) }, h('span', { html: I('link', 16) }), h('span', { class: 'sb-title' }, `← ${b.obj.text}`), h('span', { class: 'sb-pg' }, String(b.page + 1))));
    for (const o of outLinks) {
      const t = o.target || {};
      const dest = t.kind === 'page' ? `${pageIndexById(t.pageId) + 1}. sayfa` : t.kind === 'url' ? 'web' : 'ders';
      links.appendChild(h('button', { class: 'sb-main sb-row', onclick: () => TB.Insert.follow(o) }, h('span', { html: I('link', 16) }), h('span', { class: 'sb-title' }, `→ ${o.text}`), h('span', { class: 'sb-pg' }, dest)));
    }
    el.append(add, list, h('div', { class: 'opt-title sb-sec' }, `Bu sayfanın bağlantıları (${doc.current + 1})`), links);
  };

  // ---- Yorumlar ve PDF işaretleri ----
  SB.renderNotes = (el) => {
    const A = app(), doc = A.doc;
    const list = h('div', { class: 'sb-list' });
    let n = 0;
    doc.pages.forEach((p, i) => {
      for (const o of p.objects) {
        if (o.type !== 'note' && o.type !== 'mark') continue;
        n++;
        const txt = (o.text || '').trim() || (o.type === 'note' ? '(boş not)' : '(işaret)');
        const icon = o.type === 'note' ? 'note' : 'hl';
        const label = o.type === 'mark' ? { hl: 'Vurgu', under: 'Altı çizili', strike: 'Üstü çizili' }[o.style] : 'Not';
        list.appendChild(h('div', { class: 'sb-item' },
          h('button', { class: 'sb-main sb-row', onclick: () => {
            SB.flash(i, R.bbox(o));
            if (o.type === 'note') setTimeout(() => TB.Insert.openNote(o), 250);
          } }, h('span', { class: 'sb-ic', html: I(icon, 16), style: { color: o.color } }), h('span', { class: 'sb-title' }, h('small', null, label + ' · '), txt.slice(0, 90)), h('span', { class: 'sb-pg' }, String(i + 1))),
          h('button', { class: 'tbtn small', title: 'Sil', 'aria-label': 'Sil', html: I('trash', 16), onclick: () => {
            M.commit(p, p.objects.filter((x) => x !== o));
            board().requestRender('main');
            SB.render('notes', el);
          } })));
      }
    });
    if (!n) list.appendChild(h('p', { class: 'muted' }, 'Henüz yorum veya PDF işareti yok. Ekle → Yorum notu ile not bırakabilir, fosforlu kalemin "PDF metni" seçeneğiyle PDF yazılarını işaretleyebilirsiniz.'));
    el.append(h('div', { class: 'opt-title sb-sec' }, `Yorumlar ve işaretler (${n})`), list);
  };

  // ---- Katmanlar ----
  SB.renderLayers = (el) => {
    const A = app(), page = board().page, ui = A.ui;
    const redraw = () => {
      board().invalidate(page);
      A.changed();
      SB.render('layers', el);
    };
    const list = h('div', { class: 'sb-list layers' });
    // üstteki katman listede üstte
    [...page.layers].reverse().forEach((l) => {
      const idx = page.layers.indexOf(l);
      const count = page.objects.filter((o) => (o.layer || 'L1') === l.id).length;
      const cur = page.curLayer === l.id;
      list.appendChild(h('div', { class: 'sb-item layer' + (cur ? ' current' : '') },
        h('button', { class: 'tbtn small', title: l.visible ? 'Gizle' : 'Göster', 'aria-label': l.visible ? 'Katmanı gizle' : 'Katmanı göster', html: I(l.visible ? 'eye' : 'eyeoff', 18), onclick: () => { l.visible = !l.visible; A.tools.select.clear(); redraw(); } }),
        h('button', { class: 'tbtn small', title: l.locked ? 'Kilidi aç' : 'Kilitle', 'aria-label': l.locked ? 'Kilidi aç' : 'Kilitle', html: I(l.locked ? 'lock' : 'unlock', 18), onclick: () => { l.locked = !l.locked; A.tools.select.clear(); redraw(); } }),
        h('button', { class: 'sb-main', onclick: () => { page.curLayer = l.id; A.changed(); SB.render('layers', el); } },
          h('span', { class: 'sb-title' }, l.name), h('span', { class: 'sb-pg' }, String(count))),
        h('button', { class: 'tbtn small', title: 'Yukarı', 'aria-label': 'Katmanı yukarı taşı', html: I('up', 16), disabled: idx === page.layers.length - 1, onclick: () => { page.layers.splice(idx, 1); page.layers.splice(idx + 1, 0, l); redraw(); } }),
        h('button', { class: 'tbtn small', title: 'Aşağı', 'aria-label': 'Katmanı aşağı taşı', html: I('down', 16), disabled: idx === 0, onclick: () => { page.layers.splice(idx, 1); page.layers.splice(idx - 1, 0, l); redraw(); } }),
        h('button', { class: 'tbtn small', title: 'Adını değiştir', 'aria-label': 'Adını değiştir', html: I('edit', 16), onclick: async () => {
          const v = await ui.prompt('Katman adı', l.name);
          if (v && v.trim()) { l.name = v.trim().slice(0, 40); redraw(); }
        } }),
        h('button', { class: 'tbtn small', title: 'Sil', 'aria-label': 'Katmanı sil', html: I('trash', 16), disabled: page.layers.length < 2, onclick: async () => {
          if (count && !(await ui.confirm('Katman silinsin mi?', `"${l.name}" ve üzerindeki ${count} nesne silinecek.`, 'Sil', true))) return;
          M.commit(page, page.objects.filter((o) => (o.layer || 'L1') !== l.id));
          page.layers.splice(idx, 1);
          if (page.curLayer === l.id) page.curLayer = page.layers[page.layers.length - 1].id;
          redraw();
        } })));
    });
    const add = h('button', { class: 'btn primary wide', html: I('plus', 18) + '<span>Yeni katman</span>', onclick: () => {
      const id = 'L' + U.uid().slice(0, 6);
      page.layers.push({ id, name: `Katman ${page.layers.length + 1}`, visible: true, locked: false });
      page.curLayer = id;
      redraw();
    } });
    const sel = A.tools.select.selected();
    const moveSel = sel.length ? h('button', { class: 'btn ghost wide', onclick: () => {
      const target = page.curLayer;
      const ids = new Set(sel.map((o) => o.id));
      M.commit(page, page.objects.map((o) => (ids.has(o.id) ? { ...o, layer: target } : o)));
      A.tools.select.clear();
      redraw();
    } }, `Seçili ${sel.length} nesneyi etkin katmana taşı`) : null;
    el.append(h('p', { class: 'muted' }, 'Yeni yazılanlar vurgulanan (etkin) katmana eklenir. Gizli veya kilitli katmandakiler silinmez, seçilmez.'), add, moveSel, list);
  };

  // ---- Arama ----
  SB.search = async (q) => {
    q = q.trim().toLocaleLowerCase('tr');
    if (!q) return [];
    const A = app(), doc = A.doc;
    const res = [];
    const snip = (s, at) => {
      const a = Math.max(0, at - 30);
      return (a ? '…' : '') + s.slice(a, at + q.length + 40).replace(/\s+/g, ' ') + (at + q.length + 40 < s.length ? '…' : '');
    };
    for (let i = 0; i < doc.pages.length; i++) {
      const p = doc.pages[i];
      for (const o of p.objects) {
        const s = o.text;
        if (!s) continue;
        const at = s.toLocaleLowerCase('tr').indexOf(q);
        if (at >= 0) res.push({ page: i, rect: R.bbox(o), kind: { text: 'Metin', note: 'Not', link: 'Bağlantı', mark: 'İşaret' }[o.type] || 'Metin', snippet: snip(s, at) });
      }
      if (p.backdrop && p.backdrop.kind === 'pdf') {
        const items = await PT.items(p);
        // satırları birleştirerek ara
        let line = '', boxes = [];
        const flush = () => {
          const low = line.toLocaleLowerCase('tr');
          let at = low.indexOf(q);
          while (at >= 0) {
            let acc = 0, rect = null;
            for (const b of boxes) {
              if (acc + b.str.length > at && acc <= at + q.length) rect = U.unionRect(rect, b);
              acc += b.str.length + 1;
            }
            res.push({ page: i, rect, kind: 'PDF', snippet: snip(line, at) });
            at = low.indexOf(q, at + q.length);
          }
          line = '';
          boxes = [];
        };
        let lastY = null;
        for (const it of items) {
          if (lastY != null && Math.abs(it.y - lastY) > it.h * 0.5) flush();
          line += (line ? ' ' : '') + it.str;
          boxes.push(it);
          lastY = it.y;
        }
        flush();
      }
      if (res.length > 300) break;
    }
    return res;
  };

  SB.renderSearch = (el) => {
    const A = app();
    const inp = h('input', { class: 'text-input', type: 'search', placeholder: 'Bu derste ara (metin, not, PDF)…', value: SB._lastQ || '' });
    const out = h('div', { class: 'sb-list' });
    let seq = 0;
    const run = U.debounce(async () => {
      const my = ++seq;
      SB._lastQ = inp.value;
      if (!inp.value.trim()) {
        out.innerHTML = '';
        out.appendChild(h('p', { class: 'muted' }, 'Yazılan metinlerde, notlarda, bağlantılarda ve PDF sayfalarının yazılarında arar. El yazısı aranamaz.'));
        return;
      }
      out.innerHTML = '';
      out.appendChild(h('p', { class: 'muted' }, 'Aranıyor…'));
      const res = await SB.search(inp.value);
      if (my !== seq) return;
      out.innerHTML = '';
      out.appendChild(h('div', { class: 'opt-title sb-sec' }, res.length ? `${res.length} sonuç` : 'Sonuç yok'));
      for (const r of res.slice(0, 200))
        out.appendChild(h('button', { class: 'sb-main sb-row', onclick: () => SB.flash(r.page, r.rect) },
          h('span', { class: 'sb-title' }, h('small', null, r.kind + ' · '), r.snippet), h('span', { class: 'sb-pg' }, String(r.page + 1))));
    }, 250);
    inp.addEventListener('input', run);
    inp.addEventListener('keydown', (e) => e.stopPropagation());
    el.append(inp, out);
    run();
    setTimeout(() => inp.focus(), 30);
  };
})(window.TB);
