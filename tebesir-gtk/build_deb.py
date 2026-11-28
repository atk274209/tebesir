#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Tebeşir .deb paketi oluşturucu.

Kullanım:   python3 build_deb.py
Çıktı:      dist/tebesir_<sürüm>_all.deb

Yalnızca Python standart kütüphanesi kullanır; Linux'ta dpkg-deb, Windows'ta hiçbir ek araç gerekmez.
Web arayüzü ../tebesir klasöründen alınır.
"""
import gzip
import hashlib
import io
import os
import re
import sys
import tarfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
WEB_SRC = os.path.normpath(os.path.join(HERE, "..", "tebesir"))
DIST = os.path.join(HERE, "dist")

PKG = "tebesir"
# Paketi dağıtacak kişi/kurum: TEBESIR_MAINTAINER="Ad Soyad <eposta>" ortam değişkeniyle değiştirilebilir
MAINTAINER = os.environ.get("TEBESIR_MAINTAINER", "Tebesir Gelistiricileri <tebesir@localhost>")
WEB_PARTS = ["index.html", "css", "js", "vendor", "icons"]


def version():
    src = open(os.path.join(HERE, "src", "tebesir_gtk.py"), encoding="utf-8").read()
    return re.search(r'^VERSION = "([^"]+)"', src, re.M).group(1)


LAUNCHER = """#!/bin/sh
# Tebeşir başlatıcı
exec /usr/bin/python3 /usr/share/tebesir/tebesir_gtk.py "$@"
"""

POSTINST = """#!/bin/sh
set -e
if [ "$1" = "configure" ]; then
    command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database -q /usr/share/applications || true
    command -v update-mime-database >/dev/null 2>&1 && update-mime-database /usr/share/mime || true
    command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -q -t -f /usr/share/icons/hicolor || true
fi
exit 0
"""

POSTRM = """#!/bin/sh
set -e
if [ "$1" = "remove" ] || [ "$1" = "purge" ]; then
    command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database -q /usr/share/applications || true
    command -v update-mime-database >/dev/null 2>&1 && update-mime-database /usr/share/mime || true
    command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -q -t -f /usr/share/icons/hicolor || true
fi
exit 0
"""

COPYRIGHT = """Format: https://www.debian.org/doc/packaging-manuals/copyright-format/1.0/
Upstream-Name: Tebeşir

Files: *
Copyright: 2026 Tebeşir geliştiricileri
Comment: Okul akıllı tahtaları için hazırlanmış uygulama.

