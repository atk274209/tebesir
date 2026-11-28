/* Tebeşir — ölçü aletleri: cetvel (kalem kenarına yapışır) ve iletki (açı ölçer) */
(function (TB) {
  'use strict';
  const U = TB.U;
  const CM = 40; // 1 cm = 40 dünya birimi (kareli ve koordinat deseniyle aynı)
  const D2R = Math.PI / 180;

  const G = (TB.Geo = { ruler: null, prot: null, square: null, compass: null, drag: null });
  const board = () => TB.app.board;
  const z = () => board().view.z;
  const live = () => board().requestRender('live');

  const snapAngle = (deg) => {
    const s = Math.round(deg / 15) * 15;
    return Math.abs(deg - s) < 3 ? s : deg;
  };
  const norm360 = (a) => ((a % 360) + 360) % 360;

  /* ---------- Cetvel ---------- */
  const R = {
    frame(r) {
      const c = Math.cos(r.ang * D2R), s = Math.sin(r.ang * D2R);
      return { c, s };
    },
    toLocal(r, x, y) {
      const { c, s } = R.frame(r);
      const dx = x - r.x, dy = y - r.y;
      return { u: dx * c + dy * s, v: -dx * s + dy * c };
    },
    toWorld(r, u, v) {
      const { c, s } = R.frame(r);
      return [r.x + u * c - v * s, r.y + u * s + v * c];
    },
    center(r) {
      return R.toWorld(r, r.len / 2, r.w / 2);
    },
  };

  G.toggleRuler = () => {
    if (G.ruler) G.ruler = null;
    else {
      const vr = board().visibleWorld();
      const k = 1 / z();
      const len = Math.min(vr.w * 0.7, 1100 * k), w = 100 * k;
      G.ruler = { x: vr.x + (vr.w - len) / 2, y: vr.y + vr.h * 0.42, ang: 0, len, w };
    }
    live();
    return !!G.ruler;
  };

  /* ---------- İletki ---------- */
  const P = {
    toLocal(p, x, y) {
      const c = Math.cos(p.ang * D2R), s = Math.sin(p.ang * D2R);
      const dx = x - p.x, dy = y - p.y;
      return { u: dx * c + dy * s, v: -dx * s + dy * c };
    },
    toWorld(p, u, v) {
      const c = Math.cos(p.ang * D2R), s = Math.sin(p.ang * D2R);
      return [p.x + u * c - v * s, p.y + u * s + v * c];
    },
  };

  G.toggleProtractor = () => {
    if (G.prot) G.prot = null;
    else {
      const vr = board().visibleWorld();
      const r = Math.min(vr.h * 0.38, 330 / z());
      G.prot = { x: vr.x + vr.w / 2, y: vr.y + vr.h * 0.62, ang: 0, r, arm: 60 };
    }
    live();
    return !!G.prot;
  };

  /* ---------- Gönye (45° veya 30°–60°) ---------- */
  const SQ = {
    verts(q) {
      const H = q.type === 45 ? q.L : q.L * Math.tan(30 * D2R);
      return [P.toWorld(q, 0, 0), P.toWorld(q, q.L, 0), P.toWorld(q, 0, -H)];
    },
    centroid(q) {
      const v = SQ.verts(q);
      return [(v[0][0] + v[1][0] + v[2][0]) / 3, (v[0][1] + v[1][1] + v[2][1]) / 3];
    },
  };

  G.toggleSquare = (type) => {
    if (G.square && G.square.type === type) G.square = null;
    else {
      const vr = board().visibleWorld();
      const L = Math.min(vr.w * 0.45, 560 / z());
      G.square = { x: vr.x + vr.w * 0.3, y: vr.y + vr.h * 0.75, ang: 0, L, type };
    }
    live();
    return !!G.square;
  };

  const hitSquare = (x, y) => {
    const q = G.square;
    if (!q) return null;
    const k = 1 / z();
    const { u, v } = P.toLocal(q, x, y);
    if (U.dist(u, v, q.L + 30 * k, 0) < 24 * k) return 'rotate';
    if (U.dist(u, v, -28 * k, 28 * k) < 22 * k) return 'close';
    const V = SQ.verts(q);
    const poly = [V[0][0], V[0][1], V[1][0], V[1][1], V[2][0], V[2][1]];
    if (!U.pointInPoly(x, y, poly)) return null;
    for (let i = 0; i < 3; i++) {
      const a = V[i], b = V[(i + 1) % 3];
      if (U.distToSeg(x, y, a[0], a[1], b[0], b[1]) < 16 * k) return null; // kenar şeridi: kalemle çizilebilsin
    }
    return 'move';
  };

  /* ---------- Pergel ---------- */
  const CP = {
    dir(c) {
      return [Math.cos(c.ang * D2R), Math.sin(c.ang * D2R)];
    },
    tip(c) {
      const [dx, dy] = CP.dir(c);
      return [c.x + dx * c.r, c.y + dy * c.r];
    },
    ext(c) {
      const [dx, dy] = CP.dir(c);
      const k = 1 / z();
      return [c.x + dx * (c.r + 44 * k), c.y + dy * (c.r + 44 * k)];
    },
    apex(c) {
      const [dx, dy] = CP.dir(c);
      const h = Math.max(c.r * 0.45, 60 / z());
      return [c.x + (dx * c.r) / 2 + dy * h, c.y + (dy * c.r) / 2 - dx * h];
    },
    close(c) {
      const [ax, ay] = CP.apex(c);
      const [dx, dy] = CP.dir(c);
      const k = 1 / z();
      return [ax + dy * 40 * k, ay - dx * 40 * k];
    },
  };

  G.toggleCompass = () => {
    if (G.compass) G.compass = null;
    else {
      const vr = board().visibleWorld();
      G.compass = { x: vr.x + vr.w / 2, y: vr.y + vr.h * 0.55, r: 3 * CM * Math.max(1, 1 / z()), ang: 0 };
    }
    live();
    return !!G.compass;
  };

  const hitCompass = (x, y) => {
    const c = G.compass;
    if (!c) return null;
    const k = 1 / z();
    const near = (p, r) => U.dist(x, y, p[0], p[1]) < r * k;
    if (near(CP.ext(c), 24)) return 'radius';
    if (near(CP.tip(c), 24)) return 'draw';
    if (near(CP.close(c), 20)) return 'close';
    if (near([c.x, c.y], 26) || near(CP.apex(c), 26)) return 'move';
    return null;
  };

  /* ---------- İsabet testi ---------- */
  const hitRuler = (x, y) => {
    const r = G.ruler;
    if (!r) return null;
    const k = 1 / z();
    const { u, v } = R.toLocal(r, x, y);
    if (u < -4 * k || u > r.len + 4 * k || v < -4 * k || v > r.w + 4 * k) return null;
    const band = Math.min(16 * k, r.w * 0.2);
    if (U.dist(u, v, 30 * k, r.w / 2) < 24 * k) return 'close';
    if (U.dist(u, v, r.len - 30 * k, r.w / 2) < 26 * k) return 'rotate';
    if (v < band || v > r.w - band) return null; // kenar şeridi: kalemle çizilebilsin
    return 'move';
  };

  const hitProt = (x, y) => {
    const p = G.prot;
    if (!p) return null;
    const k = 1 / z();
    const { u, v } = P.toLocal(p, x, y);
    const d = Math.hypot(u, v);
    // kol tutamacı
    const aa = p.arm * D2R;
    const hu = Math.cos(aa) * (p.r + 26 * k), hv = -Math.sin(aa) * (p.r + 26 * k);
    if (U.dist(u, v, hu, hv) < 26 * k) return 'arm';
    if (v > 8 * k || d > p.r + 4 * k) return null;
    if (U.dist(u, v, p.r - 30 * k, -22 * k) < 24 * k) return 'rotate';
    if (U.dist(u, v, -p.r + 30 * k, -22 * k) < 24 * k) return 'close';
    return 'move';
  };

  G.down = (pt) => {
    let what = null, obj = null;
    for (const [name, fn] of [['compass', hitCompass], ['prot', hitProt], ['square', hitSquare], ['ruler', hitRuler]]) {
      what = fn(pt.x, pt.y);
      if (what) {
        obj = name;
        break;
      }
    }
    if (!what) return false;
    if (what === 'close') {
      G[obj] = null;
      G.drag = null;
      live();
      return true;
    }
    const o = G[obj];
    const d = { obj, what, id: pt.id, x0: pt.x, y0: pt.y, o0: { ...o } };
    if (what === 'draw') {
      d.a0 = o.ang;
      d.prev = o.ang;
      d.total = 0;
    }
    if (what === 'rotate') {
      const [cx, cy] = obj === 'ruler' ? R.center(o) : obj === 'square' ? SQ.centroid(o) : [o.x, o.y];
      d.cx = cx;
      d.cy = cy;
      d.a0 = Math.atan2(pt.y - cy, pt.x - cx) / D2R;
    }
    G.drag = d;
    live();
    return true;
  };

  G.move = (pt) => {
    const d = G.drag;
    if (!d || d.id !== pt.id) return;
    const o = G[d.obj];
    if (!o) return;
    if (d.what === 'move') {
      o.x = d.o0.x + (pt.x - d.x0);
      o.y = d.o0.y + (pt.y - d.y0);
    } else if (d.what === 'rotate') {
      const a = Math.atan2(pt.y - d.cy, pt.x - d.cx) / D2R;
      const ang = snapAngle(norm360(d.o0.ang + a - d.a0));
      if (d.obj === 'ruler' || d.obj === 'square') {
        // merkez etrafında döndür
        const tmp = { ...d.o0, ang };
        const [cx1, cy1] = d.obj === 'ruler' ? R.center(tmp) : SQ.centroid(tmp);
        o.ang = ang;
        o.x = d.o0.x + (d.cx - cx1);
        o.y = d.o0.y + (d.cy - cy1);
      } else o.ang = ang;
    } else if (d.what === 'radius') {
      const k = 1 / z();
      o.r = Math.max(12 * k, U.dist(o.x, o.y, pt.x, pt.y) - 44 * k);
      // yarıçapı 1 mm'ye yuvarla
      o.r = Math.round(o.r / (CM / 10)) * (CM / 10) || o.r;
      o.ang = Math.atan2(pt.y - o.y, pt.x - o.x) / D2R;
    } else if (d.what === 'draw') {
      const a = Math.atan2(pt.y - o.y, pt.x - o.x) / D2R;
      let delta = a - d.prev;
      delta = ((delta + 540) % 360) - 180;
      d.total = U.clamp(d.total + delta, -360, 360);
      d.prev = a;
      o.ang = d.a0 + d.total;
    } else if (d.what === 'arm') {
      const { u, v } = P.toLocal(o, pt.x, pt.y);
      let a = Math.atan2(-v, u) / D2R;
      if (a < -90) a += 360;
      a = U.clamp(a, 0, 180);
      const r1 = Math.round(a);
      o.arm = Math.abs(a - r1) < 0.6 ? r1 : a;
    }
    live();
  };

  G.arcPoints = (c, a0, total) => {
    const pts = [];
    const n = Math.max(2, Math.ceil(Math.abs(total) / 1.5));
    for (let i = 0; i <= n; i++) {
      const a = (a0 + (total * i) / n) * D2R;
      pts.push(c.x + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r);
    }
    return pts;
  };

  G.up = (pt) => {
    const d = G.drag;
    if (d && d.id === pt.id) {
      G.drag = null;
      if (d.what === 'draw' && Math.abs(d.total) > 2 && G.compass) {
        const app = TB.app, st = app.state;
        const o = { id: U.uid(), type: 'stroke', color: st.color, width: app.strokeWidth(st.widths.pen), pts: G.arcPoints(G.compass, d.a0, d.total) };
        const page = board().page;
        TB.M.commit(page, [...page.objects, o]);
        board().requestRender('main');
      }
    }
    live();
  };

  /* ---------- Kalemi cetvele yapıştır ---------- */
  // Kalem cetvel kenarına yakın başlarsa çizgi kenar boyunca dümdüz gider.
  G.snap = (x, y, width) => G.snapRuler(x, y, width) || G.snapSquare(x, y, width);

  G.snapSquare = (x, y, width) => {
    const q = G.square;
    if (!q) return null;
    const k = 1 / z();
    const V = SQ.verts(q);
    const [cx, cy] = SQ.centroid(q);
    const half = (width || 0) / 2;
    let best = null;
    for (let i = 0; i < 3; i++) {
      const a = V[i], b = V[(i + 1) % 3];
      const L = U.dist(a[0], a[1], b[0], b[1]);
      const dx = (b[0] - a[0]) / L, dy = (b[1] - a[1]) / L;
      let nx = -dy, ny = dx;
      if ((cx - a[0]) * nx + (cy - a[1]) * ny > 0) {
        nx = -nx;
        ny = -ny;
      }
      const sd = (x - a[0]) * nx + (y - a[1]) * ny; // dışarı doğru pozitif
      const t = (x - a[0]) * dx + (y - a[1]) * dy;
      if (sd > -16 * k && sd < 26 * k && t > -20 * k && t < L + 20 * k && (!best || Math.abs(sd) < best.d))
        best = { d: Math.abs(sd), x0: a[0] + nx * half, y0: a[1] + ny * half, dx, dy };
    }
    return best;
  };

  G.snapRuler = (x, y, width) => {
    const r = G.ruler;
    if (!r) return null;
    const k = 1 / z();
    const { u, v } = R.toLocal(r, x, y);
    if (u < -20 * k || u > r.len + 20 * k) return null;
    const { c, s } = R.frame(r);
    const half = (width || 0) / 2;
    let off = null;
    if (v > -26 * k && v < 16 * k) off = -half; // üst kenar
    else if (v > r.w - 16 * k && v < r.w + 26 * k) off = r.w + half; // alt kenar
    if (off == null) return null;
    const [x0, y0] = R.toWorld(r, 0, off);
    return { x0, y0, dx: c, dy: s };
  };
  G.project = (sn, x, y) => {
    const t = (x - sn.x0) * sn.dx + (y - sn.y0) * sn.dy;
    return [sn.x0 + t * sn.dx, sn.y0 + t * sn.dy];
  };

  /* ---------- Çizim ---------- */
  const font = (px) => `${px}px ${TB.R.FONT}`;

  const drawKnob = (ctx, x, y, k, icon) => {
    ctx.beginPath();
    ctx.arc(x, y, 19 * k, 0, Math.PI * 2);
    ctx.fillStyle = icon === 'close' ? 'rgba(198,40,40,0.9)' : 'rgba(23,121,94,0.92)';
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.5 * k;
    ctx.beginPath();
    if (icon === 'close') {
      ctx.moveTo(x - 6 * k, y - 6 * k);
      ctx.lineTo(x + 6 * k, y + 6 * k);
      ctx.moveTo(x + 6 * k, y - 6 * k);
      ctx.lineTo(x - 6 * k, y + 6 * k);
    } else {
      ctx.arc(x, y, 8 * k, -0.3, Math.PI * 1.4);
      ctx.moveTo(x + 8 * k * Math.cos(-0.3), y + 8 * k * Math.sin(-0.3));
      ctx.lineTo(x + 8 * k * Math.cos(-0.3) + 5 * k, y + 8 * k * Math.sin(-0.3) - 2 * k);
    }
    ctx.stroke();
  };

  const drawRuler = (ctx) => {
    const r = G.ruler;
    const k = 1 / z();
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.rotate(r.ang * D2R);
    ctx.shadowColor = 'rgba(0,0,0,0.25)';
    ctx.shadowBlur = 10;
    ctx.fillStyle = 'rgba(250,252,255,0.82)';
    ctx.fillRect(0, 0, r.len, r.w);
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(30,50,70,0.55)';
    ctx.lineWidth = 1.2 * k;
    ctx.strokeRect(0, 0, r.len, r.w);
    // ölçek
    const m = 14 * k;
    const mm = CM / 10;
    const showMM = mm / k >= 3;
    ctx.strokeStyle = 'rgba(20,30,40,0.85)';
    ctx.fillStyle = 'rgba(20,30,40,0.9)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = font(13 * k);
    ctx.beginPath();
    const total = Math.floor((r.len - 2 * m) / mm);
    let labelEvery = 1;
    while ((CM * labelEvery) / k < 26) labelEvery++;
    for (let i = 0; i <= total; i++) {
      const isCm = i % 10 === 0, isHalf = i % 5 === 0;
      if (!isCm && !showMM) continue;
      const u = m + i * mm;
      const L = isCm ? 22 * k : isHalf ? 15 * k : 9 * k;
      ctx.moveTo(u, 0);
      ctx.lineTo(u, L);
      ctx.moveTo(u, r.w);
      ctx.lineTo(u, r.w - L * 0.6);
      if (isCm && (i / 10) % labelEvery === 0) ctx.fillText(String(i / 10), u, 25 * k);
    }
    ctx.lineWidth = 1 * k;
    ctx.stroke();
    // açı göstergesi
    const ang = Math.round(((r.ang + 180) % 360) - 180);
    ctx.font = font(15 * k);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(23,121,94,0.95)';
    ctx.fillText((ang === 0 ? 0 : -ang) + '°', r.len / 2, r.w * 0.66);
    ctx.restore();
    const [cxL, cyL] = R.toWorld(r, 30 * k, r.w / 2);
    const [cxR, cyR] = R.toWorld(r, r.len - 30 * k, r.w / 2);
    drawKnob(ctx, cxL, cyL, k, 'close');
    drawKnob(ctx, cxR, cyR, k, 'rotate');
  };

  const drawProt = (ctx) => {
    const p = G.prot;
    const k = 1 / z();
    const r = p.r;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.ang * D2R);
    ctx.shadowColor = 'rgba(0,0,0,0.25)';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(0, 0, r, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = 'rgba(250,252,255,0.8)';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(30,50,70,0.6)';
    ctx.lineWidth = 1.2 * k;
    ctx.stroke();
    // derece çizgileri
    const step1 = (r * D2R) / k >= 3;
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(20,30,40,0.85)';
    for (let a = 0; a <= 180; a++) {
      const is10 = a % 10 === 0, is5 = a % 5 === 0;
      if (!is5 && !step1) continue;
      const L = is10 ? 22 * k : is5 ? 14 * k : 8 * k;
      const ca = Math.cos(a * D2R), sa = -Math.sin(a * D2R);
      ctx.moveTo(ca * r, sa * r);
      ctx.lineTo(ca * (r - L), sa * (r - L));
    }
    ctx.lineWidth = 1 * k;
    ctx.stroke();
    ctx.fillStyle = 'rgba(20,30,40,0.9)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let a = 0; a <= 180; a += 10) {
      const ca = Math.cos(a * D2R), sa = -Math.sin(a * D2R);
      ctx.font = font(13 * k);
      ctx.fillText(String(a), ca * (r - 36 * k), sa * (r - 36 * k));
      ctx.font = font(10.5 * k);
      ctx.fillStyle = 'rgba(80,90,100,0.85)';
      ctx.fillText(String(180 - a), ca * (r - 56 * k), sa * (r - 56 * k));
      ctx.fillStyle = 'rgba(20,30,40,0.9)';
    }
    // taban ve merkez
    ctx.beginPath();
    ctx.moveTo(-r, 0);
    ctx.lineTo(r, 0);
    ctx.moveTo(0, -12 * k);
    ctx.lineTo(0, 4 * k);
    ctx.strokeStyle = 'rgba(20,30,40,0.9)';
    ctx.lineWidth = 1.5 * k;
    ctx.stroke();
    // ölçüm kolu
    const aa = p.arm * D2R;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(aa) * (r + 14 * k), -Math.sin(aa) * (r + 14 * k));
    ctx.strokeStyle = 'rgba(229,57,53,0.95)';
    ctx.lineWidth = 2.5 * k;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 46 * k, -aa, 0);
    ctx.strokeStyle = 'rgba(229,57,53,0.6)';
    ctx.lineWidth = 2 * k;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(Math.cos(aa) * (r + 26 * k), -Math.sin(aa) * (r + 26 * k), 16 * k, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(229,57,53,0.95)';
    ctx.fill();
    // okuma
    const val = Math.round(p.arm * 10) / 10;
    ctx.font = `700 ${24 * k}px ${TB.R.FONT}`;
    ctx.fillStyle = 'rgba(229,57,53,1)';
    ctx.fillText(val + '°', 0, -r * 0.38);
    ctx.restore();
    const [lx, ly] = P.toWorld(p, -r + 30 * k, -22 * k);
    const [rx, ry] = P.toWorld(p, r - 30 * k, -22 * k);
    drawKnob(ctx, lx, ly, k, 'close');
    drawKnob(ctx, rx, ry, k, 'rotate');
  };

  const drawSquare = (ctx) => {
    const q = G.square;
    const k = 1 / z();
    const H = q.type === 45 ? q.L : q.L * Math.tan(30 * D2R);
    ctx.save();
    ctx.translate(q.x, q.y);
    ctx.rotate(q.ang * D2R);
    ctx.shadowColor = 'rgba(0,0,0,0.25)';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(q.L, 0);
    ctx.lineTo(0, -H);
    ctx.closePath();
    ctx.fillStyle = 'rgba(250,252,255,0.8)';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(30,50,70,0.6)';
    ctx.lineWidth = 1.2 * k;
    ctx.stroke();
    // cm ölçekleri (iki dik kenar)
    ctx.beginPath();
    const mm = CM / 10, showMM = mm / k >= 3;
    for (let i = 0; i * mm <= q.L - 4 * k; i++) {
      if (i % 10 && !showMM) continue;
      const L = i % 10 === 0 ? 18 * k : i % 5 === 0 ? 12 * k : 7 * k;
      ctx.moveTo(i * mm, 0);
      ctx.lineTo(i * mm, -L);
    }
    for (let i = 0; i * mm <= H - 4 * k; i++) {
      if (i % 10 && !showMM) continue;
      const L = i % 10 === 0 ? 18 * k : i % 5 === 0 ? 12 * k : 7 * k;
      ctx.moveTo(0, -i * mm);
      ctx.lineTo(L, -i * mm);
    }
    ctx.strokeStyle = 'rgba(20,30,40,0.85)';
    ctx.lineWidth = 1 * k;
    ctx.stroke();
    ctx.fillStyle = 'rgba(20,30,40,0.9)';
    ctx.font = font(12 * k);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    let every = 1;
    while ((CM * every) / k < 24) every++;
    for (let c = every; c * CM <= q.L - 10 * k; c += every) ctx.fillText(String(c), c * CM, -34 * k);
    // köşe açıları
    ctx.font = `700 ${15 * k}px ${TB.R.FONT}`;
    ctx.fillStyle = 'rgba(23,121,94,0.95)';
    ctx.textBaseline = 'middle';
    const b = q.type === 45 ? 45 : 30, c2 = q.type === 45 ? 45 : 60;
    ctx.fillText('90°', 52 * k, -40 * k);
    ctx.fillText(b + '°', q.L - 70 * k, -16 * k);
    ctx.fillText(c2 + '°', 22 * k, -H + (q.type === 45 ? 70 : 46) * k);
    ctx.restore();
    const [rx, ry] = P.toWorld(q, q.L + 30 * k, 0);
    const [cx, cy] = P.toWorld(q, -28 * k, 28 * k);
    drawKnob(ctx, cx, cy, k, 'close');
    drawKnob(ctx, rx, ry, k, 'rotate');
  };

  const drawCompass = (ctx) => {
    const c = G.compass;
    const k = 1 / z();
    const d = G.drag && G.drag.obj === 'compass' ? G.drag : null;
    const st = TB.app.state;
    // çizilecek daire (kesikli)
    ctx.save();
    ctx.setLineDash([6 * k, 6 * k]);
    ctx.strokeStyle = 'rgba(37,99,235,0.35)';
    ctx.lineWidth = 1.5 * k;
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    // çizilmekte olan yay
    if (d && d.what === 'draw' && Math.abs(d.total) > 0.5) {
      const pts = G.arcPoints(c, d.a0, d.total);
      ctx.beginPath();
      ctx.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
      ctx.strokeStyle = st.color;
      ctx.lineWidth = TB.app.strokeWidth(st.widths.pen);
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    const [tx, ty] = CP.tip(c), [ax, ay] = CP.apex(c), [ex, ey] = CP.ext(c);
    // bacaklar
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(90,100,112,0.95)';
    ctx.lineWidth = 7 * k;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(c.x, c.y);
    ctx.moveTo(ax, ay);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    // iğne
    ctx.beginPath();
    ctx.arc(c.x, c.y, 6 * k, 0, Math.PI * 2);
    ctx.fillStyle = '#37474f';
    ctx.fill();
    // kalem ucu
    ctx.beginPath();
    ctx.arc(tx, ty, 13 * k, 0, Math.PI * 2);
    ctx.fillStyle = st.color === '#ffffff' ? '#cfd8dc' : st.color;
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3 * k;
    ctx.stroke();
    // tepe
    ctx.beginPath();
    ctx.arc(ax, ay, 14 * k, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(23,121,94,0.95)';
    ctx.fill();
    // yarıçap tutamacı
    ctx.beginPath();
    ctx.arc(ex, ey, 17 * k, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(37,99,235,0.92)';
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.5 * k;
    const [dx, dy] = CP.dir(c);
    ctx.beginPath();
    ctx.moveTo(ex - dx * 8 * k, ey - dy * 8 * k);
    ctx.lineTo(ex + dx * 8 * k, ey + dy * 8 * k);
    ctx.stroke();
    // yarıçap yazısı
    const [cx2, cy2] = CP.close(c);
    drawKnob(ctx, cx2, cy2, k, 'close');
    ctx.font = `700 ${16 * k}px ${TB.R.FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = 'r = ' + (Math.round((c.r / CM) * 10) / 10).toString().replace('.', ',') + ' cm';
    ctx.lineWidth = 4 * k;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.strokeText(label, (c.x + tx) / 2, (c.y + ty) / 2 + 22 * k);
    ctx.fillStyle = 'rgba(37,99,235,1)';
    ctx.fillText(label, (c.x + tx) / 2, (c.y + ty) / 2 + 22 * k);
  };

  // Geçerli sayfa değişince aletler ekranda yerinde kalsın
  G.shift = (dx, dy) => {
    for (const k of ['ruler', 'prot', 'square', 'compass']) {
      const o = G[k];
      if (o) {
        o.x += dx;
        o.y += dy;
      }
    }
  };

  G.drawLive = (ctx) => {
    if (G.ruler) drawRuler(ctx);
    if (G.square) drawSquare(ctx);
    if (G.prot) drawProt(ctx);
    if (G.compass) drawCompass(ctx);
    return false;
  };
})(window.TB);
