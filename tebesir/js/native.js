/* Tebeşir — GTK (masaüstü) sürümüyle köprü.
   Uygulama Pardus'ta yerel pencere içinde çalışırken dosya diyalogları, ders arşivi ve ayarlar
   Python tarafında tutulur. Tarayıcıda açıldığında bu dosya hiçbir şey yapmaz. */
window.TB = window.TB || {};
(function (TB) {
  'use strict';
  const handler = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.tebesir;
  const init = window.TB_NATIVE_INIT || null;
  const N = (TB.Native = {
    available: !!(handler && init),
    version: init ? init.version : null,
    libraryDir: init ? init.libraryDir : null,
    kv: (init && init.kv) || {},
  });
  if (!N.available) return;

  let seq = 0;
  const waiting = new Map();

  N.call = (cmd, args) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      waiting.set(id, { resolve, reject });
      handler.postMessage(JSON.stringify({ id, cmd, args: args || {} }));
    });
  N.send = (cmd, args) => handler.postMessage(JSON.stringify({ id: null, cmd, args: args || {} }));
  N._resolve = (id, ok, data) => {
    const w = waiting.get(id);
    if (!w) return;
    waiting.delete(id);
    if (ok) w.resolve(data);
    else w.reject(new Error(data || 'Hata'));
  };

  // Ayarlar (localStorage yerine)
  N.kvGet = (k) => (Object.prototype.hasOwnProperty.call(N.kv, k) ? N.kv[k] : undefined);
  N.kvSet = (k, v) => {
    N.kv[k] = v;
    N.send('kvSet', { key: k, value: v });
  };

  // Python'dan gelen dosyaları (dosya yöneticisinden açılanlar) File nesnesine çevir
  N.toFile = (f) => {
    const bin = atob(f.b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], f.name, { type: f.mime || '' });
  };

  let readyResolve;
  N.ready = new Promise((r) => (readyResolve = r));
  N._appReady = () => {
    readyResolve();
    N.send('ready');
  };
  N.receiveFiles = async (list) => {
    await N.ready;
    TB.IO.openFiles(list.map(N.toFile));
  };

  N.beforeClose = async () => {
    try {
      const app = TB.app;
      if (app && app.doc) {
        app._closing = true;
        app.textEditor && app.textEditor.commit();
        await app.saveNow();
      }
    } catch (e) {
      console.error(e);
    }
    N.send('closeReady');
  };

  N.blobToB64 = (blob) =>
    new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1] || '');
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });

  document.documentElement.classList.add('native');
})(window.TB);
