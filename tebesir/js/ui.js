/* Tebeşir — arayüz: araç çubuğu, açılır paneller, sayfa paneli, pencereler */
(function (TB) {
  'use strict';
  const U = TB.U, R = TB.R, M = TB.M;
  const h = U.h;
  const I = (n, s) => TB.icon(n, s);

  const TOOLS = [
    { id: 'pen', name: 'Kalem', icon: 'pen', key: '1', opts: true },
    { id: 'hl', name: 'Fosforlu', icon: 'hl', key: '2', opts: true },
    { id: 'eraser', name: 'Silgi', icon: 'eraser', key: '3', opts: true },
    { id: 'shape', name: 'Şekil', icon: 'shape', key: '4', opts: true },
    { id: 'polygon', name: 'Çokgen', icon: 'polygon', key: '', opts: true },
    { id: 'text', name: 'Metin', icon: 'text', key: '5', opts: true },
    { id: 'select', name: 'Seç', icon: 'select', key: '6' },
    { id: 'tape', name: 'Bant', icon: 'tape', key: '7', opts: true },
    { id: 'stamp', name: 'Damga', icon: 'stamp', key: '', opts: true },
    { id: 'laser', name: 'Lazer', icon: 'laser', key: '8' },
    { id: 'hand', name: 'Kaydır', icon: 'hand', key: '9' },
  ];

  const PEN_COLORS = ['#1a1a1a', '#ffffff', '#e53935', '#1e66f5', '#2e9d4f', '#f59e0b', '#8e44ad'];
  const HL_COLORS = ['#ffe14d', '#7cf27c', '#5ce1ff', '#ff8ad8', '#ffb347', '#c69cff'];
  const ALL_COLORS = [
    '#1a1a1a', '#5f6368', '#9aa0a6', '#ffffff', '#e53935', '#ff7043', '#f59e0b', '#fdd835',
    '#2e9d4f', '#00a389', '#00acc1', '#1e66f5', '#3949ab', '#8e44ad', '#ec4899', '#8d5524',
  ];
  const TAPE_COLORS = ['#f6c945', '#7cc4ff', '#ff9eb5', '#9be39b', '#c9a7ff', '#cfd8dc'];
  const WIDTHS = {
    pen: [1, 2, 3, 6, 12],
    hl: [10, 18, 28, 44],
    shape: [1, 2, 3, 6],
    eraser: [14, 28, 50, 90],
  };
  const SHAPES = [
    ['line', 'Çizgi'], ['arrow', 'Ok'], ['darrow', 'Çift ok'], ['rect', 'Dikdörtgen'],
    ['ellipse', 'Elips / Daire'], ['triangle', 'Üçgen'], ['righttri', 'Dik üçgen'], ['diamond', 'Eşkenar dörtgen'],
    ['table', 'Tablo'],
  ];
  const TEXT_SIZES = [
    [28, 'Küçük'], [40, 'Orta'], [60, 'Büyük'], [90, 'Çok büyük'],
  ];

  /* ====================================================================== */
  class UI {
    constructor(app) {
      this.app = app;
      this.root = document.getElementById('app');
      this.popLayer = document.getElementById('popover-layer');
      this.modalLayer = document.getElementById('modal-layer');
      this.toastLayer = document.getElementById('toast-layer');
      this.pop = null;
      this.thumbCache = new WeakMap();
      this.refreshThumbs = U.debounce(() => this._renderThumbs(), 350);
      this._buildToolbar();
      this._buildTopbar();
      this._buildPagesPanel();
      this._buildSelectionBar();
      this._buildFavBar();
      this.applySettings();
    }

    toolbarSpace() {
      const tb = document.getElementById('toolbar');
      if (!tb) return 110;
      return this.app.settings.toolbarPos === 'top' ? 20 : tb.offsetHeight + 28;
    }

    applySettings() {
      const s = this.app.settings;
      const sig = JSON.stringify(s.hiddenTools || []);
      if (this._tbSig !== undefined && this._tbSig !== sig) {
        this._buildToolbar();
        this.refreshToolbar();
      }
      this._tbSig = sig;
      this.root.classList.toggle('ui-dark', s.uiTheme === 'dark');
      this.app.applyWakeLock && this.app.applyWakeLock();
      this.root.classList.toggle('tb-top', s.toolbarPos === 'top');
      this.root.classList.toggle('ui-large', s.uiScale === 'large');
      this.root.classList.toggle('no-labels', !s.showLabels);
    }

    /* ---------------- Araç çubuğu ---------------- */
    _buildToolbar() {
      const tb = document.getElementById('toolbar');
      tb.innerHTML = '';
      const btn = (cls, icon, label, title, on) =>
        h('button', { class: 'tbtn ' + cls, title: title || label, 'aria-label': title || label, onclick: on, html: I(icon) + (label ? `<span class="lbl">${label}</span>` : '') });

      // Araçlar
      const gTools = h('div', { class: 'tb-group tools' });
      this.toolBtns = {};
      const hiddenTools = new Set(this.app.settings.hiddenTools || []);
      for (const t of TOOLS) {
        if (hiddenTools.has(t.id) && t.id !== 'pen') continue;
        const b = btn('tool', t.icon, t.name, t.key ? `${t.name} (${t.key})` : t.name, (e) => {
          if (this.app.toolName === t.id && t.opts) this.toggleToolOptions(t.id, b);
          else this.app.setTool(t.id);
        });
        b.dataset.tool = t.id;
        if (t.opts) b.classList.add('has-opts');
        this.toolBtns[t.id] = b;
        gTools.appendChild(b);
      }

      // Renkler
      this.gColors = h('div', { class: 'tb-group colors' });
      // Kalınlıklar
      this.gWidths = h('div', { class: 'tb-group widths' });

      // Geri al / yinele
      const gHist = h('div', { class: 'tb-group hist' });
      this.btnUndo = btn('', 'undo', 'Geri al', 'Geri al (Ctrl+Z)', () => this.app.undo());
      this.btnRedo = btn('', 'redo', 'Yinele', 'Yinele (Ctrl+Y)', () => this.app.redo());
      gHist.append(this.btnUndo, this.btnRedo);

      // Sayfalar
      const gPages = h('div', { class: 'tb-group pagenav' });
      this.btnPrev = btn('', 'chevL', '', 'Önceki sayfa', () => this.app.goto(this.app.doc.current - 1));
      this.pageLabel = h('button', { class: 'tbtn pagelabel', title: 'Sayfalar', onclick: () => this.togglePages() });
      this.btnNext = btn('', 'chevR', '', 'Sonraki sayfa', () => this.app.goto(this.app.doc.current + 1));
      const bAdd = btn('', 'plus', 'Sayfa', 'Yeni sayfa ekle', () => this.app.addPage());
      gPages.append(this.btnPrev, this.pageLabel, this.btnNext, bAdd);

      // Ekstralar & menü
      const gMore = h('div', { class: 'tb-group more' });
      const bIns = btn('', 'insert', 'Ekle', 'Görsel, yorum, bağlantı, ses kaydı ekle', () => this.toggleInsert(bIns));
      const bExtra = btn('', 'ruler', 'Ölçme', 'Ölçme ve matematik araçları', () => this.toggleExtras(bExtra));
      const bMenu = btn('', 'menu', 'Menü', 'Menü', () => this.toggleMenu(bMenu));
      gMore.append(bIns, bExtra, bMenu);

      tb.append(gTools, this.gColors, this.gWidths, gHist, gPages, gMore);
    }

    refreshToolbar() {
      const app = this.app;
      const t = app.toolName;
      for (const id in this.toolBtns) this.toolBtns[id].classList.toggle('active', id === t);

      // renkler
      const g = this.gColors;
      g.innerHTML = '';
      const colorTools = ['pen', 'hl', 'shape', 'polygon', 'text', 'tape', 'select'];
      g.hidden = !colorTools.includes(t);
      if (!g.hidden) {
        const isHl = t === 'hl', isTape = t === 'tape';
        const list = isHl ? HL_COLORS : isTape ? TAPE_COLORS : PEN_COLORS;
        const cur = isHl ? app.state.hlColor : isTape ? app.state.tapeColor : app.state.color;
        for (const c of list) {
          g.appendChild(
            h('button', {
              class: 'swatch' + (c.toLowerCase() === cur.toLowerCase() ? ' active' : ''),
              style: { '--c': c },
              title: 'Renk',
              'aria-label': 'Renk ' + c,
              onclick: () => app.setColor(c),
            })
          );
        }
        const custom = !list.map((x) => x.toLowerCase()).includes(cur.toLowerCase());
        const more = h('button', {
          class: 'swatch more' + (custom ? ' active' : ''),
          style: custom ? { '--c': cur } : null,
          title: 'Diğer renkler',
          'aria-label': 'Diğer renkler',
          html: custom ? '' : I('palette', 22),
          onclick: () => this.togglePalette(more),
        });
        g.appendChild(more);
      }

      // kalınlıklar
      const gw = this.gWidths;
      gw.innerHTML = '';
      const wkey = t === 'pen' ? 'pen' : t === 'hl' ? 'hl' : t === 'shape' || t === 'polygon' ? 'shape' : t === 'eraser' ? 'eraser' : null;
      gw.hidden = !wkey;
      if (wkey) {
        const vals = WIDTHS[wkey];
        const max = vals[vals.length - 1];
        for (const v of vals) {
          const d = 5 + (v / max) * 17;
          gw.appendChild(
            h('button', {
              class: 'wdot' + (app.state.widths[wkey] === v ? ' active' : ''),
              title: 'Kalınlık ' + v,
              'aria-label': 'Kalınlık ' + v,
              onclick: () => app.setWidth(v),
              html: `<i style="width:${d}px;height:${d}px;${wkey === 'eraser' ? 'background:transparent;border:2px solid currentColor' : ''}"></i>`,
            })
          );
        }
      }
      this.refreshHistory();
      this.refreshPageNav();
      this.refreshFavs();
    }

    /* ---------------- Favori kalemler ---------------- */
    _buildFavBar() {
      this.favBar = h('div', { id: 'fav-bar', 'aria-label': 'Favori kalemler' });
      this.root.appendChild(this.favBar);
      this.favEdit = false;
    }
    favs() {
      return U.storage.get('favorites', []);
    }
    _favKey(t) {
      return t === 'pen' || t === 'hl' ? t : t === 'shape' || t === 'polygon' ? 'shape' : null;
    }
    _favMatches(f) {
      const app = this.app, st = app.state, t = app.toolName;
      if (f.tool !== t) return false;
      const key = this._favKey(t);
      const color = t === 'hl' ? st.hlColor : st.color;
      if (color.toLowerCase() !== f.color.toLowerCase() || st.widths[key] !== f.width) return false;
      if (t === 'shape' && f.kind && f.kind !== st.shapeKind) return false;
      if (t === 'polygon' && f.n && f.n !== st.polyN) return false;
      return true;
    }
    _favPreview(f) {
      const c = document.createElement('canvas');
      const dpr = window.devicePixelRatio || 1;
      const W = 58, H = 30;
      c.width = W * dpr;
      c.height = H * dpr;
      c.style.width = W + 'px';
      c.style.height = H + 'px';
      const ctx = c.getContext('2d');
      ctx.scale(dpr, dpr);
      ctx.strokeStyle = f.color;
      ctx.fillStyle = f.color;
      const w = U.clamp(f.width * (f.tool === 'hl' ? 0.6 : 1.4), 1, 16);
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      if (f.color.toLowerCase() === '#ffffff') {
        ctx.fillStyle = '#9aa0a6';
        ctx.fillRect(0, 0, W, H);
      }
      if (f.tool === 'hl') ctx.globalAlpha = 0.5;
      ctx.beginPath();
      if (f.tool === 'polygon') {
        const n = f.n || 3, r = 11;
        for (let k = 0; k < n; k++) {
          const a = Math.PI / 2 + Math.PI / n + (2 * Math.PI * k) / n;
          ctx[k ? 'lineTo' : 'moveTo'](W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.lineWidth = Math.min(w, 4);
      } else if (f.tool === 'shape') {
        ctx.rect(W / 2 - 14, H / 2 - 9, 28, 18);
        ctx.lineWidth = Math.min(w, 4);
      } else {
        ctx.moveTo(8, H / 2 + 5);
        ctx.bezierCurveTo(20, 2, 34, 28, 50, H / 2 - 5);
      }
      ctx.stroke();
      return c;
    }
    refreshFavs() {
      const bar = this.favBar;
      if (!bar) return;
      const app = this.app;
      bar.hidden = !app.settings.favBar;
      if (bar.hidden) return;
      bar.innerHTML = '';
      const list = this.favs();
      if (!list.length) this.favEdit = false;
      list.forEach((f, i) => {
        const name = { pen: 'Kalem', hl: 'Fosforlu', shape: 'Şekil', polygon: 'Çokgen' }[f.tool] || 'Kalem';
        const b = h('button', {
          class: 'fav' + (this._favMatches(f) ? ' active' : '') + (this.favEdit ? ' editing' : ''),
          title: this.favEdit ? 'Sil' : `${name}, kalınlık ${f.width}`,
          'aria-label': this.favEdit ? 'Favoriyi sil' : `Favori ${i + 1}: ${name}`,
          onclick: () => {
            if (this.favEdit) {
              const l = this.favs();
              l.splice(i, 1);
              U.storage.set('favorites', l);
              this.refreshFavs();
            } else this.applyFav(f);
          },
        });
        b.appendChild(this._favPreview(f));
        if (this.favEdit) b.appendChild(h('span', { class: 'fav-x', html: I('close', 14) }));
        bar.appendChild(b);
      });
      bar.appendChild(h('button', { class: 'fav-btn', title: 'Şu anki kalemi favorilere ekle', 'aria-label': 'Favorilere ekle', html: I('plus', 20) + (list.length ? '' : '<span>Favori</span>'), onclick: () => this.addFav() }));
      if (list.length)
        bar.appendChild(h('button', { class: 'fav-btn' + (this.favEdit ? ' on' : ''), title: this.favEdit ? 'Bitti' : 'Favorileri düzenle', 'aria-label': 'Favorileri düzenle', html: I(this.favEdit ? 'check' : 'edit', 18), onclick: () => { this.favEdit = !this.favEdit; this.refreshFavs(); } }));
    }
    addFav() {
      const app = this.app, st = app.state, t = app.toolName;
      const key = this._favKey(t);
      if (!key) return this.toast('Önce kalem, fosforlu, şekil veya çokgen aracını seçin');
      const f = { tool: t, color: t === 'hl' ? st.hlColor : st.color, width: st.widths[key] };
      if (t === 'shape') f.kind = st.shapeKind;
      if (t === 'polygon') f.n = st.polyN;
      const list = this.favs();
      if (list.some((x) => JSON.stringify(x) === JSON.stringify(f))) return this.toast('Bu kalem zaten favorilerde');
      if (list.length >= 20) return this.toast('En fazla 20 favori eklenebilir');
      list.push(f);
      U.storage.set('favorites', list);
      this.favEdit = false;
      this.refreshFavs();
      this.toast('Favorilere eklendi', 1200);
    }
    applyFav(f) {
      const app = this.app;
      const key = this._favKey(f.tool);
      const patch = { widths: { ...app.state.widths, [key]: f.width } };
      if (f.tool === 'hl') patch.hlColor = f.color;
      else patch.color = f.color;
      if (f.kind) patch.shapeKind = f.kind;
      if (f.n) patch.polyN = f.n;
      Object.assign(app.state, patch);
      app.setTool(f.tool);
      app.setState({});
    }

    refreshHistory() {
      this.btnUndo.disabled = !M.canUndo();
      this.btnRedo.disabled = !M.canRedo();
    }

    // Kaydırırken geçerli sayfa değişti
    onCurrentPage() {
      this.refreshPageNav();
      if (!this.pagesPanel.hidden && this.sideTab !== 'search') {
        clearTimeout(this._cpT);
        this._cpT = setTimeout(() => this._renderSide(), 250);
      }
    }

    /* ---------------- Yeni ders penceresi ---------------- */
    async newDocDialog() {
      const app = this.app;
      const cur = app.board.page;
      const o = {
        title: 'Ders ' + U.fmtDate(),
        layout: 'vertical',
        size: { ...(app.doc.pageSize || M.FRAME) },
        color: cur.backdrop ? '#ffffff' : cur.bg.color,
        pattern: cur.backdrop ? 'blank' : cur.bg.pattern,
      };
      const nameInp = h('input', { class: 'text-input', type: 'text', value: o.title });
      const typeRow = h('div', { class: 'opt-items' });
      const sizeRow = h('div', { class: 'opt-items' });
      const colorRow = h('div', { class: 'bg-colors' });
      const patRow = h('div', { class: 'bg-patterns' });
      const paint = () => {
        typeRow.innerHTML = '';
        for (const L of M.LAYOUTS)
          typeRow.appendChild(this._chip(L.id === 'infinite' ? 'Sonsuz tuval' : 'Sayfalar ' + L.name.toLowerCase(), o.layout === L.id, () => { o.layout = L.id; paint(); }));
        sizeRow.innerHTML = '';
        sizeRow.hidden = o.layout === 'infinite';
        for (const S of M.PAGE_SIZES)
          sizeRow.appendChild(this._chip(S.name, o.size.w === S.w && o.size.h === S.h, () => { o.size = { w: S.w, h: S.h }; paint(); }));
        colorRow.innerHTML = '';
        for (const c of M.BG_COLORS)
          colorRow.appendChild(h('button', { class: 'bg-color' + (o.color === c.color ? ' active' : ''), style: { '--c': c.color }, title: c.name, 'aria-label': c.name, onclick: () => { o.color = c.color; paint(); } }));
        patRow.innerHTML = '';
        for (const pt of M.PATTERNS) patRow.appendChild(this._chip(pt.name, o.pattern === pt.id, () => { o.pattern = pt.id; paint(); }));
      };
      paint();
      const body = h('div', { class: 'form newdoc' },
        h('label', null, 'Dersin adı'), nameInp,
        h('label', null, 'Defter türü'), typeRow,
        h('p', { class: 'muted' }, 'Sayfalar alt alta kayar (Notein\'deki standart not gibi). Sonsuz tuval her yöne sınırsız genişler.'),
        h('label', null, 'Sayfa boyutu'), sizeRow,
        h('label', null, 'Arka plan'), colorRow, patRow);
      const r = await this.modal('Yeni ders', body, [
        { label: 'Vazgeç', value: null },
        { label: 'Oluştur', value: () => ({ ...o, title: nameInp.value.trim() || o.title }), primary: true },
      ], 'wide');
      return r;
    }

    refreshPageNav() {
      const d = this.app.doc;
      this.pageLabel.textContent = `${d.current + 1} / ${d.pages.length}`;
      this.btnPrev.disabled = d.current <= 0;
      this.btnNext.disabled = d.current >= d.pages.length - 1;
    }

    /* ---------------- Üst çubuk ---------------- */
    _buildTopbar() {
      const top = document.getElementById('topbar');
      top.innerHTML = '';
      this.titleBtn = h('button', { class: 'title-btn', title: 'Dersin adını değiştir', onclick: () => this.renameDoc() });
      this.statusEl = h('span', { class: 'status' });
      const left = h('div', { class: 'top-left' }, h('span', { class: 'logo', html: '<b>Tebeşir</b>' }), this.titleBtn, this.statusEl);
      const tbtn = (icon, title, on) => h('button', { class: 'tbtn small', title, 'aria-label': title, onclick: on, html: I(icon, 20) });
      this.zoomLabel = h('button', { class: 'zoom-label', title: 'Sayfaya sığdır', onclick: () => this.app.board.fit() });
      const right = h(
        'div',
        { class: 'top-right' },
        tbtn('minus', 'Uzaklaştır', () => this.app.board.zoomBy(1 / 1.25)),
        this.zoomLabel,
        tbtn('plus', 'Yakınlaştır', () => this.app.board.zoomBy(1.25)),
        tbtn('fit', 'Sayfaya sığdır', () => this.app.board.fit()),
        tbtn('fitw', 'Genişliğe sığdır', () => this.app.board.fit('width')),
        this.readBtn = tbtn('lock', 'Okuma modu (yanlışlıkla yazmayı önler)', () => this.app.toggleReadOnly()),
        tbtn('full', 'Tam ekran', () => this.app.toggleFullscreen())
      );
      top.append(left, right);
      this.refreshTitle();
    }

    refreshTitle() {
      this.titleBtn.textContent = this.app.doc.title;
      document.title = this.app.doc.title + ' — Tebeşir';
      if (TB.Native && TB.Native.available) TB.Native.send('setTitle', { title: this.app.doc.title });
    }

    setStatus(txt) {
      this.statusEl.textContent = txt || '';
    }

    onViewChange() {
      this.zoomLabel.textContent = Math.round(this.app.board.view.z * 100) + '%';
      this.app.textEditor.position();
      this.updateSelectionBar();
    }

    onDocChange() {
      this.refreshHistory();
      this.refreshPageNav();
      this.refreshThumbs();
      this.refreshSide();
    }

    /* ---------------- Açılır paneller ---------------- */
    openPopover(anchor, content, cls = '') {
      this.closePopover();
      const pop = h('div', { class: 'popover ' + cls }, content);
      this.popLayer.appendChild(pop);
      this.pop = { el: pop, anchor };
      anchor && anchor.classList.add('open');
      this._placePopover();
      return pop;
    }
    _placePopover() {
      if (!this.pop) return;
      const { el, anchor } = this.pop;
      const ar = anchor.getBoundingClientRect();
      const pr = el.getBoundingClientRect();
      const W = window.innerWidth, H = window.innerHeight;
      let left = ar.left + ar.width / 2 - pr.width / 2;
      left = U.clamp(left, 8, W - pr.width - 8);
      let top;
      if (ar.top > H / 2) top = ar.top - pr.height - 12;
      else top = ar.bottom + 12;
      top = U.clamp(top, 8, H - pr.height - 8);
      el.style.left = left + 'px';
      el.style.top = top + 'px';
    }
    closePopover() {
      if (!this.pop) return false;
      this.pop.anchor && this.pop.anchor.classList.remove('open');
      this.pop.el.remove();
      this.pop = null;
      this.popLayer.style.zIndex = '';
      return true;
    }
    isPopFor(anchor) {
      return this.pop && this.pop.anchor === anchor;
    }
    closeTransient() {
      let closed = this.closePopover();
      if (!this.pagesPanel.hidden && this.app.settings.autoClosePages) {
        this.togglePages(false);
        closed = true;
      }
      return closed;
    }

    _optRow(title, ...kids) {
      return h('div', { class: 'opt-row' }, title ? h('div', { class: 'opt-title' }, title) : null, h('div', { class: 'opt-items' }, ...kids));
    }
    _chip(label, active, on, icon) {
      return h('button', { class: 'chip' + (active ? ' active' : ''), onclick: on, html: (icon ? I(icon, 20) : '') + `<span>${label}</span>` });
    }
    _toggle(label, value, on) {
      const b = h('button', {
        class: 'toggle' + (value ? ' on' : ''),
        role: 'switch',
        'aria-checked': String(!!value),
        onclick: () => {
          const v = !b.classList.contains('on');
          b.classList.toggle('on', v);
          b.setAttribute('aria-checked', String(v));
          on(v);
        },
      }, h('span', { class: 'tg-label' }, label), h('span', { class: 'tg-track' }, h('span', { class: 'tg-knob' })));
      return b;
    }

    toggleToolOptions(tool, anchor) {
      if (this.isPopFor(anchor)) return this.closePopover();
      const st = this.app.state;
      const app = this.app;
      let body;
      if (tool === 'pen') {
        const PENS = [['ballpoint', 'Tükenmez'], ['fountain', 'Dolma kalem'], ['pencil', 'Kurşun kalem'], ['calligraphy', 'Kaligrafi'], ['rainbow', 'Gökkuşağı']];
        const types = h('div', { class: 'pen-types' });
        for (const [id, name] of PENS) {
          const b = h('button', { class: 'pen-type' + ((st.penType || 'ballpoint') === id ? ' active' : ''), onclick: () => { app.setState({ penType: id }); this.toggleToolOptions('pen', anchor); this.toggleToolOptions('pen', anchor); } });
          b.appendChild(this._penPreview(id));
          b.appendChild(h('span', null, name));
          types.appendChild(b);
        }
        const alphaVal = h('b', { class: 'w-val' }, Math.round((st.penAlpha || 1) * 100) + '%');
        const alpha = h('input', { type: 'range', class: 'w-range', min: 10, max: 100, step: 5, value: Math.round((st.penAlpha || 1) * 100), 'aria-label': 'Saydamlık' });
        alpha.addEventListener('input', () => { alphaVal.textContent = alpha.value + '%'; app.setState({ penAlpha: alpha.value / 100 }); });
        body = h('div', null,
          this._optRow('Kalem türü', types),
          this._optRow('Saydamlık', h('div', { class: 'w-row' }, alpha, alphaVal)),
          this._optRow('Kalem', this._toggle('Akıllı şekil (çizip bekleyince düzgün şekle çevir)', st.smartShape, (v) => app.setState({ smartShape: v })),
            this._toggle('Yalnız kalem yazsın, parmak kaydırsın', app.settings.penOnly, (v) => app.setSettings({ penOnly: v }))),
          h('p', { class: 'muted opt-note' }, 'Şekil tanındıktan sonra kalemi kaldırmadan sürüklerseniz tuttuğunuz köşe hareket eder; açıları böyle ayarlayabilirsiniz.'));
      } else if (tool === 'hl') {
        const mode = st.hlMode || 'free';
        body = h('div', null,
          this._optRow('Fosforlu',
            this._chip('Serbest', mode === 'free', () => { app.setState({ hlMode: 'free' }); this.closePopover(); }),
            this._chip('PDF metnini işaretle', mode === 'text', () => { app.setState({ hlMode: 'text' }); this.closePopover(); })),
          this._optRow('PDF metninde',
            this._chip('Vurgula', (st.markStyle || 'hl') === 'hl', () => { app.setState({ markStyle: 'hl', hlMode: 'text' }); this.closePopover(); }),
            this._chip('Altını çiz', st.markStyle === 'under', () => { app.setState({ markStyle: 'under', hlMode: 'text' }); this.closePopover(); }),
            this._chip('Üstünü çiz', st.markStyle === 'strike', () => { app.setState({ markStyle: 'strike', hlMode: 'text' }); this.closePopover(); })),
          h('p', { class: 'muted opt-note' }, '"PDF metnini işaretle" seçiliyken PDF sayfasında bir kelimeden diğerine sürükleyin; işaret yazının satırlarına tam oturur ve Yorumlar listesinde görünür. Serbest modda düz çizip bekletirseniz çizgi dümdüz olur.'));
      } else if (tool === 'polygon') {
        const grid = h('div', { class: 'poly-grid' });
        for (let n = 3; n <= 12; n++) {
          const pts = [];
          for (let k = 0; k < n; k++) {
            const a = Math.PI / 2 + Math.PI / n + (2 * Math.PI * k) / n;
            pts.push((12 + Math.cos(a) * 9).toFixed(1) + ',' + (12.5 + Math.sin(a) * 9).toFixed(1));
          }
          const names = { 3: 'Üçgen', 4: 'Kare', 5: 'Beşgen', 6: 'Altıgen', 7: 'Yedigen', 8: 'Sekizgen', 9: 'Dokuzgen', 10: 'Ongen', 11: 'Onbirgen', 12: 'Onikigen' };
          grid.appendChild(h('button', {
            class: 'poly-btn' + (st.polyN === n ? ' active' : ''),
            title: names[n], 'aria-label': names[n],
            onclick: () => { app.setState({ polyN: n }); this.closePopover(); },
            html: `<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><polygon points="${pts.join(' ')}"/></svg><span>${n} köşe</span>`,
          }));
        }
        body = h('div', null,
          this._optRow('Köşe sayısı', grid),
          this._optRow(null,
            this._toggle('İçini doldur', st.shapeFill, (v) => app.setState({ shapeFill: v })),
            this._toggle('Kesikli çizgi', st.shapeDash, (v) => app.setState({ shapeDash: v }))),
          h('p', { class: 'muted opt-note' }, 'Merkezden dışarı sürükleyerek çizin; ne kadar uzağa çekerseniz o kadar büyük olur. Seç aracıyla şekle dokununca köşelerden tutup yamultabilirsiniz.'));
      } else if (tool === 'eraser') {
        body = h('div', null,
          this._optRow('Silme biçimi',
            this._chip('Kısmi sil', st.eraserMode === 'partial', () => { app.setState({ eraserMode: 'partial' }); this.closePopover(); }),
            this._chip('Tüm çizgiyi sil', st.eraserMode === 'stroke', () => { app.setState({ eraserMode: 'stroke' }); this.closePopover(); }),
            this._chip('Alan sil (çevirerek)', st.eraserMode === 'lasso', () => { app.setState({ eraserMode: 'lasso' }); this.closePopover(); })),
          this._optRow(null, h('button', { class: 'btn danger', html: I('clear', 20) + '<span>Sayfayı temizle</span>', onclick: () => { this.closePopover(); app.clearPage(); } })));
      } else if (tool === 'shape') {
        const grid = h('div', { class: 'shape-grid' });
        for (const [k, name] of SHAPES)
          grid.appendChild(h('button', { class: 'shape-btn' + (st.shapeKind === k ? ' active' : ''), title: name, 'aria-label': name, html: I('s_' + k, 30), onclick: () => { app.setState({ shapeKind: k }); this.closePopover(); } }));
        const stepper = (label, key) => {
          const val = h('span', { class: 'stepper-val' }, String(st[key]));
          const set = (v) => {
            v = U.clamp(v, 1, 12);
            app.setState({ [key]: v, shapeKind: 'table' });
            val.textContent = String(v);
            grid.querySelectorAll('.shape-btn').forEach((b, i) => b.classList.toggle('active', SHAPES[i][0] === 'table'));
          };
          return h('div', { class: 'stepper' }, h('span', null, label),
            h('button', { class: 'tbtn small', 'aria-label': label + ' azalt', html: I('minus', 18), onclick: () => set(app.state[key] - 1) }), val,
            h('button', { class: 'tbtn small', 'aria-label': label + ' artır', html: I('plus', 18), onclick: () => set(app.state[key] + 1) }));
        };
        body = h('div', null,
          this._optRow('Şekil', grid),
          this._optRow('Tablo', stepper('Satır', 'tableRows'), stepper('Sütun', 'tableCols')),
          this._optRow(null,
            this._toggle('İçini doldur (tabloda başlık satırı)', st.shapeFill, (v) => app.setState({ shapeFill: v })),
            this._toggle('Kesikli çizgi', st.shapeDash, (v) => app.setState({ shapeDash: v }))));
      } else if (tool === 'text') {
        const re = () => { this.toggleToolOptions('text', anchor); this.toggleToolOptions('text', anchor); };
        const fmt = (key, icon, label) => h('button', { class: 'fmt-btn' + (st[key] ? ' active' : ''), title: label, 'aria-label': label, 'aria-pressed': String(!!st[key]), html: icon, onclick: () => { app.setState({ [key]: !st[key] }); re(); } });
        body = h('div', null,
          this._optRow('Yazı boyutu', ...TEXT_SIZES.map(([s, n]) => this._chip(n, st.textSize === s, () => { app.setState({ textSize: s }); re(); }))),
          this._optRow('Biçim',
            fmt('textBold', '<b>K</b>', 'Kalın'), fmt('textItalic', '<i>İ</i>', 'İtalik'), fmt('textUnderline', '<u>A</u>', 'Altı çizili'),
            ...[['left', 'Sola'], ['center', 'Ortaya'], ['right', 'Sağa']].map(([a, n]) => this._chip(n, (st.textAlign || 'left') === a, () => { app.setState({ textAlign: a }); re(); }))),
          this._optRow('Yazı tipi', ...[['sans', 'Düz'], ['serif', 'Tırnaklı'], ['hand', 'El yazısı'], ['mono', 'Daktilo']].map(([f, n]) => this._chip(n, (st.textFont || 'sans') === f, () => { app.setState({ textFont: f }); re(); }))),
          this._optRow('Arka plan', ...[[null, 'Yok'], ['#fff59d', 'Sarı'], ['#c8e6c9', 'Yeşil'], ['#bbdefb', 'Mavi'], ['#ffffff', 'Beyaz']].map(([c, n]) => this._chip(n, (st.textBg || null) === c, () => { app.setState({ textBg: c }); re(); }))),
          h('p', { class: 'muted opt-note' }, 'Var olan bir yazıyı düzenlerken buradaki değişiklikler o yazıya uygulanır.'));
      } else if (tool === 'stamp') {
        const grid = h('div', { class: 'stamp-grid' });
        for (const [k, name] of TB.Stamps.KINDS) {
          const b = h('button', { class: 'stamp-btn' + (st.stampKind === k ? ' active' : ''), title: name, 'aria-label': name, onclick: () => { app.setState({ stampKind: k }); this.closePopover(); } });
          b.appendChild(TB.Stamps.preview(k, 44));
          grid.appendChild(b);
        }
        const sizes = [[60, 'Küçük'], [90, 'Orta'], [140, 'Büyük'], [220, 'Dev']];
        body = h('div', null,
          this._optRow('Damga', grid),
          this._optRow('Boyut', ...sizes.map(([s2, n]) => this._chip(n, st.stampSize === s2, () => { app.setState({ stampSize: s2 }); this.closePopover(); }))),
          this._optRow('Sıra numarası', h('span', { class: 'muted' }, `Sıradaki numara: ${st.stampNum || 1}`),
            h('button', { class: 'btn ghost', onclick: () => { app.setState({ stampNum: 1, stampKind: 'num' }); this.closePopover(); this.toast("Numara 1'den başlayacak"); } }, "1'den başlat")));
      } else if (tool === 'tape') {
        body = h('div', { class: 'opt-help' },
          h('p', null, 'Bant ile tahtadaki bir yeri kapatın. Kapalı banda dokunduğunuzda açılır, tekrar dokunduğunuzda kapanır.'),
          h('p', null, 'Kalem, lazer veya kaydır aracı seçiliyken de banda dokunarak açıp kapatabilirsiniz.'));
      }
      const wkey = this._favKey(tool);
      if (body && wkey) body.appendChild(this._widthRow(wkey));
      if (body) this.openPopover(anchor, body, 'tool-opts');
    }

    _penPreview(type) {
      const c = document.createElement('canvas');
      const dpr = window.devicePixelRatio || 1;
      c.width = 90 * dpr;
      c.height = 34 * dpr;
      c.style.width = '90px';
      c.style.height = '34px';
      const ctx = c.getContext('2d');
      ctx.scale(dpr, dpr);
      const pts = [], ws = [];
      for (let i = 0; i <= 30; i++) {
        const t = i / 30;
        const x = 8 + t * 74, y = 17 + Math.sin(t * Math.PI * 2) * 9;
        pts.push(x, y);
        const ang = Math.atan2(Math.cos(t * Math.PI * 2) * 9 * Math.PI * 2 / 74, 1);
        ws.push(type === 'fountain' ? 1.5 + 4 * Math.sin(t * Math.PI) : 1 + 5 * Math.abs(Math.sin(ang + Math.PI / 4)));
      }
      const color = this.app.state.color === '#ffffff' ? '#1a1a1a' : this.app.state.color;
      const o = { type: 'stroke', pts, color, width: 3.5, pen: type, hue0: 0 };
      if (type === 'fountain' || type === 'calligraphy') o.ws = ws;
      R.drawObject(ctx, o);
      return c;
    }

    // İnce ayar: kalınlık kaydırıcısı (çok ince kaleme kadar)
    _widthRow(key) {
      const app = this.app;
      const lim = { pen: [0.3, 30, 0.1], hl: [4, 80, 1], shape: [0.3, 30, 0.1] }[key];
      const val = h('b', { class: 'w-val' }, String(app.state.widths[key]).replace('.', ','));
      const range = h('input', { type: 'range', class: 'w-range', min: lim[0], max: lim[1], step: lim[2], value: app.state.widths[key], 'aria-label': 'Kalınlık' });
      const prev = h('div', { class: 'w-prev' });
      const showPrev = (v) => {
        const px = Math.max(0.5, v * (key === 'hl' ? 0.6 : 1) * app.board.view.z);
        prev.style.height = Math.min(40, px) + 'px';
        prev.style.background = key === 'hl' ? U.hexToRgba(app.state.hlColor, 0.5) : app.state.color === '#ffffff' ? '#9aa0a6' : app.state.color;
      };
      showPrev(app.state.widths[key]);
      range.addEventListener('input', () => {
        const v = Math.round(parseFloat(range.value) * 10) / 10;
        val.textContent = String(v).replace('.', ',');
        showPrev(v);
        app.setState({ widths: { ...app.state.widths, [key]: v } });
      });
      return this._optRow('Kalınlık', h('div', { class: 'w-row' }, range, val), prev);
    }

    togglePalette(anchor) {
      if (this.isPopFor(anchor)) return this.closePopover();
      const app = this.app;
      const grid = h('div', { class: 'palette-grid' });
      for (const c of ALL_COLORS)
        grid.appendChild(h('button', { class: 'swatch', style: { '--c': c }, 'aria-label': 'Renk ' + c, onclick: () => { app.setColor(c); this.closePopover(); } }));
      const input = h('input', { type: 'color', value: app.currentColor(), class: 'color-input' });
      input.addEventListener('change', () => { app.setColor(input.value); this.closePopover(); });
      this.openPopover(anchor, h('div', null, this._optRow('Renkler', grid), this._optRow('Özel renk', input)), 'palette');
    }

    _menuList(items) {
      const list = h('div', { class: 'menu-list' });
      for (const it of items) {
        if (it === '-') {
          list.appendChild(h('div', { class: 'menu-sep' }));
          continue;
        }
        list.appendChild(
          h('button', {
            class: 'menu-item',
            onclick: () => { this.closePopover(); it.on(); },
            html: I(it.icon, 22) + `<span>${it.label}</span>` + (it.kbd ? `<kbd>${it.kbd}</kbd>` : ''),
          })
        );
      }
      return list;
    }

    toggleMenu(anchor) {
      if (this.isPopFor(anchor)) return this.closePopover();
      const app = this.app, io = TB.IO;
      this.openPopover(anchor, this._menuList([
        { icon: 'newdoc', label: 'Yeni ders', on: () => app.newDoc() },
        { icon: 'recent', label: 'Derslerim (klasörler, favoriler, çöp)', on: () => this.showLibrary() },
        ...(TB.Native && TB.Native.available ? [{ icon: 'open', label: 'Derslerim klasörünü aç', on: () => TB.Native.call('openLibraryFolder') }] : []),
        { icon: 'open', label: 'Dosya aç (ders, PDF, görsel)', kbd: 'Ctrl+O', on: () => io.openFile() },
        { icon: 'save', label: 'Dosyaya kaydet', kbd: 'Ctrl+S', on: () => io.saveFile() },
        '-',
        { icon: 'file', label: 'PDF / görsel sayfası ekle', on: () => io.importAsPages() },
        { icon: 'image', label: 'Sayfaya görsel yerleştir', on: () => io.placeImage() },
        { icon: 'camera', label: 'Kameradan fotoğraf ekle', on: () => io.camera() },
        { icon: 'bg', label: 'Sayfa arka planı', on: () => this.togglePages(true) },
        '-',
        { icon: 'export', label: 'Bu sayfayı resim (PNG) olarak indir', on: () => io.exportPNG() },
        { icon: 'export', label: 'Bu sayfayı SVG (vektör) olarak indir', on: () => io.exportSVG() },
        { icon: 'export', label: 'Dersi PDF olarak indir', on: () => io.exportPDF() },
        '-',
        { icon: 'settings', label: 'Ayarlar', on: () => this.showSettings() },
        { icon: 'help', label: 'Yardım ve kısayollar', on: () => this.showHelp() },
      ]), 'menu');
    }

    toggleInsert(anchor) {
      if (this.isPopFor(anchor)) return this.closePopover();
      const app = this.app, io = TB.IO, In = TB.Insert, Au = TB.Audio;
      const item = (icon, label, on) => h('button', { class: 'extra-item', onclick: () => { this.closePopover(); on(); }, html: I(icon, 30) + `<span>${label}</span>` });
      this.openPopover(anchor, h('div', null,
        h('div', { class: 'extra-sec' }, h('div', { class: 'opt-title' }, 'Ekle'), h('div', { class: 'extra-grid' },
          item('image', 'Görsel', () => io.placeImage()),
          item('camera', 'Kamera', () => io.camera()),
          item('note', 'Yorum notu', () => In.addNote()),
          item('link', 'Bağlantı', () => In.addLink()),
          item('capture', 'Bölge yakala', () => In.startCapture()),
          item('stamp', 'Damga', () => app.setTool('stamp')),
          item('s_table', 'Tablo', () => { app.setState({ shapeKind: 'table' }); app.setTool('shape'); }),
          item('text', 'Metin kutusu', () => app.setTool('text')),
          item('file', 'PDF / görsel sayfası', () => io.importAsPages()),
          item('bookmark', 'Ana hatta ekle', () => this.togglePages(true, 'outline')))),
        h('div', { class: 'extra-sec' }, h('div', { class: 'opt-title' }, 'Ses'), h('div', { class: 'extra-grid' },
          Au.recording() ? item('mic', 'Kaydı durdur', () => Au.stop()) : item('mic', 'Ses kaydı başlat', () => Au.start()),
          item('read', 'Ses kayıtları', () => Au.panel())))), 'extras');
    }

    // Ses kaydı sürerken üst çubukta kırmızı gösterge
    refreshRecBadge() {
      const Au = TB.Audio;
      if (!this.recBadge) {
        this.recBadge = h('button', { class: 'rec-badge', title: 'Kaydı durdur', onclick: () => Au.stop() });
        document.querySelector('.top-left').appendChild(this.recBadge);
      }
      const on = Au.recording();
      this.recBadge.hidden = !on;
      if (on) this.recBadge.textContent = '● ' + Au.fmt((performance.now() - Au.rec.t0) / 1000) + ' Durdur';
    }

    toggleExtras(anchor) {
      if (this.isPopFor(anchor)) return this.closePopover();
      const app = this.app, G = TB.Geo, Mt = TB.MathTools;
      const item = (icon, label, on, active) => h('button', { class: 'extra-item' + (active ? ' active' : ''), onclick: () => { this.closePopover(); on(); }, html: I(icon, 30) + `<span>${label}</span>` });
      this.openPopover(anchor, h('div', null,
        h('div', { class: 'extra-sec' }, h('div', { class: 'opt-title' }, 'Ölçü aletleri'), h('div', { class: 'extra-grid' },
          item('ruler', 'Cetvel', () => G.toggleRuler(), !!G.ruler),
          item('square45', 'Gönye 45°', () => G.toggleSquare(45), !!(G.square && G.square.type === 45)),
          item('square30', 'Gönye 30°–60°', () => G.toggleSquare(30), !!(G.square && G.square.type === 30)),
          item('protractor', 'İletki', () => G.toggleProtractor(), !!G.prot),
          item('compass', 'Pergel', () => G.toggleCompass(), !!G.compass))),
        h('div', { class: 'extra-sec' }, h('div', { class: 'opt-title' }, 'Matematik'), h('div', { class: 'extra-grid' },
          item('fx', 'Fonksiyon grafiği', () => TB.Plot.open()),
          item('numline', 'Sayı doğrusu', () => Mt.numberLine()),
          item('calc', 'Hesap makinesi', () => Mt.calculator()),
          item('polygon', 'Çokgen çiz', () => app.setTool('polygon')))),
        h('div', { class: 'extra-sec' }, h('div', { class: 'opt-title' }, 'Şekillerde göster'),
          this._toggle('İç açıları göster', app.settings.showAngles, (v) => app.setSettings({ showAngles: v })),
          this._toggle('Kenar uzunluklarını göster (cm)', app.settings.showLengths, (v) => app.setSettings({ showLengths: v })))), 'extras');
    }

    /* ---------------- Sayfa paneli ---------------- */
    _buildPagesPanel() {
      const p = (this.pagesPanel = document.getElementById('pages-panel'));
      p.innerHTML = '';
      p.hidden = true;
      const close = h('button', { class: 'tbtn small', title: 'Kapat', 'aria-label': 'Kapat', html: I('close', 20), onclick: () => this.togglePages(false) });
      this.pagesTitle = h('h2', null, 'Sayfalar');
      this.bgSection = h('details', { class: 'bg-section' });
      this.thumbList = h('div', { class: 'thumb-list' });
      const add = h('button', { class: 'btn primary wide', html: I('plus', 20) + '<span>Yeni sayfa ekle</span>', onclick: () => this.app.addPage() });
      this.pagesFoot = h('div', { class: 'panel-foot' }, add);
      this.sideTab = 'pages';
      this.tabBtns = {};
      const tabs = h('div', { class: 'side-tabs', role: 'tablist' });
      for (const [id, icon, name] of [['pages', 'pages', 'Sayfalar'], ['outline', 'outline', 'Ana hat'], ['notes', 'note', 'Yorumlar'], ['layers', 'layers', 'Katmanlar'], ['search', 'search', 'Ara']]) {
        const b = h('button', { class: 'side-tab', role: 'tab', title: name, 'aria-label': name, html: I(icon, 20) + `<span>${name}</span>`, onclick: () => this.togglePages(true, id) });
        this.tabBtns[id] = b;
        tabs.appendChild(b);
      }
      this.sideBody = h('div', { class: 'side-body' });
      p.append(h('div', { class: 'panel-head' }, this.pagesTitle, close), tabs, this.bgSection, this.thumbList, this.sideBody, this.pagesFoot);
    }

    togglePages(force, tab) {
      const show = force == null ? this.pagesPanel.hidden : force;
      this.closePopover();
      this.pagesPanel.hidden = !show;
      this.root.classList.toggle('pages-open', show);
      if (tab) this.sideTab = tab;
      if (show) this._renderSide();
    }

    _renderSide() {
      const t = this.sideTab;
      for (const id in this.tabBtns) this.tabBtns[id].classList.toggle('active', id === t);
      const isPages = t === 'pages';
      this.bgSection.hidden = this.thumbList.hidden = this.pagesFoot.hidden = !isPages;
      this.sideBody.hidden = isPages;
      this.pagesTitle.textContent = { pages: 'Sayfalar', outline: 'Ana hat', notes: 'Yorumlar', layers: `Katmanlar · ${this.app.doc.current + 1}. sayfa`, search: 'Ara' }[t];
      if (isPages) {
        this._renderBgSection();
        this._renderThumbs(true);
      } else TB.Sidebar.render(t, this.sideBody);
    }

    refreshSide() {
      if (this.pagesPanel.hidden || this.sideTab === 'pages' || this.sideTab === 'search') return;
      clearTimeout(this._sideT);
      this._sideT = setTimeout(() => this._renderSide(), 300);
    }

    _renderBgSection() {
      const app = this.app;
      const page = app.board.page;
      const s = this.bgSection;
      s.innerHTML = '';
      s.appendChild(h('summary', null, 'Sayfa düzeni ve arka plan'));
      s.open = !!this._bgOpen;
      if (!s._tg) {
        s._tg = true;
        s.addEventListener('toggle', () => (this._bgOpen = s.open));
      }
      if (page.backdrop) {
        s.appendChild(h('p', { class: 'muted' }, 'Bu sayfa bir PDF / görsel sayfası. Arka plan deseni yalnızca boş sayfalarda kullanılır.'));
      }
      const colors = h('div', { class: 'bg-colors' });
      for (const c of M.BG_COLORS)
        colors.appendChild(h('button', { class: 'bg-color' + (page.bg.color === c.color ? ' active' : ''), style: { '--c': c.color }, title: c.name, 'aria-label': c.name, onclick: () => { app.setPageBg({ color: c.color }); this._renderBgSection(); } }));
      const pats = h('div', { class: 'bg-patterns' });
      for (const pt of M.PATTERNS)
        pats.appendChild(this._chip(pt.name, page.bg.pattern === pt.id, () => { app.setPageBg({ pattern: pt.id }); this._renderBgSection(); }));
      const doc = app.doc;
      const lay = h('div', { class: 'bg-patterns' });
      for (const L of M.LAYOUTS) lay.appendChild(this._chip(L.name, doc.layout === L.id, () => { app.setLayout(L.id); this._renderBgSection(); this._renderThumbs(true); }));
      const sizes = h('div', { class: 'bg-patterns' });
      const ps = M.pageSize(page);
      if (!page.backdrop)
        for (const S of M.PAGE_SIZES) sizes.appendChild(this._chip(S.name, ps.w === S.w && ps.h === S.h, () => { app.setPageSize(S, true); this._renderBgSection(); this._renderThumbs(true); }));
      const custom = h('button', { class: 'chip', onclick: () => this.customSizeDialog() }, 'Özel boyut…');
      if (!page.backdrop) sizes.appendChild(custom);
      s.append(
        h('div', { class: 'opt-title' }, 'Sayfa düzeni'), lay,
        page.backdrop ? null : h('div', { class: 'opt-title' }, 'Sayfa boyutu (tüm boş sayfalar)'), page.backdrop ? null : sizes,
        h('div', { class: 'opt-title' }, 'Arka plan rengi'), colors,
        h('div', { class: 'opt-title' }, 'Desen'), pats,
        h('button', { class: 'btn ghost', onclick: () => { app.applyBgToAll(); this.toast('Arka plan tüm sayfalara uygulandı'); } }, 'Tüm sayfalara uygula')
      );
    }

    async customSizeDialog() {
      const app = this.app;
      const s = M.pageSize(app.board.page);
      const toCm = (v) => String(Math.round((v / 40) * 10) / 10).replace('.', ',');
      const wi = h('input', { class: 'text-input', type: 'text', inputmode: 'decimal', value: toCm(s.w) });
      const hi = h('input', { class: 'text-input', type: 'text', inputmode: 'decimal', value: toCm(s.h) });
      const err = h('p', { class: 'muted plot-err' });
      const body = h('div', { class: 'form' }, h('div', { class: 'nl-row' },
        h('div', { class: 'nl-field' }, h('label', null, 'Genişlik (cm)'), wi),
        h('div', { class: 'nl-field' }, h('label', null, 'Yükseklik (cm)'), hi)), err,
        h('p', { class: 'muted' }, '5 cm ile 125 cm arasında bir değer girin. Ölçüler kareli desendeki karelerle aynıdır (1 kare = 1 cm).'));
      const read = () => {
        const w = parseFloat(wi.value.replace(',', '.')), hh = parseFloat(hi.value.replace(',', '.'));
        if (!(w >= 5 && w <= 125 && hh >= 5 && hh <= 125)) return { error: 'Genişlik ve yükseklik 5–125 cm arasında olmalı.' };
        return { w: Math.round(w * 40), h: Math.round(hh * 40) };
      };
      while (true) {
        const r = await this.modal('Özel sayfa boyutu', body, [{ label: 'Vazgeç', value: null }, { label: 'Uygula', value: read, primary: true }]);
        if (!r) return;
        if (r.error) { err.textContent = r.error; continue; }
        app.setPageSize(r, true);
        this._renderBgSection();
        return;
      }
    }

    _thumbFor(page) {
      const key = page.objects;
      const bgKey = page.bg.color + page.bg.pattern;
      let c = this.thumbCache.get(page);
      if (c && c.objs === key && c.bgKey === bgKey && c.done) return c.canvas;
      c = { objs: key, bgKey, canvas: null, done: false };
      this.thumbCache.set(page, c);
      R.renderPage(page, 260, { sync: true, noMeasures: true }).then((cv) => {
        c.canvas = cv;
        c.done = !page.backdrop || !!R.backdrop(page.backdrop, 0.3);
      });
      return null;
    }

    async _renderThumbs(scrollToCurrent) {
      if (this.pagesPanel.hidden) return;
      const app = this.app, doc = app.doc;
      const list = this.thumbList;
      this.pagesTitle.textContent = `Sayfalar (${doc.pages.length})`;
      list.innerHTML = '';
      if (this._thumbObs) this._thumbObs.disconnect();
      const pending = new Map();
      this._thumbObs = window.IntersectionObserver
        ? new IntersectionObserver((ents) => {
          for (const en of ents) if (en.isIntersecting && pending.has(en.target)) {
            const f = pending.get(en.target);
            pending.delete(en.target);
            this._thumbObs.unobserve(en.target);
            f();
          }
        }, { root: list, rootMargin: '300px' })
        : null;
      doc.pages.forEach((page, i) => {
        const cur = i === doc.current;
        const img = h('div', { class: 'thumb-img' });
        const item = h('div', { class: 'thumb' + (cur ? ' current' : '') },
          h('button', { class: 'thumb-main', 'aria-label': `Sayfa ${i + 1}`, onclick: () => app.goto(i) }, img, h('span', { class: 'thumb-num' }, String(i + 1))));
        if (cur) {
          const act = (icon, title, on, dis) => h('button', { class: 'tbtn small', title, 'aria-label': title, html: I(icon, 18), disabled: dis, onclick: on });
          item.appendChild(h('div', { class: 'thumb-actions' },
            act('up', 'Yukarı taşı', () => app.movePage(i, -1), i === 0),
            act('down', 'Aşağı taşı', () => app.movePage(i, 1), i === doc.pages.length - 1),
            act('copy', 'Çoğalt', () => app.duplicatePage(i)),
            act('rotate', 'Döndür', () => app.rotatePage(i)),
            act('export', 'Başka derse taşı / kopyala', () => app.sendPageToLesson(i)),
            act('trash', 'Sil', () => app.deletePage(i))));
        }
        list.appendChild(item);
        const done = () => {
          const cv = this.thumbCache.get(page);
          if (cv && cv.canvas) {
            img.innerHTML = '';
            const c2 = cv.canvas;
            c2.className = 'thumb-canvas';
            img.appendChild(c2.parentNode ? cloneCanvas(c2) : c2);
            return true;
          }
          return false;
        };
        const load = () => {
          this._thumbFor(page);
          if (!done()) setTimeout(done, 60);
        };
        if (this._thumbObs) {
          pending.set(img, load);
          this._thumbObs.observe(img);
        } else load();
        if (cur && scrollToCurrent) setTimeout(() => item.scrollIntoView({ block: 'nearest' }), 0);
      });
    }

    /* ---------------- Seçim çubuğu ---------------- */
    _buildSelectionBar() {
      const app = this.app;
      const b = (icon, label, on) => h('button', { class: 'tbtn', title: label, 'aria-label': label, html: I(icon, 22) + `<span class="lbl">${label}</span>`, onclick: on });
      const sel = () => app.tools.select;
      this.editBtn = b('edit', 'Düzenle', () => {
        const objs = sel().selected();
        if (objs.length === 1 && objs[0].type === 'text') {
          sel().clear();
          app.textEditor.open(objs[0]);
        }
      });
      this.selBar = h('div', { class: 'sel-bar', hidden: true },
        b('trash', 'Sil', () => sel().deleteSel()),
        b('copy', 'Çoğalt', () => sel().duplicateSel()),
        b('palette', 'Renk ver', () => sel().recolorSel(app.state.color)),
        b('front', 'Öne', () => sel().orderSel(true)),
        b('back', 'Arkaya', () => sel().orderSel(false)),
        this.editBtn);
      document.getElementById('overlay').appendChild(this.selBar);
    }

    updateSelectionBar(hideWhileDragging) {
      if (!this.selBar) return;
      const app = this.app;
      const sel = app.tools.select;
      const box = app.toolName === 'select' && !hideWhileDragging ? sel.box() : null;
      if (!box) {
        this.selBar.hidden = true;
        return;
      }
      const objs = sel.selected();
      this.editBtn.hidden = !(objs.length === 1 && objs[0].type === 'text');
      this.selBar.hidden = false;
      const b = app.board;
      const [x0, y0] = b.toScreen(box.x, box.y);
      const [x1] = b.toScreen(box.x + box.w, box.y);
      const bw = this.selBar.offsetWidth, bh = this.selBar.offsetHeight;
      let left = U.clamp((x0 + x1) / 2 - bw / 2, 8, b.W - bw - 8);
      let top = y0 - bh - 66;
      if (top < 60) {
        const [, y1] = b.toScreen(box.x, box.y + box.h);
        top = Math.min(y1 + 24, b.H - bh - 8);
      }
      this.selBar.style.left = left + 'px';
      this.selBar.style.top = top + 'px';
    }

    /* ---------------- Pencereler ---------------- */
    modal(title, body, buttons = [{ label: 'Tamam', value: true, primary: true }], cls = '') {
      return new Promise((resolve) => {
        const close = (v) => {
          wrap.remove();
          document.removeEventListener('keydown', onKey, true);
          resolve(v);
        };
        const onKey = (e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            close(null);
          }
        };
        document.addEventListener('keydown', onKey, true);
        const foot = h('div', { class: 'modal-foot' });
        for (const b of buttons)
          foot.appendChild(h('button', { class: 'btn ' + (b.primary ? 'primary' : b.danger ? 'danger' : 'ghost'), onclick: () => close(typeof b.value === 'function' ? b.value() : b.value) }, b.label));
        const box = h('div', { class: 'modal ' + cls, role: 'dialog', 'aria-modal': 'true' },
          h('div', { class: 'modal-head' }, h('h2', null, title), h('button', { class: 'tbtn small', 'aria-label': 'Kapat', html: I('close', 20), onclick: () => close(null) })),
          h('div', { class: 'modal-body' }, body),
          buttons.length ? foot : null);
        const wrap = h('div', { class: 'modal-wrap', onpointerdown: (e) => { if (e.target === wrap) close(null); } }, box);
        this.modalLayer.appendChild(wrap);
        const first = box.querySelector('input, textarea');
        if (first) setTimeout(() => { first.focus(); first.select && first.select(); }, 30);
      });
    }

    confirm(title, msg, okLabel = 'Evet', danger = false) {
      return this.modal(title, h('p', null, msg), [
        { label: 'Vazgeç', value: false },
        { label: okLabel, value: true, primary: !danger, danger },
      ]);
    }

    async prompt(title, value) {
      const inp = h('input', { type: 'text', class: 'text-input', value: value || '' });
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') inp.closest('.modal').querySelector('.btn.primary').click();
      });
      const r = await this.modal(title, inp, [
        { label: 'Vazgeç', value: null },
        { label: 'Kaydet', value: () => inp.value, primary: true },
      ]);
      return r;
    }

    progress(title) {
      const bar = h('div', { class: 'progress' }, h('i'));
      const txt = h('p', { class: 'muted' }, '');
      const wrap = h('div', { class: 'modal-wrap' }, h('div', { class: 'modal small' }, h('div', { class: 'modal-head' }, h('h2', null, title)), h('div', { class: 'modal-body' }, bar, txt)));
      this.modalLayer.appendChild(wrap);
      return {
        set(f, t) {
          bar.firstChild.style.width = Math.round(U.clamp(f, 0, 1) * 100) + '%';
          if (t != null) txt.textContent = t;
        },
        close() {
          wrap.remove();
        },
      };
    }

    toast(msg, ms = 2600, action) {
      const t = h('div', { class: 'toast' + (action ? ' has-action' : '') }, msg);
      if (action) {
        t.appendChild(h('button', { class: 'toast-act', onclick: () => { action.on(); t.remove(); } }, action.label));
        ms = Math.max(ms, 6000);
      }
      this.toastLayer.appendChild(t);
      requestAnimationFrame(() => t.classList.add('in'));
      setTimeout(() => {
        t.classList.remove('in');
        setTimeout(() => t.remove(), 300);
      }, ms);
    }

    async renameDoc() {
      const v = await this.prompt('Dersin adı', this.app.doc.title);
      if (v && v.trim()) {
        this.app.doc.title = v.trim().slice(0, 120);
        this.refreshTitle();
        this.app.changed();
      }
    }

    // "Derslerim": klasörler, favoriler, arama, sıralama, çöp kutusu, sürüm geçmişi, yedek
    async showRecent() {
      return this.showLibrary();
    }

    async showLibrary() {
      const app = this.app, IO = TB.IO;
      const st = { view: this._libView || 'all', q: '', sort: U.storage.get('libSort', 'updated') };
      const side = h('div', { class: 'lib-side' });
      const grid = h('div', { class: 'lib-grid' });
      const search = h('input', { class: 'text-input lib-search', type: 'search', placeholder: 'Derslerde ara…' });
      const sortSel = h('select', { class: 'select', 'aria-label': 'Sırala' },
        h('option', { value: 'updated' }, 'Son değişiklik'), h('option', { value: 'created' }, 'Oluşturma tarihi'), h('option', { value: 'title' }, 'Ada göre'));
      sortSel.value = st.sort;
      const heading = h('h3', { class: 'lib-h' });
      const emptyTrash = h('button', { class: 'btn danger', hidden: true }, 'Çöpü boşalt');
      let lessons = [];
      let closeModal = null;

      const reload = async () => {
        lessons = await IO.listLessons();
        await paintSide();
        paint();
      };

      const paintSide = async () => {
        const folders = await IO.folders(lessons);
        side.innerHTML = '';
        const item = (view, icon, label, count) => h('button', { class: 'lib-nav' + (st.view === view ? ' active' : ''), onclick: () => { st.view = view; this._libView = view; paintSide(); paint(); } },
          h('span', { html: I(icon, 20) }), h('span', { class: 'lib-nav-t' }, label), count != null ? h('span', { class: 'sb-pg' }, String(count)) : null);
        const live = lessons.filter((l) => !l.trashed);
        side.append(
          item('all', 'pages', 'Tüm dersler', live.length),
          item('fav', 'star', 'Favoriler', live.filter((l) => l.fav).length),
          h('div', { class: 'opt-title lib-sub' }, 'Klasörler'));
        for (const f of folders) side.appendChild(item('f:' + f, 'folder', f, live.filter((l) => l.folder === f).length));
        side.appendChild(h('button', { class: 'lib-nav add', onclick: async () => {
          const n = await this.prompt('Yeni klasör adı', '');
          if (n && n.trim()) {
            await IO.addFolder(n.trim().replace(/[\\/:*?"<>|]+/g, '-').slice(0, 40));
            st.view = 'f:' + n.trim();
            reload();
          }
        } }, h('span', { html: I('plus', 20) }), h('span', { class: 'lib-nav-t' }, 'Yeni klasör')));
        side.appendChild(h('div', { class: 'lib-sep' }));
        side.appendChild(item('trash', 'trash', 'Çöp kutusu', lessons.filter((l) => l.trashed).length));
      };

      const paint = () => {
        const q = st.q.trim().toLocaleLowerCase('tr');
        let list = lessons.filter((l) => (st.view === 'trash' ? l.trashed : !l.trashed));
        if (st.view === 'fav') list = list.filter((l) => l.fav);
        if (st.view.startsWith('f:')) list = list.filter((l) => l.folder === st.view.slice(2));
        if (q) list = list.filter((l) => (l.title || '').toLocaleLowerCase('tr').includes(q));
        list.sort((a, b) => (st.sort === 'title' ? (a.title || '').localeCompare(b.title || '', 'tr') : (b[st.sort] || 0) - (a[st.sort] || 0)));
        heading.textContent = st.view === 'all' ? 'Tüm dersler' : st.view === 'fav' ? 'Favoriler' : st.view === 'trash' ? 'Çöp kutusu' : st.view.slice(2);
        emptyTrash.hidden = st.view !== 'trash' || !list.length;
        grid.innerHTML = '';
        if (!list.length) grid.appendChild(h('p', { class: 'muted' }, st.view === 'trash' ? 'Çöp kutusu boş.' : q ? 'Aramaya uyan ders yok.' : 'Burada ders yok.'));
        for (const l of list) grid.appendChild(card(l));
      };

      const card = (l) => {
        const isCur = l.id === app.doc.id;
        const open = async () => {
          if (l.trashed) return;
          closeModal();
          if (!isCur) await app.openLesson(l.id);
        };
        const star = h('button', { class: 'lib-star' + (l.fav ? ' on' : ''), title: l.fav ? 'Favorilerden çıkar' : 'Favorilere ekle', 'aria-label': 'Favori', html: I('star', 20), onclick: async (e) => {
          e.stopPropagation();
          await IO.updateLesson(l.id, { fav: !l.fav });
          reload();
        } });
        const more = h('button', { class: 'tbtn small lib-more', title: 'Diğer', 'aria-label': 'Ders işlemleri', html: I('dots', 20), onclick: (e) => { e.stopPropagation(); lessonMenu(l, more); } });
        return h('div', { class: 'recent-card' + (isCur ? ' current' : '') + (l.trashed ? ' trashed' : '') },
          h('button', { class: 'recent-open', onclick: open },
            l.thumb ? h('img', { src: l.thumb, alt: '' }) : h('div', { class: 'recent-noimg' }),
            h('div', { class: 'recent-title' }, l.title),
            h('div', { class: 'recent-date' }, (isCur ? 'Açık · ' : '') + U.fmtDate(new Date(l.updated)) + (l.pages ? ` · ${l.pages} sayfa` : '') + (l.folder ? ` · ${l.folder}` : ''))),
          l.trashed ? null : star, more);
      };

      const lessonMenu = async (l, anchor) => {
        const isCur = l.id === app.doc.id;
        const act = async (fn) => {
          this.closePopover();
          await fn();
          reload();
        };
        const items = l.trashed
          ? [
            { icon: 'restore', label: 'Geri yükle', on: () => act(() => IO.updateLesson(l.id, { trashed: null })) },
            { icon: 'trash', label: 'Kalıcı olarak sil', on: () => act(async () => {
              if (await this.confirm('Kalıcı olarak silinsin mi?', `"${l.title}" geri getirilemeyecek şekilde silinecek.`, 'Sil', true)) await IO.deleteLesson(l.id);
            }) },
          ]
          : [
            { icon: 'open', label: 'Aç', on: () => { this.closePopover(); closeModal(); if (!isCur) app.openLesson(l.id); } },
            { icon: 'edit', label: 'Yeniden adlandır', on: () => act(async () => {
              const v = await this.prompt('Dersin adı', l.title);
              if (v && v.trim()) await IO.updateLesson(l.id, { title: v.trim().slice(0, 120) });
            }) },
            { icon: 'folder', label: 'Klasöre taşı', on: () => act(async () => {
              const folders = await IO.folders(lessons);
              const sel = h('select', { class: 'select' }, h('option', { value: '' }, '— Klasörsüz —'), ...folders.map((f) => h('option', { value: f, selected: f === l.folder }, f)));
              const inp = h('input', { class: 'text-input', type: 'text', placeholder: 'veya yeni klasör adı' });
              const r = await this.modal('Klasöre taşı', h('div', { class: 'form' }, sel, inp), [{ label: 'Vazgeç', value: null }, { label: 'Taşı', value: () => (inp.value.trim() || sel.value), primary: true }]);
              if (r != null) {
                if (r && !folders.includes(r)) await IO.addFolder(r);
                await IO.updateLesson(l.id, { folder: r });
              }
            }) },
            { icon: 'copy', label: 'Çoğalt', on: () => act(() => IO.duplicateLesson(l.id)) },
            { icon: 'history', label: 'Sürüm geçmişi', on: () => { this.closePopover(); this.showVersions(l, reload); } },
            { icon: 'export', label: 'Dosya olarak kaydet', on: () => act(async () => {
              const d = isCur ? app.doc : await IO.loadLesson(l.id);
              if (!d) return;
              const where = await U.download(new Blob([TB.M.toFile(d)], { type: 'application/json' }), U.safeName(d.title) + '.tebesir');
              if (where) this.toast(where === true ? 'Dosya indirildi' : 'Kaydedildi: ' + where);
            }) },
            '-',
            { icon: 'trash', label: 'Çöp kutusuna at', on: () => act(async () => {
              if (isCur) {
                await app.newDoc({ layout: app.doc.layout, size: app.doc.pageSize, color: '#ffffff', pattern: 'blank' });
              }
              await IO.updateLesson(l.id, { trashed: Date.now() });
              this.toast('Çöp kutusuna taşındı; oradan geri yükleyebilirsiniz', 2400);
            }) },
          ];
        this.openPopover(anchor, this._menuList(items), 'menu');
        this.popLayer.style.zIndex = 90; // pencerenin üstünde görünsün
      };

      emptyTrash.addEventListener('click', async () => {
        const t = lessons.filter((l) => l.trashed);
        if (!(await this.confirm('Çöp kutusu boşaltılsın mı?', `${t.length} ders kalıcı olarak silinecek.`, 'Boşalt', true))) return;
        for (const l of t) await IO.deleteLesson(l.id);
        reload();
      });
      search.addEventListener('input', () => { st.q = search.value; paint(); });
      search.addEventListener('keydown', (e) => e.stopPropagation());
      sortSel.addEventListener('change', () => { st.sort = sortSel.value; U.storage.set('libSort', st.sort); paint(); });

      const body = h('div', { class: 'lib' },
        side,
        h('div', { class: 'lib-main' },
          h('div', { class: 'lib-top' }, heading, search, sortSel, emptyTrash),
          grid));
      const foot = h('div', { class: 'lib-foot' },
        h('button', { class: 'btn primary', html: I('newdoc', 20) + '<span>Yeni ders</span>', onclick: async () => { closeModal(); await app.newDoc(); } }),
        h('button', { class: 'btn ghost', html: I('open', 20) + '<span>Dosya aç</span>', onclick: async () => { closeModal(); await IO.openFile(); } }),
        h('span', { style: { flex: 1 } }),
        h('button', { class: 'btn ghost', html: I('save', 20) + '<span>Tümünü yedekle</span>', onclick: () => IO.backupAll() }),
        h('button', { class: 'btn ghost', html: I('restore', 20) + '<span>Yedekten geri yükle</span>', onclick: async () => { if ((await IO.restoreBackup()) != null) reload(); } }),
        TB.Native && TB.Native.available ? h('button', { class: 'btn ghost', html: I('folder', 20) + '<span>Klasörü aç</span>', onclick: () => TB.Native.call('openLibraryFolder') }) : null);
      body.appendChild(foot);
      app._save && app._save.flush();
      await reload();
      const p = this.modal('Derslerim', body, [], 'xwide lib-modal');
      closeModal = () => {
        const w = this.modalLayer.lastChild;
        w && w.remove();
      };
      setTimeout(() => search.focus(), 50);
      return p;
    }

    async showVersions(l, after) {
      const IO = TB.IO, app = this.app;
      app._save && app._save.flush();
      const list = await IO.listVersions(l.id);
      const box = h('div', { class: 'sb-list' });
      if (!list.length) box.appendChild(h('p', { class: 'muted' }, 'Bu ders için henüz eski sürüm yok. Ders düzenlendikçe en fazla 10 dakikada bir sürüm saklanır (son 30 sürüm).'));
      let close = null;
      for (const v of list)
        box.appendChild(h('div', { class: 'sb-item' },
          h('span', { class: 'sb-main' }, h('span', { class: 'sb-title' }, U.fmtDate(new Date(v.ts))), v.pages ? h('span', { class: 'sb-pg' }, v.pages + ' sf') : null),
          h('button', { class: 'btn ghost', onclick: async () => {
            if (!(await this.confirm('Bu sürüm geri yüklensin mi?', `Ders ${U.fmtDate(new Date(v.ts))} tarihindeki hâline döner. Şimdiki hâli de sürüm geçmişinde kalır.`, 'Geri yükle'))) return;
            const doc = await IO.restoreVersion(l.id, v.ts);
            if (doc) {
              if (app.doc.id === l.id) await app.openDoc(doc);
              this.toast('Sürüm geri yüklendi');
              close && close();
              after && after();
            }
          } }, 'Geri yükle')));
      const p = this.modal(`Sürüm geçmişi — ${l.title}`, box, [{ label: 'Kapat', value: null }]);
      close = () => {
        const w = this.modalLayer.lastChild;
        w && w.remove();
      };
      return p;
    }

    showSettings() {
      const app = this.app;
      const s = app.settings;
      const set = (patch) => app.setSettings(patch);
      const body = h('div', { class: 'settings' },
        h('h3', null, 'Dokunma'),
        this._toggle('İki parmakla yakınlaştır / kaydır', s.gestures, (v) => set({ gestures: v })),
        h('p', { class: 'muted' }, 'Kapalıyken birden fazla öğrenci aynı anda yazabilir. Açıkken iki parmağı aynı anda koyarak sayfayı büyütüp kaydırabilirsiniz; parmaklar arka arkaya konursa yine iki kişi yazabilir.'),
        this._toggle('Avuç içiyle silme (geniş temas silgi olur)', s.palmErase, (v) => set({ palmErase: v })),
        this._toggle('İki parmakla dokununca geri al, üç parmakla yinele', s.tapUndo, (v) => set({ tapUndo: v })),
        this._toggle('Kalemle sertçe bastırınca sil (basınçlı silgi)', s.pressureEraser, (v) => set({ pressureEraser: v })),
        this._toggle('Taşırken hizalama kılavuzları', s.guides, (v) => set({ guides: v })),
        h('h3', null, 'Kalem'),
        this._toggle('Yakınlaştırınca kalem ince yazsın', s.thinOnZoom, (v) => set({ thinOnZoom: v })),
        h('p', { class: 'muted' }, 'Kapalıyken (önerilen) kalem kalınlığı sayfaya göredir: yakınlaştırıp yazdığınız çizgi, uzaklaştırınca da aynı kalınlıkta kalır. Açıkken çizgi ekranda hep aynı görünür ama uzaklaşınca çok incelir.'),
        this._toggle('Favori kalemler çubuğunu göster', s.favBar, (v) => set({ favBar: v })),
        h('h3', null, 'Şekiller'),
        this._toggle('Çokgenlerin iç açılarını göster', s.showAngles, (v) => set({ showAngles: v })),
        this._toggle('Kenar uzunluklarını göster (cm)', s.showLengths, (v) => set({ showLengths: v })),
        h('h3', null, 'Görünüm'),
        this._toggle('Koyu arayüz', s.uiTheme === 'dark', (v) => set({ uiTheme: v ? 'dark' : 'light' })),
        this._toggle('Ekran kapanmasın (ders sırasında)', s.keepAwake, (v) => set({ keepAwake: v })),
        this._toggle('Araç çubuğu üstte', s.toolbarPos === 'top', (v) => set({ toolbarPos: v ? 'top' : 'bottom' })),
        this._toggle('Büyük düğmeler', s.uiScale === 'large', (v) => set({ uiScale: v ? 'large' : 'normal' })),
        this._toggle('Düğme adlarını göster', s.showLabels, (v) => set({ showLabels: v })),
        this._toggle('Sayfaya dokununca sayfa panelini kapat', s.autoClosePages, (v) => set({ autoClosePages: v })),
        h('h3', null, 'Araç çubuğundaki araçlar'),
        h('div', { class: 'tool-toggles' }, ...TOOLS.filter((t) => t.id !== 'pen').map((t) => this._toggle(t.name, !(s.hiddenTools || []).includes(t.id), (v) => {
          const cur = new Set(app.settings.hiddenTools || []);
          if (v) cur.delete(t.id);
          else cur.add(t.id);
          set({ hiddenTools: [...cur] });
        }))),
        h('h3', null, 'Yeni sayfalar'),
        h('p', { class: 'muted' }, 'Yeni sayfa eklerken bulunduğunuz sayfanın arka planı kullanılır.'),
        h('h3', null, 'Kayıt'),
        h('p', { class: 'muted' }, TB.Native && TB.Native.available
          ? `Dersler otomatik olarak ${TB.Native.libraryDir} klasörüne .tebesir dosyası olarak kaydedilir. Bu dosyaları USB ile başka tahtaya kopyalayabilirsiniz; o klasöre konan dosyalar "Derslerim" ekranında görünür.`
          : 'Dersler bu tahtanın tarayıcısına otomatik kaydedilir (Menü → Derslerim). Başka bir tahtaya taşımak için Menü → Dosyaya kaydet ile .tebesir dosyası alın.')
      );
      this.modal('Ayarlar', body, [{ label: 'Kapat', value: true, primary: true }]);
    }

    showHelp() {
      const row = (k, v) => h('tr', null, h('td', null, k), h('td', null, v));
      const body = h('div', { class: 'help' },
        h('h3', null, 'Dokunma hareketleri'),
        h('table', null,
          row('İki parmak (aynı anda)', 'Yakınlaştır / kaydır'),
          row('Avuç içi', 'Silgi'),
          row('İki parmakla kısa dokunma', 'Geri al'),
          row('Üç parmakla kısa dokunma', 'Yinele'),
          row('Kalemi cetvel / gönye kenarında çizme', 'Dümdüz çizgi'),
          row('Şekil tanınınca kalemi kaldırmadan sürükleme', 'Tutulan köşeyi taşır (açıları ayarlar)'),
          row('Seç aracıyla çokgendeki beyaz noktalar', 'Köşeyi taşır'),
          row('Pergelin renkli ucu', 'Döndürerek yay / daire çizer; mavi uç yarıçapı ayarlar'),
          row('Seçimin üstündeki yuvarlak tutamaç', "Döndür (15°'lere yapışır)"),
          row('Bant üzerine dokunma', 'Bandı aç / kapat'),
          row('Kalemle çizip bekleme', 'Düzgün şekle çevirir (akıllı şekil)'),
          row('Seçili araca tekrar dokunma', 'Aracın ayarlarını açar')),
        h('h3', null, 'Klavye kısayolları'),
        h('table', null,
          row('1 – 9', 'Kalem, Fosforlu, Silgi, Şekil, Metin, Seç, Bant, Lazer, Kaydır'),
          row('Ctrl+Z / Ctrl+Y', 'Geri al / Yinele'),
          row('Ctrl+S / Ctrl+O', 'Dosyaya kaydet / Dosya aç'),
          row('Ctrl+C / Ctrl+V', 'Seçimi kopyala / yapıştır (görsel de yapıştırılabilir)'),
          row('Delete', 'Seçimi sil'),
          row('Page Up / Page Down', 'Önceki / sonraki sayfa'),
          row('Ctrl + fare tekerleği', 'Yakınlaştır'),
          row('Fare sağ tuş sürükle', 'Kaydır'),
          row('R', 'Cetveli aç / kapat'),
          row('F11', 'Tam ekran')),
        h('p', { class: 'muted' }, 'Tebeşir internetsiz çalışır. Tüm dersler bu tahtada saklanır.'));
      this.modal('Yardım', body, [{ label: 'Kapat', value: true, primary: true }], 'wide');
    }
  }

  function cloneCanvas(c) {
    const n = document.createElement('canvas');
    n.width = c.width;
    n.height = c.height;
    n.className = c.className;
    n.getContext('2d').drawImage(c, 0, 0);
    return n;
  }

  /* ====================================================================== */
  /* Metin düzenleyici: tahtanın üstünde konumlanan yazı alanı              */
  class TextEditor {
    constructor(app) {
      this.app = app;
      this.ta = null;
    }
    isOpen() {
      return !!this.ta;
    }
    open(obj, x, y) {
      if (this.ta) this.commit();
      const app = this.app;
      const st = app.state;
      this.obj = obj;
      this.x = obj ? obj.x : x;
      this.y = obj ? obj.y : y;
      this.size = obj ? obj.size : st.textSize / app.board.view.z;
      this.color = obj ? obj.color : st.color;
      this.bold = obj ? !!obj.bold : st.textBold;
      // yazının biçimi araç ayarlarına yansısın ki değiştirilebilsin
      if (obj) Object.assign(st, { textBold: !!obj.bold, textItalic: !!obj.italic, textUnderline: !!obj.underline, textAlign: obj.align || 'left', textFont: obj.font || 'sans', textBg: obj.bg || null });
      const ta = (this.ta = document.createElement('textarea'));
      ta.className = 'text-editor';
      ta.value = obj ? obj.text : '';
      ta.spellcheck = false;
      ta.setAttribute('aria-label', 'Metin');
      ta.addEventListener('input', () => this.position());
      ta.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
          e.preventDefault();
          this.commit();
        }
      });
      document.getElementById('overlay').appendChild(ta);
      if (obj) {
        app.board.hidden = new Set([obj.id]);
        app.board.requestRender('main');
      }
      this.position();
      setTimeout(() => ta.focus(), 0);
    }
    position() {
      const ta = this.ta;
      if (!ta) return;
      const b = this.app.board;
      const [sx, sy] = b.toScreen(this.x, this.y);
      const fs = this.size * b.view.z;
      ta.style.left = sx - 6 + 'px';
      ta.style.top = sy - 4 + 'px';
      ta.style.fontSize = fs + 'px';
      ta.style.lineHeight = R.LINE_H;
      const sty = this.style();
      ta.style.fontWeight = sty.bold ? '700' : '400';
      ta.style.fontStyle = sty.italic ? 'italic' : 'normal';
      ta.style.textDecoration = sty.underline ? 'underline' : 'none';
      ta.style.textAlign = sty.align || 'left';
      ta.style.fontFamily = R.FONTS[sty.font] || R.FONT;
      ta.style.background = sty.bg || '';
      ta.style.color = this.color;
      const lines = ta.value.split('\n');
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.font = R.textFont({ ...sty, size: fs }, fs);
      let w = 0;
      for (const l of lines) w = Math.max(w, ctx.measureText(l || ' ').width);
      ta.style.width = Math.max(fs * 6, w + fs * 1.5) + 'px';
      ta.style.height = lines.length * fs * R.LINE_H + 12 + 'px';
      const dark = U.luminance(this.color) > 0.7;
      ta.classList.toggle('light-text', dark);
    }
    style() {
      const st = this.app.state;
      const s = { bold: !!st.textBold, italic: !!st.textItalic, underline: !!st.textUnderline, align: st.textAlign || 'left', font: st.textFont || 'sans', bg: st.textBg || null };
      return s;
    }
    commit() {
      const ta = this.ta;
      if (!ta) return;
      this.ta = null;
      const text = ta.value.replace(/\s+$/, '');
      const sty = this.style();
      ta.remove();
      const app = this.app, page = app.board.page;
      app.board.hidden = null;
      if (this.obj) {
        const id = this.obj.id;
        if (!text) M.commit(page, page.objects.filter((o) => o.id !== id));
        else {
          const cur = page.objects.find((o) => o.id === id) || this.obj;
          const norm = (o) => JSON.stringify({ b: !!o.bold, i: !!o.italic, u: !!o.underline, a: o.align || 'left', f: o.font || 'sans', g: o.bg || null });
          const changed = text !== cur.text || norm(cur) !== norm(sty);
          if (changed) M.commit(page, page.objects.map((o) => (o.id === id ? { ...o, text, ...sty } : o)));
        }
      } else if (text) {
        M.commit(page, [...page.objects, { id: U.uid(), type: 'text', x: this.x, y: this.y, text, size: this.size, color: this.color, ...sty }]);
      }
      this.obj = null;
      app.board.requestRender('main');
    }
    cancel() {
      if (!this.ta) return;
      this.ta.remove();
      this.ta = null;
      this.app.board.hidden = null;
      this.app.board.requestRender('main');
    }
  }

  TB.UI = UI;
  TB.TextEditor = TextEditor;
  TB.PALETTES = { PEN_COLORS, HL_COLORS, TAPE_COLORS, WIDTHS };
})(window.TB);
