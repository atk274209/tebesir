/* Tebeşir — yardımcı fonksiyonlar */
window.TB = window.TB || {};
(function (TB) {
  'use strict';
  const U = (TB.U = {});

  U.uid = () =>
    Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-5);

  U.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  U.dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);

  U.distToSeg = (px, py, x1, y1, x2, y2) => {
    const dx = x2 - x1, dy = y2 - y1;
    const l2 = dx * dx + dy * dy;
    let t = l2 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  };

  // poly: düz dizi [x0,y0,x1,y1,...]
  U.pointInPoly = (x, y, poly) => {
    let inside = false;
    for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
      const xi = poly[i], yi = poly[i + 1], xj = poly[j], yj = poly[j + 1];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };

  U.rect = (x, y, w, h) => ({ x, y, w, h });
  U.normRect = (x1, y1, x2, y2) => ({
    x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1),
  });
  U.unionRect = (a, b) => {
    if (!a) return b ? { ...b } : null;
    if (!b) return { ...a };
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
  };
  U.rectsOverlap = (a, b) =>
    a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y;
  U.inRect = (x, y, r, pad = 0) =>
    x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;
  U.padRect = (r, p) => ({ x: r.x - p, y: r.y - p, w: r.w + 2 * p, h: r.h + 2 * p });

  U.debounce = (fn, ms) => {
    let t = null;
    const d = (...a) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...a), ms);
    };
    d.flush = (...a) => {
      clearTimeout(t);
      fn(...a);
    };
    return d;
  };

  // Ramer–Douglas–Peucker; pts düz dizi, sonuç [[x,y],...]
  U.rdp = (pts, eps) => {
    const P = [];
    for (let i = 0; i < pts.length; i += 2) P.push([pts[i], pts[i + 1]]);
    if (P.length < 3) return P;
    const keep = new Uint8Array(P.length);
    keep[0] = keep[P.length - 1] = 1;
    const stack = [[0, P.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      let md = 0, mi = -1;
      for (let i = a + 1; i < b; i++) {
        const d = U.distToSeg(P[i][0], P[i][1], P[a][0], P[a][1], P[b][0], P[b][1]);
        if (d > md) { md = d; mi = i; }
      }
      if (md > eps && mi > 0) {
        keep[mi] = 1;
        stack.push([a, mi], [mi, b]);
      }
    }
    return P.filter((_, i) => keep[i]);
  };

  // DOM yardımcısı
  U.h = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'style' && typeof v === 'object') {
          for (const sk in v) {
            if (sk.startsWith('--')) el.style.setProperty(sk, v[sk]);
            else el.style[sk] = v[sk];
          }
        }
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else if (k === 'html') el.innerHTML = v;
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      el.appendChild(typeof kid === 'string' ? document.createTextNode(kid) : kid);
    }
    return el;
  };

  U.pad2 = (n) => String(n).padStart(2, '0');
  U.fmtDate = (d = new Date()) =>
    `${U.pad2(d.getDate())}.${U.pad2(d.getMonth() + 1)}.${d.getFullYear()} ${U.pad2(d.getHours())}:${U.pad2(d.getMinutes())}`;

  U.safeName = (s) =>
    (s || 'ders').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80) || 'ders';

  U.bytesToBase64 = (bytes) => {
    let s = '';
    const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(s);
  };
  U.base64ToBytes = (b64) => {
    const s = atob(b64);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  };

  U.readFile = (file, as) =>
    new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = () => rej(r.error);
      if (as === 'dataURL') r.readAsDataURL(file);
      else if (as === 'text') r.readAsText(file);
      else r.readAsArrayBuffer(file);
    });

  U.loadImage = (src) =>
    new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = rej;
      img.src = src;
    });

  U.luminance = (hex) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return 1;
    const n = parseInt(m[1], 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  };

  U.hexToRgba = (hex, a) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return hex;
    const n = parseInt(m[1], 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  };

  // Dosya kaydet. Masaüstü (GTK) sürümünde yerel "Kaydet" penceresi açılır ve
  // kaydedilen yol döner (vazgeçilirse null); tarayıcıda dosya indirilir ve true döner.
  U.download = async (blob, name) => {
    if (TB.Native && TB.Native.available) {
      const b64 = await TB.Native.blobToB64(blob);
      return TB.Native.call('saveAs', { name, b64, mime: blob.type || '' });
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1500);
    return true;
  };

  U.pickFile = (accept, multiple = false) =>
    TB.Native && TB.Native.available
      ? TB.Native.call('openDialog', { accept, multiple }).then((l) => l.map(TB.Native.toFile))
      : new Promise((res) => {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = accept;
      inp.multiple = multiple;
      inp.style.display = 'none';
      inp.addEventListener('change', () => {
        res(Array.from(inp.files || []));
        inp.remove();
      });
      document.body.appendChild(inp);
      inp.click();
    });

  U.storage = {
    get(k, def) {
      if (TB.Native && TB.Native.available) {
        const v = TB.Native.kvGet(k);
        return v === undefined ? def : v;
      }
      try {
        const v = localStorage.getItem('tebesir:' + k);
        return v == null ? def : JSON.parse(v);
      } catch (e) {
        return def;
      }
    },
    set(k, v) {
      if (TB.Native && TB.Native.available) return TB.Native.kvSet(k, JSON.parse(JSON.stringify(v)));
      try {
        localStorage.setItem('tebesir:' + k, JSON.stringify(v));
      } catch (e) { /* yok say */ }
    },
  };
})(window.TB);
