/* Tebeşir — kayıt (tarayıcı içi), dosya aç/kaydet, PDF/görsel içe aktarma, dışa aktarma */
(function (TB) {
  'use strict';
  const U = TB.U, M = TB.M, R = TB.R;
  const IO = (TB.IO = {});
  const app = () => TB.app;

  /* ---------------- Ders arşivi ----------------
     Tarayıcıda IndexedDB'de, masaüstü (GTK) sürümünde ~/Belgeler/Tebeşir klasöründe tutulur.
     Ders bilgileri: başlık, klasör, favori, çöp kutusu, sürüm geçmişi. */
  const DB_NAME = 'tebesir';
  let dbp = null;
  const db = () => {
    if (!dbp) {
      dbp = new Promise((res, rej) => {
        try {
          if (!window.indexedDB) throw new Error('IndexedDB yok');
          const r = indexedDB.open(DB_NAME, 2);
          r.onupgradeneeded = () => {
            const d = r.result;
            if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'id' });
            if (!d.objectStoreNames.contains('docs')) d.createObjectStore('docs', { keyPath: 'id' });
            if (!d.objectStoreNames.contains('versions')) {
              const v = d.createObjectStore('versions', { keyPath: 'key' });
              v.createIndex('id', 'id');
            }
          };
          r.onsuccess = () => res(r.result);
          r.onerror = () => rej(r.error);
        } catch (e) {
          rej(e);
        }
      });
      dbp.catch(() => {});
    }
    return dbp;
  };
  const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const txDone = (tx) => new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });

  // localStorage yedeği (IndexedDB kullanılamazsa)
  const LS = {
    save(doc, meta) {
      try {
        localStorage.setItem('tebesir:doc', M.toFile(doc));
        localStorage.setItem('tebesir:meta', JSON.stringify(meta));
        return true;
      } catch (e) {
        return false;
      }
    },
    load() {
      try {
        const t = localStorage.getItem('tebesir:doc');
        return t ? M.fromFile(t) : null;
      } catch (e) {
        return null;
      }
    },
    meta() {
      try {
        const m = JSON.parse(localStorage.getItem('tebesir:meta') || 'null');
        return m ? [m] : [];
      } catch (e) {
        return [];
      }
    },
  };

  const storableDoc = (doc) => ({ ...doc, pages: doc.pages.map((p) => ({ ...p })) });

  IO.makeThumb = async (doc) => {
    try {
      const c = await R.renderPage(doc.pages[0], 320, { sync: true, doc, noMeasures: true });
      return c.toDataURL('image/jpeg', 0.7);
    } catch (e) {
      return null;
    }
  };

  const NATIVE = () => TB.Native && TB.Native.available;
  const VERSION_GAP = 10 * 60 * 1000; // en fazla 10 dakikada bir sürüm
  const VERSION_MAX = 30;

  const metaOf = async (doc) => ({
    id: doc.id, title: doc.title, updated: doc.updated, created: doc.created, pages: doc.pages.length,
    folder: doc.folder || '', fav: !!doc.fav, trashed: doc.trashed || null, thumb: await IO.makeThumb(doc),
  });

  IO.saveLesson = async (doc) => {
    const meta = await metaOf(doc);
    if (NATIVE()) {
      // Masaüstü sürümü: ~/Belgeler/Tebeşir/<klasör>/<ders adı>.tebesir
      try {
        await TB.Native.call('saveLesson', { meta, text: M.toFile(doc) });
        if (!doc.trashed) U.storage.set('last', doc.id);
        return true;
      } catch (e) {
        console.error(e);
        return false;
      }
    }
    try {
      const d = await db();
      const tx = d.transaction(['meta', 'docs', 'versions'], 'readwrite');
      tx.objectStore('meta').put(meta);
      const stored = storableDoc(doc);
      tx.objectStore('docs').put({ id: doc.id, doc: stored });
      // sürüm geçmişi
      const vs = tx.objectStore('versions');
      const keys = await req(vs.index('id').getAllKeys(doc.id));
      const last = keys.length ? Number(String(keys[keys.length - 1]).split(':')[1]) : 0;
      if (Date.now() - last > VERSION_GAP) {
        vs.put({ key: doc.id + ':' + Date.now(), id: doc.id, ts: Date.now(), pages: doc.pages.length, doc: stored });
        for (const k of keys.slice(0, Math.max(0, keys.length + 1 - VERSION_MAX))) vs.delete(k);
      }
      await txDone(tx);
      if (!doc.trashed) U.storage.set('last', doc.id);
      return true;
    } catch (e) {
      console.warn('IndexedDB kaydı başarısız, yerel depolama deneniyor', e);
      U.storage.set('last', doc.id);
      return LS.save(doc, meta);
    }
  };

  IO.loadLesson = async (id) => {
    if (NATIVE()) {
      try {
        const text = await TB.Native.call('loadLesson', { id });
        if (!text) return null;
        const doc = M.fromFile(text);
        doc.id = id; // aynı dosyaya kaydetmeye devam et
        return doc;
      } catch (e) {
        console.error(e);
        return null;
      }
    }
    try {
      const d = await db();
      const rec = await req(d.transaction('docs').objectStore('docs').get(id));
      return rec ? M.normalize(rec.doc) : null;
    } catch (e) {
      const doc = LS.load();
      return doc && (!id || doc.id === id) ? doc : doc;
    }
  };

  IO.loadLast = async () => {
    const id = U.storage.get('last', null);
    if (id) {
      const d = await IO.loadLesson(id);
      if (d && !d.trashed) return d;
    }
    const list = (await IO.listLessons()).filter((l) => !l.trashed);
    if (list.length) return IO.loadLesson(list[0].id);
    return null;
  };

  IO.listLessons = async () => {
    if (NATIVE()) {
      try {
        return await TB.Native.call('listLessons');
      } catch (e) {
        return [];
      }
    }
    try {
      const d = await db();
      const all = await req(d.transaction('meta').objectStore('meta').getAll());
      return all.sort((a, b) => b.updated - a.updated);
    } catch (e) {
      return LS.meta();
    }
  };

  // Bir dersin adını, klasörünü, favorisini, çöp durumunu değiştir
  IO.updateLesson = async (id, patch) => {
    const a = app();
    const doc = a.doc && a.doc.id === id ? a.doc : await IO.loadLesson(id);
    if (!doc) return false;
    Object.assign(doc, patch);
    if (doc === a.doc) {
      a.ui.refreshTitle();
      await a.saveNow();
      return true;
    }
    return IO.saveLesson(doc);
  };

  // Kalıcı olarak sil (çöp kutusundan)
  IO.deleteLesson = async (id) => {
    if (NATIVE()) return TB.Native.call('deleteLesson', { id });
    try {
      const d = await db();
      const tx = d.transaction(['meta', 'docs', 'versions'], 'readwrite');
      tx.objectStore('meta').delete(id);
      tx.objectStore('docs').delete(id);
      const vs = tx.objectStore('versions');
      for (const k of await req(vs.index('id').getAllKeys(id))) vs.delete(k);
      await txDone(tx);
    } catch (e) { /* yok say */ }
  };

  IO.duplicateLesson = async (id) => {
    const doc = await IO.loadLesson(id);
    if (!doc) return null;
    const copy = M.fromFile(M.toFile(doc));
    copy.title = doc.title + ' (kopya)';
    copy.folder = doc.folder;
    copy.created = copy.updated = Date.now();
    await IO.saveLesson(copy);
    return copy;
  };

  /* ---- Sürüm geçmişi ---- */
  IO.listVersions = async (id) => {
    if (NATIVE()) return TB.Native.call('listVersions', { id });
    try {
      const d = await db();
      const all = await req(d.transaction('versions').objectStore('versions').index('id').getAll(id));
      return all.map((v) => ({ ts: v.ts, pages: v.pages })).sort((a, b) => b.ts - a.ts);
    } catch (e) {
      return [];
    }
  };
  IO.loadVersion = async (id, ts) => {
    if (NATIVE()) {
      const text = await TB.Native.call('loadVersion', { id, ts });
      return text ? M.fromFile(text) : null;
    }
    const d = await db();
    const v = await req(d.transaction('versions').objectStore('versions').get(id + ':' + ts));
    return v ? M.normalize(v.doc) : null;
  };
  // Eski sürümü geri yükle: önce şimdiki hâli sürüm olarak sakla
  IO.restoreVersion = async (id, ts) => {
    const old = await IO.loadVersion(id, ts);
    if (!old) return null;
    const a = app();
    const cur = a.doc && a.doc.id === id ? a.doc : await IO.loadLesson(id);
    old.id = id;
    old.title = cur ? cur.title : old.title;
    old.folder = cur ? cur.folder : old.folder;
    old.updated = Date.now();
    await IO.saveLesson(old);
    return old;
  };

  /* ---- Klasörler (boş klasörler de listelensin diye ayrıca saklanır) ---- */
  IO.folders = async (lessons) => {
    const set = new Set(U.storage.get('folders', []));
    for (const l of lessons || (await IO.listLessons())) if (l.folder) set.add(l.folder);
    if (NATIVE()) {
      try {
        for (const f of await TB.Native.call('listFolders')) set.add(f);
      } catch (e) { /* yok say */ }
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'tr'));
  };
  IO.addFolder = async (name) => {
    const l = U.storage.get('folders', []);
    if (!l.includes(name)) U.storage.set('folders', [...l, name]);
    if (NATIVE()) await TB.Native.call('createFolder', { name });
  };
  IO.removeFolder = async (name) => {
    U.storage.set('folders', U.storage.get('folders', []).filter((f) => f !== name));
    for (const l of await IO.listLessons()) if (l.folder === name) await IO.updateLesson(l.id, { folder: '' });
    if (NATIVE()) await TB.Native.call('removeFolder', { name });
  };

  /* ---- Yedekleme ---- */
  IO.backupAll = async () => {
    const a = app();
    a._save && a._save.flush();
    if (NATIVE()) {
      const where = await TB.Native.call('backupAll');
      if (where) a.ui.toast('Yedek kaydedildi: ' + where, 3000);
      return;
    }
    const prog = a.ui.progress('Yedek hazırlanıyor…');
    try {
      const list = (await IO.listLessons()).filter((l) => !l.trashed);
      const lessons = [];
      for (let i = 0; i < list.length; i++) {
        prog.set(i / list.length, list[i].title);
        const d = await IO.loadLesson(list[i].id);
        if (d) lessons.push(JSON.parse(M.toFile(d)));
      }
      const blob = new Blob([JSON.stringify({ app: 'tebesir-yedek', version: 1, created: Date.now(), lessons })], { type: 'application/json' });
      prog.close();
      const name = `Tebeşir yedeği ${U.fmtDate().replace(/[:.]/g, '-')}.tebesir-yedek`;
      const where = await U.download(blob, name);
      if (where) a.ui.toast(where === true ? 'Yedek indirildi: ' + name : 'Yedek kaydedildi: ' + where, 3000);
    } finally {
      prog.close();
    }
  };

  IO.restoreBackup = async () => {
    const a = app();
    if (NATIVE()) {
      const n = await TB.Native.call('restoreBackup');
      if (n != null) a.ui.toast(`${n} ders geri yüklendi`, 2600);
      return n;
    }
    const files = await U.pickFile('.tebesir-yedek,.json', false);
    if (!files.length) return null;
    try {
      const data = JSON.parse(await U.readFile(files[0], 'text'));
      if (!data || data.app !== 'tebesir-yedek' || !Array.isArray(data.lessons)) throw new Error('Bu bir Tebeşir yedeği değil');
      let n = 0;
      for (const raw of data.lessons) {
        const doc = M.fromFile(JSON.stringify(raw));
        await IO.saveLesson(doc);
        n++;
      }
      a.ui.toast(`${n} ders geri yüklendi`, 2600);
      return n;
    } catch (e) {
      a.ui.toast('Yedek açılamadı: ' + e.message);
      return null;
    }
  };

  /* ---------------- Dosyaya kaydet / dosya aç ---------------- */
  IO.saveFile = async () => {
    const a = app();
    a.textEditor.commit();
    const doc = a.doc;
    const blob = new Blob([M.toFile(doc)], { type: 'application/json' });
    const name = U.safeName(doc.title) + '.tebesir';
    if (window.showSaveFilePicker && !NATIVE()) {
      try {
        let hnd = a.fileHandle && a.fileHandleDoc === doc.id ? a.fileHandle : null;
        if (!hnd) {
          hnd = await window.showSaveFilePicker({
            suggestedName: name,
            types: [{ description: 'Tebeşir dersi', accept: { 'application/json': ['.tebesir'] } }],
          });
        }
        const w = await hnd.createWritable();
        await w.write(blob);
        await w.close();
        a.fileHandle = hnd;
        a.fileHandleDoc = doc.id;
        a.ui.toast('Kaydedildi: ' + hnd.name);
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
        console.warn('Dosya seçici kullanılamadı, indirme yapılıyor', e);
      }
    }
    const where = await U.download(blob, name);
    if (where) a.ui.toast(where === true ? 'Dosya indirildi: ' + name : 'Kaydedildi: ' + where);
  };

  const baseName = (f) => f.name.replace(/\.[^.]+$/, '');
  const isPdf = (f) => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name);
  const isImg = (f) => /^image\//.test(f.type) || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(f.name);
  const isTb = (f) => /\.(tebesir|json)$/i.test(f.name);
  const isOffice = (f) => /\.(docx?|odt|rtf|pptx?|odp|xlsx?|ods)$/i.test(f.name);
  const OFFICE_ACCEPT = '.doc,.docx,.odt,.rtf,.ppt,.pptx,.odp,.xls,.xlsx,.ods';

  IO.openFile = async () => {
    const files = await U.pickFile('.tebesir,.json,application/pdf,.pdf,image/*,' + OFFICE_ACCEPT, true);
    await IO.openFiles(files);
  };

  // Dosyaları yeni ders olarak aç (dosya yöneticisinden açılanlar da buradan geçer)
  IO.openFiles = async (files) => {
    if (!files || !files.length) return;
    const a = app();
    try {
      const f = files[0];
      if (isTb(f)) {
        const doc = M.fromFile(await U.readFile(f, 'text'));
        await a.openDoc(doc);
        a.ui.toast('Ders açıldı: ' + doc.title);
        return;
      }
      const doc = M.newDoc({ title: baseName(f) });
      doc.pages = [];
      await IO.filesToPages(files, doc, (pages) => doc.pages.push(...pages));
      if (!doc.pages.length) doc.pages.push(M.newPage());
      await a.openDoc(doc);
    } catch (e) {
      console.error(e);
      a.ui.toast('Dosya açılamadı: ' + (e.message || e));
    }
  };

  IO.importAsPages = async () => {
    const files = await U.pickFile('application/pdf,.pdf,image/*,' + OFFICE_ACCEPT, true);
    if (!files.length) return;
    const a = app();
    a.textEditor.commit();
    const doc = a.doc;
    let at = doc.current + 1;
    const first = at;
    try {
      await IO.filesToPages(files, doc, (pages) => {
        doc.pages.splice(at, 0, ...pages);
        at += pages.length;
      });
      a.changed();
      a.goto(first);
    } catch (e) {
      console.error(e);
      a.ui.toast('İçe aktarılamadı: ' + (e.message || e));
    }
  };

  IO.filesToPages = async (files, doc, add) => {
    const a = app();
    const prog = a.ui.progress('İçe aktarılıyor…');
    try {
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        if (isPdf(f)) {
          add(await IO.pdfToPages(f, doc, (k, n) => prog.set((i + k / n) / files.length, `${f.name}: ${k} / ${n} sayfa`)));
        } else if (isImg(f)) {
          prog.set(i / files.length, f.name);
          add([await IO.imageToPage(f)]);
        } else if (isOffice(f)) {
          // Word / PowerPoint / Excel: masaüstü sürümünde LibreOffice ile PDF'e çevrilir
          if (!NATIVE()) {
            a.ui.toast('Word / PowerPoint dosyaları Pardus (GTK) sürümünde açılır. Tarayıcıda önce PDF olarak kaydedin.', 4000);
            continue;
          }
          prog.set(i / files.length, `${f.name}: PDF'e çevriliyor (biraz sürebilir)…`);
          const b64 = await TB.Native.blobToB64(f);
          const pdfB64 = await TB.Native.call('convertToPdf', { name: f.name, b64 });
          const pdfFile = TB.Native.toFile({ name: f.name.replace(/\.[^.]+$/, '') + '.pdf', mime: 'application/pdf', b64: pdfB64 });
          add(await IO.pdfToPages(pdfFile, doc, (k, n) => prog.set((i + k / n) / files.length, `${f.name}: ${k} / ${n} sayfa`)));
        }
      }
    } finally {
      prog.close();
    }
  };

  IO.pdfToPages = async (file, doc, onProgress) => {
    if (!window.pdfjsLib) throw new Error('PDF kütüphanesi yüklenemedi');
    const data = new Uint8Array(await U.readFile(file));
    const assetId = U.uid();
    const pdf = await window.pdfjsLib.getDocument({ data: data.slice(), isEvalSupported: false }).promise;
    doc.assets[assetId] = { type: 'pdf', name: file.name, data };
    const pages = [];
    const n = pdf.numPages;
    for (let i = 1; i <= n; i++) {
      const pg = await pdf.getPage(i);
      const vp = pg.getViewport({ scale: 1 });
      const k = vp.width > vp.height ? 1700 / vp.width : 1200 / vp.width;
      pages.push(M.newPage({ backdrop: { kind: 'pdf', asset: assetId, page: i, w: Math.round(vp.width * k), h: Math.round(vp.height * k) } }));
      if (i % 5 === 0 || i === n) {
        onProgress && onProgress(i, n);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    if (TB.Sidebar) await TB.Sidebar.importPdfOutline(pdf, doc, pages);
    pdf.destroy();
    return pages;
  };

  // Büyük görselleri küçültüp dataURL döndürür
  IO.imageDataURL = async (file, max = 2400) => {
    const src = await U.readFile(file, 'dataURL');
    if (/svg/i.test(file.type)) return { src, ...(await U.loadImage(src).then((i) => ({ w: i.naturalWidth || 800, h: i.naturalHeight || 600 }))) };
    const img = await U.loadImage(src);
    let w = img.naturalWidth, hh = img.naturalHeight;
    if (Math.max(w, hh) <= max && file.size < 1.5e6) return { src, w, h: hh };
    const k = Math.min(1, max / Math.max(w, hh));
    w = Math.round(w * k);
    hh = Math.round(hh * k);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = hh;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, hh);
    ctx.drawImage(img, 0, 0, w, hh);
    return { src: c.toDataURL('image/jpeg', 0.88), w, h: hh };
  };

  IO.imageToPage = async (file) => {
    const { src, w, h } = await IO.imageDataURL(file);
    const k = w > h ? 1700 / w : 1200 / w;
    return M.newPage({ backdrop: { kind: 'image', src, w: Math.round(w * k), h: Math.round(h * k) } });
  };

  IO.insertImageFile = async (file) => {
    const { src, w, h } = await IO.imageDataURL(file, 2000);
    IO.insertImageSrc(src, w, h);
  };

  IO.insertImageSrc = (src, w, h) => {
    const a = app();
    const vr = a.board.visibleWorld();
    const k = Math.min((vr.w * 0.6) / w, (vr.h * 0.6) / h, 1 / a.board.view.z * 1.5);
    const o = { id: U.uid(), type: 'image', src, x: vr.x + (vr.w - w * k) / 2, y: vr.y + (vr.h - h * k) / 2, w: w * k, h: h * k };
    const page = a.board.page;
    M.commit(page, [...page.objects, o]);
    a.setTool('select');
    a.tools.select.setSelection([o.id]);
    a.board.requestRender('main');
  };

  /* ---------------- Kamera (belge kamerası / web kamerası) ---------------- */
  IO.camera = async () => {
    const a = app();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return a.ui.toast('Bu tarayıcıda kamera kullanılamıyor');
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    } catch (e) {
      return a.ui.toast('Kamera açılamadı: ' + (e.name === 'NotAllowedError' ? 'izin verilmedi' : e.name === 'NotFoundError' ? 'kamera bulunamadı' : e.message));
    }
    const h = U.h;
    const video = h('video', { class: 'cam-video', autoplay: true, playsinline: true, muted: true });
    video.srcObject = stream;
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    const body = h('div', { class: 'cam' }, video);
    if (devices.length > 1) {
      const sel = h('select', { class: 'select' }, ...devices.map((d, i) => h('option', { value: d.deviceId }, d.label || 'Kamera ' + (i + 1))));
      sel.addEventListener('change', async () => {
        stream.getTracks().forEach((t) => t.stop());
        stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: sel.value }, width: { ideal: 1920 } } });
        video.srcObject = stream;
      });
      body.appendChild(sel);
    }
    const grab = () => {
      const c = document.createElement('canvas');
      c.width = video.videoWidth || 1280;
      c.height = video.videoHeight || 720;
      c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
      return { src: c.toDataURL('image/jpeg', 0.9), w: c.width, h: c.height };
    };
    const r = await a.ui.modal('Kameradan fotoğraf', body, [
      { label: 'Vazgeç', value: null },
      { label: 'Yeni sayfa olarak ekle', value: () => ({ ...grab(), mode: 'page' }) },
      { label: 'Bu sayfaya ekle', value: () => ({ ...grab(), mode: 'insert' }), primary: true },
    ], 'wide');
    stream.getTracks().forEach((t) => t.stop());
    if (!r) return;
    if (r.mode === 'insert') IO.insertImageSrc(r.src, r.w, r.h);
    else {
      const k = r.w > r.h ? 1700 / r.w : 1200 / r.w;
      const doc = a.doc;
      doc.pages.splice(doc.current + 1, 0, M.newPage({ backdrop: { kind: 'image', src: r.src, w: Math.round(r.w * k), h: Math.round(r.h * k) } }));
      a.goto(doc.current + 1);
    }
  };

  IO.placeImage = async () => {
    const files = await U.pickFile('image/*', true);
    for (const f of files) {
      try {
        await IO.insertImageFile(f);
      } catch (e) {
        app().ui.toast('Görsel eklenemedi: ' + f.name);
      }
    }
  };

  /* ---------------- Dışa aktarma ---------------- */
  IO.exportPNG = async () => {
    const a = app();
    a.textEditor.commit();
    const page = a.board.page;
    const c = await R.renderPage(page, 2400, { maxScale: 2 });
    c.toBlob(async (blob) => {
      const name = `${U.safeName(a.doc.title)} - sayfa ${a.doc.current + 1}.png`;
      const where = await U.download(blob, name);
      if (where) a.ui.toast(where === true ? 'Resim indirildi: ' + name : 'Kaydedildi: ' + where);
    }, 'image/png');
  };

  /* ---- SVG: çizgiler, şekiller ve yazılar vektör olarak ---- */
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const n1 = (v) => Math.round(v * 10) / 10;
  const strokeD = (pts) => {
    const n = pts.length / 2;
    if (n === 1) return `M${n1(pts[0])} ${n1(pts[1])}l0.01 0`;
    let d = `M${n1(pts[0])} ${n1(pts[1])}`;
    for (let i = 1; i < n - 1; i++) {
      const x = pts[i * 2], y = pts[i * 2 + 1];
      d += `Q${n1(x)} ${n1(y)} ${n1((x + pts[i * 2 + 2]) / 2)} ${n1((y + pts[i * 2 + 3]) / 2)}`;
    }
    return d + `L${n1(pts[(n - 1) * 2])} ${n1(pts[(n - 1) * 2 + 1])}`;
  };
  const rasterObj = (o) => {
    const b = U.padRect(R.bbox(o), 2);
    const s = 2;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(b.w * s));
    c.height = Math.max(1, Math.ceil(b.h * s));
    const ctx = c.getContext('2d');
    ctx.setTransform(s, 0, 0, s, -b.x * s, -b.y * s);
    R.drawObject(ctx, o);
    return `<image x="${n1(b.x)}" y="${n1(b.y)}" width="${n1(b.w)}" height="${n1(b.h)}" href="${c.toDataURL('image/png')}"/>`;
  };
  IO.pageToSVG = async (page) => {
    const b = R.pageBounds(page);
    const bg = await R.renderPage(page, 2400, { maxScale: 2, bounds: b, skip: () => true });
    const parts = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n1(b.x)} ${n1(b.y)} ${n1(b.w)} ${n1(b.h)}" width="${n1(b.w)}" height="${n1(b.h)}">`,
      `<image x="${n1(b.x)}" y="${n1(b.y)}" width="${n1(b.w)}" height="${n1(b.h)}" href="${bg.toDataURL('image/jpeg', 0.9)}"/>`];
    for (const o of M.visibleObjects(page)) {
      if (o.type === 'stroke' && !o.ws && o.pen !== 'rainbow' && o.pen !== 'pencil') {
        const op = o.hl ? 0.38 : o.alpha || 1;
        parts.push(`<path d="${strokeD(o.pts)}" fill="none" stroke="${o.color}" stroke-width="${n1(o.width)}" stroke-linecap="${o.hl ? 'butt' : 'round'}" stroke-linejoin="round"${op < 1 ? ` stroke-opacity="${op}"` : ''}/>`);
      } else if (o.type === 'shape' && o.kind !== 'table') {
        const fill = o.fill && !['line', 'arrow', 'darrow'].includes(o.kind) ? U.hexToRgba(o.color, 0.22) : 'none';
        const dash = o.dash ? ` stroke-dasharray="${n1(o.width * 3)} ${n1(o.width * 2.5)}"` : '';
        const attrs = `fill="${fill}" stroke="${o.color}" stroke-width="${n1(o.width)}" stroke-linecap="round" stroke-linejoin="round"${dash}`;
        if (o.kind === 'ellipse') parts.push(`<ellipse cx="${n1((o.x1 + o.x2) / 2)}" cy="${n1((o.y1 + o.y2) / 2)}" rx="${n1(Math.abs(o.x2 - o.x1) / 2)}" ry="${n1(Math.abs(o.y2 - o.y1) / 2)}" ${attrs}/>`);
        else if (o.kind === 'line' || o.kind === 'arrow' || o.kind === 'darrow') parts.push(rasterObj(o));
        else parts.push(`<polygon points="${R.shapePoly(o).map(n1).join(' ')}" ${attrs}/>`);
      } else if (o.type === 'text') {
        const lines = R.textLines(o);
        const fam = esc(R.FONTS[o.font] || R.FONT);
        const anchor = o.align === 'center' ? 'middle' : o.align === 'right' ? 'end' : 'start';
        const bb = R.bbox(o);
        const x = o.align === 'center' ? bb.x + bb.w / 2 : o.align === 'right' ? bb.x + bb.w : o.x;
        if (o.bg) parts.push(`<rect x="${n1(bb.x - o.size * 0.25)}" y="${n1(bb.y - o.size * 0.15)}" width="${n1(bb.w + o.size * 0.5)}" height="${n1(bb.h + o.size * 0.3)}" fill="${o.bg}"/>`);
        lines.forEach((l, i) => parts.push(`<text x="${n1(x)}" y="${n1(o.y + i * o.size * R.LINE_H + o.size * 0.9)}" font-family="${fam}" font-size="${n1(o.size)}" fill="${o.color}" text-anchor="${anchor}"${o.bold ? ' font-weight="700"' : ''}${o.italic ? ' font-style="italic"' : ''}${o.underline ? ' text-decoration="underline"' : ''} xml:space="preserve">${esc(l)}</text>`));
      } else if (o.type === 'image') {
        parts.push(`<image x="${n1(o.x)}" y="${n1(o.y)}" width="${n1(o.w)}" height="${n1(o.h)}" href="${o.src}"/>`);
      } else parts.push(rasterObj(o));
    }
    parts.push('</svg>');
    return parts.join('\n');
  };
  IO.exportSVG = async () => {
    const a = app();
    a.textEditor.commit();
    const svg = await IO.pageToSVG(a.board.page);
    const name = `${U.safeName(a.doc.title)} - sayfa ${a.doc.current + 1}.svg`;
    const where = await U.download(new Blob([svg], { type: 'image/svg+xml' }), name);
    if (where) a.ui.toast(where === true ? 'SVG indirildi: ' + name : 'Kaydedildi: ' + where);
  };

  IO.exportPDF = async () => {
    const a = app();
    a.textEditor.commit();
    if (!window.jspdf || !window.jspdf.jsPDF) return a.ui.toast('PDF kütüphanesi yüklenemedi');
    const { jsPDF } = window.jspdf;
    const doc = a.doc;
    const prog = a.ui.progress('PDF hazırlanıyor…');
    try {
      let pdf = null;
      for (let i = 0; i < doc.pages.length; i++) {
        prog.set(i / doc.pages.length, `${i + 1} / ${doc.pages.length} sayfa`);
        const page = doc.pages[i];
        const b = R.pageBounds(page);
        const c = await R.renderPage(page, 2000, { maxScale: 1.6, bounds: b });
        const img = c.toDataURL('image/jpeg', 0.88);
        const pw = b.w * 0.5, ph = b.h * 0.5;
        const orient = pw > ph ? 'l' : 'p';
        if (!pdf) pdf = new jsPDF({ orientation: orient, unit: 'pt', format: [pw, ph], compress: true });
        else pdf.addPage([pw, ph], orient);
        pdf.addImage(img, 'JPEG', 0, 0, pw, ph);
        await new Promise((r) => setTimeout(r, 0));
      }
      prog.set(1, 'Kaydediliyor…');
      const name = U.safeName(doc.title) + '.pdf';
      prog.close();
      const where = await U.download(pdf.output('blob'), name);
      if (where) a.ui.toast(where === true ? 'PDF indirildi: ' + name : 'Kaydedildi: ' + where);
    } catch (e) {
      console.error(e);
      a.ui.toast('PDF oluşturulamadı: ' + (e.message || e));
    } finally {
      prog.close();
    }
  };
})(window.TB);
