/* Tebeşir — fonksiyon grafiği: "y = 2x + 1", "x^2 - 3", "sin(x)" gibi ifadeleri koordinat düzlemine çizer.
   eval kullanılmaz; küçük, güvenli bir ifade çözümleyicisi vardır. */
(function (TB) {
  'use strict';
  const U = TB.U;
  const h = U.h;
  const Pl = (TB.Plot = {});

  const FUNCS = {
    sin: Math.sin, cos: Math.cos, tan: Math.tan, cot: (x) => 1 / Math.tan(x),
    asin: Math.asin, acos: Math.acos, atan: Math.atan, arcsin: Math.asin, arccos: Math.acos, arctan: Math.atan,
    sqrt: Math.sqrt, kök: Math.sqrt, kok: Math.sqrt, abs: Math.abs, mutlak: Math.abs,
    ln: Math.log, log: Math.log10, exp: Math.exp, floor: Math.floor, ceil: Math.ceil, round: Math.round,
    sign: Math.sign, sgn: Math.sign,
  };
  const CONSTS = { pi: Math.PI, π: Math.PI, e: Math.E };
  // Hesap makinesi için derece modu
  const D = Math.PI / 180;
  const DEG = {
    sin: (x) => Math.sin(x * D), cos: (x) => Math.cos(x * D), tan: (x) => Math.tan(x * D), cot: (x) => 1 / Math.tan(x * D),
    asin: (x) => Math.asin(x) / D, acos: (x) => Math.acos(x) / D, atan: (x) => Math.atan(x) / D,
    arcsin: (x) => Math.asin(x) / D, arccos: (x) => Math.acos(x) / D, arctan: (x) => Math.atan(x) / D,
  };

  const tokenize = (src) => {
    let s = String(src).toLowerCase().trim();
    s = s.replace(/^\s*(y|f\s*\(\s*x\s*\))\s*=\s*/, '');
    s = s.replace(/(\d),(\d)/g, '$1.$2').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/²/g, '^2').replace(/³/g, '^3').replace(/√/g, 'sqrt');
    const out = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (/[0-9.]/.test(c)) {
        let j = i;
        while (j < s.length && /[0-9.]/.test(s[j])) j++;
        const v = parseFloat(s.slice(i, j));
        if (isNaN(v)) throw new Error('Sayı okunamadı');
        out.push({ t: 'num', v });
        i = j;
        continue;
      }
      if (/[a-zçğıöşüπ]/.test(c)) {
        let j = i;
        while (j < s.length && /[a-zçğıöşüπ]/.test(s[j])) j++;
        let w = s.slice(i, j);
        // "2xsin" gibi bitişik yazımları ayır
        while (w.length) {
          const f = Object.keys(FUNCS).concat(Object.keys(CONSTS), ['x']).sort((a, b) => b.length - a.length).find((k) => w.startsWith(k));
          if (!f) throw new Error('Tanınmayan ifade: ' + w);
          if (FUNCS[f]) out.push({ t: 'fn', v: f });
          else if (f === 'x') out.push({ t: 'x' });
          else out.push({ t: 'num', v: CONSTS[f] });
          w = w.slice(f.length);
        }
        i = j;
        continue;
      }
      if ('+-*/^()|'.includes(c)) {
        out.push({ t: 'op', v: c });
        i++;
        continue;
      }
      throw new Error('Geçersiz karakter: ' + c);
    }
    // örtük çarpma: 2x, 2(x+1), x(x-1), )(, )x, 2sin(x)
    const res = [];
    for (let k = 0; k < out.length; k++) {
      const a = res[res.length - 1], b = out[k];
      const aEnds = a && (a.t === 'num' || a.t === 'x' || (a.t === 'op' && a.v === ')'));
      const bStarts = b.t === 'num' || b.t === 'x' || b.t === 'fn' || (b.t === 'op' && b.v === '(');
      if (aEnds && bStarts) res.push({ t: 'op', v: '*' });
      res.push(b);
    }
    return res;
  };

  // Özyinelemeli iniş: expr := term (('+'|'-') term)* ; term := unary (('*'|'/') unary)* ;
  // unary := '-' unary | power ; power := atom ('^' unary)? ; atom := num | x | fn atom | '(' expr ')' | '|' expr '|'
  Pl.compile = (src, opts = {}) => {
    const toks = tokenize(src);
    if (!toks.length) throw new Error('İfade boş');
    let i = 0;
    const peek = () => toks[i];
    const isOp = (v) => peek() && peek().t === 'op' && peek().v === v;
    const expect = (v) => {
      if (!isOp(v)) throw new Error(`"${v}" bekleniyordu`);
      i++;
    };
    const expr = () => {
      let f = term();
      while (isOp('+') || isOp('-')) {
        const op = toks[i++].v, a = f, b = term();
        f = op === '+' ? (x) => a(x) + b(x) : (x) => a(x) - b(x);
      }
      return f;
    };
    const term = () => {
      let f = unary();
      while (isOp('*') || isOp('/')) {
        const op = toks[i++].v, a = f, b = unary();
        f = op === '*' ? (x) => a(x) * b(x) : (x) => a(x) / b(x);
      }
      return f;
    };
    const unary = () => {
      if (isOp('-')) {
        i++;
        const a = unary();
        return (x) => -a(x);
      }
      if (isOp('+')) {
        i++;
        return unary();
      }
      return power();
    };
    const power = () => {
      const a = atom();
      if (isOp('^')) {
        i++;
        const b = unary();
        return (x) => Math.pow(a(x), b(x));
      }
      return a;
    };
    const atom = () => {
      const t = peek();
      if (!t) throw new Error('İfade eksik');
      if (t.t === 'num') {
        i++;
        const v = t.v;
        return () => v;
      }
      if (t.t === 'x') {
        i++;
        return (x) => x;
      }
      if (t.t === 'fn') {
        i++;
        const fn = opts.deg && DEG[t.v] ? DEG[t.v] : FUNCS[t.v];
        const a = power();
        return (x) => fn(a(x));
      }
      if (isOp('(')) {
        i++;
        const a = expr();
        expect(')');
        return a;
      }
      if (isOp('|')) {
        i++;
        const a = expr();
        expect('|');
        return (x) => Math.abs(a(x));
      }
      throw new Error('Beklenmeyen: ' + (t.v || t.t));
    };
    const f = expr();
    if (i < toks.length) throw new Error('Fazla ifade: ' + (toks[i].v || toks[i].t));
    return f;
  };

  // Grafiği çizilecek nesnelere dönüştür (koordinat deseniyle aynı eksen: merkez FRAME ortası, 1 birim = 40)
  Pl.build = (src, color, width, range) => {
    const f = Pl.compile(src);
    const UNIT = 40, org = TB.R.coordOrigin(TB.app.board.page), ox = org.x, oy = org.y;
    const { x0, x1 } = range;
    const N = 1400;
    const strokes = [];
    let cur = [];
    let prevY = null;
    const ymax = 1e4;
    for (let k = 0; k <= N; k++) {
      const wx = x0 + ((x1 - x0) * k) / N;
      const x = (wx - ox) / UNIT;
      const y = f(x);
      if (!isFinite(y) || Math.abs(y) > ymax || (prevY != null && Math.abs(y - prevY) > 60)) {
        if (cur.length >= 4) strokes.push(cur);
        cur = [];
        prevY = isFinite(y) ? y : null;
        if (!isFinite(y) || Math.abs(y) > ymax) continue;
      }
      cur.push(Math.round(wx * 10) / 10, Math.round((oy - y * UNIT) * 10) / 10);
      prevY = y;
    }
    if (cur.length >= 4) strokes.push(cur);
    return strokes.map((pts) => ({ id: U.uid(), type: 'stroke', color, width, pts }));
  };

  Pl.open = async () => {
    const app = TB.app, ui = app.ui;
    const last = U.storage.get('plotLast', '2x + 1');
    const inp = h('input', { class: 'text-input', type: 'text', value: last, placeholder: 'y = 2x + 1' });
    const err = h('p', { class: 'muted plot-err' });
    const ex = ['2x + 1', 'x^2 - 3', '-x^2 + 4x', '(x-2)(x+1)', 'sin(x)', 'sqrt(x)', '|x| - 2', '1/x', '2^x'];
    const chips = h('div', { class: 'opt-items' }, ...ex.map((e) => h('button', { class: 'chip', onclick: () => { inp.value = e; inp.focus(); } }, e)));
    const label = ui._toggle('Grafiğin yanına denklemi yaz', U.storage.get('plotLabel', true), (v) => U.storage.set('plotLabel', v));
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') inp.closest('.modal').querySelector('.btn.primary').click();
    });
    const body = h('div', { class: 'form' },
      h('label', null, 'y ='), inp, err,
      h('div', { class: 'opt-title' }, 'Örnekler'), chips, label,
      h('p', { class: 'muted' }, 'Kullanılabilir: + − × ÷ ^ ( ) |x|, sin cos tan sqrt abs ln log exp, pi. Grafik, geçerli kalem rengiyle koordinat düzlemine çizilir; seçip silebilir veya taşıyabilirsiniz.'));
    const check = () => {
      try {
        Pl.compile(inp.value);
        return inp.value;
      } catch (e) {
        return { error: e.message };
      }
    };
    while (true) {
      const r = await ui.modal('Fonksiyon grafiği çiz', body, [
        { label: 'Vazgeç', value: null },
        { label: 'Çiz', value: check, primary: true },
      ]);
      if (r == null) return;
      if (typeof r === 'object' && r.error) {
        err.textContent = 'Hata: ' + r.error;
        continue;
      }
      U.storage.set('plotLast', r);
      Pl.draw(r);
      return;
    }
  };

  Pl.draw = (src) => {
    const app = TB.app, b = app.board, page = b.page;
    if (page.backdrop) {
      app.ui.toast('Grafik için boş bir sayfa açılıyor');
      app.addPage({ pattern: 'coord', color: '#ffffff' });
    } else if (page.bg.pattern !== 'coord') {
      app.setPageBg({ pattern: 'coord' });
    }
    const pg = b.page;
    const vr = b.visibleWorld();
    const pad = vr.w * 0.5;
    // kalem siyah/beyazsa her grafiğe sırayla farklı renk ver
    const PAL = ['#1e66f5', '#e53935', '#2e9d4f', '#f59e0b', '#8e44ad', '#00acc1'];
    const nPlots = pg.objects.filter((o) => o.type === 'text' && /^y = /.test(o.text)).length;
    let color = app.state.color;
    const lc = color.toLowerCase();
    if (lc === '#1a1a1a' || lc === '#ffffff') color = PAL[nPlots % PAL.length];
    const objs = Pl.build(src, color, 3.5 / b.view.z, { x0: vr.x - pad, x1: vr.x + vr.w + pad });
    if (!objs.length) return app.ui.toast('Görünen bölgede çizilecek bir değer yok');
    if (U.storage.get('plotLabel', true)) {
      // denklemi grafiğin görünen sağ üst kısmına yaz
      let best = null;
      for (const o of objs)
        for (let i = 0; i < o.pts.length; i += 2) {
          const x = o.pts[i], y = o.pts[i + 1];
          if (x > vr.x + vr.w * 0.55 && x < vr.x + vr.w * 0.85 && y > vr.y + vr.h * 0.1 && y < vr.y + vr.h * 0.8) {
            if (!best || x > best[0]) best = [x, y];
          }
        }
      if (!best) best = [vr.x + vr.w * 0.65, vr.y + vr.h * 0.2];
      const text = 'y = ' + String(src).replace(/^\s*(y|f\s*\(\s*x\s*\))\s*=\s*/i, '').replace(/\^2(?![0-9])/g, '²').replace(/\^3(?![0-9])/g, '³').replace(/\*/g, '·');
      const label = { id: U.uid(), type: 'text', x: best[0] + 14 / b.view.z, y: best[1] - 44 / b.view.z, text, size: 30 / b.view.z, color, bold: true };
      // başka bir denklemle çakışıyorsa aşağı kaydır
      const others = pg.objects.filter((o) => o.type === 'text');
      for (let guard = 0; guard < 20; guard++) {
        const lb = TB.R.bbox(label);
        const hit = others.find((o) => U.rectsOverlap(TB.R.bbox(o), lb));
        if (!hit) break;
        const hb = TB.R.bbox(hit);
        Object.assign(label, { y: hb.y + hb.h + 8 / b.view.z });
      }
      objs.push(label);
    }
    TB.M.commit(pg, [...pg.objects, ...objs]);
    b.requestRender('main');
  };
})(window.TB);
