/* Tebeşir — araçlar: kalem, fosforlu, silgi, şekil, metin, seçim, bant, lazer, kaydırma */
(function (TB) {
  'use strict';
  const U = TB.U, R = TB.R, M = TB.M;
  const app = () => TB.app;
  const board = () => TB.app.board;
  const live = () => board().requestRender('live');
  const TAP_PX = 8, TAP_MS = 350;

  const addObject = (o) => {
    const page = board().page;
    M.commit(page, [...page.objects, o]);
    board().requestRender('main');
  };

  /* ---------- Kalem & Fosforlu ---------- */
  class PenTool {
    constructor(hl) {
      this.hl = hl;
      this.active = new Map();
    }
    down(p) {
      const st = app().state;
      const pen = this.hl ? null : st.penType || 'ballpoint';
      const base = app().strokeWidth(this.hl ? st.widths.hl : st.widths.pen);
      const s = {
        pts: [p.x, p.y],
        color: this.hl ? st.hlColor : st.color,
        width: base,
        base,
        pen,
        alpha: this.hl ? null : st.penAlpha,
        ws: pen === 'fountain' || pen === 'calligraphy' ? [base * (pen === 'fountain' ? this._pressK(p) : 0.6)] : null,
        hue0: pen === 'rainbow' ? Math.floor(Math.random() * 360) : null,
        lt: p.t,
        shape: null,
        sx: p.sx, sy: p.sy, t0: p.t, moved: 0, timer: 0,
      };
      // cetvel kenarına yakın başladıysa dümdüz çiz
      const sn = TB.Geo && TB.Geo.snap(p.x, p.y, s.width);
      if (sn) {
        s.snap = sn;
        s.ws = null;
        const [x, y] = TB.Geo.project(sn, p.x, p.y);
        s.pts = [x, y, x, y];
      }
      this.active.set(p.id, s);
      if (!sn) this._still(p.id);
      live();
    }
    move(p) {
      const s = this.active.get(p.id);
      if (!s) return;
      if (s.shape) {
        // Şekil tanındı: parmak kalkana kadar tutulan köşe sürüklenir (açılar ayarlanır)
        this._editShape(s, p.x, p.y);
        live();
        return;
      }
      if (s.snap) {
        const [x, y] = TB.Geo.project(s.snap, p.x, p.y);
        s.moved = Math.max(s.moved, U.dist(s.pts[0], s.pts[1], x, y) * board().view.z);
        s.pts[2] = x;
        s.pts[3] = y;
        live();
        return;
      }
      const n = s.pts.length;
      const lx = s.pts[n - 2], ly = s.pts[n - 1];
      const z = board().view.z;
      const d = U.dist(lx, ly, p.x, p.y) * z;
      if (d < 0.8) return;
      s.pts.push(p.x, p.y);
      if (s.ws) {
        const prev = s.ws[s.ws.length - 1];
        let target;
        if (s.pen === 'fountain') {
          // basınç varsa basınca, yoksa hıza göre: hızlı yazınca incelir
          const dt = Math.max(1, p.t - s.lt);
          const speed = d / dt; // px/ms
          target = p.type === 'pen' && p.pressure > 0 && p.pressure !== 0.5 ? s.base * this._pressK(p) : s.base * U.clamp(1.35 - speed * 0.35, 0.4, 1.4);
          s.ws.push(prev * 0.65 + target * 0.35);
        } else {
          // kaligrafi: 45° kesik uç, yön değişince kalınlık değişir
          const ang = Math.atan2(p.y - ly, p.x - lx);
          target = s.base * (0.2 + 0.8 * Math.abs(Math.sin(ang + Math.PI / 4)));
          s.ws.push(prev * 0.5 + target * 0.5);
        }
      }
      s.lt = p.t;
      s.moved += d;
      if (d > 1.5) this._still(p.id);
      live();
    }
    _pressK(p) {
      return p.type === 'pen' && p.pressure > 0 ? U.clamp(0.35 + p.pressure * 1.3, 0.35, 1.6) : 1;
    }
    _still(id) {
      if (!app().state.smartShape) return;
      const s = this.active.get(id);
      clearTimeout(s.timer);
      s.timer = setTimeout(() => {
        if (this.active.get(id) !== s || s.shape || s.moved < 25) return;
        const r = TB.Shapes.recognize(s.pts);
        if (!r) return;
        if (this.hl && r.kind !== 'line') return;
        // dikdörtgen de köşesinden yamultulabilsin diye çokgene çevrilir
        const shp = r.kind === 'rect' ? { kind: 'polygon', pts: R.shapePoly(r).slice() } : { ...r, pts: r.pts ? r.pts.slice() : undefined };
        const n = s.pts.length;
        const cx = s.pts[n - 2], cy = s.pts[n - 1];
        if (shp.kind === 'polygon') {
          let best = 0, bd = Infinity;
          for (let i = 0; i < shp.pts.length; i += 2) {
            const d = U.dist(cx, cy, shp.pts[i], shp.pts[i + 1]);
            if (d < bd) { bd = d; best = i; }
          }
          s.edit = { type: 'vertex', i: best };
        } else if (shp.kind === 'line') {
          s.edit = { type: 'end', which: U.dist(cx, cy, shp.x1, shp.y1) < U.dist(cx, cy, shp.x2, shp.y2) ? 1 : 2 };
        } else if (shp.kind === 'ellipse') {
          const ex = (shp.x1 + shp.x2) / 2, ey = (shp.y1 + shp.y2) / 2;
          s.edit = { type: 'scale', ex, ey, rx: Math.abs(shp.x2 - shp.x1) / 2, ry: Math.abs(shp.y2 - shp.y1) / 2, d0: Math.max(1, U.dist(ex, ey, cx, cy)) };
        }
        s.shape = shp;
        live();
      }, 550);
    }
    _editShape(s, x, y) {
      const e = s.edit, shp = s.shape;
      if (!e) return;
      if (e.type === 'vertex') {
        shp.pts[e.i] = x;
        shp.pts[e.i + 1] = y;
      } else if (e.type === 'end') {
        shp['x' + e.which] = x;
        shp['y' + e.which] = y;
      } else if (e.type === 'scale') {
        const k = U.dist(e.ex, e.ey, x, y) / e.d0;
        shp.x1 = e.ex - e.rx * k;
        shp.x2 = e.ex + e.rx * k;
        shp.y1 = e.ey - e.ry * k;
        shp.y2 = e.ey + e.ry * k;
      }
    }
    up(p) {
      const s = this.active.get(p.id);
      if (!s) return;
      this.active.delete(p.id);
      clearTimeout(s.timer);
      if (s.moved < TAP_PX && p.t - s.t0 < TAP_MS && app().toggleTapeAt(s.pts[0], s.pts[1])) {
        live();
        return;
      }
      addObject(this._toObject(s));
      live();
    }
    _toObject(s) {
      if (s.shape) {
        if (this.hl) return { id: U.uid(), type: 'stroke', hl: true, color: s.color, width: s.width, pts: [s.shape.x1, s.shape.y1, s.shape.x2, s.shape.y2] };
        const o = { id: U.uid(), type: 'shape', ...s.shape, color: s.color, width: s.width, fill: false };
        if (o.pts) o.pts = o.pts.slice();
        else delete o.pts;
        return o;
      }
      const o = { id: U.uid(), type: 'stroke', color: s.color, width: s.width, pts: s.pts.map((v) => Math.round(v * 10) / 10) };
      if (this.hl) o.hl = true;
      if (s.pen && s.pen !== 'ballpoint') o.pen = s.pen;
      if (s.alpha != null && s.alpha < 1) o.alpha = s.alpha;
      if (s.hue0 != null) o.hue0 = s.hue0;
      if (s.ws && s.ws.length === s.pts.length / 2) {
        o.ws = s.ws.map((w) => Math.round(w * 100) / 100);
        o.width = Math.max(...o.ws);
      }
      if (TB.Audio && TB.Audio.recording()) o.rec = TB.Audio.stamp();
      return o;
    }
    cancel(id) {
      const s = this.active.get(id);
      if (s) clearTimeout(s.timer);
      this.active.delete(id);
      live();
    }
    drawLive(ctx) {
      for (const s of this.active.values()) R.drawObject(ctx, this._toObject(s));
    }
  }

  /* ---------- Silgi ---------- */
  const splitStroke = (o, cx, cy, r) => {
    const src = o.pts, sw = o.ws;
    const step = Math.max(0.5, r / 3);
    const dense = [src[0], src[1]];
    const dws = sw ? [sw[0]] : null;
    for (let i = 2; i < src.length; i += 2) {
      const x0 = src[i - 2], y0 = src[i - 1], x1 = src[i], y1 = src[i + 1];
      const L = U.dist(x0, y0, x1, y1);
      const k = Math.ceil(L / step);
      for (let j = 1; j <= k; j++) {
        dense.push(x0 + ((x1 - x0) * j) / k, y0 + ((y1 - y0) * j) / k);
        if (dws) dws.push(sw[i / 2 - 1] + ((sw[i / 2] - sw[i / 2 - 1]) * j) / k);
      }
    }
    const out = [];
    let run = [], rw = [];
    const lim = r + o.width / 2;
    const flush = () => {
      if (run.length >= 4) {
        const n = { ...o, id: U.uid(), pts: run };
        if (dws) n.ws = rw;
        out.push(n);
      }
      run = [];
      rw = [];
    };
    for (let i = 0; i < dense.length; i += 2) {
      const inside = U.dist(dense[i], dense[i + 1], cx, cy) <= lim;
      if (inside) flush();
      else {
        run.push(dense[i], dense[i + 1]);
        if (dws) rw.push(dws[i / 2]);
      }
    }
    flush();
    return out;
  };

  class EraserTool {
    constructor(palm) {
      this.palm = palm;
      this.active = new Map();
      this.work = null;
    }
    _radius(e) {
      if (this.palm) {
        const s = Math.max((e && e.width) || 0, (e && e.height) || 0);
        return U.clamp(s * 0.7, 30, 110) / board().view.z;
      }
      return app().state.widths.eraser / board().view.z;
    }
    down(p, e) {
      const page = board().page;
      if (!this.palm && app().state.eraserMode === 'lasso') {
        // alan silgi: çevrilen yerdeki her şey silinir
        if (!this.lasso) this.lasso = { id: p.id, pts: [p.x, p.y] };
        live();
        return;
      }
      if (!this.work) {
        this.page = page;
        this.before = page.objects;
        this.work = page.objects.slice();
        page.objects = this.work;
        this.changed = false;
      }
      const a = { x: p.x, y: p.y, r: this._radius(e) };
      this.active.set(p.id, a);
      this._erase(p.x, p.y, a.r);
      live();
    }
    move(p) {
      if (this.lasso) {
        if (this.lasso.id === p.id) this.lasso.pts.push(p.x, p.y);
        live();
        return;
      }
      const a = this.active.get(p.id);
      if (!a) return;
      const L = U.dist(a.x, a.y, p.x, p.y);
      const k = Math.max(1, Math.ceil(L / (a.r / 2)));
      for (let i = 1; i <= k; i++) this._erase(a.x + ((p.x - a.x) * i) / k, a.y + ((p.y - a.y) * i) / k, a.r);
      a.x = p.x;
      a.y = p.y;
      live();
    }
    _erase(x, y, r) {
      const mode = this.palm ? 'partial' : app().state.eraserMode;
      let changed = false;
      const out = [];
      for (const o of this.work) {
        if ((o.type !== 'stroke' && o.type !== 'shape') || !M.editable(this.page, o) || !R.hit(o, x, y, r)) {
          out.push(o);
          continue;
        }
        changed = true;
        if (mode === 'partial' && o.type === 'stroke') out.push(...splitStroke(o, x, y, r));
      }
      if (changed) {
        this.changed = true;
        this.work = out;
        this.page.objects = out;
        board().requestRender('main');
      }
    }
    up(p) {
      if (this.lasso) {
        if (this.lasso.id !== p.id) return;
        const poly = this.lasso.pts;
        this.lasso = null;
        const page = board().page;
        if (poly.length >= 6) {
          const keep = page.objects.filter((o) => {
            if (!M.editable(page, o)) return true;
            const b = R.bbox(o);
            if (U.pointInPoly(b.x + b.w / 2, b.y + b.h / 2, poly)) return false;
            if (o.type === 'stroke') {
              let c = 0;
              for (let i = 0; i < o.pts.length; i += 2) if (U.pointInPoly(o.pts[i], o.pts[i + 1], poly)) c++;
              return c / (o.pts.length / 2) <= 0.5;
            }
            return true;
          });
          if (keep.length !== page.objects.length) {
            M.commit(page, keep);
            board().requestRender('main');
          }
        }
        live();
        return;
      }
      this.active.delete(p.id);
      if (this.active.size) return live();
      this._finish();
    }
    cancel(id) {
      this.up({ id });
    }
    _finish() {
      if (!this.work) return;
      const page = this.page;
      if (this.changed) M.commit(page, this.work, this.before);
      else page.objects = this.before;
      this.work = null;
      this.page = null;
      board().requestRender('main');
      live();
    }
    drawLive(ctx, b) {
      if (this.lasso) {
        const L = this.lasso.pts;
        ctx.beginPath();
        ctx.moveTo(L[0], L[1]);
        for (let i = 2; i < L.length; i += 2) ctx.lineTo(L[i], L[i + 1]);
        ctx.closePath();
        ctx.fillStyle = 'rgba(229,57,53,0.1)';
        ctx.fill();
        ctx.setLineDash([8 / b.view.z, 6 / b.view.z]);
        ctx.lineWidth = 2 / b.view.z;
        ctx.strokeStyle = '#e53935';
        ctx.stroke();
      }
      for (const a of this.active.values()) {
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fill();
        ctx.lineWidth = 1.5 / b.view.z;
        ctx.strokeStyle = 'rgba(60,60,60,0.8)';
        ctx.stroke();
      }
    }
  }

  /* ---------- Sürükleyerek çizilen dikdörtgen tabanlı araçlar ---------- */
  class DragTool {
    constructor() {
      this.s = null;
    }
    down(p) {
      if (this.s) return;
      this.s = { id: p.id, x1: p.x, y1: p.y, x2: p.x, y2: p.y, t0: p.t, sx: p.sx, sy: p.sy, moved: 0 };
      live();
    }
    move(p) {
      const s = this.s;
      if (!s || s.id !== p.id) return;
      s.x2 = p.x;
      s.y2 = p.y;
      s.moved = Math.max(s.moved, U.dist(s.sx, s.sy, p.sx, p.sy));
      this.adjust && this.adjust(s);
      live();
    }
    up(p) {
      const s = this.s;
      if (!s || s.id !== p.id) return;
      this.s = null;
      if (s.moved < TAP_PX) {
        if (p.t - s.t0 < TAP_MS * 2) app().toggleTapeAt(s.x1, s.y1);
        live();
        return;
      }
      const o = this.build(s);
      if (o) addObject(o);
      live();
    }
    cancel(id) {
      if (this.s && this.s.id === id) this.s = null;
      live();
    }
    drawLive(ctx) {
      if (this.s && this.s.moved >= TAP_PX) {
        const o = this.build(this.s);
        if (o) R.drawObject(ctx, o);
      }
    }
  }

  class ShapeTool extends DragTool {
    adjust(s) {
      const k = app().state.shapeKind;
      if (k === 'line' || k === 'arrow' || k === 'darrow') {
        const ang = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
        const deg = (ang * 180) / Math.PI;
        const snap = Math.round(deg / 45) * 45;
        if (Math.abs(deg - snap) < 4) {
          const L = U.dist(s.x1, s.y1, s.x2, s.y2);
          const a = (snap * Math.PI) / 180;
          s.x2 = s.x1 + Math.cos(a) * L;
          s.y2 = s.y1 + Math.sin(a) * L;
        }
      }
    }
    build(s) {
      const st = app().state;
      return {
        id: U.uid(), type: 'shape', kind: st.shapeKind,
        x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2,
        color: st.color, width: app().strokeWidth(st.widths.shape), fill: st.shapeFill, dash: st.shapeDash,
        ...(st.shapeKind === 'table' ? { rows: st.tableRows, cols: st.tableCols } : null),
      };
    }
  }

  // Köşe sayısı seçilen düzgün çokgen: sürükleyerek boyutu verilir, tabanı yatay durur
  const regularPolygon = (cx, cy, r, n) => {
    const pts = [];
    for (let k = 0; k < n; k++) {
      const a = Math.PI / 2 + Math.PI / n + (2 * Math.PI * k) / n;
      pts.push(Math.round((cx + Math.cos(a) * r) * 10) / 10, Math.round((cy + Math.sin(a) * r) * 10) / 10);
    }
    return pts;
  };
  TB.regularPolygon = regularPolygon;

  class PolygonTool extends DragTool {
    build(s) {
      const st = app().state;
      const r = U.dist(s.x1, s.y1, s.x2, s.y2);
      if (r * board().view.z < 6) return null;
      return {
        id: U.uid(), type: 'shape', kind: 'polygon', pts: regularPolygon(s.x1, s.y1, r, st.polyN || 3),
        color: st.color, width: app().strokeWidth(st.widths.shape), fill: st.shapeFill, dash: st.shapeDash,
      };
    }
  }

  class TapeTool extends DragTool {
    build(s) {
      const r = U.normRect(s.x1, s.y1, s.x2, s.y2);
      if (r.w < 4 || r.h < 4) return null;
      return { id: U.uid(), type: 'tape', x: r.x, y: r.y, w: r.w, h: r.h, color: app().state.tapeColor, revealed: false };
    }
  }

  /* ---------- Lazer ---------- */
  class LaserTool {
    constructor() {
      this.trails = [];
      this.active = new Map();
    }
    down(p) {
      const tr = { pts: [{ x: p.x, y: p.y, t: p.t }], sx: p.sx, sy: p.sy, t0: p.t, moved: 0 };
      this.active.set(p.id, tr);
      this.trails.push(tr);
      live();
    }
    move(p) {
      const tr = this.active.get(p.id);
      if (!tr) return;
      tr.pts.push({ x: p.x, y: p.y, t: p.t });
      tr.moved = Math.max(tr.moved, U.dist(tr.sx, tr.sy, p.sx, p.sy));
      live();
    }
    up(p) {
      const tr = this.active.get(p.id);
      this.active.delete(p.id);
      if (tr && tr.moved < TAP_PX && p.t - tr.t0 < TAP_MS) app().toggleTapeAt(tr.pts[0].x, tr.pts[0].y);
      live();
    }
    cancel(id) {
      this.active.delete(id);
    }
    drawLive(ctx, b) {
      const now = performance.now();
      const LIFE = 900;
      const z = b.view.z;
      let alive = false;
      this.trails = this.trails.filter((tr) => {
        const held = [...this.active.values()].includes(tr);
        tr.pts = tr.pts.filter((q) => held || now - q.t < LIFE);
        if (held) {
          // tutulurken eski noktaları yavaşça sil
          while (tr.pts.length > 2 && now - tr.pts[0].t > LIFE) tr.pts.shift();
        }
        return tr.pts.length > 0 || held;
      });
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const tr of this.trails) {
        const pts = tr.pts;
        if (!pts.length) continue;
        alive = true;
        ctx.shadowColor = 'rgba(255,40,40,0.9)';
        ctx.shadowBlur = 14;
        for (let i = 1; i < pts.length; i++) {
          const age = now - pts[i].t;
          const a = Math.max(0, 1 - age / LIFE);
          ctx.strokeStyle = `rgba(255,50,50,${a})`;
          ctx.lineWidth = (6 * (0.4 + 0.6 * a)) / z;
          ctx.beginPath();
          ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
          ctx.lineTo(pts[i].x, pts[i].y);
          ctx.stroke();
        }
        const last = pts[pts.length - 1];
        ctx.fillStyle = 'rgba(255,60,60,0.95)';
        ctx.beginPath();
        ctx.arc(last.x, last.y, 7 / z, 0, Math.PI * 2);
        ctx.fill();
      }
      return alive;
    }
  }

  /* ---------- Kaydırma (el) ---------- */
  class HandTool {
    constructor() {
      this.active = new Map();
    }
    down(p) {
      this.active.set(p.id, { lx: p.sx, ly: p.sy, sx: p.sx, sy: p.sy, t0: p.t, x: p.x, y: p.y, moved: 0 });
    }
    move(p) {
      const a = this.active.get(p.id);
      if (!a) return;
      board().panBy(p.sx - a.lx, p.sy - a.ly);
      a.lx = p.sx;
      a.ly = p.sy;
      a.moved = Math.max(a.moved, U.dist(a.sx, a.sy, p.sx, p.sy));
    }
    up(p) {
      const a = this.active.get(p.id);
      this.active.delete(p.id);
      if (a && a.moved < TAP_PX && p.t - a.t0 < TAP_MS) app().toggleTapeAt(a.x, a.y);
    }
    cancel(id) {
      this.active.delete(id);
    }
  }

  /* ---------- Metin ---------- */
  class TextTool {
    constructor() {
      this.s = null;
    }
    down(p) {
      this.s = { id: p.id, x: p.x, y: p.y, sx: p.sx, sy: p.sy };
    }
    move() {}
    up(p) {
      const s = this.s;
      this.s = null;
      if (!s || s.id !== p.id) return;
      const page = board().page;
      const hit = R.topHit(page.objects, s.x, s.y, 6 / board().view.z, (o) => o.type === 'text' && M.editable(page, o));
      if (hit) app().textEditor.open(hit);
      else app().textEditor.open(null, s.x, s.y);
    }
    cancel() {
      this.s = null;
    }
  }

  /* ---------- Seçim (kement) ---------- */
  class SelectTool {
    constructor() {
      this.sel = new Set();
      this.s = null;
      this.lastTap = { t: 0, id: null };
      this.clipboard = null;
    }
    get page() {
      return board().page;
    }
    selected() {
      return this.page.objects.filter((o) => this.sel.has(o.id));
    }
    box() {
      const objs = this.selected();
      return objs.length ? R.bboxAll(objs) : null;
    }
    clear() {
      if (!this.sel.size && !this.s) return;
      this.sel.clear();
      this.s = null;
      board().hidden = null;
      board().requestRender('main');
      live();
      app().ui.updateSelectionBar();
    }
    setSelection(ids) {
      this.sel = new Set(ids);
      live();
      app().ui.updateSelectionBar();
    }
    _handle(box) {
      const z = board().view.z;
      const pad = 8 / z;
      return { x: box.x + box.w + pad, y: box.y + box.h + pad };
    }
    _rotHandle(box) {
      const z = board().view.z;
      return { x: box.x + box.w / 2, y: box.y - 44 / z };
    }
    // Tek bir çokgen / çizgi seçiliyse köşeleri tek tek sürüklenebilir
    _vertexTarget() {
      if (this.sel.size !== 1) return null;
      const o = this.selected()[0];
      if (!o || o.type !== 'shape' || o.kind === 'ellipse' || o.kind === 'table') return null;
      return o;
    }
    _vertices(o) {
      if (o.kind === 'line' || o.kind === 'arrow' || o.kind === 'darrow') return [[o.x1, o.y1], [o.x2, o.y2]];
      const poly = R.shapePoly(o), out = [];
      for (let i = 0; i < poly.length; i += 2) out.push([poly[i], poly[i + 1]]);
      return out;
    }
    _setVertex(o, i, x, y) {
      if (o.kind === 'line' || o.kind === 'arrow' || o.kind === 'darrow') {
        return i === 0 ? { ...o, x1: x, y1: y } : { ...o, x2: x, y2: y };
      }
      const pts = R.shapePoly(o).slice();
      pts[i * 2] = x;
      pts[i * 2 + 1] = y;
      const n = { ...o, kind: 'polygon', pts };
      delete n.x1; delete n.y1; delete n.x2; delete n.y2;
      return n;
    }
    // Taşınan seçimin kenarı / ortası sayfanın ortasına ya da başka nesnelere hizalanınca yapışır
    _snapMove(s) {
      s.guides = null;
      if (!app().settings.guides) return;
      const page = this.page, z = board().view.z, tol = 7 / z;
      if (!s.box0) s.box0 = this.box();
      const b = s.box0;
      if (!b) return;
      if (!s.targets) {
        const size = M.pageSize(page);
        const xs = [0, size.w / 2, size.w], ys = [0, size.h / 2, size.h];
        for (const o of page.objects) {
          if (this.sel.has(o.id)) continue;
          const r = R.bbox(o);
          xs.push(r.x, r.x + r.w / 2, r.x + r.w);
          ys.push(r.y, r.y + r.h / 2, r.y + r.h);
        }
        s.targets = { xs, ys };
      }
      const pick = (vals, cands) => {
        let best = null;
        for (const v of vals) for (const c of cands) {
          const d = c - v;
          if (Math.abs(d) < tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: c };
        }
        return best;
      };
      const mx = [b.x + s.dx, b.x + b.w / 2 + s.dx, b.x + b.w + s.dx];
      const my = [b.y + s.dy, b.y + b.h / 2 + s.dy, b.y + b.h + s.dy];
      const gx = pick(mx, s.targets.xs), gy = pick(my, s.targets.ys);
      if (gx) s.dx += gx.d;
      if (gy) s.dy += gy.d;
      if (gx || gy) s.guides = { x: gx && gx.at, y: gy && gy.at };
    }
    _xf(o, s) {
      if (s.mode === 'vertex') return this._setVertex(o, s.i, s.x, s.y);
      if (s.mode === 'rotate') return R.rotate(o, s.ang, s.cx, s.cy);
      return R.transform(o, s.dx, s.dy, s.s, s.ax, s.ay);
    }
    down(p) {
      if (this.s) return;
      const z = board().view.z;
      const box = this.box();
      if (box) {
        const vt = this._vertexTarget();
        if (vt) {
          const vs = this._vertices(vt);
          for (let i = 0; i < vs.length; i++) {
            if (U.dist(p.x, p.y, vs[i][0], vs[i][1]) * z < 22) {
              this.s = { id: p.id, mode: 'vertex', i, x: vs[i][0], y: vs[i][1], ox: vs[i][0] - p.x, oy: vs[i][1] - p.y, moved: 0, sx: p.sx, sy: p.sy };
              board().hidden = new Set(this.sel);
              board().requestRender('main');
              app().ui.updateSelectionBar(true);
              return;
            }
          }
        }
        const rh = this._rotHandle(box);
        if (U.dist(p.x, p.y, rh.x, rh.y) * z < 28) {
          const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
          this.s = { id: p.id, mode: 'rotate', cx, cy, a0: Math.atan2(p.y - cy, p.x - cx), ang: 0, dx: 0, dy: 0, s: 1 };
          board().hidden = new Set(this.sel);
          board().requestRender('main');
          app().ui.updateSelectionBar(true);
          return;
        }
        const h = this._handle(box);
        if (U.dist(p.x, p.y, h.x, h.y) * z < 30) {
          this.s = { id: p.id, mode: 'scale', ax: box.x, ay: box.y, hx: h.x, hy: h.y, s: 1, dx: 0, dy: 0 };
          board().hidden = new Set(this.sel);
          board().requestRender('main');
          app().ui.updateSelectionBar(true);
          return;
        }
        if (U.inRect(p.x, p.y, box, 10 / z)) {
          this.s = { id: p.id, mode: 'move', x0: p.x, y0: p.y, dx: 0, dy: 0, s: 1, ax: 0, ay: 0, t0: p.t, sx: p.sx, sy: p.sy, moved: 0 };
          board().hidden = new Set(this.sel);
          board().requestRender('main');
          app().ui.updateSelectionBar(true);
          return;
        }
      }
      this.sel.clear();
      app().ui.updateSelectionBar();
      this.s = { id: p.id, mode: 'lasso', pts: [p.x, p.y], sx: p.sx, sy: p.sy, t0: p.t, moved: 0 };
      live();
    }
    move(p) {
      const s = this.s;
      if (!s || s.id !== p.id) return;
      if (s.mode === 'lasso') {
        s.pts.push(p.x, p.y);
        s.moved = Math.max(s.moved, U.dist(s.sx, s.sy, p.sx, p.sy));
      } else if (s.mode === 'move') {
        s.dx = p.x - s.x0;
        s.dy = p.y - s.y0;
        s.moved = Math.max(s.moved, U.dist(s.sx, s.sy, p.sx, p.sy));
        this._snapMove(s);
      } else if (s.mode === 'vertex') {
        s.x = p.x + s.ox;
        s.y = p.y + s.oy;
        s.moved = Math.max(s.moved, U.dist(s.sx, s.sy, p.sx, p.sy));
      } else if (s.mode === 'rotate') {
        let deg = ((Math.atan2(p.y - s.cy, p.x - s.cx) - s.a0) * 180) / Math.PI;
        deg = ((deg + 540) % 360) - 180;
        const snap = Math.round(deg / 15) * 15;
        s.ang = Math.abs(deg - snap) < 3 ? snap : deg;
      } else if (s.mode === 'scale') {
        const num = p.x - s.ax + (p.y - s.ay);
        const den = s.hx - s.ax + (s.hy - s.ay);
        s.s = U.clamp(num / den, 0.05, 50);
      }
      live();
      app().ui.updateSelectionBar(true);
    }
    up(p) {
      const s = this.s;
      if (!s || s.id !== p.id) return;
      this.s = null;
      const page = this.page;
      if (s.mode === 'lasso') {
        const z = board().view.z;
        if (s.moved < TAP_PX) {
          const hit = R.topHit(page.objects, s.pts[0], s.pts[1], 8 / z, (o) => M.editable(page, o));
          if (hit) {
            const now = p.t;
            if (hit.type === 'text' && this.lastTap.id === hit.id && now - this.lastTap.t < 450) {
              this.clear();
              app().textEditor.open(hit);
              return;
            }
            this.lastTap = { t: now, id: hit.id };
            this.setSelection([hit.id]);
          } else this.clear();
          live();
          return;
        }
        const poly = s.pts;
        const ids = [];
        for (const o of page.objects) {
          if (!M.editable(page, o)) continue;
          const b = R.bbox(o);
          let inside = U.pointInPoly(b.x + b.w / 2, b.y + b.h / 2, poly);
          if (!inside && o.type === 'stroke') {
            let c = 0;
            for (let i = 0; i < o.pts.length; i += 2) if (U.pointInPoly(o.pts[i], o.pts[i + 1], poly)) c++;
            inside = c / (o.pts.length / 2) > 0.5;
          }
          if (inside) ids.push(o.id);
        }
        this.setSelection(ids);
        live();
        return;
      }
      // taşı / ölçekle
      board().hidden = null;
      const moved = s.mode === 'move' || s.mode === 'vertex' ? s.moved >= (s.mode === 'vertex' ? 2 : TAP_PX) : s.mode === 'rotate' ? Math.abs(s.ang) > 0.5 : Math.abs(s.s - 1) > 0.001;
      if (moved) {
        const next = page.objects.map((o) => (this.sel.has(o.id) ? this._xf(o, s) : o));
        M.commit(page, next);
      } else if (s.mode === 'move') {
        // seçili metne ikinci dokunuş: düzenle
        const objs = this.selected();
        if (objs.length === 1 && objs[0].type === 'text' && p.t - s.t0 < TAP_MS) {
          const t = objs[0];
          this.clear();
          app().textEditor.open(t);
          return;
        }
      }
      board().requestRender('main');
      live();
      app().ui.updateSelectionBar();
    }
    cancel(id) {
      if (this.s && this.s.id === id) {
        this.s = null;
        board().hidden = null;
        board().requestRender('main');
        live();
      }
    }
    drawLive(ctx, b) {
      const z = b.view.z;
      const s = this.s;
      if (s && s.mode === 'lasso') {
        ctx.beginPath();
        ctx.moveTo(s.pts[0], s.pts[1]);
        for (let i = 2; i < s.pts.length; i += 2) ctx.lineTo(s.pts[i], s.pts[i + 1]);
        ctx.closePath();
        ctx.fillStyle = 'rgba(37,99,235,0.08)';
        ctx.fill();
        ctx.setLineDash([8 / z, 6 / z]);
        ctx.lineWidth = 2 / z;
        ctx.strokeStyle = '#2563eb';
        ctx.stroke();
        return false;
      }
      if (!this.sel.size) return false;
      let objs = this.selected();
      if (!objs.length) return false;
      if (s) {
        objs = objs.map((o) => this._xf(o, s));
        for (const o of objs) R.drawObject(ctx, o);
        if (s.guides) {
          const size = M.pageSize(this.page);
          ctx.save();
          ctx.strokeStyle = '#ec4899';
          ctx.lineWidth = 1.5 / z;
          ctx.setLineDash([6 / z, 4 / z]);
          ctx.beginPath();
          if (s.guides.x != null) { ctx.moveTo(s.guides.x, -1e5); ctx.lineTo(s.guides.x, Math.max(size.h, 1e5)); }
          if (s.guides.y != null) { ctx.moveTo(-1e5, s.guides.y); ctx.lineTo(Math.max(size.w, 1e5), s.guides.y); }
          ctx.stroke();
          ctx.restore();
        }
      }
      // köşe tutamaçları
      const vt = this._vertexTarget();
      if (vt) {
        const shown = s ? this._xf(vt, s) : vt;
        for (const [vx, vy] of this._vertices(shown)) {
          ctx.beginPath();
          ctx.arc(vx, vy, 11 / z, 0, Math.PI * 2);
          ctx.fillStyle = '#fff';
          ctx.fill();
          ctx.lineWidth = 3 / z;
          ctx.strokeStyle = '#2563eb';
          ctx.stroke();
        }
        if (s && s.mode === 'vertex') return false;
      }
      const box = U.padRect(R.bboxAll(objs), 6 / z);
      ctx.setLineDash([8 / z, 6 / z]);
      ctx.lineWidth = 2 / z;
      ctx.strokeStyle = '#2563eb';
      ctx.strokeRect(box.x, box.y, box.w, box.h);
      ctx.setLineDash([]);
      // ölçek tutamacı
      const hx = box.x + box.w + 2 / z, hy = box.y + box.h + 2 / z;
      ctx.beginPath();
      ctx.arc(hx, hy, 13 / z, 0, Math.PI * 2);
      ctx.fillStyle = '#2563eb';
      ctx.fill();
      ctx.lineWidth = 3 / z;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(hx - 5 / z, hy - 5 / z);
      ctx.lineTo(hx + 5 / z, hy + 5 / z);
      ctx.moveTo(hx + 5 / z, hy - 1 / z);
      ctx.lineTo(hx + 5 / z, hy + 5 / z);
      ctx.lineTo(hx - 1 / z, hy + 5 / z);
      ctx.lineWidth = 2 / z;
      ctx.stroke();
      // döndürme tutamacı
      const rx = box.x + box.w / 2, ry = box.y - 38 / z;
      ctx.beginPath();
      ctx.moveTo(rx, box.y);
      ctx.lineTo(rx, ry + 13 / z);
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 2 / z;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(rx, ry, 13 / z, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(rx, ry, 6 / z, -0.4, Math.PI * 1.3);
      ctx.stroke();
      if (s && s.mode === 'rotate') {
        ctx.font = `700 ${16 / z}px ${R.FONT}`;
        ctx.fillStyle = '#2563eb';
        ctx.textAlign = 'center';
        ctx.fillText(Math.round(-s.ang) + '°', rx, ry - 22 / z);
      }
      return false;
    }

    /* Seçim işlemleri */
    deleteSel() {
      if (!this.sel.size) return;
      const page = this.page;
      M.commit(page, page.objects.filter((o) => !this.sel.has(o.id)));
      this.clear();
    }
    duplicateSel() {
      const objs = this.selected();
      if (!objs.length) return;
      const off = 30 / board().view.z;
      const copies = objs.map((o) => ({ ...R.transform(o, off, off), id: U.uid() }));
      const page = this.page;
      M.commit(page, [...page.objects, ...copies]);
      this.setSelection(copies.map((o) => o.id));
      board().requestRender('main');
    }
    recolorSel(color) {
      if (!this.sel.size) return;
      const page = this.page;
      M.commit(page, page.objects.map((o) => (this.sel.has(o.id) && o.type !== 'image' ? { ...o, color } : o)));
      board().requestRender('main');
      live();
    }
    orderSel(front) {
      if (!this.sel.size) return;
      const page = this.page;
      const a = page.objects.filter((o) => this.sel.has(o.id));
      const b = page.objects.filter((o) => !this.sel.has(o.id));
      M.commit(page, front ? [...b, ...a] : [...a, ...b]);
      board().requestRender('main');
    }
    copySel() {
      const objs = this.selected();
      if (objs.length) this.clipboard = JSON.parse(JSON.stringify(objs));
      return objs.length;
    }
    paste() {
      if (!this.clipboard || !this.clipboard.length) return false;
      const box = R.bboxAll(this.clipboard);
      const vr = board().visibleWorld();
      const dx = vr.x + vr.w / 2 - (box.x + box.w / 2), dy = vr.y + vr.h / 2 - (box.y + box.h / 2);
      const copies = this.clipboard.map((o) => ({ ...R.transform(o, dx, dy), id: U.uid() }));
      const page = this.page;
      M.commit(page, [...page.objects, ...copies]);
      app().setTool('select');
      this.setSelection(copies.map((o) => o.id));
      board().requestRender('main');
      return true;
    }
  }

  TB.createTools = () => ({
    pen: new PenTool(false),
    hl: new PenTool(true),
    eraser: new EraserTool(false),
    palm: new EraserTool(true),
    shape: new ShapeTool(),
    text: new TextTool(),
    select: new SelectTool(),
    tape: new TapeTool(),
    laser: new LaserTool(),
    hand: new HandTool(),
    stamp: new TB.Stamps.Tool(),
    polygon: new PolygonTool(),
    capture: new TB.Insert.CaptureTool(),
    textmark: new TB.Sidebar.TextMarkTool(),
    flash: TB.Sidebar.flashTool,
  });
})(window.TB);
