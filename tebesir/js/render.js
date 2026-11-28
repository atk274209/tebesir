/* Tebeşir — nesne çizimi, sınır kutuları, isabet testi, arka planlar */
(function (TB) {
  'use strict';
  const U = TB.U;
  const R = (TB.R = {});

  R.FONT = '"Noto Sans", "Ubuntu", "DejaVu Sans", "Segoe UI", Arial, sans-serif';
  R.LINE_H = 1.25;

  const pathCache = new WeakMap();
  const bboxCache = new WeakMap();
  const measureCtx = document.createElement('canvas').getContext('2d');

  const requestAll = () => {
    const b = TB.app && TB.app.board;
    if (!b) return;
    b.cache && b.cache.clear();
    b.requestRender('all');
  };

  /* ---------- Görsel önbelleği ---------- */
  const imgCache = new Map();
  R.img = (src) => {
    let e = imgCache.get(src);
    if (!e) {
      const img = new Image();
      e = { img, ok: false };
      img.onload = () => {
        e.ok = true;
        requestAll();
        TB.app && TB.app.ui && TB.app.ui.refreshThumbs();
      };
      img.src = src;
      imgCache.set(src, e);
    }
    return e.ok ? e.img : null;
  };
  R.imgReady = (src) =>
    new Promise((res) => {
      const e = imgCache.get(src);
      if (e && e.ok) return res(e.img);
      R.img(src);
      const img = imgCache.get(src).img;
      if (img.complete && img.naturalWidth) return res(img);
      img.addEventListener('load', () => res(img), { once: true });
      img.addEventListener('error', () => res(null), { once: true });
    });

  /* ---------- PDF arka planları ---------- */
  const pdfDocs = new Map();
  const bdCache = new Map(); // key -> {canvas, scale, pending}
  const BD_MAX = 14;

  // PDF'ler, verisinin kendisine göre önbelleğe alınır: açık olmayan bir dersin
  // (ör. Derslerim'de küçük resmi çizilen) PDF'i de bulunabilsin
  const pdfByData = new WeakMap();
  R.getPdf = (assetId, doc) => {
    const d = doc || TB.app.doc;
    const a = d && d.assets[assetId];
    if (!a || !window.pdfjsLib) return Promise.reject(new Error('PDF bulunamadı'));
    if (!doc || doc === TB.app.doc) {
      let p = pdfDocs.get(assetId);
      if (!p) {
        p = window.pdfjsLib.getDocument({ data: a.data.slice(), isEvalSupported: false }).promise;
        pdfDocs.set(assetId, p);
      }
      return p;
    }
    let p = pdfByData.get(a.data);
    if (!p) {
      p = window.pdfjsLib.getDocument({ data: a.data.slice(), isEvalSupported: false }).promise;
      pdfByData.set(a.data, p);
    }
    return p;
  };
  R.forgetPdfs = () => {
    pdfDocs.clear();
    bdCache.clear();
  };

  const renderPdfPage = async (b, scale, doc) => {
    const pdf = await R.getPdf(b.asset, doc);
    const pg = await pdf.getPage(b.page);
    const vp1 = pg.getViewport({ scale: 1 });
    const baseW = ((b.rot || 0) % 180) ? b.h : b.w; // döndürülmemiş genişlik
    const k = (baseW / vp1.width) * scale;
    const vp = pg.getViewport({ scale: k });
    const c = document.createElement('canvas');
    c.width = Math.ceil(vp.width);
    c.height = Math.ceil(vp.height);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    // 'print' amacı, pdf.js'in requestAnimationFrame beklemesini önler:
    // pencere arka plandayken (ör. dışa aktarma sırasında) işlem takılmaz.
    await pg.render({ canvasContext: ctx, viewport: vp, intent: 'print' }).promise;
    return c;
  };

  // want: dünya birimi başına piksel
  R.backdrop = (b, want = 1) => {
    if (!b) return null;
    if (b.kind === 'image') return R.img(b.src);
    const key = b.asset + ':' + b.page;
    let target = want <= 1.1 ? 1 : want <= 2.1 ? 2 : 3;
    while (target > 1 && b.w * b.h * target * target > 18e6) target--;
    let e = bdCache.get(key);
    if (e) {
      bdCache.delete(key);
      bdCache.set(key, e);
    }
    if (!e || (e.scale < target && !e.pending)) {
      const prev = e;
      e = { canvas: prev ? prev.canvas : null, scale: prev ? prev.scale : 0, pending: true };
      bdCache.set(key, e);
      renderPdfPage(b, target)
        .then((c) => {
          e.canvas = c;
          e.scale = target;
          e.pending = false;
          requestAll();
          TB.app && TB.app.ui && TB.app.ui.refreshThumbs();
        })
        .catch((err) => {
          console.error(err);
          e.pending = false;
          e.failed = true;
        });
      while (bdCache.size > BD_MAX) bdCache.delete(bdCache.keys().next().value);
    }
    return e.canvas;
  };

  R.backdropAsync = async (b, scale, doc) => {
    if (!b) return null;
    if (b.kind === 'image') return R.imgReady(b.src);
    return renderPdfPage(b, scale, doc);
  };

  /* ---------- Yollar ---------- */
  R.strokePath = (o) => {
    let p = pathCache.get(o);
    if (p) return p;
    p = new Path2D();
    const pts = o.pts;
    const n = pts.length / 2;
    if (n === 1) {
      p.moveTo(pts[0], pts[1]);
      p.lineTo(pts[0] + 0.01, pts[1]);
    } else if (n === 2) {
      p.moveTo(pts[0], pts[1]);
      p.lineTo(pts[2], pts[3]);
    } else {
      p.moveTo(pts[0], pts[1]);
      for (let i = 1; i < n - 1; i++) {
        const x = pts[i * 2], y = pts[i * 2 + 1];
        const mx = (x + pts[i * 2 + 2]) / 2, my = (y + pts[i * 2 + 3]) / 2;
        p.quadraticCurveTo(x, y, mx, my);
      }
      p.lineTo(pts[(n - 1) * 2], pts[(n - 1) * 2 + 1]);
    }
    pathCache.set(o, p);
    return p;
  };

  // Değişken kalınlıklı çizgi: kenar çizgileri hesaplanıp içi doldurulur
  R.varPath = (o) => {
    let p = pathCache.get(o);
    if (p) return p;
    p = new Path2D();
    const pts = o.pts, ws = o.ws, n = pts.length / 2;
    if (n < 2) {
      p.arc(pts[0], pts[1], (ws[0] || o.width) / 2, 0, Math.PI * 2);
      pathCache.set(o, p);
      return p;
    }
    const L = [], Rr = [];
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      let dx = pts[b * 2] - pts[a * 2], dy = pts[b * 2 + 1] - pts[a * 2 + 1];
      const d = Math.hypot(dx, dy) || 1;
      dx /= d;
      dy /= d;
      const w = (ws[i] != null ? ws[i] : o.width) / 2;
      L.push(pts[i * 2] - dy * w, pts[i * 2 + 1] + dx * w);
      Rr.push(pts[i * 2] + dy * w, pts[i * 2 + 1] - dx * w);
    }
    p.moveTo(L[0], L[1]);
    for (let i = 1; i < n; i++) p.lineTo(L[i * 2], L[i * 2 + 1]);
    for (let i = n - 1; i >= 0; i--) p.lineTo(Rr[i * 2], Rr[i * 2 + 1]);
    p.closePath();
    // yuvarlak uçlar
    p.moveTo(pts[0] + ws[0] / 2, pts[1]);
    p.arc(pts[0], pts[1], ws[0] / 2, 0, Math.PI * 2);
    const e = (n - 1) * 2;
    p.moveTo(pts[e] + ws[n - 1] / 2, pts[e + 1]);
    p.arc(pts[e], pts[e + 1], ws[n - 1] / 2, 0, Math.PI * 2);
    pathCache.set(o, p);
    return p;
  };

  // Kurşun kalem dokusu (renk başına bir kez üretilir)
  const pencilCache = new Map();
  R.pencilPattern = (ctx, color) => {
    let pat = pencilCache.get(color);
    if (pat) return pat;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    const m = /^#?([0-9a-f]{6})$/i.exec(color || '');
    const n = m ? parseInt(m[1], 16) : 0x333333;
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const img = x.createImageData(64, 64);
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < img.data.length; i += 4) {
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = 90 + rnd() * 165;
    }
    x.putImageData(img, 0, 0);
    pat = ctx.createPattern(c, 'repeat');
    pencilCache.set(color, pat);
    return pat;
  };

  // Gökkuşağı kalemi: renk çizgi boyunca değişir
  R.drawRainbow = (ctx, o) => {
    const pts = o.pts, n = pts.length / 2;
    let hue = o.hue0 || 0, acc = 0;
    if (n < 2) {
      ctx.fillStyle = `hsl(${hue},85%,52%)`;
      ctx.beginPath();
      ctx.arc(pts[0], pts[1], o.width / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    for (let i = 1; i < n; i++) {
      const x0 = pts[i * 2 - 2], y0 = pts[i * 2 - 1], x1 = pts[i * 2], y1 = pts[i * 2 + 1];
      acc += Math.hypot(x1 - x0, y1 - y0);
      ctx.strokeStyle = `hsl(${(hue + acc * 0.6) % 360},85%,52%)`;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
  };

  const shapePoly = (o) => {
    const { x1, y1, x2, y2 } = o;
    switch (o.kind) {
      case 'rect':
      case 'table':
        return [x1, y1, x2, y1, x2, y2, x1, y2];
      case 'triangle':
        return [(x1 + x2) / 2, y1, x2, y2, x1, y2];
      case 'righttri':
        return [x1, y1, x1, y2, x2, y2];
      case 'diamond':
        return [(x1 + x2) / 2, y1, x2, (y1 + y2) / 2, (x1 + x2) / 2, y2, x1, (y1 + y2) / 2];
      case 'ellipse': {
        const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, rx = Math.abs(x2 - x1) / 2, ry = Math.abs(y2 - y1) / 2;
        const out = [];
        for (let i = 0; i < 48; i++) {
          const a = (i / 48) * Math.PI * 2;
          out.push(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
        }
        return out;
      }
      case 'polygon':
        return o.pts;
      default:
        return null;
    }
  };
  R.shapePoly = shapePoly;

  R.shapePath = (o) => {
    let p = pathCache.get(o);
    if (p) return p;
    p = new Path2D();
    const { x1, y1, x2, y2 } = o;
    if (o.kind === 'line' || o.kind === 'arrow' || o.kind === 'darrow') {
      p.moveTo(x1, y1);
      p.lineTo(x2, y2);
      const head = (ax, ay, bx, by) => {
        const ang = Math.atan2(by - ay, bx - ax);
        const L = Math.max(14, o.width * 4);
        p.moveTo(bx - L * Math.cos(ang - 0.45), by - L * Math.sin(ang - 0.45));
        p.lineTo(bx, by);
        p.lineTo(bx - L * Math.cos(ang + 0.45), by - L * Math.sin(ang + 0.45));
      };
      if (o.kind !== 'line') head(x1, y1, x2, y2);
      if (o.kind === 'darrow') head(x2, y2, x1, y1);
    } else if (o.kind === 'table') {
      const r = U.normRect(x1, y1, x2, y2);
      const rows = o.rows || 3, cols = o.cols || 3;
      p.rect(r.x, r.y, r.w, r.h);
      for (let i = 1; i < rows; i++) {
        p.moveTo(r.x, r.y + (r.h * i) / rows);
        p.lineTo(r.x + r.w, r.y + (r.h * i) / rows);
      }
      for (let j = 1; j < cols; j++) {
        p.moveTo(r.x + (r.w * j) / cols, r.y);
        p.lineTo(r.x + (r.w * j) / cols, r.y + r.h);
      }
    } else if (o.kind === 'ellipse') {
      p.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2, 0, 0, Math.PI * 2);
    } else {
      const poly = shapePoly(o);
      p.moveTo(poly[0], poly[1]);
      for (let i = 2; i < poly.length; i += 2) p.lineTo(poly[i], poly[i + 1]);
      p.closePath();
    }
    pathCache.set(o, p);
    return p;
  };

  R.textLines = (o) => String(o.text || '').split('\n');
  R.FONTS = {
    sans: R.FONT,
    serif: '"Noto Serif", "DejaVu Serif", Georgia, serif',
    hand: '"Comic Neue", "Comic Sans MS", "Chilanka", "Noto Sans", cursive',
    mono: '"Noto Sans Mono", "DejaVu Sans Mono", "Courier New", monospace',
  };
  R.textFont = (o, size) => `${o.italic ? 'italic ' : ''}${o.bold ? '700 ' : ''}${size || o.size}px ${R.FONTS[o.font] || R.FONT}`;

  /* ---------- Çizim ---------- */
  R.drawObject = (ctx, o) => {
    switch (o.type) {
      case 'stroke': {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = o.color;
        ctx.lineWidth = o.width;
        if (o.alpha != null && o.alpha < 1) ctx.globalAlpha = o.alpha;
        if (o.hl) {
          ctx.globalAlpha = 0.38;
          ctx.lineCap = 'butt';
          ctx.lineJoin = 'round';
        }
        if (o.ws) {
          // dolma kalem / kaligrafi: değişken kalınlık
          ctx.fillStyle = o.color;
          ctx.fill(R.varPath(o));
        } else if (o.pen === 'rainbow') {
          R.drawRainbow(ctx, o);
        } else {
          if (o.pen === 'pencil') {
            ctx.strokeStyle = R.pencilPattern(ctx, o.color);
            ctx.globalAlpha *= 0.9;
          }
          ctx.stroke(R.strokePath(o));
        }
        ctx.restore();
        break;
      }
      case 'shape': {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = o.color;
        ctx.lineWidth = o.width;
        if (o.dash) ctx.setLineDash([o.width * 3, o.width * 2.5]);
        const p = R.shapePath(o);
        if (o.fill && o.kind === 'table') {
          const r = U.normRect(o.x1, o.y1, o.x2, o.y2);
          ctx.fillStyle = U.hexToRgba(o.color, 0.18);
          ctx.fillRect(r.x, r.y, r.w, r.h / (o.rows || 3));
        } else if (o.fill && !['line', 'arrow', 'darrow'].includes(o.kind)) {
          ctx.fillStyle = U.hexToRgba(o.color, 0.22);
          ctx.fill(p);
        }
        ctx.stroke(p);
        ctx.restore();
        R.drawMeasures(ctx, o);
        break;
      }
      case 'text': {
        ctx.save();
        ctx.font = R.textFont(o);
        ctx.textBaseline = 'top';
        const lines = R.textLines(o);
        const b = R.bbox(o);
        if (o.bg) {
          ctx.fillStyle = o.bg;
          const p = o.size * 0.25;
          ctx.fillRect(b.x - p, b.y - p * 0.6, b.w + 2 * p, b.h + p * 1.2);
        }
        ctx.fillStyle = o.color;
        for (let i = 0; i < lines.length; i++) {
          const lw = o.align && o.align !== 'left' || o.underline ? ctx.measureText(lines[i]).width : 0;
          const x = o.align === 'center' ? o.x + (b.w - lw) / 2 : o.align === 'right' ? o.x + b.w - lw : o.x;
          const y = o.y + i * o.size * R.LINE_H;
          ctx.fillText(lines[i], x, y);
          if (o.underline && lw) ctx.fillRect(x, y + o.size * 1.06, lw, Math.max(1, o.size * 0.06));
        }
        ctx.restore();
        break;
      }
      case 'image': {
        const img = R.img(o.src);
        if (img) ctx.drawImage(img, o.x, o.y, o.w, o.h);
        else {
          ctx.save();
          ctx.fillStyle = 'rgba(128,128,128,.15)';
          ctx.fillRect(o.x, o.y, o.w, o.h);
          ctx.restore();
        }
        break;
      }
      case 'stamp':
        TB.Stamps.draw(ctx, o);
        break;
      case 'note':
        TB.Insert.drawNote(ctx, o);
        break;
      case 'link':
        TB.Insert.drawLink(ctx, o);
        break;
      case 'mark':
        TB.Insert.drawMark(ctx, o);
        break;
      case 'tape': {
        ctx.save();
        const r = U.normRect(o.x, o.y, o.x + o.w, o.y + o.h);
        if (o.revealed) {
          ctx.setLineDash([10, 8]);
          ctx.lineWidth = 2;
          ctx.strokeStyle = U.hexToRgba(o.color, 0.8);
          ctx.fillStyle = U.hexToRgba(o.color, 0.08);
          ctx.fillRect(r.x, r.y, r.w, r.h);
          ctx.strokeRect(r.x, r.y, r.w, r.h);
        } else {
          ctx.fillStyle = o.color;
          ctx.fillRect(r.x, r.y, r.w, r.h);
          ctx.beginPath();
          ctx.rect(r.x, r.y, r.w, r.h);
          ctx.clip();
          ctx.strokeStyle = U.luminance(o.color) > 0.5 ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.18)';
          ctx.lineWidth = 10;
          for (let s = -r.h; s < r.w; s += 34) {
            ctx.beginPath();
            ctx.moveTo(r.x + s, r.y + r.h);
            ctx.lineTo(r.x + s + r.h, r.y);
            ctx.stroke();
          }
        }
        ctx.restore();
        break;
      }
    }
  };

  /* ---------- Çokgenlerde iç açı ve kenar uzunluğu ---------- */
  const CLOSED = ['polygon', 'rect', 'triangle', 'righttri', 'diamond'];
  const fmtNum = (v) => String(Math.round(v * 10) / 10).replace('.', ',');

  const label = (ctx, txt, x, y, color, px) => {
    ctx.font = `700 ${px}px ${R.FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = px * 0.28;
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.strokeText(txt, x, y);
    ctx.fillStyle = color;
    ctx.fillText(txt, x, y);
  };

  R.drawMeasures = (ctx, o) => {
    const st = TB.app && TB.app.settings;
    if (!st || R._noMeasures || (!st.showAngles && !st.showLengths)) return;
    const tr = ctx.getTransform();
    const k = (window.devicePixelRatio || 1) / (Math.hypot(tr.a, tr.b) || 1); // 1 ekran pikseli (dünya biriminde)
    const CM = 40;
    ctx.save();
    if (o.kind === 'line' || o.kind === 'arrow' || o.kind === 'darrow') {
      if (st.showLengths) {
        const L = U.dist(o.x1, o.y1, o.x2, o.y2);
        const nx = -(o.y2 - o.y1) / (L || 1), ny = (o.x2 - o.x1) / (L || 1);
        label(ctx, fmtNum(L / CM) + ' cm', (o.x1 + o.x2) / 2 + nx * 18 * k, (o.y1 + o.y2) / 2 + ny * 18 * k, o.color, 15 * k);
      }
      ctx.restore();
      return;
    }
    if (!CLOSED.includes(o.kind)) {
      ctx.restore();
      return;
    }
    const poly = shapePoly(o);
    const n = poly.length / 2;
    if (n < 3) {
      ctx.restore();
      return;
    }
    const V = [];
    for (let i = 0; i < n; i++) V.push([poly[i * 2], poly[i * 2 + 1]]);
    for (let i = 0; i < n; i++) {
      const a = V[(i - 1 + n) % n], b = V[i], c = V[(i + 1) % n];
      const v1x = a[0] - b[0], v1y = a[1] - b[1], v2x = c[0] - b[0], v2y = c[1] - b[1];
      const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
      if (st.showLengths) {
        // kenar (b → c) uzunluğu, şeklin dışına yazılır
        const mx = (b[0] + c[0]) / 2, my = (b[1] + c[1]) / 2;
        let nx = -v2y / (l2 || 1), ny = v2x / (l2 || 1);
        if (U.pointInPoly(mx + nx * 3 * k, my + ny * 3 * k, poly)) { nx = -nx; ny = -ny; }
        label(ctx, fmtNum(l2 / CM) + ' cm', mx + nx * 18 * k, my + ny * 18 * k, o.color, 14 * k);
      }
      if (!st.showAngles || !l1 || !l2) continue;
      const cos = U.clamp((v1x * v2x + v1y * v2y) / (l1 * l2), -1, 1);
      let ang = (Math.acos(cos) * 180) / Math.PI;
      // açıortay; içeride mi dışarıda mı?
      let ux = v1x / l1 + v2x / l2, uy = v1y / l1 + v2y / l2;
      let ul = Math.hypot(ux, uy);
      if (ul < 1e-6) { ux = -v1y / l1; uy = v1x / l1; ul = 1; }
      ux /= ul; uy /= ul;
      const probe = Math.min(l1, l2) * 0.05 + 2 * k;
      if (!U.pointInPoly(b[0] + ux * probe, b[1] + uy * probe, poly)) {
        ang = 360 - ang;
        ux = -ux; uy = -uy;
      }
      const rr = Math.min(28 * k, 0.3 * Math.min(l1, l2));
      ctx.strokeStyle = U.hexToRgba(o.color, 0.75);
      ctx.lineWidth = 1.6 * k;
      ctx.beginPath();
      if (Math.abs(ang - 90) < 0.5) {
        // dik açı işareti
        const q = rr * 0.6;
        const p1x = b[0] + (v1x / l1) * q, p1y = b[1] + (v1y / l1) * q;
        const p2x = b[0] + (v2x / l2) * q, p2y = b[1] + (v2y / l2) * q;
        ctx.moveTo(p1x, p1y);
        ctx.lineTo(p1x + (v2x / l2) * q, p1y + (v2y / l2) * q);
        ctx.lineTo(p2x, p2y);
      } else {
        const a1 = Math.atan2(v1y, v1x), a2 = Math.atan2(v2y, v2x);
        const sweep = (((a2 - a1) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        const mid = a1 + sweep / 2;
        const ccw = Math.cos(mid) * ux + Math.sin(mid) * uy < 0;
        ctx.arc(b[0], b[1], rr, a1, a2, ccw);
      }
      ctx.stroke();
      const txt = (Math.abs(ang - Math.round(ang)) < 0.05 ? Math.round(ang) : fmtNum(ang)) + '°';
      const dist = rr + 20 * k;
      label(ctx, txt, b[0] + ux * dist, b[1] + uy * dist, o.color, 15 * k);
    }
    ctx.restore();
  };

  /* ---------- Sınır kutusu ---------- */
  R.bbox = (o) => {
    let b = bboxCache.get(o);
    if (b) return b;
    switch (o.type) {
      case 'stroke': {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let i = 0; i < o.pts.length; i += 2) {
          const x = o.pts[i], y = o.pts[i + 1];
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
        const h = o.width / 2;
        b = { x: x0 - h, y: y0 - h, w: x1 - x0 + o.width, h: y1 - y0 + o.width };
        break;
      }
      case 'shape': {
        let r;
        if (o.kind === 'polygon') {
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (let i = 0; i < o.pts.length; i += 2) {
            x0 = Math.min(x0, o.pts[i]);
            x1 = Math.max(x1, o.pts[i]);
            y0 = Math.min(y0, o.pts[i + 1]);
            y1 = Math.max(y1, o.pts[i + 1]);
          }
          r = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
        } else r = U.normRect(o.x1, o.y1, o.x2, o.y2);
        const pad = o.width / 2 + (o.kind.includes('arrow') ? Math.max(14, o.width * 4) : 0);
        b = U.padRect(r, pad);
        break;
      }
      case 'text': {
        measureCtx.font = R.textFont(o);
        const lines = R.textLines(o);
        let w = 0;
        for (const l of lines) w = Math.max(w, measureCtx.measureText(l).width);
        b = { x: o.x, y: o.y, w: Math.max(w, o.size * 0.5), h: lines.length * o.size * R.LINE_H };
        break;
      }
      case 'stamp':
        b = TB.Stamps.box(o);
        break;
      case 'note':
        b = { x: o.x, y: o.y, w: o.size, h: o.size };
        break;
      case 'link':
        b = TB.Insert.linkBox(o);
        break;
      case 'mark': {
        let r = null;
        for (const q of o.rects) r = U.unionRect(r, q);
        b = r || { x: 0, y: 0, w: 0, h: 0 };
        break;
      }
      default:
        b = U.normRect(o.x, o.y, o.x + o.w, o.y + o.h);
    }
    bboxCache.set(o, b);
    return b;
  };

  R.bboxAll = (objs) => {
    let r = null;
    for (const o of objs) r = U.unionRect(r, R.bbox(o));
    return r;
  };

  /* ---------- İsabet testi ---------- */
  R.hit = (o, x, y, r) => {
    const b = R.bbox(o);
    if (!U.inRect(x, y, b, r)) return false;
    switch (o.type) {
      case 'stroke': {
        const pts = o.pts, w = o.width / 2 + r;
        if (pts.length === 2) return U.dist(x, y, pts[0], pts[1]) <= w;
        for (let i = 0; i < pts.length - 2; i += 2)
          if (U.distToSeg(x, y, pts[i], pts[i + 1], pts[i + 2], pts[i + 3]) <= w) return true;
        return false;
      }
      case 'shape': {
        const w = o.width / 2 + r;
        if (o.kind === 'line' || o.kind.includes('arrow'))
          return U.distToSeg(x, y, o.x1, o.y1, o.x2, o.y2) <= w;
        if (o.kind === 'table') {
          const rr = U.normRect(o.x1, o.y1, o.x2, o.y2);
          const rows = o.rows || 3, cols = o.cols || 3;
          for (let i = 0; i <= rows; i++) if (Math.abs(y - (rr.y + (rr.h * i) / rows)) <= w && x >= rr.x - w && x <= rr.x + rr.w + w) return true;
          for (let j = 0; j <= cols; j++) if (Math.abs(x - (rr.x + (rr.w * j) / cols)) <= w && y >= rr.y - w && y <= rr.y + rr.h + w) return true;
          return false;
        }
        const poly = shapePoly(o);
        if (o.fill && U.pointInPoly(x, y, poly)) return true;
        const n = poly.length;
        for (let i = 0; i < n; i += 2) {
          const j = (i + 2) % n;
          if (U.distToSeg(x, y, poly[i], poly[i + 1], poly[j], poly[j + 1]) <= w) return true;
        }
        return false;
      }
      default:
        return true;
    }
  };

  R.topHit = (objs, x, y, r, filter) => {
    for (let i = objs.length - 1; i >= 0; i--) {
      const o = objs[i];
      if (filter && !filter(o)) continue;
      if (R.hit(o, x, y, r)) return o;
    }
    return null;
  };

  /* ---------- Dönüşüm ---------- */
  // (x,y) -> (ax + (x-ax)*s + dx, ay + (y-ay)*s + dy)
  R.transform = (o, dx, dy, s = 1, ax = 0, ay = 0) => {
    const fx = (x) => ax + (x - ax) * s + dx;
    const fy = (y) => ay + (y - ay) * s + dy;
    const n = { ...o };
    switch (o.type) {
      case 'stroke':
        n.pts = o.pts.map((v, i) => (i % 2 ? fy(v) : fx(v)));
        n.width = o.width * s;
        if (o.ws) n.ws = o.ws.map((w) => w * s);
        break;
      case 'shape':
        if (o.pts) n.pts = o.pts.map((v, i) => (i % 2 ? fy(v) : fx(v)));
        if (o.x1 != null) {
          n.x1 = fx(o.x1);
          n.y1 = fy(o.y1);
          n.x2 = fx(o.x2);
          n.y2 = fy(o.y2);
        }
        n.width = o.width * s;
        break;
      case 'text':
      case 'stamp':
      case 'note':
      case 'link':
        n.x = fx(o.x);
        n.y = fy(o.y);
        n.size = o.size * s;
        break;
      case 'mark':
        n.rects = o.rects.map((r) => ({ x: fx(r.x), y: fy(r.y), w: r.w * s, h: r.h * s }));
        break;
      default:
        n.x = fx(o.x);
        n.y = fy(o.y);
        n.w = o.w * s;
        n.h = o.h * s;
    }
    return n;
  };

  /* ---------- Döndürme (derece, saat yönünde) ---------- */
  R.rotate = (o, deg, cx, cy) => {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a);
    const rp = (x, y) => [cx + (x - cx) * c - (y - cy) * sn, cy + (x - cx) * sn + (y - cy) * c];
    const rpts = (pts) => {
      const out = new Array(pts.length);
      for (let i = 0; i < pts.length; i += 2) {
        const [x, y] = rp(pts[i], pts[i + 1]);
        out[i] = x;
        out[i + 1] = y;
      }
      return out;
    };
    const n = { ...o };
    if (o.type === 'stroke') {
      n.pts = rpts(o.pts);
      return n;
    }
    if (o.type === 'shape') {
      if (o.kind === 'line' || o.kind === 'arrow' || o.kind === 'darrow') {
        [n.x1, n.y1] = rp(o.x1, o.y1);
        [n.x2, n.y2] = rp(o.x2, o.y2);
        return n;
      }
      if (o.kind !== 'table') {
        const poly = o.kind === 'polygon' ? o.pts : shapePoly(o);
        const m = { ...o, kind: 'polygon', pts: rpts(poly) };
        delete m.x1; delete m.y1; delete m.x2; delete m.y2;
        return m;
      }
    }
    // metin, görsel, bant, damga, tablo: yalnızca konumu döner
    const b = R.bbox(o);
    const [nx, ny] = rp(b.x + b.w / 2, b.y + b.h / 2);
    return R.transform(o, nx - (b.x + b.w / 2), ny - (b.y + b.h / 2));
  };

  /* ---------- Arka plan deseni (ekran koordinatlarında) ----------
     view: sayfanın (0,0) noktasının ekrandaki yeri ve ölçek. opt.rect verilirse yalnızca o
     dikdörtgen (sayfa) boyanır; verilmezse tüm tuval (sonsuz tuval). */
  R.drawBackground = (ctx, page, view, W, H, opt = {}) => {
    const { tx, ty, z } = view;
    const color = page.bg.color || '#ffffff';
    const size = TB.M.pageSize(page);
    const rect = opt.rect; // ekran koordinatı
    ctx.save();
    if (rect) {
      ctx.beginPath();
      ctx.rect(rect.x, rect.y, rect.w, rect.h);
      ctx.clip();
    }
    ctx.fillStyle = color;
    if (rect) ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    else ctx.fillRect(0, 0, W, H);
    const dark = U.luminance(color) < 0.45;
    const line = dark ? 'rgba(255,255,255,0.16)' : 'rgba(70,110,170,0.22)';
    const strong = dark ? 'rgba(255,255,255,0.32)' : 'rgba(70,110,170,0.42)';
    const red = dark ? 'rgba(255,140,140,0.45)' : 'rgba(220,70,70,0.45)';
    // yalnızca görünen kısım için çizgi hesapla
    const vx0 = rect ? Math.max(0, rect.x) : 0, vy0 = rect ? Math.max(0, rect.y) : 0;
    const vx1 = rect ? Math.min(W, rect.x + rect.w) : W, vy1 = rect ? Math.min(H, rect.y + rect.h) : H;
    const wx0 = (vx0 - tx) / z, wy0 = (vy0 - ty) / z, wx1 = (vx1 - tx) / z, wy1 = (vy1 - ty) / z;
    const sx = (x) => Math.round(x * z + tx) + 0.5;
    const sy = (y) => Math.round(y * z + ty) + 0.5;
    const pat = page.backdrop ? 'blank' : page.bg.pattern;
    ctx.lineWidth = 1;

    const hLines = (S, style, offsets = [0], period = S, fromY = -Infinity, toY = Infinity) => {
      if (period * z < 6) return;
      ctx.strokeStyle = style;
      ctx.beginPath();
      const k0 = Math.floor(wy0 / period), k1 = Math.ceil(wy1 / period);
      for (let k = k0; k <= k1; k++)
        for (const off of offsets) {
          const wy = k * period + off;
          if (wy < fromY || wy > toY) continue;
          const y = sy(wy);
          ctx.moveTo(vx0, y);
          ctx.lineTo(vx1, y);
        }
      ctx.stroke();
    };
    const vLines = (S, style) => {
      if (S * z < 6) return;
      ctx.strokeStyle = style;
      ctx.beginPath();
      const k0 = Math.floor(wx0 / S), k1 = Math.ceil(wx1 / S);
      for (let k = k0; k <= k1; k++) {
        const x = sx(k * S);
        ctx.moveTo(x, vy0);
        ctx.lineTo(x, vy1);
      }
      ctx.stroke();
    };

    if (pat === 'lines') {
      hLines(48, line);
    } else if (pat === 'grid' || pat === 'coord') {
      let S = 40;
      while (S * z < 10) S *= 5;
      hLines(S, line);
      vLines(S, line);
      if (pat === 'grid') {
        hLines(S * 5, strong);
        vLines(S * 5, strong);
      }
      if (pat === 'coord') {
        const ox = R.coordOrigin(page).x, oy = R.coordOrigin(page).y;
        const X = sx(ox), Y = sy(oy);
        ctx.strokeStyle = dark ? 'rgba(255,255,255,0.85)' : 'rgba(30,40,60,0.85)';
        ctx.fillStyle = ctx.strokeStyle;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(vx0, Y);
        ctx.lineTo(vx1, Y);
        ctx.moveTo(X, vy0);
        ctx.lineTo(X, vy1);
        ctx.stroke();
        const unit = 40;
        let step = 1;
        while (unit * step * z < 28) step *= step === 1 ? 2 : step === 2 ? 2.5 : 2;
        ctx.font = `12px ${R.FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const kx0 = Math.floor((wx0 - ox) / (unit * step)), kx1 = Math.ceil((wx1 - ox) / (unit * step));
        for (let k = kx0; k <= kx1; k++) {
          if (!k) continue;
          const x = sx(ox + k * unit * step);
          ctx.fillRect(x - 0.5, Y - 4, 1.5, 8);
          ctx.fillText(String(Math.round(k * step * 100) / 100), x, Y + 6);
        }
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        const ky0 = Math.floor((wy0 - oy) / (unit * step)), ky1 = Math.ceil((wy1 - oy) / (unit * step));
        for (let k = ky0; k <= ky1; k++) {
          if (!k) continue;
          const y = sy(oy + k * unit * step);
          ctx.fillRect(X - 4, y - 0.5, 8, 1.5);
          ctx.fillText(String(-Math.round(k * step * 100) / 100), X - 7, y);
        }
        ctx.fillText('0', X - 6, Y + 10);
      }
    } else if (pat === 'dots') {
      let S = 40;
      while (S * z < 12) S *= 5;
      ctx.fillStyle = dark ? 'rgba(255,255,255,0.35)' : 'rgba(70,110,170,0.45)';
      const r = Math.max(1, Math.min(2.5, 1.6 * z));
      ctx.beginPath();
      for (let gx = Math.floor(wx0 / S); gx <= Math.ceil(wx1 / S); gx++)
        for (let gy = Math.floor(wy0 / S); gy <= Math.ceil(wy1 / S); gy++) {
          const cx = gx * S * z + tx, cy = gy * S * z + ty;
          ctx.moveTo(cx + r, cy);
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
        }
      ctx.fill();
    } else if (pat === 'fourline') {
      hLines(0, strong, [0, 102], 150);
      hLines(0, line, [34, 68], 150);
      if (150 * z >= 6) {
        ctx.strokeStyle = red;
        ctx.beginPath();
        ctx.moveTo(sx(80), vy0);
        ctx.lineTo(sx(80), vy1);
        ctx.stroke();
      }
    } else if (pat === 'music') {
      hLines(0, strong, [0, 16, 32, 48, 64], 150);
    } else if (pat === 'cornell') {
      // Cornell not düzeni: üst başlık, sol ipucu sütunu, alt özet bölümü
      const top = 160, cue = Math.round(size.w * 0.28), bottom = Math.round(size.h * 0.78);
      hLines(48, line, [0], 48, top + 20, bottom - 10);
      ctx.strokeStyle = red;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx(0), sy(top));
      ctx.lineTo(sx(size.w), sy(top));
      ctx.moveTo(sx(cue), sy(top));
      ctx.lineTo(sx(cue), sy(bottom));
      ctx.moveTo(sx(0), sy(bottom));
      ctx.lineTo(sx(size.w), sy(bottom));
      ctx.stroke();
      if (z > 0.25) {
        ctx.fillStyle = dark ? 'rgba(255,255,255,0.45)' : 'rgba(70,110,170,0.6)';
        ctx.font = `${Math.max(10, 18 * z)}px ${R.FONT}`;
        ctx.textBaseline = 'top';
        ctx.textAlign = 'left';
        ctx.fillText('Başlık', sx(20), sy(20));
        ctx.fillText('Anahtar kelimeler', sx(20), sy(top + 16));
        ctx.fillText('Notlar', sx(cue + 20), sy(top + 16));
        ctx.fillText('Özet', sx(20), sy(bottom + 16));
      }
    } else if (pat === 'isometric') {
      const S = 40;
      if (S * z >= 8) {
        ctx.strokeStyle = line;
        ctx.beginPath();
        const h = S * Math.sqrt(3) / 2;
        for (let k = Math.floor(wy0 / h); k <= Math.ceil(wy1 / h); k++) {
          const y = sy(k * h);
          ctx.moveTo(vx0, y);
          ctx.lineTo(vx1, y);
        }
        const t60 = Math.tan(Math.PI / 3);
        const span = (wy1 - wy0) / t60;
        for (let k = Math.floor((wx0 - span) / S) - 1; k <= Math.ceil((wx1 + span) / S) + 1; k++) {
          const x = k * S;
          ctx.moveTo(sx(x + wy0 / t60), sy(wy0));
          ctx.lineTo(sx(x + wy1 / t60), sy(wy1));
          ctx.moveTo(sx(x - wy0 / t60), sy(wy0));
          ctx.lineTo(sx(x - wy1 / t60), sy(wy1));
        }
        ctx.stroke();
      }
    }

    if (page.backdrop && !opt.noBackdrop) {
      const b = page.backdrop;
      const x = tx, y = ty, w = b.w * z, h = b.h * z;
      ctx.fillStyle = '#fff';
      ctx.fillRect(x, y, w, h);
      const img = R.backdrop(b, z * (opt.dpr || 1));
      if (img) R.drawBackdropImg(ctx, b, img, x, y, w, h);
      else {
        ctx.fillStyle = '#888';
        ctx.font = `16px ${R.FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText('Sayfa yükleniyor…', x + w / 2, y + Math.min(h / 2, 80));
      }
    }
    ctx.restore();
  };

  // Döndürülmüş PDF / görsel sayfalarını kutuya çiz
  R.drawBackdropImg = (ctx, b, img, x, y, w, h) => {
    const rot = ((b.rot || 0) % 360 + 360) % 360;
    if (!rot) return ctx.drawImage(img, x, y, w, h);
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate((rot * Math.PI) / 180);
    const iw = rot % 180 ? h : w, ih = rot % 180 ? w : h;
    ctx.drawImage(img, -iw / 2, -ih / 2, iw, ih);
    ctx.restore();
  };

  // Koordinat deseninin ve fonksiyon grafiklerinin başlangıç noktası: sayfanın ortası
  R.coordOrigin = (page) => {
    const s = TB.M.pageSize(page);
    return { x: Math.round(s.w / 2 / 40) * 40, y: Math.round(s.h / 2 / 40) * 40 };
  };

  /* ---------- Bir sayfayı ekran dışı tuvale çiz (dışa aktarma / küçük resim) ---------- */
  R.pageBounds = (page, doc) => {
    const d = doc || (TB.app && TB.app.doc);
    const s = TB.M.pageSize(page);
    if (page.backdrop || !d || d.layout !== 'infinite') return { x: 0, y: 0, w: s.w, h: s.h };
    const frame = { x: 0, y: 0, w: s.w, h: s.h };
    const c = R.bboxAll(page.objects);
    return c ? U.unionRect(frame, U.padRect(c, 30)) : frame;
  };

  R.renderPage = async (page, maxPx = 1600, opts = {}) => {
    const b = opts.bounds || R.pageBounds(page, opts.doc);
    const s = Math.min(maxPx / b.w, maxPx / b.h, opts.maxScale || 2);
    const W = Math.max(1, Math.round(b.w * s)), Hh = Math.max(1, Math.round(b.h * s));
    const c = document.createElement('canvas');
    c.width = W;
    c.height = Hh;
    const ctx = c.getContext('2d');
    const view = { tx: -b.x * s, ty: -b.y * s, z: s };
    R.drawBackground(ctx, page, view, W, Hh, { noBackdrop: true });
    if (page.backdrop) {
      const pb = page.backdrop;
      const other = opts.doc && opts.doc !== TB.app.doc;
      const img = opts.sync && !other ? R.backdrop(pb, s) : await R.backdropAsync(pb, Math.min(3, Math.max(1, Math.ceil(s))), opts.doc).catch(() => null);
      ctx.fillStyle = '#fff';
      ctx.fillRect(view.tx, view.ty, pb.w * s, pb.h * s);
      if (img) R.drawBackdropImg(ctx, pb, img, view.tx, view.ty, pb.w * s, pb.h * s);
    }
    const objs = TB.M.visibleObjects(page);
    if (!opts.sync) {
      for (const o of objs) if (o.type === 'image') await R.imgReady(o.src);
    }
    ctx.setTransform(s, 0, 0, s, view.tx, view.ty);
    R._noMeasures = !!opts.noMeasures;
    try {
      for (const o of objs) if (!opts.skip || !opts.skip(o)) R.drawObject(ctx, o);
    } finally {
      R._noMeasures = false;
    }
    return c;
  };
})(window.TB);
