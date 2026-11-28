#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Tebeşir GTK öz-testi. Uygulamayı açar, web tarafında çizim/kayıt/PDF işlemleri yapar,
Python köprüsünün sonuçlarını ve ekran görüntüsünü kaydeder, sonra normal yoldan kapatır.

Kullanım (ekransız):
  xvfb-run -a -s "-screen 0 1920x1080x24" python3 tests/selftest.py [uygulama_klasörü] [çıktı_öneki]
"""
import json
import os
import sys

APP_DIR = sys.argv[1] if len(sys.argv) > 1 else "/usr/share/tebesir"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp/tebesir_selftest"
sys.path.insert(0, APP_DIR)
os.environ.setdefault("TEBESIR_DEBUG", "1")

import tebesir_gtk as T  # noqa: E402
from gi.repository import GLib, WebKit2  # noqa: E402

results = {}

JS = r"""
(async () => {
  const A = TB.app, IO = TB.IO, M = TB.M, out = { native: TB.Native.available, libraryDir: TB.Native.libraryDir };
  out.openedAtStart = [A.doc.title, A.doc.pages.length];
  const tb = document.getElementById('toolbar');
  out.toolbar = { scroll: tb.scrollWidth, client: tb.clientWidth, fits: tb.scrollWidth <= tb.clientWidth };
  try {
    await A.newDoc({ title: 'GTK Deneme Dersi', layout: 'vertical', size: { w: 1920, h: 1080 }, color: '#ffffff', pattern: 'grid' });
    A.addPage(); A.addPage(); A.goto(0);
    const page = A.doc.pages[0];
    M.commit(page, [...page.objects, { id: 't1', type: 'stroke', color: '#e53935', width: 6, pts: [200, 200, 500, 420, 800, 260, 1000, 500] }]);
    M.commit(page, [...page.objects, { id: 't2', type: 'shape', kind: 'polygon', color: '#1e66f5', width: 4, fill: false, pts: TB.regularPolygon(1400, 450, 220, 5) }]);
    M.commit(page, [...page.objects, { id: 't3', type: 'stroke', pen: 'fountain', color: '#2e9d4f', width: 9, ws: [3, 6, 9, 6, 3], pts: [200, 700, 400, 760, 600, 700, 800, 760, 1000, 700] }]);
    const p2 = A.doc.pages[1];
    M.commit(p2, [...p2.objects, { id: 'n1', type: 'note', x: 300, y: 300, size: 50, text: 'GTK notu', color: '#fdd835' }]);
    A.board.zoomBy(0.6);
    await A.saveNow();
    const testId = A.doc.id;
    out.continuous = { layout: A.doc.layout, pages: A.doc.pages.length, visible: A.board._visiblePages().length };
    // klasör, favori, çöp kutusu (dosyalar diskte taşınır)
    await IO.addFolder('Matematik');
    await IO.updateLesson(testId, { folder: 'Matematik', fav: true });
    out.folders = await IO.folders();
    let L = await IO.listLessons();
    out.afterFolder = L.filter((l) => l.id === testId).map((l) => [l.title, l.folder, l.fav, l.file]);
    const dup = await IO.duplicateLesson(testId);
    await IO.updateLesson(dup.id, { trashed: Date.now() });
    L = await IO.listLessons();
    out.trash = L.filter((l) => l.trashed).map((l) => [l.title, l.loc]);
    await IO.updateLesson(dup.id, { trashed: null });
    await IO.deleteLesson(dup.id);
    out.versions = (await IO.listVersions(testId)).length;
    TB.U.storage.set('selftest', { ok: 1 });
    out.kv = TB.U.storage.get('selftest');
    const re = await IO.loadLesson(testId);
    out.reload = re ? [re.title, re.pages.length, re.pages[0].objects.length, re.id === testId, re.folder] : null;
    // PDF içe aktarma + içindekiler + metin
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF();
    pdf.setFontSize(26);
    pdf.text('Merhaba Pardus', 20, 40);
    pdf.outline.add(null, 'Giris', { pageNumber: 1 });
    pdf.addPage();
    pdf.text('Ikinci sayfa', 20, 40);
    await IO.openFiles([new File([pdf.output('arraybuffer')], 'deneme.pdf', { type: 'application/pdf' })]);
    out.pdf = [A.doc.title, A.doc.pages.length, !!A.board.page.backdrop, A.doc.outline.map((o) => o.title)];
    out.pdfText = (await TB.PdfText.items(A.doc.pages[0])).map((i) => i.str);
    out.search = (await TB.Sidebar.search('pardus')).length;
    await new Promise((r) => setTimeout(r, 600));
    await A.openLesson(testId);
    A.board.fit();
    TB.Geo.toggleRuler();
    A.ui.togglePages(true, 'pages');
    await new Promise((r) => setTimeout(r, 1200));
    out.finalTitle = A.doc.title;
  } catch (e) {
    out.error = String((e && e.stack) || e);
  }
  TB.Native.send('testResult', { data: out });
})();
"""


class TestWindow(T.TebesirWindow):
    def cmd_ready(self):
        r = super().cmd_ready()
        GLib.timeout_add(1200, self._go)
        return r

    def _go(self):
        self.run_js(JS)
        return False

    def cmd_testResult(self, data):
        results.update(data)
        lib = self.app.library.dir
        files = []
        for root, _d, fs in os.walk(lib):
            files += [os.path.relpath(os.path.join(root, f), lib) for f in fs]
        results["filesOnDisk"] = sorted(files)
        results["settingsKeys"] = sorted(self.app.settings.data.keys())
        results["windowWidth"] = self.view.get_allocated_width()
        self.view.get_snapshot(WebKit2.SnapshotRegion.VISIBLE, WebKit2.SnapshotOptions.NONE, None, self._snap)
        return True

    def _snap(self, view, res):
        try:
            view.get_snapshot_finish(res).write_to_png(OUT + ".png")
            results["snapshot"] = OUT + ".png"
        except Exception as e:  # noqa: BLE001
            results["snapshotError"] = str(e)
        # normal kapatma yolu: son kayıt + closeReady
        self.on_delete()


T.TebesirWindow = TestWindow


def main():
    app = T.TebesirApp()

    def timeout():
        results["timeout"] = True
        app.quit()
        return False

    GLib.timeout_add_seconds(60, timeout)
    args = [sys.argv[0]] + ([os.environ["OPEN_FILE"]] if os.environ.get("OPEN_FILE") else [])
    code = app.run(args)
    results["exitCode"] = code
    results["settingsFileSaved"] = os.path.isfile(T.SETTINGS_FILE)
    with open(OUT + ".json", "w", encoding="utf-8") as f:
        json.dump(results, f, ensure_ascii=False, indent=1)
    print(json.dumps(results, ensure_ascii=False, indent=1))
    return 0 if not results.get("error") and not results.get("timeout") else 1


if __name__ == "__main__":
    sys.exit(main())
