/* Tebeşir — ekle menüsü: yorum notu, bağlantı (sayfa / web / ders), bölge yakalama, ses kaydı */
(function (TB) {
  'use strict';
  const U = TB.U, R = TB.R, M = TB.M;
  const h = U.h;
  const I = (n, s) => TB.icon(n, s);
  const In = (TB.Insert = {});
  const app = () => TB.app;
  const board = () => TB.app.board;

  /* ================= Çizim: not, bağlantı, PDF metin işareti ================= */
  In.drawNote = (ctx, o) => {
    const s = o.size;
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.shadowColor = 'rgba(0,0,0,0.25)';
    ctx.shadowBlur = s * 0.15;
    ctx.shadowOffsetY = s * 0.05;
    ctx.fillStyle = o.color || '#fdd835';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(s, 0);
    ctx.lineTo(s, s * 0.72);
    ctx.lineTo(s * 0.72, s);
    ctx.lineTo(0, s);
    ctx.closePath();
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.beginPath();
    ctx.moveTo(s, s * 0.72);
    ctx.lineTo(s * 0.72, s * 0.72);
    ctx.lineTo(s * 0.72, s);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = s * 0.06;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const y of [0.28, 0.46, 0.64]) {
      ctx.moveTo(s * 0.18, s * y);
      ctx.lineTo(s * (y > 0.6 ? 0.56 : 0.8), s * y);
    }
    ctx.stroke();
    ctx.restore();
  };

  const mctx = document.createElement('canvas').getContext('2d');
  In.linkBox = (o) => {
    mctx.font = `600 ${o.size}px ${R.FONT}`;
    const w = mctx.measureText(o.text || 'Bağlantı').width + o.size * 1.1;
    return { x: o.x, y: o.y, w, h: o.size * 1.3 };
  };
  In.drawLink = (ctx, o) => {
    const s = o.size;
    ctx.save();
    ctx.fillStyle = o.color || '#1e66f5';
    ctx.strokeStyle = ctx.fillStyle;
    ctx.font = `600 ${s}px ${R.FONT}`;
    ctx.textBaseline = 'top';
    // zincir simgesi
    ctx.lineWidth = s * 0.1;
    const cx = o.x + s * 0.4, cy = o.y + s * 0.6;
    ctx.beginPath();
    ctx.ellipse(cx - s * 0.12, cy + s * 0.08, s * 0.2, s * 0.12, -Math.PI / 4, 0, Math.PI * 2);
    ctx.ellipse(cx + s * 0.12, cy - s * 0.08, s * 0.2, s * 0.12, -Math.PI / 4, 0, Math.PI * 2);
    ctx.stroke();
    const tx = o.x + s * 0.95;
    ctx.fillText(o.text || 'Bağlantı', tx, o.y + s * 0.1);
    const w = mctx.measureText ? (mctx.font = ctx.font, mctx.measureText(o.text || 'Bağlantı').width) : 0;
    ctx.fillRect(tx, o.y + s * 1.18, w, Math.max(1, s * 0.06));
    ctx.restore();
  };

  In.drawMark = (ctx, o) => {
    ctx.save();
    for (const r of o.rects) {
      if (o.style === 'hl') {
        ctx.globalAlpha = 0.38;
        ctx.fillStyle = o.color;
        ctx.fillRect(r.x, r.y, r.w, r.h);
      } else {
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = o.color;
        const t = Math.max(1.5, r.h * 0.08);
        const y = o.style === 'under' ? r.y + r.h - t : r.y + r.h * 0.52 - t / 2;
        ctx.fillRect(r.x, y, r.w, t);
      }
    }
    ctx.restore();
  };

  /* ================= Dokunma: bant, bağlantı, not, ses ================= */
  In.tapAt = (x, y) => {
    const A = app(), page = board().page, z = board().view.z;
    const hit = R.topHit(page.objects, x, y, 6 / z, (o) => M.editable(page, o) && ['tape', 'link', 'note'].includes(o.type));
    if (hit) {
      if (hit.type === 'tape') {
        page.objects = page.objects.map((o) => (o === hit ? { ...o, revealed: !o.revealed } : o));
        board().requestRender('main');
        A.changed();
      } else if (hit.type === 'link') In.follow(hit);
      else In.openNote(hit);
      return true;
    }
    // ses kaydı sırasında yazılmış bir çizgiye dokunulursa o andan çal
    if (TB.Audio && TB.Audio.listening()) {
      const s = R.topHit(page.objects, x, y, 8 / z, (o) => o.type === 'stroke' && o.rec);
      if (s) {
        TB.Audio.play(s.rec.a, Math.max(0, s.rec.t - 2));
        return true;
      }
    }
    return false;
  };

  /* ================= Yorum notu ================= */
  In.addNote = () => {
    const A = app(), b = board(), z = b.view.z;
    const vr = b.visibleWorld();
    const o = { id: U.uid(), type: 'note', x: vr.x + vr.w / 2 - 22 / z, y: vr.y + vr.h / 3, size: 44 / z, text: '', color: '#fdd835' };
    const page = b.page;
    M.commit(page, [...page.objects, o]);
    b.requestRender('main');
    In.openNote(o, true);
  };

  In.openNote = (o, isNew) => {
    const A = app(), b = board();
    In.closeNote();
    const [sx, sy] = b.toScreen(o.x + o.size, o.y);
    const ta = h('textarea', { class: 'note-text', rows: '6', placeholder: 'Notunuzu yazın…' });
    ta.value = o.text || '';
    ta.addEventListener('keydown', (e) => e.stopPropagation());
    const colors = h('div', { class: 'note-colors' });
    let color = o.color || '#fdd835';
    for (const c of ['#fdd835', '#ffab91', '#a5d6a7', '#90caf9', '#ce93d8']) {
      colors.appendChild(h('button', { class: 'note-c' + (c === color ? ' active' : ''), style: { '--c': c }, 'aria-label': 'Not rengi', onclick: (e) => {
        color = c;
        colors.querySelectorAll('.note-c').forEach((x) => x.classList.toggle('active', x === e.currentTarget));
      } }));
    }
    const save = () => {
      const page = b.page;
      const cur = page.objects.find((x) => x.id === o.id);
      if (cur && (cur.text !== ta.value || cur.color !== color)) {
        M.commit(page, page.objects.map((x) => (x.id === o.id ? { ...x, text: ta.value, color } : x)));
        b.requestRender('main');
      }
      In.closeNote();
    };
    const del = () => {
      const page = b.page;
      M.commit(page, page.objects.filter((x) => x.id !== o.id));
      b.requestRender('main');
      In.closeNote();
    };
    const pop = h('div', { class: 'note-pop' },
      h('div', { class: 'note-head' }, h('b', null, 'Yorum'), colors),
      ta,
      h('div', { class: 'note-actions' },
        h('button', { class: 'btn danger', onclick: del }, 'Sil'),
        h('button', { class: 'btn primary', onclick: save }, 'Tamam')));
    document.getElementById('overlay').appendChild(pop);
    const W = b.W, H = b.H;
    pop.style.left = U.clamp(sx + 10, 8, W - 340) + 'px';
    pop.style.top = U.clamp(sy, 70, H - 300) + 'px';
    In._note = { pop, save };
    setTimeout(() => ta.focus(), 30);
  };
  In.closeNote = () => {
    if (In._note) {
      In._note.pop.remove();
      In._note = null;
    }
  };

  /* ================= Bağlantı ================= */
  In.addLink = async () => {
    const A = app(), ui = A.ui, doc = A.doc;
    const lessons = (await TB.IO.listLessons()).filter((l) => l.id !== doc.id && !l.trashed);
    let kind = 'page';
    const textInp = h('input', { class: 'text-input', type: 'text', placeholder: 'Bağlantı yazısı (ör. "Konu özeti")' });
    const pageSel = h('select', { class: 'select' }, ...doc.pages.map((p, i) => h('option', { value: p.id, selected: i === Math.min(doc.current + 1, doc.pages.length - 1) }, `${i + 1}. sayfa`)));
    const urlInp = h('input', { class: 'text-input', type: 'text', placeholder: 'https://…' });
    const lesSel = h('select', { class: 'select' }, ...(lessons.length ? lessons.map((l) => h('option', { value: l.id }, l.title)) : [h('option', { value: '' }, 'Başka ders yok')]));
    const fields = { page: pageSel, url: urlInp, lesson: lesSel };
    const holder = h('div', { class: 'link-target' });
    const chips = h('div', { class: 'opt-items' });
    const paint = () => {
      chips.innerHTML = '';
      for (const [k, n] of [['page', 'Bu dersteki sayfa'], ['url', 'Web adresi'], ['lesson', 'Başka ders']])
        chips.appendChild(ui._chip(n, kind === k, () => { kind = k; paint(); }));
      holder.innerHTML = '';
      holder.appendChild(fields[kind]);
    };
    paint();
    const err = h('p', { class: 'muted plot-err' });
    const body = h('div', { class: 'form' }, h('label', null, 'Yazı'), textInp, h('label', null, 'Nereye gitsin?'), chips, holder, err,
      h('p', { class: 'muted' }, 'Bağlantıya dokununca ilgili yere gidilir. Sayfa bağlantıları çift yönlüdür: hedef sayfanın kenar çubuğunda "Bu sayfaya gelen bağlantılar" olarak görünür.'));
    const read = () => {
      let target;
      if (kind === 'page') target = { kind, pageId: pageSel.value };
      else if (kind === 'url') {
        let u = urlInp.value.trim();
        if (!u) return { error: 'Web adresini yazın.' };
        if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
        target = { kind, url: u };
      } else {
        if (!lesSel.value) return { error: 'Bağlanacak başka ders yok.' };
        target = { kind, lessonId: lesSel.value, title: lesSel.options[lesSel.selectedIndex].text };
      }
      const def = kind === 'page' ? pageSel.options[pageSel.selectedIndex].text : kind === 'url' ? target.url.replace(/^https?:\/\//, '') : target.title;
      return { text: textInp.value.trim() || def, target };
    };
    while (true) {
      const r = await ui.modal('Bağlantı ekle', body, [{ label: 'Vazgeç', value: null }, { label: 'Ekle', value: read, primary: true }]);
      if (!r) return;
      if (r.error) { err.textContent = r.error; continue; }
      const b = board(), z = b.view.z, vr = b.visibleWorld();
      const o = { id: U.uid(), type: 'link', x: vr.x + vr.w * 0.1, y: vr.y + vr.h * 0.2, size: 30 / z, text: r.text, target: r.target, color: '#1e66f5' };
      M.commit(b.page, [...b.page.objects, o]);
      A.setTool('select');
      A.tools.select.setSelection([o.id]);
      b.requestRender('main');
      return;
    }
  };

  In.follow = async (o) => {
    const A = app(), t = o.target || {};
    if (t.kind === 'page') {
      const i = A.doc.pages.findIndex((p) => p.id === t.pageId);
      if (i < 0) return A.ui.toast('Bağlantının gösterdiği sayfa silinmiş');
      A.goto(i);
      A.ui.toast(`${i + 1}. sayfaya gidildi`, 1200);
    } else if (t.kind === 'url') {
      window.open(t.url, '_blank', 'noopener');
    } else if (t.kind === 'lesson') {
      await A.openLesson(t.lessonId);
    }
  };

  // Bir sayfaya gelen bağlantılar (çift yönlü bağlantı)
  In.backlinks = (pageId) => {
    const out = [];
    app().doc.pages.forEach((p, i) => {
      for (const o of p.objects) if (o.type === 'link' && o.target && o.target.kind === 'page' && o.target.pageId === pageId) out.push({ page: i, obj: o });
    });
    return out;
  };

  /* ================= Bölge yakalama ================= */
  In.startCapture = () => {
    const A = app();
    A._capturePrev = A.toolName === 'capture' ? A._capturePrev : A.toolName;
    A.setTool('capture');
    A.ui.toast('Yakalamak istediğiniz bölgeyi çerçeve içine alın', 2200);
  };

  class CaptureTool {
    constructor() {
      this.s = null;
    }
    down(p) {
      this.s = { id: p.id, x1: p.x, y1: p.y, x2: p.x, y2: p.y };
      board().requestRender('live');
    }
    move(p) {
      if (!this.s || this.s.id !== p.id) return;
      this.s.x2 = p.x;
      this.s.y2 = p.y;
      board().requestRender('live');
    }
    async up(p) {
      const s = this.s;
      this.s = null;
      board().requestRender('live');
      if (!s) return;
      const A = app(), b = board(), page = b.page;
      const r = U.normRect(s.x1, s.y1, s.x2, s.y2);
      A.setTool(A._capturePrev || 'pen');
      if (r.w * b.view.z < 8 || r.h * b.view.z < 8) return;
      const c = await R.renderPage(page, 2000, { bounds: r, maxScale: 3 });
      const src = c.toDataURL('image/png');
      const o = { id: U.uid(), type: 'image', src, x: r.x + 30 / b.view.z, y: r.y + 30 / b.view.z, w: r.w, h: r.h };
      M.commit(page, [...page.objects, o]);
      A.setTool('select');
      A.tools.select.setSelection([o.id]);
      b.requestRender('main');
      A.ui.toast('Bölge resim olarak eklendi; taşıyabilir veya başka sayfaya kopyalayabilirsiniz');
    }
    cancel() {
      this.s = null;
    }
    drawLive(ctx, b) {
      if (!this.s) return false;
      const r = U.normRect(this.s.x1, this.s.y1, this.s.x2, this.s.y2);
      ctx.fillStyle = 'rgba(37,99,235,0.08)';
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.setLineDash([8 / b.view.z, 6 / b.view.z]);
      ctx.lineWidth = 2 / b.view.z;
      ctx.strokeStyle = '#2563eb';
      ctx.strokeRect(r.x, r.y, r.w, r.h);
      return false;
    }
  }
  In.CaptureTool = CaptureTool;

  /* ================= Ses kaydı (yazıyla eşleşir) ================= */
  const Au = (TB.Audio = { rec: null, el: null, playing: null, urls: new Map() });
  Au.recording = () => !!Au.rec;
  Au.stamp = () => ({ a: Au.rec.id, t: Math.round((performance.now() - Au.rec.t0) / 100) / 10 });
  Au.listening = () => !!document.querySelector('.fpanel[data-key="audio"]');

  Au.start = async () => {
    const A = app();
    if (Au.rec) return;
    if (!navigator.mediaDevices || !window.MediaRecorder) return A.ui.toast('Bu sistemde ses kaydı desteklenmiyor');
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      return A.ui.toast('Mikrofon açılamadı: ' + (e.name === 'NotAllowedError' ? 'izin verilmedi' : e.name === 'NotFoundError' ? 'mikrofon bulunamadı' : e.message));
    }
    const types = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/mp4'];
    const mime = types.find((t) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
    const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks = [];
    mr.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
    mr.start(1000);
    Au.rec = { id: U.uid(), t0: performance.now(), started: Date.now(), mr, stream, chunks, mime: mr.mimeType || mime || 'audio/webm' };
    Au._tick = setInterval(() => A.ui.refreshRecBadge && A.ui.refreshRecBadge(), 500);
    A.ui.refreshRecBadge && A.ui.refreshRecBadge();
    A.ui.toast('Ses kaydı başladı. Bu sırada yazdıklarınız kayıtla eşleşir.', 2200);
  };

  Au.stop = async () => {
    const A = app(), rec = Au.rec;
    if (!rec) return;
    Au.rec = null;
    clearInterval(Au._tick);
    await new Promise((res) => {
      rec.mr.onstop = res;
      try { rec.mr.stop(); } catch (e) { res(); }
    });
    rec.stream.getTracks().forEach((t) => t.stop());
    const blob = new Blob(rec.chunks, { type: rec.mime });
    const data = new Uint8Array(await blob.arrayBuffer());
    const duration = Math.round((performance.now() - rec.t0) / 1000);
    A.doc.assets[rec.id] = { type: 'audio', name: 'Kayıt ' + U.fmtDate(new Date(rec.started)), mime: rec.mime, data, duration, created: rec.started };
    A.changed();
    A.ui.refreshRecBadge && A.ui.refreshRecBadge();
    A.ui.toast(`Kayıt kaydedildi (${fmtT(duration)}). Ekle → Ses kayıtları ile dinleyebilirsiniz.`, 2600);
  };

  const fmtT = (s) => `${Math.floor(s / 60)}:${U.pad2(Math.floor(s % 60))}`;
  Au.fmt = fmtT;

  Au.url = (id) => {
    let u = Au.urls.get(id);
    if (!u) {
      const a = app().doc.assets[id];
      if (!a) return null;
      u = URL.createObjectURL(new Blob([a.data], { type: a.mime || 'audio/webm' }));
      Au.urls.set(id, u);
    }
    return u;
  };

  Au.play = (id, t = 0) => {
    const u = Au.url(id);
    if (!u) return;
    if (!Au.el) {
      Au.el = new Audio();
      Au.el.addEventListener('timeupdate', () => Au._onTime && Au._onTime());
      Au.el.addEventListener('ended', () => Au._onTime && Au._onTime());
    }
    if (Au.playing !== id) {
      Au.el.src = u;
      Au.playing = id;
    }
    const go = () => {
      try { Au.el.currentTime = t; } catch (e) { /* yok say */ }
      Au.el.play().catch(() => {});
    };
    if (Au.el.readyState >= 1) go();
    else Au.el.addEventListener('loadedmetadata', go, { once: true });
    if (!Au.listening()) Au.panel();
    Au._onTime && Au._onTime();
  };

  Au.stopAll = () => {
    if (Au.el) Au.el.pause();
    Au.playing = null;
    for (const u of Au.urls.values()) URL.revokeObjectURL(u);
    Au.urls.clear();
    const p = document.querySelector('.fpanel[data-key="audio"]');
    if (p) p.remove();
  };

  // Kayıtları dinleme paneli
  Au.panel = () => {
    const A = app();
    const list = h('div', { class: 'au-list' });
    const time = h('div', { class: 'au-time' }, '0:00');
    const seek = h('input', { type: 'range', class: 'w-range', min: 0, max: 100, step: 0.1, value: 0, 'aria-label': 'Konum' });
    const playBtn = h('button', { class: 'btn primary au-play' }, 'Oynat');
    const rates = h('div', { class: 'opt-items' });
    const recs = () => Object.entries(A.doc.assets).filter(([, a]) => a.type === 'audio');
    const fill = () => {
      list.innerHTML = '';
      const items = recs();
      if (!items.length) list.appendChild(h('p', { class: 'muted' }, 'Bu derste ses kaydı yok. Ekle → Ses kaydı başlat ile kaydedin.'));
      for (const [id, a] of items) {
        list.appendChild(h('div', { class: 'au-item' + (Au.playing === id ? ' active' : '') },
          h('button', { class: 'au-name', onclick: () => Au.play(id, 0) }, `${a.name} · ${fmtT(a.duration || 0)}`),
          h('button', { class: 'tbtn small', title: 'Sil', 'aria-label': 'Kaydı sil', html: I('trash', 18), onclick: async () => {
            if (!(await A.ui.confirm('Kayıt silinsin mi?', `"${a.name}" kalıcı olarak silinecek.`, 'Sil', true))) return;
            if (Au.playing === id) { Au.el.pause(); Au.playing = null; }
            delete A.doc.assets[id];
            A.changed();
            fill();
          } })));
      }
    };
    for (const r of [0.75, 1, 1.25, 1.5, 2]) {
      rates.appendChild(A.ui._chip(r + '×', r === 1, (e) => {
        if (Au.el) Au.el.playbackRate = r;
        rates.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c.textContent === r + '×'));
      }));
    }
    playBtn.addEventListener('click', () => {
      if (!Au.el || !Au.playing) {
        const first = recs()[0];
        if (first) Au.play(first[0], 0);
        return;
      }
      if (Au.el.paused) Au.el.play();
      else Au.el.pause();
      Au._onTime();
    });
    seek.addEventListener('input', () => {
      if (Au.el && Au.el.duration && isFinite(Au.el.duration)) Au.el.currentTime = (seek.value / 100) * Au.el.duration;
    });
    const skip = (d) => () => { if (Au.el) Au.el.currentTime = Math.max(0, Au.el.currentTime + d); };
    Au._onTime = () => {
      if (!Au.el) return;
      const d = Au.el.duration && isFinite(Au.el.duration) ? Au.el.duration : (A.doc.assets[Au.playing] || {}).duration || 0;
      time.textContent = `${fmtT(Au.el.currentTime || 0)} / ${fmtT(d)}`;
      if (d) seek.value = ((Au.el.currentTime || 0) / d) * 100;
      playBtn.textContent = Au.el.paused ? 'Oynat' : 'Duraklat';
      list.querySelectorAll('.au-item').forEach((it, i) => it.classList.toggle('active', recs()[i] && recs()[i][0] === Au.playing));
    };
    fill();
    const body = h('div', { class: 'fp-body' }, list, time, seek,
      h('div', { class: 'fp-actions' }, h('button', { class: 'btn ghost', onclick: skip(-15) }, '−15 sn'), playBtn, h('button', { class: 'btn ghost', onclick: skip(15) }, '+15 sn')),
      h('div', { class: 'opt-title' }, 'Hız'), rates,
      h('p', { class: 'muted' }, 'Kayıt sırasında yazılan bir çizgiye dokunursanız kayıt o andan çalar (bu panel açıkken).'));
    const el = TB.MathTools.panel('audio', 'Ses kayıtları', 'mic', body, 'wide');
    if (el) {
      const close = el.querySelector('.fpanel-head .tbtn');
      close && close.addEventListener('click', () => Au.el && Au.el.pause());
    }
  };
})(window.TB);
