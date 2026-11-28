/* Tebeşir — matematik araçları: sayı doğrusu ve hesap makinesi */
(function (TB) {
  'use strict';
  const U = TB.U;
  const h = U.h;
  const I = (n, s) => TB.icon(n, s);
  const Mt = (TB.MathTools = {});
  const layer = () => document.getElementById('extras-layer');
  const fmt = (v) => {
    if (!isFinite(v)) return isNaN(v) ? 'Tanımsız' : v > 0 ? '∞' : '−∞';
    let r = Math.abs(v) >= 1e12 || (Math.abs(v) < 1e-6 && v !== 0) ? v.toExponential(6) : String(Math.round(v * 1e10) / 1e10);
    return r.replace('.', ',');
  };

  /* ---------- Yüzen panel (sürüklenebilir) ---------- */
  const panel = (key, title, icon, body, cls = '') => {
    const old = layer().querySelector('.fpanel[data-key="' + key + '"]');
    if (old) {
      old.remove();
      return null;
    }
    const close = h('button', { class: 'tbtn small', title: 'Kapat', 'aria-label': 'Kapat', html: I('close', 22), onclick: () => el.remove() });
    const head = h('div', { class: 'fpanel-head' }, h('span', { class: 'fp-ic', html: I(icon, 20) }), h('span', { class: 'fp-title' }, title), close);
    const el = h('div', { class: 'fpanel ' + cls, 'data-key': key }, head, body);
    layer().appendChild(el);
    el.style.left = Math.max(8, window.innerWidth - el.offsetWidth - 24) + 'px';
    el.style.top = '80px';
    head.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      e.preventDefault();
      try { head.setPointerCapture(e.pointerId); } catch (_) { /* yok say */ }
      const x0 = e.clientX, y0 = e.clientY, l = el.offsetLeft, t = el.offsetTop;
      const mv = (ev) => {
        el.style.left = U.clamp(l + ev.clientX - x0, 0, window.innerWidth - el.offsetWidth) + 'px';
        el.style.top = U.clamp(t + ev.clientY - y0, 0, window.innerHeight - el.offsetHeight) + 'px';
      };
      const up = () => {
        head.removeEventListener('pointermove', mv);
        head.removeEventListener('pointerup', up);
        head.removeEventListener('pointercancel', up);
      };
      head.addEventListener('pointermove', mv);
      head.addEventListener('pointerup', up);
      head.addEventListener('pointercancel', up);
    });
    return el;
  };

  Mt.panel = panel;

  /* ---------- Sayı doğrusu ---------- */
  Mt.numberLine = async () => {
    const app = TB.app, ui = app.ui;
    const last = U.storage.get('numline', { a: -5, b: 5, step: 1, sub: 0 });
    const num = (label, val) => {
      const inp = h('input', { class: 'text-input', type: 'text', inputmode: 'decimal', value: String(val).replace('.', ',') });
      return { inp, el: h('div', { class: 'nl-field' }, h('label', null, label), inp) };
    };
    const fa = num('Başlangıç', last.a), fb = num('Bitiş', last.b), fs = num('Aralık', last.step);
    let sub = last.sub || 0;
    const subs = h('div', { class: 'opt-items' });
    const fillSubs = () => {
      subs.innerHTML = '';
      for (const [v, n] of [[0, 'Yok'], [2, '2'], [4, '4'], [5, '5'], [10, '10']])
        subs.appendChild(h('button', { class: 'chip' + (sub === v ? ' active' : ''), onclick: () => { sub = v; fillSubs(); } }, n));
    };
    fillSubs();
    const err = h('p', { class: 'muted plot-err' });
    const body = h('div', { class: 'form' },
      h('div', { class: 'nl-row' }, fa.el, fb.el, fs.el),
      h('label', null, 'Ara bölme sayısı (iki sayı arasındaki küçük çizgiler)'), subs, err,
      h('p', { class: 'muted' }, 'Örnek: −5 ile 5 arası, aralık 1. Kesirli aralık da olabilir (0,5 gibi). Oluşan sayı doğrusu seçili gelir; taşıyabilir, büyütebilir ya da üzerine yazabilirsiniz.'));
    const parse = (s) => parseFloat(String(s).replace(',', '.').replace('−', '-'));
    const read = () => {
      const a = parse(fa.inp.value), b = parse(fb.inp.value), step = parse(fs.inp.value);
      if (![a, b, step].every(isFinite)) return { error: 'Lütfen sayı girin.' };
      if (b <= a) return { error: 'Bitiş, başlangıçtan büyük olmalı.' };
      if (step <= 0) return { error: 'Aralık sıfırdan büyük olmalı.' };
      if ((b - a) / step > 60) return { error: 'En fazla 60 aralık olabilir; aralığı büyütün.' };
      return { a, b, step, sub };
    };
    while (true) {
      const r = await ui.modal('Sayı doğrusu', body, [{ label: 'Vazgeç', value: null }, { label: 'Ekle', value: read, primary: true }]);
      if (!r) return;
      if (r.error) {
        err.textContent = r.error;
        continue;
      }
      U.storage.set('numline', r);
      Mt.buildNumberLine(r);
      return;
    }
  };

  Mt.buildNumberLine = ({ a, b, step, sub }) => {
    const app = TB.app, bd = app.board, z = bd.view.z;
    const vr = bd.visibleWorld();
    const W = vr.w * 0.8, x0 = vr.x + vr.w * 0.1, y = vr.y + vr.h * 0.45;
    const n = Math.round((b - a) / step);
    const unit = W / n;
    let color = app.state.color;
    const width = Math.max(app.strokeWidth(app.state.widths.shape), 2 / z);
    const objs = [];
    const ext = Math.min(unit * 0.6, 60 / z);
    objs.push({ id: U.uid(), type: 'shape', kind: 'darrow', x1: x0 - ext, y1: y, x2: x0 + W + ext, y2: y, color, width, fill: false });
    const T = 16 / z, t = 9 / z, size = 26 / z;
    for (let i = 0; i <= n; i++) {
      const x = x0 + i * unit;
      objs.push({ id: U.uid(), type: 'stroke', color, width, pts: [x, y - T, x, y + T] });
      const v = Math.round((a + i * step) * 1e9) / 1e9;
      const text = String(v).replace('.', ',').replace(/^-/, '−');
      const lab = { id: U.uid(), type: 'text', x, y: y + T + 8 / z, text, size, color, bold: v === 0 };
      const bb = TB.R.bbox(lab);
      lab.x = x - bb.w / 2;
      objs.push(lab);
      if (sub > 1 && i < n)
        for (let j = 1; j < sub; j++) {
          const xs = x + (unit * j) / sub;
          objs.push({ id: U.uid(), type: 'stroke', color, width: width * 0.7, pts: [xs, y - t, xs, y + t] });
        }
    }
    const page = bd.page;
    TB.M.commit(page, [...page.objects, ...objs]);
    app.setTool('select');
    app.tools.select.setSelection(objs.map((o) => o.id));
    bd.requestRender('main');
  };

  /* ---------- Hesap makinesi ---------- */
  Mt.calculator = () => {
    let deg = U.storage.get('calcDeg', true);
    const input = h('input', { class: 'calc-input', type: 'text', 'aria-label': 'İşlem', spellcheck: 'false' });
    const out = h('div', { class: 'calc-out' }, '0');
    const hist = h('div', { class: 'calc-hist' });
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        calc(true);
      }
    });
    input.addEventListener('input', () => calc(false));
    const calc = (commit) => {
      const src = input.value.trim();
      if (!src) {
        out.textContent = '0';
        out.classList.remove('err');
        return null;
      }
      try {
        const v = TB.Plot.compile(src, { deg })(0);
        out.textContent = '= ' + fmt(v);
        out.classList.remove('err');
        if (commit) {
          hist.prepend(h('button', { class: 'calc-hrow', onclick: () => { input.value = src; calc(false); } }, `${src} = ${fmt(v)}`));
          while (hist.children.length > 6) hist.lastChild.remove();
        }
        return { src, v };
      } catch (e) {
        if (commit) {
          out.textContent = 'Hata: ' + e.message;
          out.classList.add('err');
        }
        return null;
      }
    };
    const ins = (t) => {
      const s0 = input.selectionStart != null ? input.selectionStart : input.value.length;
      const s1 = input.selectionEnd != null ? input.selectionEnd : input.value.length;
      input.value = input.value.slice(0, s0) + t + input.value.slice(s1);
      const pos = s0 + t.length;
      input.setSelectionRange(pos, pos);
      calc(false);
    };
    const K = [
      ['sin(', 'sin'], ['cos(', 'cos'], ['tan(', 'tan'], ['√(', '√'], ['^', 'xʸ'],
      ['7', '7'], ['8', '8'], ['9', '9'], ['/', '÷'], ['^2', 'x²'],
      ['4', '4'], ['5', '5'], ['6', '6'], ['*', '×'], ['(', '('],
      ['1', '1'], ['2', '2'], ['3', '3'], ['-', '−'], [')', ')'],
      ['0', '0'], [',', ','], ['π', 'π'], ['+', '+'], ['=', '='],
    ];
    const keys = h('div', { class: 'calc-keys' });
    for (const [v, lbl] of K) {
      const cls = v === '=' ? 'ck eq' : /^[0-9,]$/.test(v) ? 'ck num' : 'ck op';
      keys.appendChild(h('button', { class: cls, onclick: () => (v === '=' ? calc(true) : ins(v === '√(' ? 'sqrt(' : v)) }, lbl));
    }
    const degBtn = h('button', { class: 'chip' + (deg ? ' active' : ''), onclick: () => { deg = !deg; U.storage.set('calcDeg', deg); degBtn.classList.toggle('active', deg); degBtn.textContent = deg ? 'Derece' : 'Radyan'; calc(false); } }, deg ? 'Derece' : 'Radyan');
    const toBoard = () => {
      const r = calc(true);
      if (!r) return;
      const app = TB.app, bd = app.board, z = bd.view.z, vr = bd.visibleWorld();
      const text = `${r.src.replace(/\*/g, '·').replace(/sqrt/g, '√')} = ${fmt(r.v)}`;
      const o = { id: U.uid(), type: 'text', x: vr.x + vr.w * 0.1, y: vr.y + vr.h * 0.2, text, size: 40 / z, color: app.state.color, bold: false };
      TB.M.commit(bd.page, [...bd.page.objects, o]);
      bd.requestRender('main');
      app.ui.toast('Tahtaya yazıldı');
    };
    const body = h('div', { class: 'fp-body calc' },
      input, out,
      h('div', { class: 'calc-tools' },
        degBtn,
        h('button', { class: 'chip', onclick: () => { input.value = input.value.slice(0, -1); calc(false); } }, '⌫'),
        h('button', { class: 'chip', onclick: () => { input.value = ''; calc(false); } }, 'Temizle'),
        h('button', { class: 'chip', onclick: toBoard }, 'Tahtaya yaz')),
      keys, hist);
    panel('calc', 'Hesap makinesi', 'calc', body, 'calc-panel');
  };
})(window.TB);
