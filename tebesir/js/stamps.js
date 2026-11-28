/* Tebeşir — damgalar: ✓ ✗ yıldız, kalp, gülen yüz, soru, ünlem, "Aferin!", sıralı numara */
(function (TB) {
  'use strict';
  const U = TB.U;
  const S = (TB.Stamps = {});

  S.KINDS = [
    ['check', 'Doğru'],
    ['cross', 'Yanlış'],
    ['star', 'Yıldız'],
    ['heart', 'Kalp'],
    ['smile', 'Gülen yüz'],
    ['question', 'Soru'],
    ['excl', 'Dikkat'],
    ['aferin', 'Aferin!'],
    ['num', 'Sıra numarası'],
  ];

  S.box = (o) => {
    if (o.kind === 'aferin') {
      const w = o.size * 2.4, h = o.size * 0.9;
      return { x: o.x - w / 2, y: o.y - h / 2, w, h };
    }
    return { x: o.x - o.size / 2, y: o.y - o.size / 2, w: o.size, h: o.size };
  };

  const txt = (ctx, t, size, y = 0, color = '#fff') => {
    ctx.fillStyle = color;
    ctx.font = `800 ${size}px ${TB.R.FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t, 0, y);
  };

  // 100 birimlik kutuda, merkez (0,0)
  const DRAW = {
    check(ctx) {
      ctx.strokeStyle = '#2e9d4f';
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.moveTo(-34, 2);
      ctx.lineTo(-10, 28);
      ctx.lineTo(36, -28);
      ctx.stroke();
    },
    cross(ctx) {
      ctx.strokeStyle = '#e53935';
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.moveTo(-28, -28);
      ctx.lineTo(28, 28);
      ctx.moveTo(28, -28);
      ctx.lineTo(-28, 28);
      ctx.stroke();
    },
    star(ctx) {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 20 : 48;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r + 4);
      }
      ctx.closePath();
      ctx.fillStyle = '#fbc02d';
      ctx.fill();
      ctx.strokeStyle = '#e09b00';
      ctx.lineWidth = 4;
      ctx.stroke();
    },
    heart(ctx) {
      ctx.beginPath();
      ctx.moveTo(0, 42);
      ctx.bezierCurveTo(-62, 2, -42, -48, 0, -18);
      ctx.bezierCurveTo(42, -48, 62, 2, 0, 42);
      ctx.fillStyle = '#e53935';
      ctx.fill();
    },
    smile(ctx) {
      ctx.beginPath();
      ctx.arc(0, 0, 46, 0, Math.PI * 2);
      ctx.fillStyle = '#fdd835';
      ctx.fill();
      ctx.strokeStyle = '#f1a800';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = '#5d4037';
      ctx.beginPath();
      ctx.arc(-16, -12, 6, 0, Math.PI * 2);
      ctx.arc(16, -12, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 2, 24, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.strokeStyle = '#5d4037';
      ctx.lineWidth = 6;
      ctx.stroke();
    },
    question(ctx) {
      ctx.beginPath();
      ctx.arc(0, 0, 46, 0, Math.PI * 2);
      ctx.fillStyle = '#1e66f5';
      ctx.fill();
      txt(ctx, '?', 66, 3);
    },
    excl(ctx) {
      ctx.beginPath();
      ctx.moveTo(0, -46);
      ctx.lineTo(50, 40);
      ctx.lineTo(-50, 40);
      ctx.closePath();
      ctx.fillStyle = '#f59e0b';
      ctx.fill();
      txt(ctx, '!', 56, 12);
    },
    aferin(ctx) {
      const w = 240, h = 90;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-w / 2, -h / 2, w, h, 26);
      else ctx.rect(-w / 2, -h / 2, w, h);
      ctx.fillStyle = '#2e9d4f';
      ctx.fill();
      ctx.strokeStyle = '#fbc02d';
      ctx.lineWidth = 6;
      ctx.stroke();
      txt(ctx, 'Aferin!', 50, 3);
    },
    num(ctx, o) {
      ctx.beginPath();
      ctx.arc(0, 0, 46, 0, Math.PI * 2);
      ctx.fillStyle = o.color || '#1e66f5';
      ctx.fill();
      const n = String(o.n || 1);
      txt(ctx, n, n.length > 2 ? 36 : n.length > 1 ? 46 : 58, 3, U.luminance(o.color || '#1e66f5') > 0.65 ? '#1a1a1a' : '#fff');
    },
  };

  S.draw = (ctx, o) => {
    const f = DRAW[o.kind] || DRAW.star;
    ctx.save();
    ctx.translate(o.x, o.y);
    const k = o.size / 100;
    ctx.scale(k, k);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    f(ctx, o);
    ctx.restore();
  };

  // Menüde göstermek için küçük önizleme
  S.preview = (kind, px = 44) => {
    const c = document.createElement('canvas');
    const dpr = window.devicePixelRatio || 1;
    const w = kind === 'aferin' ? px * 1.6 : px;
    c.width = w * dpr;
    c.height = px * dpr;
    c.style.width = w + 'px';
    c.style.height = px + 'px';
    const ctx = c.getContext('2d');
    ctx.scale(dpr, dpr);
    const size = kind === 'aferin' ? (w / 2.4) * 0.95 : px * 0.9;
    S.draw(ctx, { kind, x: w / 2, y: px / 2, size, n: 1, color: TB.app ? TB.app.state.color : '#1e66f5' });
    return c;
  };

  /* ---------- Damga aracı ---------- */
  class StampTool {
    constructor() {
      this.s = null;
    }
    down(p) {
      this.s = { id: p.id, x: p.x, y: p.y, sx: p.sx, sy: p.sy, moved: 0 };
      this.hover = { x: p.x, y: p.y };
      TB.app.board.requestRender('live');
    }
    move(p) {
      if (!this.s || this.s.id !== p.id) return;
      this.s.moved = Math.max(this.s.moved, U.dist(this.s.sx, this.s.sy, p.sx, p.sy));
      this.s.x = p.x;
      this.s.y = p.y;
      TB.app.board.requestRender('live');
    }
    up(p) {
      const s = this.s;
      this.s = null;
      if (!s || s.id !== p.id) return;
      const app = TB.app, st = app.state;
      const o = { id: U.uid(), type: 'stamp', kind: st.stampKind, x: s.x, y: s.y, size: st.stampSize / app.board.view.z };
      if (o.kind === 'num') {
        o.n = st.stampNum || 1;
        o.color = st.color === '#ffffff' ? '#1e66f5' : st.color;
        app.setState({ stampNum: o.n + 1 });
      }
      const page = app.board.page;
      TB.M.commit(page, [...page.objects, o]);
      app.board.requestRender('main');
      app.board.requestRender('live');
    }
    cancel() {
      this.s = null;
    }
    drawLive(ctx) {
      // sürüklerken yerini göster
      const s = this.s;
      if (!s) return false;
      const app = TB.app, st = app.state;
      ctx.globalAlpha = 0.55;
      S.draw(ctx, { kind: st.stampKind, x: s.x, y: s.y, size: st.stampSize / app.board.view.z, n: st.stampNum || 1, color: st.color });
      return false;
    }
  }
  S.Tool = StampTool;
})(window.TB);
