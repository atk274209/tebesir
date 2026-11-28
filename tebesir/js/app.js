/* Tebeşir — uygulama durumu ve başlatma */
(function (TB) {
  'use strict';
  const U = TB.U, M = TB.M, R = TB.R;

  const DEFAULT_STATE = {
    tool: 'pen',
    color: '#1a1a1a',
    hlColor: '#ffe14d',
    tapeColor: '#f6c945',
    widths: { pen: 3, hl: 22, shape: 3, eraser: 28 },
    eraserMode: 'partial',
    shapeKind: 'rect',
    shapeFill: false,
    shapeDash: false,
    smartShape: true,
    textSize: 40,
    textBold: false,
    stampKind: 'star',
    stampSize: 90,
    stampNum: 1,
    tableRows: 3,
    tableCols: 3,
    polyN: 3,
    penType: 'ballpoint',
    penAlpha: 1,
    hlMode: 'free',
    markStyle: 'hl',
  };
  const DEFAULT_SETTINGS = {
    gestures: true,
    palmErase: true,
    palmSize: 60,
    toolbarPos: 'bottom',
    uiScale: 'normal',
    showLabels: true,
    autoClosePages: true,
    tapUndo: true,
    showAngles: true,
    showLengths: false,
    thinOnZoom: false,
    favBar: true,
    penOnly: false,
    pressureEraser: false,
    pressureLevel: 0.92,
    guides: true,
    uiTheme: 'light',
    keepAwake: false,
    hiddenTools: [],
  };

  const app = (TB.app = {
    doc: null,
    tools: null,
    tool: null,
    toolName: 'pen',
    board: null,
    ui: null,
    textEditor: null,
    fileHandle: null,
    fileHandleDoc: null,

    async init() {
      const st = U.storage.get('state', {});
      this.state = { ...DEFAULT_STATE, ...st, widths: { ...DEFAULT_STATE.widths, ...(st.widths || {}) } };
      this.settings = { ...DEFAULT_SETTINGS, ...U.storage.get('settings', {}) };

      if (window.pdfjsLib) {
        // Çalışan (worker) dosyası ana iş parçacığında yüklü; file:// altında da çalışır.
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js';
      }

      let doc = null;
      try {
        doc = await TB.IO.loadLast();
      } catch (e) {
        console.warn(e);
      }
      this.doc = doc || M.newDoc();

      this.tools = TB.createTools();
      this.board = new TB.Board(document.getElementById('board'));
      this.textEditor = new TB.TextEditor(this);
      this.ui = new TB.UI(this);
      this.setTool(this.state.tool && this.tools[this.state.tool] ? this.state.tool : 'pen');
      this.board.setView();
      this.ui.refreshTitle();
      this.ui.refreshToolbar();
      this.ui.onViewChange();
      this.ui.setStatus(doc ? 'Son ders açıldı' : '');

      this._save = U.debounce(() => this.saveNow(), 2000);
      this._bindKeys();
      this._bindPaste();
      window.addEventListener('beforeunload', () => this._save.flush());
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this._save.flush();
        else this.applyWakeLock();
      });
      document.addEventListener('fullscreenchange', () => setTimeout(() => this.board.resize(), 50));
      document.getElementById('app').classList.add('ready');
      if (TB.Native && TB.Native.available) TB.Native._appReady();
    },

    /* ---------- Durum ---------- */
    setState(patch) {
      Object.assign(this.state, patch);
      U.storage.set('state', this.state);
      this.ui.refreshToolbar();
      if (this.textEditor && this.textEditor.isOpen()) this.textEditor.position();
    },
    setSettings(patch) {
      Object.assign(this.settings, patch);
      U.storage.set('settings', this.settings);
      this.ui.applySettings();
      this.board.cache.clear();
      this.board.requestRender('all');
      setTimeout(() => this.board.resize(), 30);
    },

    // Kalem kalınlığı sayfa birimindedir: yakınlaştırınca da uzaklaştırınca da sayfadaki kalınlık aynı kalır.
    // "Yakınlaştırınca ince yaz" açıksa kalınlık ekranda sabit tutulur (eski davranış).
    strokeWidth(w) {
      return this.settings.thinOnZoom ? w / this.board.view.z : w;
    },

    setTool(name) {
      if (!this.tools[name]) return;
      this.textEditor.commit();
      if (this.toolName === 'select' && name !== 'select') this.tools.select.clear();
      this.toolName = name;
      this.tool = this.tools[name];
      this.state.tool = name;
      U.storage.set('state', this.state);
      document.getElementById('board').dataset.tool = name;
      this.ui.closePopover();
      this.ui.refreshToolbar();
      this.ui.updateSelectionBar();
    },

    currentColor() {
      const t = this.toolName;
      return t === 'hl' ? this.state.hlColor : t === 'tape' ? this.state.tapeColor : this.state.color;
    },

    setColor(c) {
      const t = this.toolName;
      if (t === 'hl') this.setState({ hlColor: c });
      else if (t === 'tape') this.setState({ tapeColor: c });
      else {
        this.setState({ color: c });
        if (t === 'select' && this.tools.select.sel.size) this.tools.select.recolorSel(c);
      }
    },

    setWidth(w) {
      const t = this.toolName;
      const key = t === 'pen' || t === 'hl' || t === 'eraser' ? t : t === 'shape' || t === 'polygon' ? 'shape' : null;
      if (!key) return;
      this.setState({ widths: { ...this.state.widths, [key]: w } });
    },

    /* ---------- Belge değişikliği ve kayıt ---------- */
    changed() {
      if (!this.doc) return;
      this.doc.updated = Date.now();
      this.ui && this.ui.onDocChange();
      this.ui && this.ui.setStatus('Kaydediliyor…');
      this._save && this._save();
    },

    async saveNow() {
      // yazarken kaydedip takılma yapmasın: kalem kalkınca kaydet
      if (this.board && this.board._busy() && !this._closing) {
        this._save();
        return;
      }
      const ok = await TB.IO.saveLesson(this.doc);
      this.ui.setStatus(ok ? 'Kaydedildi ' + U.fmtDate().slice(-5) : 'Kaydedilemedi (yer yok) — Menü → Dosyaya kaydet');
    },

    undo() {
      this.textEditor.commit();
      const p = M.undo();
      if (p) this._afterHistory(p);
    },
    redo() {
      this.textEditor.commit();
      const p = M.redo();
      if (p) this._afterHistory(p);
    },
    _afterHistory(page) {
      this.tools.select.clear();
      const i = this.doc.pages.indexOf(page);
      // değişen sayfa ekranda değilse oraya git
      if (i >= 0 && i !== this.doc.current) {
        const vis = this.board.continuous ? this.board._visiblePages().some((v) => v.i === i) : false;
        if (vis) this.setCurrentPage(i);
        else this.goto(i);
      }
      this.board.requestRender('main');
      this.ui.refreshHistory();
    },

    /* ---------- Sayfalar ---------- */
    // Geçerli sayfayı değiştir (kaydırmadan). Ölçü aletleri ekranda yerinde kalır.
    setCurrentPage(i, fromScroll) {
      const d = this.doc;
      if (i === d.current || i < 0 || i >= d.pages.length) return;
      this.textEditor.commit();
      this.tools.select.clear();
      const o1 = this.board.origin();
      d.current = i;
      const o2 = this.board.origin();
      TB.Geo && TB.Geo.shift(o1.x - o2.x, o1.y - o2.y);
      if (!this.board.continuous) this.board.setView();
      this.board.requestRender('all');
      this.ui.refreshPageNav();
      this.ui.onCurrentPage && this.ui.onCurrentPage(fromScroll);
      const pg = d.pages[i];
      if (TB.PdfText && pg.backdrop && pg.backdrop.kind === 'pdf') TB.PdfText.items(pg);
    },

    goto(i) {
      const d = this.doc;
      i = U.clamp(i, 0, d.pages.length - 1);
      this.textEditor.commit();
      this.tools.select.clear();
      if (this.board.continuous) {
        this.setCurrentPage(i);
        this.board.showPage(i);
      } else {
        d.current = i;
        this.board.setView();
      }
      this.ui.refreshPageNav();
      this.ui.refreshHistory();
      this.ui.onViewChange();
      if (!this.ui.pagesPanel.hidden) {
        this.ui._renderBgSection();
        this.ui._renderThumbs(true);
      }
      this.changed();
    },

    // Yeni boş sayfa: bulunduğumuz sayfanın arka planı ve boyutuyla
    _newPageLike(opts) {
      const d = this.doc;
      const cur = d.pages[d.current];
      const bg = cur && !cur.backdrop ? cur.bg : { color: cur ? cur.bg.color : '#ffffff', pattern: 'blank' };
      const size = cur && !cur.backdrop ? M.pageSize(cur) : d.pageSize;
      return M.newPage({ color: bg.color, pattern: bg.pattern, size, ...(opts || {}) });
    },
    addPage(opts) {
      const d = this.doc;
      d.pages.splice(d.current + 1, 0, this._newPageLike(opts));
      this.goto(d.current + 1);
      this.changed();
      this.ui.toast(`Sayfa ${d.current + 1} eklendi`, 1400);
    },
    addPageAtEnd() {
      const d = this.doc;
      const last = d.pages.length - 1;
      if (d.current !== last) this.setCurrentPage(last);
      d.pages.push(this._newPageLike());
      this.goto(d.pages.length - 1);
      this.changed();
    },

    /* ---------- Sayfa düzeni ve boyutu ---------- */
    setLayout(layout) {
      const d = this.doc;
      if (d.layout === layout) return;
      d.layout = layout;
      d.view = null;
      for (const p of d.pages) p.view = null;
      this.board.setView();
      this.changed();
    },
    setPageSize(size, all) {
      const d = this.doc;
      const targets = all ? d.pages : [this.board.page];
      for (const p of targets) if (!p.backdrop) p.size = { w: size.w, h: size.h };
      if (all) d.pageSize = { w: size.w, h: size.h };
      this.board.cache.clear();
      this.board.fit();
      this.changed();
    },
    rotatePage(i) {
      const d = this.doc;
      const p = d.pages[i];
      const s = M.pageSize(p);
      // içerik sayfa ortası etrafında 90° döner, sonra yeni sayfaya oturur
      const cx = s.w / 2, cy = s.h / 2;
      const dx = s.h / 2 - cx, dy = s.w / 2 - cy;
      p.objects = p.objects.map((o) => R.transform(R.rotate(o, 90, cx, cy), dx, dy));
      if (p.backdrop) {
        p.backdrop = { ...p.backdrop, rot: ((p.backdrop.rot || 0) + 90) % 360, w: p.backdrop.h, h: p.backdrop.w };
      }
      p.size = { w: s.h, h: s.w };
      p.view = null;
      M.forgetHistory(d);
      this.board.cache.clear();
      this.goto(i);
      this.changed();
    },

    duplicatePage(i) {
      const d = this.doc;
      d.pages.splice(i + 1, 0, M.clonePage(d.pages[i]));
      this.goto(i + 1);
    },

    async deletePage(i) {
      const d = this.doc;
      const page = d.pages[i];
      if (page.objects.length || page.backdrop) {
        const ok = await this.ui.confirm('Sayfa silinsin mi?', `${i + 1}. sayfa ve üzerindeki her şey silinecek.`, 'Sil', true);
        if (!ok) return;
      }
      if (d.pages.length === 1) {
        d.pages[0] = M.newPage({ color: page.bg.color, pattern: page.bg.pattern, size: M.pageSize(page) });
      } else d.pages.splice(i, 1);
      // varlıklar (PDF) hemen silinmesin: geri alınabilsin
      this.goto(Math.min(i, d.pages.length - 1));
      this.ui.toast(`${i + 1}. sayfa silindi`, 6000, {
        label: 'Geri al',
        on: () => {
          if (this.doc !== d) return;
          if (d.pages.length === 1 && !d.pages[0].objects.length && !d.pages[0].backdrop) d.pages[0] = page;
          else d.pages.splice(Math.min(i, d.pages.length), 0, page);
          this.goto(i);
          this.ui.toast('Sayfa geri getirildi', 1400);
        },
      });
      // geri alma süresi geçince kullanılmayan PDF verisini temizle
      setTimeout(() => {
        if (this.doc === d) {
          this._gcAssets();
          this.changed();
        }
      }, 8000);
    },

    // Sayfayı başka bir derse taşı ya da kopyala (Notein'deki "belgeleri birleştir")
    async sendPageToLesson(i) {
      const d = this.doc, page = d.pages[i];
      const lessons = (await TB.IO.listLessons()).filter((l) => l.id !== d.id && !l.trashed);
      const h = U.h;
      const sel = h('select', { class: 'select' }, h('option', { value: '__new' }, '+ Yeni ders oluştur'), ...lessons.map((l) => h('option', { value: l.id }, l.title)));
      let move = false;
      const mv = this.ui._toggle('Bu dersten kaldır (taşı)', false, (v) => (move = v));
      const r = await this.ui.modal(`${i + 1}. sayfayı gönder`, h('div', { class: 'form' }, h('label', null, 'Hedef ders'), sel, mv), [
        { label: 'Vazgeç', value: null },
        { label: 'Gönder', value: () => sel.value, primary: true },
      ]);
      if (!r) return;
      let target = r === '__new' ? M.newDoc({ title: d.title + ' — ' + (i + 1) + '. sayfa', layout: d.layout, pageSize: d.pageSize }) : await TB.IO.loadLesson(r);
      if (!target) return this.ui.toast('Ders açılamadı');
      const copy = M.clonePage(page);
      if (r === '__new') target.pages = [];
      target.pages.push(copy);
      if (page.backdrop && page.backdrop.asset && d.assets[page.backdrop.asset]) target.assets[page.backdrop.asset] = d.assets[page.backdrop.asset];
      target.updated = Date.now();
      await TB.IO.saveLesson(target);
      if (move) {
        if (d.pages.length === 1) d.pages[0] = M.newPage({ size: M.pageSize(page) });
        else d.pages.splice(i, 1);
        this._gcAssets();
        this.goto(Math.min(i, d.pages.length - 1));
      }
      this.ui.toast(`Sayfa "${target.title}" dersine ${move ? 'taşındı' : 'kopyalandı'}`, 2400);
    },

    movePage(i, dir) {
      const d = this.doc;
      const j = i + dir;
      if (j < 0 || j >= d.pages.length) return;
      const [p] = d.pages.splice(i, 1);
      d.pages.splice(j, 0, p);
      this.goto(j);
    },

    setPageBg(patch) {
      const page = this.board.page;
      this.board.cache.delete(page);
      page.bg = { ...page.bg, ...patch };
      // koyu arka planda siyah kalem seçiliyse beyaza geç (ve tersi)
      if (patch.color) {
        const dark = U.luminance(patch.color) < 0.45;
        if (dark && this.state.color === '#1a1a1a') this.setState({ color: '#ffffff' });
        else if (!dark && this.state.color === '#ffffff') this.setState({ color: '#1a1a1a' });
      }
      this.board.requestRender('bg');
      this.changed();
    },

    applyBgToAll() {
      const bg = this.board.page.bg;
      for (const p of this.doc.pages) p.bg = { ...bg };
      this.changed();
    },

    async clearPage() {
      const page = this.board.page;
      if (!page.objects.length) return this.ui.toast('Sayfa zaten boş');
      const ok = await this.ui.confirm('Sayfa temizlensin mi?', 'Bu sayfadaki tüm yazı ve çizimler silinecek. Geri al ile geri getirebilirsiniz.', 'Temizle', true);
      if (!ok) return;
      this.tools.select.clear();
      M.commit(page, []);
      this.board.requestRender('main');
    },

    _gcAssets() {
      const used = new Set();
      for (const p of this.doc.pages) if (p.backdrop && p.backdrop.asset) used.add(p.backdrop.asset);
      // ses kayıtları sayfaya bağlı değildir, korunur
      for (const k of Object.keys(this.doc.assets)) if (!used.has(k) && this.doc.assets[k].type !== 'audio') delete this.doc.assets[k];
    },

    /* ---------- Bant ---------- */
    // Kısa dokunma: bant aç/kapat, bağlantıya git, notu aç, ses kaydını çal
    toggleTapeAt(x, y) {
      return TB.Insert.tapAt(x, y);
    },
    _oldToggleTapeAt(x, y) {
      const page = this.board.page;
      const t = R.topHit(page.objects, x, y, 4 / this.board.view.z, (o) => o.type === 'tape' && M.editable(page, o));
      if (!t) return false;
      // geçmişe girmeden yeni dizi: sayfa önbelleği yenilensin
      page.objects = page.objects.map((o) => (o === t ? { ...o, revealed: !o.revealed } : o));
      this.board.requestRender('main');
      this.changed();
      return true;
    },

    /* ---------- Belgeler ---------- */
    async newDoc(opts) {
      this._save.flush();
      const o = opts || (await this.ui.newDocDialog());
      if (!o) return;
      const d = M.newDoc({ layout: o.layout, pageSize: o.size, title: o.title, folder: o.folder, page: { color: o.color, pattern: o.pattern } });
      await this.openDoc(d);
      this.ui.toast('Yeni ders açıldı. Önceki ders "Derslerim" içinde.');
    },

    async openDoc(doc) {
      this.textEditor.commit();
      this.tools.select.clear();
      if (this._save) this._save.flush();
      if (this.doc) this._gcAssets();
      R.forgetPdfs();
      if (TB.PdfText) TB.PdfText.forget();
      if (TB.Audio) TB.Audio.stopAll();
      this.doc = M.normalize(doc);
      this.fileHandle = null;
      this.board.cache.clear();
      this.board.setView();
      this.ui.refreshTitle();
      this.ui.refreshToolbar();
      this.ui.onViewChange();
      if (!this.ui.pagesPanel.hidden) this.ui.togglePages(true);
      await TB.IO.saveLesson(this.doc);
      this.ui.setStatus('Kaydedildi');
    },

    async openLesson(id) {
      const d = await TB.IO.loadLesson(id);
      if (!d) return this.ui.toast('Ders bulunamadı');
      await this.openDoc(d);
    },

    // Okuma modu: yalnızca kaydırma ve lazer; yanlışlıkla yazmayı önler
    toggleReadOnly(force) {
      this.readOnly = force == null ? !this.readOnly : force;
      document.getElementById('app').classList.toggle('read-only', this.readOnly);
      this.ui.readBtn && this.ui.readBtn.classList.toggle('on', this.readOnly);
      this.ui.toast(this.readOnly ? 'Okuma modu açık: yalnızca kaydırma ve lazer çalışır' : 'Okuma modu kapandı', 1800);
    },

    // Ekran kapanmasın (Wake Lock)
    async applyWakeLock() {
      try {
        if (this.settings.keepAwake && navigator.wakeLock && !document.hidden) {
          if (!this._wake) {
            this._wake = await navigator.wakeLock.request('screen');
            this._wake.addEventListener('release', () => (this._wake = null));
          }
        } else if (this._wake) {
          await this._wake.release();
          this._wake = null;
        }
      } catch (e) { /* desteklenmiyor */ }
    },

    toggleFullscreen() {
      const el = document.documentElement;
      if (!document.fullscreenElement) (el.requestFullscreen || el.webkitRequestFullscreen || (() => {})).call(el);
      else (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    },

    /* ---------- Klavye ve yapıştırma ---------- */
    _bindKeys() {
      document.addEventListener('keydown', (e) => {
        if (e.target.closest && e.target.closest('input, textarea, [contenteditable]')) return;
        if (document.querySelector('.modal-wrap')) return;
        const k = e.key, ctrl = e.ctrlKey || e.metaKey;
        if (ctrl && (k === 'z' || k === 'Z') && !e.shiftKey) { e.preventDefault(); this.undo(); }
        else if (ctrl && (k === 'y' || k === 'Y' || ((k === 'z' || k === 'Z') && e.shiftKey))) { e.preventDefault(); this.redo(); }
        else if (ctrl && (k === 's' || k === 'S')) { e.preventDefault(); TB.IO.saveFile(); }
        else if (ctrl && (k === 'o' || k === 'O')) { e.preventDefault(); TB.IO.openFile(); }
        else if (ctrl && (k === 'c' || k === 'C')) { if (this.toolName === 'select' && this.tools.select.copySel()) this.ui.toast('Kopyalandı', 1000); }
        else if (ctrl && (k === 'd' || k === 'D')) { e.preventDefault(); if (this.toolName === 'select') this.tools.select.duplicateSel(); }
        else if (ctrl && (k === 'a' || k === 'A')) { e.preventDefault(); this.setTool('select'); this.tools.select.setSelection(this.board.page.objects.map((o) => o.id)); }
        else if ((k === 'Delete' || k === 'Backspace') && this.toolName === 'select') { e.preventDefault(); this.tools.select.deleteSel(); }
        else if (k === 'PageDown' || (k === 'ArrowRight' && e.altKey)) { e.preventDefault(); this.goto(this.doc.current + 1); }
        else if (k === 'PageUp' || (k === 'ArrowLeft' && e.altKey)) { e.preventDefault(); this.goto(this.doc.current - 1); }
        else if (k === 'Escape') { this.ui.closePopover(); this.tools.select.clear(); }
        else if (!ctrl && (k === 'r' || k === 'R')) TB.Geo.toggleRuler();
        else if (k === 'F11') { e.preventDefault(); this.toggleFullscreen(); }
        else if (!ctrl && !e.altKey && /^[1-9]$/.test(k)) {
          const ids = ['pen', 'hl', 'eraser', 'shape', 'text', 'select', 'tape', 'laser', 'hand'];
          this.setTool(ids[+k - 1]);
        } else if (!ctrl && (k === '+' || k === '=')) this.board.zoomBy(1.2);
        else if (!ctrl && k === '-') this.board.zoomBy(1 / 1.2);
        else if (!ctrl && k === '0') this.board.fit();
      });
    },

    _bindPaste() {
      document.addEventListener('paste', async (e) => {
        if (e.target.closest && e.target.closest('input, textarea')) return;
        const items = (e.clipboardData && e.clipboardData.files) || [];
        const img = Array.from(items).find((f) => /^image\//.test(f.type));
        if (img) {
          e.preventDefault();
          await TB.IO.insertImageFile(img);
          return;
        }
        if (this.tools.select.paste()) {
          e.preventDefault();
          return;
        }
        const text = e.clipboardData && e.clipboardData.getData('text/plain');
        if (text) {
          e.preventDefault();
          const vr = this.board.visibleWorld();
          const o = { id: U.uid(), type: 'text', x: vr.x + vr.w * 0.1, y: vr.y + vr.h * 0.2, text: text.slice(0, 5000), size: this.state.textSize / this.board.view.z, color: this.state.color, bold: false };
          M.commit(this.board.page, [...this.board.page.objects, o]);
          this.board.requestRender('main');
        }
      });
    },
  });

  window.addEventListener('DOMContentLoaded', () => {
    app.init().catch((e) => {
      console.error(e);
      document.body.insertAdjacentHTML('beforeend', `<div class="fatal">Tebeşir başlatılamadı: ${String(e && e.message || e)}</div>`);
    });
  });
})(window.TB);