Files: usr/share/tebesir/web/vendor/pdfjs/*
Copyright: Mozilla Foundation
License: Apache-2.0
 /usr/share/common-licenses/Apache-2.0 dosyasına bakın.

Files: usr/share/tebesir/web/vendor/jspdf/*
Copyright: James Hall, yWorks GmbH ve katkıda bulunanlar
License: MIT
 Lisans metni usr/share/tebesir/web/vendor/jspdf/LICENSE dosyasındadır.
"""

MANPAGE = r""".TH TEBESIR 1 "2026" "Tebeşir" "Kullanıcı Komutları"
.SH AD
tebesir \- akıllı tahta için yazı, çizim ve PDF defteri
.SH KULLANIM
.B tebesir
[\fIDOSYA\fR...]
.SH AÇIKLAMA
Tebeşir, Pardus ETAP akıllı tahtalar için defter uygulamasıdır. Verilen .tebesir,
PDF veya görsel dosyaları açar. Dersler ~/Belgeler/Tebeşir klasörüne kaydedilir.
.SH SEÇENEKLER
.TP
.B \-\-version
Sürümü gösterir.
"""

DESCRIPTION = """Description: Akıllı tahta için yazı, çizim ve PDF defteri
 Tebeşir, Pardus ETAP akıllı tahtalar için hazırlanmış bir defter uygulamasıdır.
 Sayfalar alt alta kayar ya da sonsuz tuval kullanılır. Kalem türleri (tükenmez,
 dolma, kurşun, kaligrafi), fosforlu, silgi, akıllı şekil, düzgün çokgenler,
 iç açı gösterimi, katmanlar, yorum notları, bağlantılar, ses kaydı, cetvel,
 gönye, iletki, pergel, fonksiyon grafiği ve hesap makinesi içerir. PDF, Word ve
 PowerPoint dosyalarını açar; PDF metnini vurgular, içinde arar. Dersler
 ~/Belgeler/Tebeşir klasörüne kaydedilir; klasör, favori, çöp kutusu, sürüm
 geçmişi ve yedekleme vardır. İnternet gerektirmez.
"""


class Tree:
    """Paket içeriği: yol -> (bayt, izin)"""

    def __init__(self):
        self.files = {}

    def add_bytes(self, path, data, mode=0o644):
        self.files[path.lstrip("/")] = (data if isinstance(data, bytes) else data.encode("utf-8"), mode)

    def add_file(self, path, src, mode=0o644):
        with open(src, "rb") as f:
            data = f.read()
        # Windows'ta düzenlenen metin dosyalarında CRLF kalmasın
        if src.endswith((".js", ".css", ".html", ".py", ".desktop", ".xml", ".svg", ".md", ".sh")):
            data = data.replace(b"\r\n", b"\n")
        self.add_bytes(path, data, mode)

    def add_dir(self, dest, src, skip=()):
        for root, dirs, files in os.walk(src):
            dirs.sort()
            for name in sorted(files):
                if name in skip or name.endswith((".map", ".tmp")):
                    continue
                full = os.path.join(root, name)
                rel = os.path.relpath(full, src).replace(os.sep, "/")
                self.add_file(dest.rstrip("/") + "/" + rel, full)

    def dirs(self):
        out = set()
        for p in self.files:
            parts = p.split("/")[:-1]
            for i in range(1, len(parts) + 1):
                out.add("/".join(parts[:i]))
        return sorted(out)


def tar_gz(entries_dirs, entries_files, mtime):
    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode="w", format=tarfile.GNU_FORMAT) as tar:
        def info(name, typ, mode, size=0):
            ti = tarfile.TarInfo(name)
            ti.type = typ
            ti.mode = mode
            ti.size = size
            ti.mtime = mtime
            ti.uid = ti.gid = 0
            ti.uname = ti.gname = "root"
            return ti

        for d in entries_dirs:
            tar.addfile(info("./" + d + "/" if d else "./", tarfile.DIRTYPE, 0o755))
        for name, (data, mode) in entries_files:
            tar.addfile(info("./" + name, tarfile.REGTYPE, mode, len(data)), io.BytesIO(data))
    return gzip.compress(raw.getvalue(), compresslevel=9, mtime=mtime)


def ar_archive(members, mtime):
    out = io.BytesIO()
    out.write(b"!<arch>\n")
    for name, data in members:
        hdr = "%-16s%-12d%-6d%-6d%-8s%-10d`\n" % (name, mtime, 0, 0, "100644", len(data))
        assert len(hdr) == 60
        out.write(hdr.encode("ascii"))
        out.write(data)
        if len(data) % 2:
            out.write(b"\n")
    return out.getvalue()


def build():
    ver = version()
    if not os.path.isfile(os.path.join(WEB_SRC, "index.html")):
        sys.exit("Web dosyaları bulunamadı: " + WEB_SRC)
    mtime = int(os.environ.get("SOURCE_DATE_EPOCH", time.time()))

    t = Tree()
    t.add_bytes("usr/bin/tebesir", LAUNCHER, 0o755)
    t.add_file("usr/share/tebesir/tebesir_gtk.py", os.path.join(HERE, "src", "tebesir_gtk.py"))
    for part in WEB_PARTS:
        src = os.path.join(WEB_SRC, part)
        if os.path.isdir(src):
            t.add_dir("usr/share/tebesir/web/" + part, src)
        else:
            t.add_file("usr/share/tebesir/web/" + part, src)
    t.add_file("usr/share/applications/tebesir.desktop", os.path.join(HERE, "data", "tebesir.desktop"))
    t.add_file("usr/share/icons/hicolor/scalable/apps/tebesir.svg", os.path.join(HERE, "data", "tebesir.svg"))
    t.add_file("usr/share/mime/packages/tebesir.xml", os.path.join(HERE, "data", "tebesir-mime.xml"))
    t.add_file("usr/share/metainfo/app.tebesir.Tebesir.metainfo.xml", os.path.join(HERE, "data", "app.tebesir.Tebesir.metainfo.xml"))
    t.add_bytes("usr/share/doc/tebesir/copyright", COPYRIGHT)
    t.add_bytes("usr/share/man/man1/tebesir.1.gz", gzip.compress(MANPAGE.encode("utf-8"), mtime=mtime))
    changelog = f"tebesir ({ver}) stable; urgency=medium\n\n  * GTK sürümü: yerel pencere, dosya diyalogları,\n    ~/Belgeler/Tebeşir ders arşivi.\n\n -- {MAINTAINER}  {time.strftime('%a, %d %b %Y %H:%M:%S +0000', time.gmtime(mtime))}\n"
    t.add_bytes("usr/share/doc/tebesir/changelog.gz", gzip.compress(changelog.encode("utf-8"), mtime=mtime))

    files = sorted(t.files.items())
    installed_kb = (sum(len(d) for _, (d, _) in files) + 1023) // 1024
    control = (
        f"Package: {PKG}\n"
        f"Version: {ver}\n"
        "Section: education\n"
        "Priority: optional\n"
        "Architecture: all\n"
        "Depends: python3 (>= 3.7), python3-gi, gir1.2-gtk-3.0, gir1.2-webkit2-4.1 | gir1.2-webkit2-4.0\n"
        "Recommends: fonts-noto-core\n"
        "Suggests: libreoffice-writer, libreoffice-impress\n"
        f"Installed-Size: {installed_kb}\n"
        f"Maintainer: {MAINTAINER}\n"
        + DESCRIPTION
    )
    md5 = "".join(f"{hashlib.md5(d).hexdigest()}  {p}\n" for p, (d, _) in files)

    control_tar = tar_gz([""], [
        ("control", (control.encode("utf-8"), 0o644)),
        ("md5sums", (md5.encode("utf-8"), 0o644)),
        ("postinst", (POSTINST.encode("utf-8"), 0o755)),
        ("postrm", (POSTRM.encode("utf-8"), 0o755)),
    ], mtime)
    data_tar = tar_gz([""] + t.dirs(), files, mtime)

    deb = ar_archive([
        ("debian-binary", b"2.0\n"),
        ("control.tar.gz", control_tar),
        ("data.tar.gz", data_tar),
    ], mtime)
    os.makedirs(DIST, exist_ok=True)
    out = os.path.join(DIST, f"{PKG}_{ver}_all.deb")
    with open(out, "wb") as f:
        f.write(deb)
    print(f"Oluşturuldu: {out}  ({len(deb) // 1024} KB, {len(files)} dosya)")
    return out


if __name__ == "__main__":
    build()
