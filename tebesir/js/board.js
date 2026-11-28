/* Tebeşir — tahta görünümü: sayfalar alt alta / yan yana ya da sonsuz tuval,
   yakınlaştırma, sayfa önbelleği, dokunma / kalem girdisi */
(function (TB) {
  'use strict';
  const U = TB.U, R = TB.R, M = TB.M;

  const MIN_Z = 0.1, MAX_Z = 10; // %10 – %1000
  const GESTURE_WINDOW = 380; // ms: iki parmak bu süre içinde konursa yakınlaştırma hareketi sayılır
  const GAP = 48; // sayfalar arası boşluk (dünya birimi)
  const CACHE_MAX_PX = 12e6; // bir sayfa önbelleğinin en büyük piksel sayısı
  const DESK = '#d9dde2';

  class Board {
    constructor(host) {
      this.host = host;
      this.dpr = window.devicePixelRatio || 1;
      const mk = (cls) => {
        const c = document.createElement('canvas');
        c.className = 'board-canvas ' + cls;
        host.appendChild(c);
        return c;
      };
      this.cBg = mk('bg');
      this.cMain = mk('main');
      this.cLive = mk('live');
      this.xBg = this.cBg.getContext('2d');
      this.xMain = this.cMain.getContext('2d');
      this.xLive = this.cLive.getContext('2d');
      this.view = { tx: 0, ty: 0, z: 1 };
      this.need = { bg: true, main: true, live: true };
      this.raf = 0;
      this.hidden = null; // çizilmeyecek nesne id'leri (taşınırken / düzenlenirken)
      this.ptrs = new Map();
      this.touches = new Map();
      this.gesture = null;
      this.cache = new Map(); // sayfa -> çizilmiş nesneler
      this._zooming = false;
      this.W = 1;
      this.H = 1;
      this._buildChrome();

      this.resize();
      window.addEventListener('resize', () => this.resize());
      if (window.ResizeObserver) new ResizeObserver(() => this.resize()).observe(host);

      const el = this.cLive;
      el.addEventListener('pointerdown', (e) => this._down(e));
      el.addEventListener('pointermove', (e) => this._move(e));
      el.addEventListener('pointerup', (e) => this._up(e));
      el.addEventListener('pointercancel', (e) => this._up(e, true));
      el.addEventListener('lostpointercapture', (e) => {
        if (this.ptrs.has(e.pointerId)) this._up(e, true);
      });
      el.addEventListener('contextmenu', (e) => e.preventDefault());
      el.addEventListener('wheel', (e) => this._wheel(e), { passive: false });
      el.addEventListener('dblclick', (e) => this._dbl(e));
      document.addEventListener('gesturestart', (e) => e.preventDefault());
    }

    get doc() {
      return TB.app.doc;
    }
    get page() {
      const d = TB.app.doc;
      return d.pages[d.current];
    }
    get continuous() {
      return M.isContinuous(this.doc);
    }

    /* ---------- Kaydırma çubuğu ve "sayfa ekle" düğmesi ---------- */
    _buildChrome() {
      const h = U.h;
      this.sbThumb = h('div', { class: 'sb-thumb' });
      this.sb = h('div', { class: 'scrollbar', 'aria-hidden': 'true' }, this.sbThumb);
      this.host.appendChild(this.sb);
      this.addBtn = h('button', { class: 'add-page-btn', onclick: () => TB.app.addPageAtEnd() }, '+ Sayfa ekle');
      this.host.appendChild(this.addBtn);
      // çubuğu sürükleyerek hızlı kaydırma
      this.sbThumb.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        try { this.sbThumb.setPointerCapture(e.pointerId); } catch (_) { /* yok say */ }
        const horiz = this.doc.layout === 'horizontal';
        const L = this.layout();
        const start = horiz ? e.clientX : e.clientY;
        const v0 = horiz ? this.view.tx : this.view.ty;
        const track = horiz ? this.W : this.H;
        const totalPx = (horiz ? L.total.w : L.total.h) * this.view.z;
        const k = totalPx / Math.max(1, track);
        const mv = (ev) => {
          const d = (horiz ? ev.clientX : ev.clientY) - start;
          if (horiz) this.view.tx = v0 - d * k;
          else this.view.ty = v0 - d * k;
          this.view.auto = false;
          this.clampView();
          this.viewChanged();
        };
        const up = () => {
          this.sbThumb.removeEventListener('pointermove', mv);
          this.sbThumb.removeEventListener('pointerup', up);
          this.sbThumb.removeEventListener('pointercancel', up);
          this.sb.classList.remove('drag');
        };
        this.sb.classList.add('drag');
        this.sbThumb.addEventListener('pointermove', mv);
        this.sbThumb.addEventListener('pointerup', up);
        this.sbThumb.addEventListener('pointercancel', up);
      });
    }

    _updateChrome() {
      const d = this.doc;
      if (!d) return;
      const cont = this.continuous;
      this.sb.hidden = !cont;
      this.addBtn.hidden = true;
      if (!cont) return;
      const L = this.layout();
      const v = this.view;
      const horiz = d.layout === 'horizontal';
      this.sb.classList.toggle('horiz', horiz);
      const totalPx = (horiz ? L.total.w : L.total.h) * v.z;
      const track = horiz ? this.W : this.H;
      const pos = horiz ? -v.tx : -v.ty;
      const frac = Math.min(1, track / Math.max(1, totalPx));
      const len = Math.max(48, track * frac);
      const start = U.clamp((pos / Math.max(1, totalPx - track)) * (track - len), 0, track - len);
      this.sb.hidden = frac >= 0.999;
      if (horiz) {
        this.sbThumb.style.width = len + 'px';
        this.sbThumb.style.height = '';
        this.sbThumb.style.transform = `translateX(${start}px)`;
      } else {
        this.sbThumb.style.height = len + 'px';
        this.sbThumb.style.width = '';
        this.sbThumb.style.transform = `translateY(${start}px)`;
      }
      // son sayfanın altında "+ Sayfa ekle"
      const last = L.rects[L.rects.length - 1];
      if (last) {
        const [x, y] = this.docToScreen(last.x + last.w / 2, last.y + last.h);
        const [rx, ry] = this.docToScreen(last.x + last.w, last.y + last.h / 2);
        const bx = horiz ? rx + 24 : x - 80;
        const by = horiz ? ry - 22 : y + 22;
        if (bx > -200 && bx < this.W && by > -60 && by < this.H - 40) {
          this.addBtn.hidden = false;
          this.addBtn.style.transform = `translate(${Math.round(bx)}px, ${Math.round(by)}px)`;
        }
      }
    }

    resize() {
      const W = Math.max(1, this.host.clientWidth), H = Math.max(1, this.host.clientHeight);
      const dpr = window.devicePixelRatio || 1;
      if (W === this.W && H === this.H && dpr === this.dpr) return;
      this.W = W;
      this.H = H;
      if (dpr !== this.dpr) this.cache.clear();
      this.dpr = dpr;
      for (const c of [this.cBg, this.cMain, this.cLive]) {
        c.width = Math.round(W * dpr);
        c.height = Math.round(H * dpr);
        c.style.width = W + 'px';
        c.style.height = H + 'px';
      }
      // Kullanıcı henüz yakınlaştırıp kaydırmadıysa sayfayı yeni boyuta sığdır
      if (this.view && this.view.auto && TB.app && TB.app.doc) {
        Object.assign(this.view, this.fitView(this.doc.current, this.view.auto === 'width' ? 'width' : 'page'));
        TB.app.ui && TB.app.ui.onViewChange();
      }
      this._updateChrome();
      this.requestRender('all');
    }

    /* ---------- Sayfa yerleşimi ---------- */
    layout() {
      const d = this.doc, pages = d.pages;
      const horiz = d.layout === 'horizontal';
      let sig = pages.length * 7919 + (horiz ? 1 : 2);
      for (const p of pages) {
        const s = M.pageSize(p);
        sig = (sig * 31 + s.w * 3 + s.h) % 1e15;
      }
      if (this._lay && this._lay.sig === sig && this._lay.pages === pages) return this._lay;
      const rects = [];
      let maxW = 0, maxH = 0;
      for (const p of pages) {
        const s = M.pageSize(p);
        maxW = Math.max(maxW, s.w);
        maxH = Math.max(maxH, s.h);
      }
      let pos = 0;
      for (const p of pages) {
        const s = M.pageSize(p);
        if (horiz) {
          rects.push({ x: pos, y: (maxH - s.h) / 2, w: s.w, h: s.h });
          pos += s.w + GAP;
        } else {
          rects.push({ x: (maxW - s.w) / 2, y: pos, w: s.w, h: s.h });
          pos += s.h + GAP;
        }
      }
      const total = horiz ? { w: Math.max(0, pos - GAP), h: maxH } : { w: maxW, h: Math.max(0, pos - GAP) };
      this._lay = { sig, pages, rects, total };
      return this._lay;
    }

    // Bir sayfanın belge içindeki sol üst köşesi (sonsuz tuvalde 0,0)
    origin(i = this.doc.current) {
      if (!this.continuous) return { x: 0, y: 0 };
      const r = this.layout().rects[i];
      return r ? { x: r.x, y: r.y } : { x: 0, y: 0 };
    }

    pageRect(i) {
      if (this.continuous) return this.layout().rects[i];
      const s = M.pageSize(this.doc.pages[i]);
      return { x: 0, y: 0, w: s.w, h: s.h };
    }

    // Ekrandaki noktanın altındaki (ya da en yakın) sayfa
    pageAt(sx, sy) {
      if (!this.continuous) return this.doc.current;
      const [x, y] = this.screenToDoc(sx, sy);
      const rects = this.layout().rects;
      let best = this.doc.current, bd = Infinity;
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        const dx = x < r.x ? r.x - x : x > r.x + r.w ? x - r.x - r.w : 0;
        const dy = y < r.y ? r.y - y : y > r.y + r.h ? y - r.y - r.h : 0;
        const d = dx + dy;
        if (d < bd) {
          bd = d;
          best = i;
          if (!d) break;
        }
      }
      return best;
    }

    /* ---------- Görünüm ---------- */
    setView() {
      const d = this.doc;
      if (this.continuous) {
        if (!d.view) d.view = this.fitView(d.current);
        this.view = d.view;
      } else {
        const p = this.page;
        if (!p.view) p.view = this.fitView(d.current);
        this.view = p.view;
      }
      this.hidden = null;
      this.cache.clear();
      this.viewChanged();
    }

    // Belirli bir sayfaya git (alt alta düzende o sayfaya kaydırır)
    showPage(i) {
      if (!this.continuous) return this.setView();
      const r = this.layout().rects[i];
      if (!r) return;
      const v = this.view;
      const insetTop = 70;
      if (this.doc.layout === 'horizontal') {
        v.tx = 30 - r.x * v.z;
        if (r.w * v.z < this.W) v.tx = (this.W - r.w * v.z) / 2 - r.x * v.z;
        v.ty = (this.H - r.h * v.z) / 2 - r.y * v.z;
      } else {
        v.ty = insetTop - r.y * v.z;
        if (r.w * v.z < this.W) v.tx = (this.W - r.w * v.z) / 2 - r.x * v.z;
      }
      v.auto = false;
      this.clampView();
      this.viewChanged(true);
    }

    fitView(i, mode = 'page') {
      const r = this.pageRect(i) || { x: 0, y: 0, w: M.FRAME.w, h: M.FRAME.h };
      const insetTop = 64, insetBottom = TB.app.ui ? TB.app.ui.toolbarSpace() : 110;
      const availW = this.W - 40, availH = Math.max(100, this.H - insetTop - insetBottom);
      let z = mode === 'width' ? availW / r.w : Math.min(availW / r.w, availH / r.h);
      z = U.clamp(z, MIN_Z, MAX_Z);
      const tx = (this.W - r.w * z) / 2 - r.x * z;
      const ty = mode === 'width' ? insetTop - r.y * z : insetTop + (availH - r.h * z) / 2 - r.y * z;
      return { tx, ty, z, auto: mode === 'width' ? 'width' : 'page' };
    }

    fit(mode) {
      Object.assign(this.view, this.fitView(this.doc.current, mode));
      this.viewChanged(true);
    }

    // Alt alta düzende belgeyi ekrandan tamamen kaçırmayı engelle
    clampView() {
      if (!this.continuous) return;
      const v = this.view, T = this.layout().total;
      const tw = T.w * v.z, th = T.h * v.z;
      v.tx = U.clamp(v.tx, Math.min(this.W * 0.5 - tw, (this.W - tw) / 2), Math.max(this.W * 0.5, (this.W - tw) / 2));
      v.ty = U.clamp(v.ty, Math.min(this.H * 0.5 - th, (this.H - th) / 2), Math.max(this.H * 0.45, (this.H - th) / 2));
    }

    viewChanged(keepCurrent) {
      this.requestRender('all');
      // kaydırınca ekranın ortasındaki sayfa "geçerli sayfa" olur
      if (!keepCurrent && this.continuous && !this._busy()) {
        const i = this.pageAt(this.W / 2, this.H * 0.45);
        if (i !== this.doc.current) TB.app.setCurrentPage(i, true);
      }
      this._updateChrome();
      TB.app.ui && TB.app.ui.onViewChange();
    }

    _busy() {
      for (const s of this.ptrs.values()) if (s.mode === 'tool' || s.mode === 'geo') return true;
      return false;
    }

    screenToDoc(sx, sy) {
      const v = this.view;
      return [(sx - v.tx) / v.z, (sy - v.ty) / v.z];
    }
    docToScreen(x, y) {
      const v = this.view;
      return [x * v.z + v.tx, y * v.z + v.ty];
    }
    // Geçerli sayfanın kendi koordinatları <-> ekran
    toWorld(sx, sy) {
      const o = this.origin();
      const [x, y] = this.screenToDoc(sx, sy);
      return [x - o.x, y - o.y];
    }
    toScreen(x, y) {
      const o = this.origin();
      return this.docToScreen(x + o.x, y + o.y);
    }

    _markZooming() {
      this._zooming = true;
      clearTimeout(this._zt);
      this._zt = setTimeout(() => {
        this._zooming = false;
        this.requestRender('main');
      }, 160);
    }

    zoomAt(sx, sy, factor) {
      const v = this.view;
      const nz = U.clamp(v.z * factor, MIN_Z, MAX_Z);
      const k = nz / v.z;
      v.tx = sx - (sx - v.tx) * k;
      v.ty = sy - (sy - v.ty) * k;
      v.z = nz;
      v.auto = false;
      this._markZooming();
      this.clampView();
      this.viewChanged();
    }
    zoomBy(f) {
      this.zoomAt(this.W / 2, this.H / 2, f);
    }
    panBy(dx, dy) {
      this.view.tx += dx;
      this.view.ty += dy;
      this.view.auto = false;
      this.clampView();
      this.viewChanged();
    }
    // Geçerli sayfanın görünen kısmı (sayfa koordinatlarında)
    visibleWorld() {
      const [x0, y0] = this.toWorld(0, 0);
      const [x1, y1] = this.toWorld(this.W, this.H);
      let r = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      if (this.continuous) {
        // sayfanın dışında kalan boşluğu çıkar
        const s = M.pageSize(this.page);
        const ix = Math.max(r.x, 0), iy = Math.max(r.y, 0);
        const ix1 = Math.min(r.x + r.w, s.w), iy1 = Math.min(r.y + r.h, s.h);
        if (ix1 > ix && iy1 > iy) r = { x: ix, y: iy, w: ix1 - ix, h: iy1 - iy };
      }
      return r;
    }

    /* ---------- Çizim döngüsü ---------- */
    requestRender(what = 'all') {
      if (what === 'all') this.need.bg = this.need.main = this.need.live = true;
      else this.need[what] = true;
      if (!this.raf) this.raf = requestAnimationFrame(() => this._frame());
    }
    invalidate(page) {
      if (page) this.cache.delete(page);
      else this.cache.clear();
      this.requestRender('main');
    }

    _visiblePages() {
      const out = [];
      const v = this.view;
      const rects = this.layout().rects;
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        const sx = r.x * v.z + v.tx, sy = r.y * v.z + v.ty, sw = r.w * v.z, sh = r.h * v.z;
        if (sx + sw < 0 || sy + sh < 0 || sx > this.W || sy > this.H) continue;
        out.push({ i, page: this.doc.pages[i], r, s: { x: sx, y: sy, w: sw, h: sh } });
      }
      return out;
    }

    _frame() {
      this.raf = 0;
      const page = this.page;
      if (!page) return;
      const { dpr, W, H } = this;
      const v = this.view;
      const cont = this.continuous;
      const vis = cont ? this._visiblePages() : null;

      if (this.need.bg) {
        this.need.bg = false;
        const ctx = this.xBg;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (cont) {
          ctx.fillStyle = DESK;
          ctx.fillRect(0, 0, W, H);
          for (const p of vis) {
            const s = p.s;
            ctx.save();
            ctx.shadowColor = 'rgba(0,0,0,0.18)';
            ctx.shadowBlur = 14;
            ctx.shadowOffsetY = 2;
            ctx.fillStyle = p.page.bg.color || '#fff';
            ctx.fillRect(s.x, s.y, s.w, s.h);
            ctx.restore();
            R.drawBackground(ctx, p.page, { tx: s.x, ty: s.y, z: v.z }, W, H, { dpr, rect: s });
            // sayfa numarası
            if (s.h > 60) {
              ctx.fillStyle = 'rgba(60,70,80,0.75)';
              ctx.font = `600 13px ${R.FONT}`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'top';
              const lbl = `${p.i + 1} / ${this.doc.pages.length}`;
              if (this.doc.layout === 'horizontal') ctx.fillText(lbl, s.x + s.w / 2, s.y + s.h + 10);
              else ctx.fillText(lbl, s.x + s.w / 2, s.y + s.h + 14);
            }
            if (p.i === this.doc.current && this.doc.pages.length > 1) {
              ctx.strokeStyle = 'rgba(23,121,94,0.55)';
              ctx.lineWidth = 2;
              ctx.strokeRect(s.x - 1, s.y - 1, s.w + 2, s.h + 2);
            }
          }
        } else {
          R.drawBackground(ctx, page, v, W, H, { dpr });
        }
      }

      if (this.need.main) {
        this.need.main = false;
        const ctx = this.xMain;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, this.cMain.width, this.cMain.height);
        if (cont) {
          for (const p of vis) this._drawPage(ctx, p);
          // görünmeyen sayfaların önbelleğini bırak
          if (this.cache.size > vis.length + 4) {
            const keep = new Set(vis.map((p) => p.page));
            for (const k of this.cache.keys()) if (!keep.has(k)) this.cache.delete(k);
          }
        } else {
          ctx.setTransform(dpr * v.z, 0, 0, dpr * v.z, dpr * v.tx, dpr * v.ty);
          const vr = this.visibleWorld();
          const hidden = this.hidden;
          for (const o of M.visibleObjects(page)) {
            if (hidden && hidden.has(o.id)) continue;
            if (!U.rectsOverlap(R.bbox(o), vr)) continue;
            R.drawObject(ctx, o);
          }
        }
      }

      if (this.need.live) {
        this.need.live = false;
        const ctx = this.xLive;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, this.cLive.width, this.cLive.height);
        const o = this.origin();
        ctx.setTransform(dpr * v.z, 0, 0, dpr * v.z, dpr * (v.tx + o.x * v.z), dpr * (v.ty + o.y * v.z));
        let animate = false;
        for (const t of Object.values(TB.app.tools)) {
          if (t.drawLive) {
            ctx.save();
            if (t.drawLive(ctx, this)) animate = true;
            ctx.restore();
          }
        }
        if (TB.Geo) {
          ctx.save();
          TB.Geo.drawLive(ctx);
          ctx.restore();
        }
        if (animate) this.requestRender('live');
      }
    }

    // Bir sayfanın nesnelerini çiz: mümkünse önbellekten (kaydırma çok hızlı olur)
    _drawPage(ctx, p) {
      const { dpr } = this;
      const z = this.view.z;
      const page = p.page, s = p.s;
      const hidden = p.i === this.doc.current ? this.hidden : null;
      const pw = Math.ceil(p.r.w * z * dpr), ph = Math.ceil(p.r.h * z * dpr);
      const layersSig = page.layers.map((l) => l.id + (l.visible ? 1 : 0)).join(',');
      const objs = page.objects;
      if (pw * ph > CACHE_MAX_PX || pw > 8192 || ph > 8192) {
        // çok büyük yakınlaştırma: yalnızca görünen kısmı doğrudan çiz
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.beginPath();
        ctx.rect(s.x, s.y, s.w, s.h);
        ctx.clip();
        ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * s.x, dpr * s.y);
        const vr = { x: -s.x / z, y: -s.y / z, w: this.W / z, h: this.H / z };
        for (const o of M.visibleObjects(page)) {
          if (hidden && hidden.has(o.id)) continue;
          if (!U.rectsOverlap(R.bbox(o), vr)) continue;
          R.drawObject(ctx, o);
        }
        ctx.restore();
        return;
      }
      let c = this.cache.get(page);
      const same = c && c.objs === objs && c.hidden === hidden && c.layersSig === layersSig && c.dpr === dpr;
      if (!(same && c.z === z)) {
        if (same && this._zooming && Math.abs(c.z / z - 1) < 0.7) {
          // yakınlaştırma sürerken eski çizimi ölçekleyerek göster, bitince yenile
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.drawImage(c.canvas, Math.round(s.x * dpr), Math.round(s.y * dpr), s.w * dpr, s.h * dpr);
          return;
        }
        const canvas = c && c.canvas.width === pw && c.canvas.height === ph ? c.canvas : document.createElement('canvas');
        canvas.width = pw;
        canvas.height = ph;
        const cx = canvas.getContext('2d');
        cx.setTransform(1, 0, 0, 1, 0, 0);
        cx.clearRect(0, 0, pw, ph);
        cx.setTransform(dpr * z, 0, 0, dpr * z, 0, 0);
        for (const o of M.visibleObjects(page)) {
          if (hidden && hidden.has(o.id)) continue;
          R.drawObject(cx, o);
        }
        c = { canvas, objs, hidden, layersSig, z, dpr };
        this.cache.set(page, c);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(c.canvas, Math.round(s.x * dpr), Math.round(s.y * dpr));
    }

    /* ---------- Girdi ---------- */
    _pt(e) {
      const r = this.cLive.getBoundingClientRect();
      const sx = e.clientX - r.left, sy = e.clientY - r.top;
      const [x, y] = this.toWorld(sx, sy);
      return { id: e.pointerId, sx, sy, x, y, type: e.pointerType, pressure: e.pressure, t: performance.now(), tiltX: e.tiltX || 0, tiltY: e.tiltY || 0 };
    }

    _down(e) {
      e.preventDefault();
      const app = TB.app;
      if (app.ui.closeTransient()) {
        this.ptrs.set(e.pointerId, { mode: 'ignore' });
        return;
      }
      if (app.textEditor.isOpen()) {
        app.textEditor.commit();
        this.ptrs.set(e.pointerId, { mode: 'ignore' });
        return;
      }
      try {
        this.cLive.setPointerCapture(e.pointerId);
      } catch (_) { /* yok say */ }
      let p = this._pt(e);

      if (e.pointerType === 'mouse' && (e.button === 1 || e.button === 2)) {
        this.ptrs.set(p.id, { mode: 'pan', lx: p.sx, ly: p.sy });
        return;
      }

      let tool = null;
      const touch = e.pointerType === 'touch';
      if (touch) {
        this.touches.set(p.id, { x: p.sx, y: p.sy });
        if (this.gesture) {
          if (this.touches.size >= 3) this.gesture.n = 3;
          this.ptrs.set(p.id, { mode: 'gesture', touch: true });
          return;
        }
        if (app.settings.gestures && this.touches.size === 2) {
          // İlk parmak yeni konduysa: iki parmak hareketi başlat
          const other = [...this.ptrs.entries()].find(([id, s]) => id !== p.id && s.touch && s.mode === 'tool');
          const otherIgnoredOrRecent = !other || p.t - other[1].t0 < GESTURE_WINDOW;
          if (otherIgnoredOrRecent) {
            if (other) {
              other[1].tool.cancel(other[0]);
              other[1].mode = 'gesture';
            }
            this._startGesture();
            this.ptrs.set(p.id, { mode: 'gesture', touch: true });
            return;
          }
        }
      }
      // Cetvel / iletki gibi ölçü aletleri
      if (TB.Geo && TB.Geo.down(p)) {
        this.ptrs.set(p.id, { mode: 'geo', touch });
        return;
      }
      // Kalemin silgi ucu ya da yan tuşu: silgi
      if (e.pointerType === 'pen' && ((e.buttons & 32) || e.button === 5 || (e.buttons & 2))) tool = app.tools.eraser;
      // basınçlı silgi: kalem ucuna sertçe bastırınca geçici silgi
      if (!tool && e.pointerType === 'pen' && app.settings.pressureEraser && e.pressure >= app.settings.pressureLevel && (app.toolName === 'pen' || app.toolName === 'hl')) tool = app.tools.eraser;
      if (touch && !tool) {
        if (app.settings.penOnly) tool = app.tools.hand; // yalnız kalem yazar, parmak kaydırır
        else {
          const size = Math.max(e.width || 0, e.height || 0);
          if (app.settings.palmErase && size >= app.settings.palmSize) tool = app.tools.palm;
        }
      }
      tool = tool || app.tool;
      // alt alta düzende dokunulan sayfa geçerli sayfa olur
      if (this.continuous && tool !== app.tools.hand && !this._busy()) {
        const i = this.pageAt(p.sx, p.sy);
        if (i !== this.doc.current) {
          app.setCurrentPage(i);
          p = this._pt(e);
        }
      }
      // fosforlu "PDF metni" modunda PDF sayfasında metin işaretleme
      if (tool === app.tools.hl && app.state.hlMode === 'text' && this.page.backdrop && this.page.backdrop.kind === 'pdf') tool = app.tools.textmark;
      if (app.readOnly && tool !== app.tools.hand && tool !== app.tools.laser) tool = app.tools.hand;
      this.ptrs.set(p.id, { mode: 'tool', tool, touch, t0: p.t });
      tool.down(p, e);
    }

    _move(e) {
      const st = this.ptrs.get(e.pointerId);
      if (!st) return;
      e.preventDefault();
      if (e.pointerType === 'touch' && this.touches.has(e.pointerId)) {
        const p = this._pt(e);
        this.touches.set(e.pointerId, { x: p.sx, y: p.sy });
      }
      if (st.mode === 'gesture') {
        this._updateGesture();
        return;
      }
      if (st.mode === 'pan') {
        const p = this._pt(e);
        this.panBy(p.sx - st.lx, p.sy - st.ly);
        st.lx = p.sx;
        st.ly = p.sy;
        return;
      }
      if (st.mode === 'geo') {
        TB.Geo.move(this._pt(e));
        return;
      }
      if (st.mode !== 'tool') return;
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
      if (evs && evs.length > 1) for (const ce of evs) st.tool.move(this._pt(ce), ce);
      else st.tool.move(this._pt(e), e);
    }

    _up(e, cancelled) {
      const st = this.ptrs.get(e.pointerId);
      this.touches.delete(e.pointerId);
      if (!st) return;
      this.ptrs.delete(e.pointerId);
      if (st.mode === 'gesture') {
        const g = this.gesture;
        this.gesture = null;
        for (const [, s] of this.ptrs) if (s.mode === 'gesture') s.mode = 'ignore';
        // İki parmakla dokunma: geri al, üç parmakla dokunma: yinele
        if (g && TB.app.settings.tapUndo && performance.now() - g.t0 < 320 && g.maxMove < 16) {
          Object.assign(this.view, g.v0);
          this.viewChanged(true);
          if (g.n === 3) TB.app.redo();
          else TB.app.undo();
          TB.app.ui.toast(g.n === 3 ? 'Yinelendi' : 'Geri alındı', 900);
        } else this.requestRender('main');
        return;
      }
      if (st.mode === 'geo') {
        TB.Geo.up(this._pt(e));
        return;
      }
      if (st.mode === 'tool') {
        if (cancelled && e.type === 'pointercancel') st.tool.cancel(e.pointerId);
        else st.tool.up(this._pt(e), e);
      }
    }

    _startGesture() {
      const [a, b] = [...this.touches.values()];
      this.gesture = {
        d0: Math.max(10, U.dist(a.x, a.y, b.x, b.y)),
        mx0: (a.x + b.x) / 2,
        my0: (a.y + b.y) / 2,
        v0: { ...this.view },
        t0: performance.now(),
        maxMove: 0,
        n: 2,
      };
    }

    _updateGesture() {
      const g = this.gesture;
      if (!g || this.touches.size < 2) return;
      const [a, b] = [...this.touches.values()];
      const d = Math.max(10, U.dist(a.x, a.y, b.x, b.y));
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      g.maxMove = Math.max(g.maxMove, Math.abs(d - g.d0), U.dist(mx, my, g.mx0, g.my0));
      const z = U.clamp(g.v0.z * (d / g.d0), MIN_Z, MAX_Z);
      const wx = (g.mx0 - g.v0.tx) / g.v0.z, wy = (g.my0 - g.v0.ty) / g.v0.z;
      if (Math.abs(z - this.view.z) > 1e-6) this._markZooming();
      this.view.z = z;
      this.view.tx = mx - wx * z;
      this.view.ty = my - wy * z;
      this.view.auto = false;
      this.clampView();
      this.viewChanged();
    }

    _wheel(e) {
      e.preventDefault();
      const r = this.cLive.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        this.zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0025));
      } else {
        const k = e.deltaMode === 1 ? 30 : e.deltaMode === 2 ? this.H : 1;
        let dx = e.deltaX, dy = e.deltaY;
        if (e.shiftKey || (this.doc.layout === 'horizontal' && !dx)) {
          dx = dy;
          dy = 0;
        }
        this.panBy(-dx * k, -dy * k);
      }
    }

    // Çift tıklama (fare): sayfaya sığdır
    _dbl(e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      if (TB.app.toolName === 'hand') this.fit();
    }
  }

  TB.Board = Board;
})(window.TB);
