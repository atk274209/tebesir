/* Tebeşir — akıllı şekil tanıma (elle çizileni düzgün şekle çevirir) */
(function (TB) {
  'use strict';
  const U = TB.U;
  const S = (TB.Shapes = {});

  const pathLen = (pts) => {
    let L = 0;
    for (let i = 2; i < pts.length; i += 2) L += U.dist(pts[i - 2], pts[i - 1], pts[i], pts[i + 1]);
    return L;
  };

  const angleAt = (a, b, c) => {
    const v1x = a[0] - b[0], v1y = a[1] - b[1], v2x = c[0] - b[0], v2y = c[1] - b[1];
    const d = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
    if (!d) return Math.PI;
    return Math.acos(U.clamp((v1x * v2x + v1y * v2y) / d, -1, 1));
  };

  // Sonuç: {kind, x1,y1,x2,y2} veya {kind:'polygon', pts} ya da null
  S.recognize = (pts) => {
    const n = pts.length / 2;
    if (n < 4) return null;
    const L = pathLen(pts);
    if (L < 20) return null;
    const x0 = pts[0], y0 = pts[1], xn = pts[pts.length - 2], yn = pts[pts.length - 1];
    const d = U.dist(x0, y0, xn, yn);

    // Düz çizgi
    if (d / L > 0.9) {
      let md = 0;
      for (let i = 0; i < pts.length; i += 2) md = Math.max(md, U.distToSeg(pts[i], pts[i + 1], x0, y0, xn, yn));
      if (md < Math.max(6, L * 0.06)) {
        // yataya / dikeye yakınsa hizala
        let x2 = xn, y2 = yn;
        const ang = Math.abs(Math.atan2(yn - y0, xn - x0) * 180 / Math.PI);
        if (ang < 6 || ang > 174) y2 = y0;
        else if (Math.abs(ang - 90) < 6) x2 = x0;
        return { kind: 'line', x1: x0, y1: y0, x2, y2 };
      }
      return null;
    }

    // Kapalı şekil mi?
    if (d > L * 0.22) return null;

    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (let i = 0; i < pts.length; i += 2) {
      bx0 = Math.min(bx0, pts[i]);
      bx1 = Math.max(bx1, pts[i]);
      by0 = Math.min(by0, pts[i + 1]);
      by1 = Math.max(by1, pts[i + 1]);
    }
    const bw = bx1 - bx0, bh = by1 - by0;
    if (bw < 12 || bh < 12) return null;
    const diag = Math.hypot(bw, bh);

    // Köşe bulma
    let P = U.rdp(pts, diag * 0.07);
    if (P.length > 2 && U.dist(P[0][0], P[0][1], P[P.length - 1][0], P[P.length - 1][1]) < diag * 0.2) P.pop();
    // düz açılı (≈180°) köşeleri ele
    let changed = true;
    while (changed && P.length > 3) {
      changed = false;
      for (let i = 0; i < P.length; i++) {
        const a = P[(i - 1 + P.length) % P.length], b = P[i], c = P[(i + 1) % P.length];
        if (angleAt(a, b, c) > (155 * Math.PI) / 180 || U.dist(a[0], a[1], b[0], b[1]) < diag * 0.08) {
          P.splice(i, 1);
          changed = true;
          break;
        }
      }
    }

    // Elips uyumu
    const cx = bx0 + bw / 2, cy = by0 + bh / 2, rx = bw / 2, ry = bh / 2;
    let dev = 0;
    for (let i = 0; i < pts.length; i += 2) {
      const ex = (pts[i] - cx) / rx, ey = (pts[i + 1] - cy) / ry;
      dev += Math.abs(Math.hypot(ex, ey) - 1);
    }
    dev /= n;

    if (P.length === 3 && dev > 0.1) {
      return { kind: 'polygon', pts: [P[0][0], P[0][1], P[1][0], P[1][1], P[2][0], P[2][1]] };
    }
    if (P.length === 4 && dev > 0.08) {
      // eksenlere paralel mi?
      let aligned = true;
      for (let i = 0; i < 4; i++) {
        const a = P[i], b = P[(i + 1) % 4];
        const ang = Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI) % 90;
        if (ang > 14 && ang < 76) aligned = false;
      }
      if (aligned) return { kind: 'rect', x1: bx0, y1: by0, x2: bx1, y2: by1 };
      const flat = [];
      P.forEach((p) => flat.push(p[0], p[1]));
      return { kind: 'polygon', pts: flat };
    }
    if (dev < 0.16) {
      // daireye yakınsa daire yap
      if (Math.abs(bw - bh) < Math.max(bw, bh) * 0.12) {
        const r = (bw + bh) / 4;
        return { kind: 'ellipse', x1: cx - r, y1: cy - r, x2: cx + r, y2: cy + r };
      }
      return { kind: 'ellipse', x1: bx0, y1: by0, x2: bx1, y2: by1 };
    }
    if (P.length >= 5 && P.length <= 8) {
      const flat = [];
      P.forEach((p) => flat.push(p[0], p[1]));
      return { kind: 'polygon', pts: flat };
    }
    return null;
  };
})(window.TB);
