#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Tebeşir — Pardus için akıllı tahta defteri (GTK sürümü).

Pencere, menü entegrasyonu, dosya diyalogları, ders arşivi ve ayarlar Python + GTK 3 ile
yerel olarak çalışır. Çizim yüzeyi, web sürümüyle aynı motoru WebKitGTK içinde kullanır;
iki taraf "tebesir" mesaj kanalı üzerinden konuşur.

Dersler:   ~/Belgeler/Tebeşir/*.tebesir   (kullanıcının görebildiği, USB'ye kopyalanabilen klasör)
Ayarlar:   ~/.config/tebesir/ayarlar.json
Dizin:     ~/.local/share/tebesir/dizin.json  (ders listesi ve küçük resimler)
"""

import base64
import hashlib
import json
import mimetypes
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time

import gi

gi.require_version("Gtk", "3.0")
try:
    gi.require_version("WebKit2", "4.1")
except ValueError:
    gi.require_version("WebKit2", "4.0")
from gi.repository import Gio, GLib, Gtk, WebKit2  # noqa: E402

APP_ID = "app.tebesir.Tebesir"
APP_NAME = "Tebeşir"
VERSION = "2.1.0"
ASYNC = object()  # komut yanıtı sonra (iş parçacığından) gelecek

OFFICE_EXT = (".doc", ".docx", ".odt", ".rtf", ".ppt", ".pptx", ".odp", ".xls", ".xlsx", ".ods")
EXT = ".tebesir"


# --------------------------------------------------------------------------- yollar
def find_web_dir():
    env = os.environ.get("TEBESIR_WEB")
    here = os.path.dirname(os.path.abspath(__file__))
    for d in [env, os.path.join(here, "web"), os.path.join(here, "..", "web"),
              os.path.join(here, "..", "..", "tebesir"), "/usr/share/tebesir/web"]:
        if d and os.path.isfile(os.path.join(d, "index.html")):
            return os.path.abspath(d)
    return None


def documents_dir():
    d = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOCUMENTS)
    if not d or os.path.realpath(d) == os.path.realpath(os.path.expanduser("~")):
        for cand in ("~/Belgeler", "~/Documents"):
            p = os.path.expanduser(cand)
            if os.path.isdir(p):
                return p
        return os.path.expanduser("~/Belgeler")
    return d


CONFIG_DIR = os.path.join(GLib.get_user_config_dir(), "tebesir")
DATA_DIR = os.path.join(GLib.get_user_data_dir(), "tebesir")
CACHE_DIR = os.path.join(GLib.get_user_cache_dir(), "tebesir")
SETTINGS_FILE = os.path.join(CONFIG_DIR, "ayarlar.json")
INDEX_FILE = os.path.join(DATA_DIR, "dizin.json")


def library_dir():
    return os.path.join(documents_dir(), "Tebeşir")


def write_atomic(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    mode = "wb" if isinstance(data, (bytes, bytearray)) else "w"
    kw = {} if mode == "wb" else {"encoding": "utf-8"}
    with open(tmp, mode, **kw) as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


def read_json(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def safe_name(title):
    s = re.sub(r'[\\/:*?"<>|\x00-\x1f]+', "-", title or "").strip(" .")
    s = re.sub(r"\s+", " ", s)[:80]
    return s or "Ders"


# --------------------------------------------------------------------------- ders arşivi
class Library:
    """Dersleri ~/Belgeler/Tebeşir altında .tebesir dosyaları olarak saklar.

    Alt klasörler "Derslerim" ekranındaki klasörlerdir. Çöp kutusundaki dersler
    ~/.local/share/tebesir/cop altında, eski sürümler ~/.local/share/tebesir/surumler altında durur.
    """

    VERSION_GAP = 600  # saniye: en fazla 10 dakikada bir sürüm
    VERSION_MAX = 30

    def __init__(self):
        self.dir = library_dir()
        self.trash = os.path.join(DATA_DIR, "cop")
        self.versions = os.path.join(DATA_DIR, "surumler")
        for d in (self.dir, self.trash, self.versions):
            os.makedirs(d, exist_ok=True)
        self.index = read_json(INDEX_FILE, {})

    # ---- yardımcılar ----
    def _save_index(self):
        write_atomic(INDEX_FILE, json.dumps(self.index, ensure_ascii=False))

    def _path(self, e):
        base = self.trash if e.get("loc") == "trash" else self.dir
        return os.path.join(base, e.get("file", ""))

    @staticmethod
    def _folder_name(name):
        return safe_name(name)[:40] if name else ""

    def _unique_path(self, folder_dir, title, keep=None):
        base = safe_name(title)
        path = os.path.join(folder_dir, base + EXT)
        n = 2
        while os.path.exists(path) and path != keep:
            path = os.path.join(folder_dir, f"{base} ({n}){EXT}")
            n += 1
        return path

    def _scan(self):
        """Klasördeki (ve bir alt düzeydeki) .tebesir dosyaları: göreli yol -> klasör adı"""
        out = {}
        try:
            names = sorted(os.listdir(self.dir))
        except OSError:
            return out
        for name in names:
            if name.startswith("."):
                continue
            full = os.path.join(self.dir, name)
            if os.path.isdir(full):
                try:
                    for sub in sorted(os.listdir(full)):
                        if sub.lower().endswith(EXT) and not sub.startswith("."):
                            out[name + "/" + sub] = name
                except OSError:
                    pass
            elif name.lower().endswith(EXT):
                out[name] = ""
        return out

    def _refresh(self):
        """Silinen dosyaları dizinden çıkar, klasöre elle kopyalanan dosyaları ekle."""
        changed = False
        known = set()
        for lid, e in list(self.index.items()):
            if not os.path.isfile(self._path(e)):
                del self.index[lid]
                changed = True
            elif e.get("loc") != "trash":
                known.add(e["file"])
        for rel, folder in self._scan().items():
            if rel in known:
                continue
            p = os.path.join(self.dir, rel)
            lid = "dosya-" + hashlib.sha1(rel.encode("utf-8")).hexdigest()[:12]
            self.index[lid] = {
                "file": rel, "loc": "lib", "folder": folder,
                "title": os.path.basename(rel)[: -len(EXT)],
                "updated": int(os.path.getmtime(p) * 1000),
                "pages": None, "thumb": None, "fav": False, "trashed": None,
            }
            changed = True
        if changed:
            self._save_index()

    # ---- dersler ----
    def list(self):
        self._refresh()
        out = [dict(e, id=lid) for lid, e in self.index.items()]
        out.sort(key=lambda e: e.get("updated") or 0, reverse=True)
        return out

    def save(self, meta, text):
        lid = meta["id"]
        title = meta.get("title") or "Ders"
        trashed = meta.get("trashed")
        folder = self._folder_name(meta.get("folder") or "")
        e = self.index.get(lid)
        old = self._path(e) if e else None
        if trashed:
            path = os.path.join(self.trash, re.sub(r"[^A-Za-z0-9_-]", "_", lid) + EXT)
        else:
            fdir = os.path.join(self.dir, folder) if folder else self.dir
            os.makedirs(fdir, exist_ok=True)
            same_place = (old and os.path.isfile(old) and e.get("loc") != "trash"
                          and os.path.dirname(old) == fdir and safe_name(title) == safe_name(e.get("title")))
            path = old if same_place else self._unique_path(fdir, title, keep=old)
        if old and os.path.isfile(old) and old != path:
            os.replace(old, path)
        write_atomic(path, text)
        loc = "trash" if trashed else "lib"
        rel = os.path.relpath(path, self.trash if trashed else self.dir).replace(os.sep, "/")
        self.index[lid] = {
            "file": rel, "loc": loc, "folder": folder, "title": title,
            "updated": meta.get("updated") or int(time.time() * 1000),
            "created": meta.get("created"),
            "pages": meta.get("pages"), "thumb": meta.get("thumb"),
            "fav": bool(meta.get("fav")), "trashed": trashed,
        }
        self._save_index()
        if not trashed:
            self._snapshot(lid, text)
        return path

    def load(self, lid):
        self._refresh()
        e = self.index.get(lid)
        if not e:
            return None
        with open(self._path(e), encoding="utf-8") as f:
            return f.read()

    def delete(self, lid):
        """Kalıcı silme (çöp kutusundan)."""
        e = self.index.pop(lid, None)
        if e:
            try:
                os.remove(self._path(e))
            except OSError:
                pass
            self._save_index()
        vdir = os.path.join(self.versions, self._safe_id(lid))
        if os.path.isdir(vdir):
            for n in os.listdir(vdir):
                try:
                    os.remove(os.path.join(vdir, n))
                except OSError:
                    pass
            try:
                os.rmdir(vdir)
            except OSError:
                pass
        return True

    # ---- klasörler ----
    def folders(self):
        try:
            return sorted(n for n in os.listdir(self.dir) if not n.startswith(".") and os.path.isdir(os.path.join(self.dir, n)))
        except OSError:
            return []

    def create_folder(self, name):
        name = self._folder_name(name)
        if name:
            os.makedirs(os.path.join(self.dir, name), exist_ok=True)
        return name

    def remove_folder(self, name):
        d = os.path.join(self.dir, self._folder_name(name))
        try:
            os.rmdir(d)  # yalnızca boşsa
        except OSError:
            pass
        return True

    # ---- sürüm geçmişi ----
    @staticmethod
    def _safe_id(lid):
        return re.sub(r"[^A-Za-z0-9_-]", "_", lid)

    def _snapshot(self, lid, text):
        vdir = os.path.join(self.versions, self._safe_id(lid))
        os.makedirs(vdir, exist_ok=True)
        files = sorted(n for n in os.listdir(vdir) if n.endswith(EXT))
        now = int(time.time() * 1000)
        if files and now - int(files[-1][: -len(EXT)]) < self.VERSION_GAP * 1000:
            return
        write_atomic(os.path.join(vdir, f"{now}{EXT}"), text)
        files.append(f"{now}{EXT}")
        for old in files[: max(0, len(files) - self.VERSION_MAX)]:
            try:
                os.remove(os.path.join(vdir, old))
            except OSError:
                pass

    def list_versions(self, lid):
        vdir = os.path.join(self.versions, self._safe_id(lid))
        try:
            files = sorted((n for n in os.listdir(vdir) if n.endswith(EXT)), reverse=True)
        except OSError:
            return []
        return [{"ts": int(n[: -len(EXT)]), "pages": None} for n in files]

    def load_version(self, lid, ts):
        p = os.path.join(self.versions, self._safe_id(lid), f"{int(ts)}{EXT}")
        with open(p, encoding="utf-8") as f:
            return f.read()

    # ---- yedekleme ----
    def backup(self, zpath):
        import zipfile
        n = 0
        with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
            for rel in self._scan():
                z.write(os.path.join(self.dir, rel), "Tebeşir/" + rel)
                n += 1
        return n

    def restore(self, zpath):
        import zipfile
        n = 0
        with zipfile.ZipFile(zpath) as z:
            for info in z.infolist():
                name = info.filename.replace("\\", "/")
                if info.is_dir() or not name.lower().endswith(EXT):
                    continue
                parts = [p for p in name.split("/") if p and p not in (".", "..")]
                if parts and parts[0] == "Tebeşir":
                    parts = parts[1:]
                folder = self._folder_name(parts[0]) if len(parts) > 1 else ""
                fdir = os.path.join(self.dir, folder) if folder else self.dir
                os.makedirs(fdir, exist_ok=True)
                target = self._unique_path(fdir, os.path.basename(parts[-1])[: -len(EXT)])
                with z.open(info) as src:
                    write_atomic(target, src.read())
                n += 1
        self._refresh()
        return n


# --------------------------------------------------------------------------- ayarlar
class Settings:
    """Web tarafının localStorage yerine kullandığı küçük anahtar-değer deposu."""

    def __init__(self):
        self.data = read_json(SETTINGS_FILE, {})
        self._pending = 0

    def set(self, key, value):
        if value is None:
            self.data.pop(key, None)
        else:
            self.data[key] = value
        if not self._pending:
            self._pending = GLib.timeout_add(400, self._on_timer)

    def _on_timer(self):
        self._pending = 0
        self._write()
        return False

    def flush(self):
        if self._pending:
            GLib.source_remove(self._pending)
            self._pending = 0
        self._write()

    def _write(self):
        try:
            write_atomic(SETTINGS_FILE, json.dumps(self.data, ensure_ascii=False, indent=1))
        except OSError as e:
            print("Ayarlar yazılamadı:", e, file=sys.stderr)
        return False


# --------------------------------------------------------------------------- pencere
class TebesirWindow(Gtk.ApplicationWindow):
    def __init__(self, app):
        super().__init__(application=app, title=APP_NAME)
        self.app = app
        self.set_icon_name("tebesir")
        self.set_default_size(1280, 800)
        self.maximize()
        self.ready = False
        self.pending_files = []
        self.closing = False
        self.close_timer = 0
        self._rid = None

        web_dir = find_web_dir()
        if not web_dir:
            self.add(Gtk.Label(label="Tebeşir dosyaları bulunamadı (/usr/share/tebesir/web)."))
            self.show_all()
            return

        os.makedirs(DATA_DIR, exist_ok=True)
        os.makedirs(CACHE_DIR, exist_ok=True)
        dm = WebKit2.WebsiteDataManager(
            base_data_directory=os.path.join(DATA_DIR, "web"),
            base_cache_directory=os.path.join(CACHE_DIR, "web"),
        )
        ctx = WebKit2.WebContext(website_data_manager=dm)
        ctx.set_cache_model(WebKit2.CacheModel.DOCUMENT_VIEWER)

        ucm = WebKit2.UserContentManager()
        ucm.connect("script-message-received::tebesir", self.on_message)
        ucm.register_script_message_handler("tebesir")
        init = {
            "version": VERSION,
            "kv": app.settings.data,
            "libraryDir": app.library.dir,
        }
        ucm.add_script(WebKit2.UserScript(
            "window.TB_NATIVE_INIT = " + json.dumps(init, ensure_ascii=False) + ";",
            WebKit2.UserContentInjectedFrames.TOP_FRAME,
            WebKit2.UserScriptInjectionTime.START,
            None, None,
        ))

        self.view = WebKit2.WebView(web_context=ctx, user_content_manager=ucm)
        s = self.view.get_settings()
        s.set_allow_file_access_from_file_urls(True)
        s.set_enable_media_stream(True)  # belge kamerası
        s.set_enable_developer_extras(bool(os.environ.get("TEBESIR_DEBUG")))
        s.set_enable_write_console_messages_to_stdout(bool(os.environ.get("TEBESIR_DEBUG")))
        s.set_javascript_can_access_clipboard(True)
        s.set_enable_back_forward_navigation_gestures(False)
        self.view.connect("context-menu", lambda *a: not os.environ.get("TEBESIR_DEBUG"))
        self.view.connect("permission-request", self.on_permission)
        self.view.connect("decide-policy", self.on_policy)
        self.view.connect("load-failed", self.on_load_failed)
        self.view.connect("web-process-terminated", self.on_crash)
        self.connect("delete-event", self.on_delete)

        self.add(self.view)
        self.view.load_uri(GLib.filename_to_uri(os.path.join(web_dir, "index.html"), None))
        self.show_all()
        self.view.grab_focus()

    # ---- web tarafıyla iletişim ----
    def run_js(self, script):
        if hasattr(self.view, "evaluate_javascript"):
            self.view.evaluate_javascript(script, -1, None, None, None, None, None)
        else:
            self.view.run_javascript(script, None, None, None)

    def reply(self, rid, ok, data):
        self.run_js("TB.Native._resolve(%s,%s,%s);" % (
            json.dumps(rid), "true" if ok else "false", json.dumps(data, ensure_ascii=False)))

    def on_message(self, _ucm, res):
        try:
            val = res.get_js_value() if hasattr(res, "get_js_value") else res
            msg = json.loads(val.to_string())
        except Exception as e:  # noqa: BLE001
            print("Geçersiz mesaj:", e, file=sys.stderr)
            return
        rid, cmd, args = msg.get("id"), msg.get("cmd"), msg.get("args") or {}
        fn = getattr(self, "cmd_" + str(cmd), None)
        if not fn:
            if rid is not None:
                self.reply(rid, False, "Bilinmeyen komut: %s" % cmd)
            return
        try:
            self._rid = rid
            out = fn(**args)
            if rid is not None and out is not ASYNC:
                self.reply(rid, True, out)
        except Exception as e:  # noqa: BLE001
            print("Komut hatası", cmd, e, file=sys.stderr)
            if rid is not None:
                self.reply(rid, False, str(e))

    # ---- komutlar ----
    def cmd_ready(self):
        self.ready = True
        if self.pending_files:
            files, self.pending_files = self.pending_files, []
            self.send_files(files)
        return True

    def cmd_kvSet(self, key, value=None):
        self.app.settings.set(key, value)
        return True

    def cmd_listLessons(self):
        return self.app.library.list()

    def cmd_saveLesson(self, meta, text):
        return self.app.library.save(meta, text)

    def cmd_loadLesson(self, id):  # noqa: A002
        return self.app.library.load(id)

    def cmd_deleteLesson(self, id):  # noqa: A002
        return self.app.library.delete(id)

    def cmd_listFolders(self):
        return self.app.library.folders()

    def cmd_createFolder(self, name):
        return self.app.library.create_folder(name)

    def cmd_removeFolder(self, name):
        return self.app.library.remove_folder(name)

    def cmd_listVersions(self, id):  # noqa: A002
        return self.app.library.list_versions(id)

    def cmd_loadVersion(self, id, ts):  # noqa: A002
        return self.app.library.load_version(id, ts)

    def cmd_backupAll(self):
        name = "Tebeşir yedeği " + time.strftime("%Y-%m-%d %H-%M") + ".zip"
        dlg = Gtk.FileChooserNative.new("Yedeği kaydet", self, Gtk.FileChooserAction.SAVE, "_Kaydet", "_Vazgeç")
        dlg.set_do_overwrite_confirmation(True)
        dlg.set_current_folder(documents_dir())
        dlg.set_current_name(name)
        flt = Gtk.FileFilter()
        flt.set_name("ZIP arşivi")
        flt.add_pattern("*.zip")
        dlg.add_filter(flt)
        resp = dlg.run()
        path = dlg.get_filename() if resp == Gtk.ResponseType.ACCEPT else None
        dlg.destroy()
        if not path:
            return None
        if not path.lower().endswith(".zip"):
            path += ".zip"
        n = self.app.library.backup(path)
        return f"{path} ({n} ders)"

    def cmd_restoreBackup(self):
        dlg = Gtk.FileChooserNative.new("Yedeği seç", self, Gtk.FileChooserAction.OPEN, "_Aç", "_Vazgeç")
        flt = Gtk.FileFilter()
        flt.set_name("Tebeşir yedeği (ZIP)")
        flt.add_pattern("*.zip")
        flt.add_pattern("*.ZIP")
        dlg.add_filter(flt)
        dlg.set_current_folder(documents_dir())
        resp = dlg.run()
        path = dlg.get_filename() if resp == Gtk.ResponseType.ACCEPT else None
        dlg.destroy()
        if not path:
            return None
        return self.app.library.restore(path)

    def cmd_convertToPdf(self, name, b64):
        """Word / PowerPoint / Excel dosyasını LibreOffice ile PDF'e çevirir (arka planda)."""
        rid = self._rid
        office = shutil.which("libreoffice") or shutil.which("soffice")
        if not office:
            raise RuntimeError("LibreOffice bulunamadı. Pardus'ta: sudo apt install libreoffice")

        def work():
            try:
                with tempfile.TemporaryDirectory(prefix="tebesir-") as tmp:
                    src = os.path.join(tmp, safe_name(os.path.splitext(name)[0]) + os.path.splitext(name)[1].lower())
                    with open(src, "wb") as f:
                        f.write(base64.b64decode(b64))
                    profile = "file://" + os.path.join(tmp, "profil")
                    subprocess.run([office, "-env:UserInstallation=" + profile, "--headless", "--convert-to", "pdf", "--outdir", tmp, src],
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=180, check=False)
                    pdf = os.path.splitext(src)[0] + ".pdf"
                    if not os.path.isfile(pdf):
                        raise RuntimeError("Dosya PDF'e çevrilemedi")
                    with open(pdf, "rb") as f:
                        data = base64.b64encode(f.read()).decode("ascii")
                GLib.idle_add(self.reply, rid, True, data)
            except Exception as e:  # noqa: BLE001
                GLib.idle_add(self.reply, rid, False, str(e))

        threading.Thread(target=work, daemon=True).start()
        return ASYNC

    def cmd_openLibraryFolder(self):
        Gio.AppInfo.launch_default_for_uri(GLib.filename_to_uri(self.app.library.dir, None), None)
        return True

    def cmd_setTitle(self, title):
        self.set_title(f"{title} — {APP_NAME}" if title else APP_NAME)
        return True

    def cmd_closeReady(self):
        self.finish_close()
        return True

    def _filters(self, accept):
        flt = Gtk.FileFilter()
        flt.set_name("Desteklenen dosyalar")
        for tok in (accept or "").split(","):
            tok = tok.strip()
            if not tok:
                continue
            if tok.startswith("."):
                flt.add_pattern("*" + tok)
                flt.add_pattern("*" + tok.upper())
            else:
                flt.add_mime_type(tok)
        all_f = Gtk.FileFilter()
        all_f.set_name("Tüm dosyalar")
        all_f.add_pattern("*")
        return [flt, all_f]

    def cmd_openDialog(self, accept="", multiple=False):
        dlg = Gtk.FileChooserNative.new("Dosya aç", self, Gtk.FileChooserAction.OPEN, "_Aç", "_Vazgeç")
        dlg.set_select_multiple(bool(multiple))
        for f in self._filters(accept):
            dlg.add_filter(f)
        if os.path.isdir(self.app.last_open_dir):
            dlg.set_current_folder(self.app.last_open_dir)
        resp = dlg.run()
        paths = dlg.get_filenames() if resp == Gtk.ResponseType.ACCEPT else []
        dlg.destroy()
        if paths:
            self.app.last_open_dir = os.path.dirname(paths[0])
        return [self.read_file(p) for p in paths]

    def cmd_saveAs(self, name, b64, mime=""):
        ext = os.path.splitext(name)[1].lower()
        dlg = Gtk.FileChooserNative.new("Kaydet", self, Gtk.FileChooserAction.SAVE, "_Kaydet", "_Vazgeç")
        dlg.set_do_overwrite_confirmation(True)
        folder = self.app.library.dir if ext == EXT else documents_dir()
        if self.app.last_save_dir.get(ext) and os.path.isdir(self.app.last_save_dir[ext]):
            folder = self.app.last_save_dir[ext]
        dlg.set_current_folder(folder)
        dlg.set_current_name(name)
        if ext:
            flt = Gtk.FileFilter()
            flt.set_name({".pdf": "PDF belgesi", ".png": "PNG resmi", EXT: "Tebeşir dersi"}.get(ext, ext))
            flt.add_pattern("*" + ext)
            dlg.add_filter(flt)
        resp = dlg.run()
        path = dlg.get_filename() if resp == Gtk.ResponseType.ACCEPT else None
        dlg.destroy()
        if not path:
            return None
        if ext and not path.lower().endswith(ext):
            path += ext
        write_atomic(path, base64.b64decode(b64))
        self.app.last_save_dir[ext] = os.path.dirname(path)
        return path

    # ---- dosyalar ----
    @staticmethod
    def read_file(path):
        with open(path, "rb") as f:
            data = f.read()
        mime = mimetypes.guess_type(path)[0] or ""
        if path.lower().endswith(EXT):
            mime = "application/x-tebesir"
        elif path.lower().endswith(OFFICE_EXT):
            mime = mime or "application/octet-stream"
        return {"name": os.path.basename(path), "mime": mime, "b64": base64.b64encode(data).decode("ascii")}

    def open_paths(self, paths):
        files = []
        for p in paths:
            try:
                files.append(self.read_file(p))
            except OSError as e:
                print("Açılamadı:", p, e, file=sys.stderr)
        if not files:
            return
        if self.ready:
            self.send_files(files)
        else:
            self.pending_files.extend(files)

    def send_files(self, files):
        self.run_js("TB.Native.receiveFiles(%s);" % json.dumps(files))

    # ---- izinler ve gezinme ----
    def on_permission(self, _view, req):
        if isinstance(req, WebKit2.UserMediaPermissionRequest):
            req.allow()  # yalnızca kendi sayfamız; kamera düğmesine basıldığında istenir
        else:
            req.deny()
        return True

    def on_policy(self, _view, decision, kind):
        if kind == WebKit2.PolicyDecisionType.NAVIGATION_ACTION:
            uri = decision.get_navigation_action().get_request().get_uri()
            if uri.startswith("file:") or uri.startswith("about:") or uri.startswith("data:") or uri.startswith("blob:"):
                return False
            decision.ignore()
            try:
                Gio.AppInfo.launch_default_for_uri(uri, None)
            except GLib.Error:
                pass
            return True
        if kind == WebKit2.PolicyDecisionType.NEW_WINDOW_ACTION:
            decision.ignore()
            return True
        return False

    def on_load_failed(self, _view, _event, uri, err):
        print("Yüklenemedi:", uri, err.message if err else "", file=sys.stderr)
        return False

    def on_crash(self, _view, reason):
        print("Çizim süreci kapandı, yeniden yükleniyor:", reason, file=sys.stderr)
        self.ready = False
        GLib.timeout_add(300, lambda: (self.view.reload(), False)[1])

    # ---- kapatma: son değişiklikleri kaydetmeden kapanma ----
    def on_delete(self, *_a):
        if self.closing:
            return False
        if not self.ready:
            return False
        self.closing = True
        self.run_js("TB.Native.beforeClose();")
        self.close_timer = GLib.timeout_add(2500, self._close_timeout)
        return True

    def _close_timeout(self):
        self.close_timer = 0
        self.finish_close()
        return False

    def finish_close(self):
        if self.close_timer:
            GLib.source_remove(self.close_timer)
            self.close_timer = 0
        self.app.settings.flush()
        self.closing = True
        self.destroy()
        return False


class TebesirApp(Gtk.Application):
    def __init__(self):
        super().__init__(application_id=APP_ID, flags=Gio.ApplicationFlags.HANDLES_OPEN)
        GLib.set_application_name(APP_NAME)
        GLib.set_prgname("tebesir")
        self.window = None
        self.settings = None
        self.library = None
        self.last_open_dir = os.path.expanduser("~")
        self.last_save_dir = {}

    def do_startup(self):
        Gtk.Application.do_startup(self)
        self.settings = Settings()
        self.library = Library()
        self.last_open_dir = documents_dir()

    def do_activate(self):
        if not self.window:
            self.window = TebesirWindow(self)
        self.window.present()

    def do_open(self, files, _n, _hint):
        self.do_activate()
        self.window.open_paths([f.get_path() for f in files if f.get_path()])

    def do_shutdown(self):
        if self.settings:
            self.settings.flush()
        Gtk.Application.do_shutdown(self)


def main():
    if "--version" in sys.argv:
        print(f"{APP_NAME} {VERSION}")
        return 0
    return TebesirApp().run(sys.argv)


if __name__ == "__main__":
    sys.exit(main())
