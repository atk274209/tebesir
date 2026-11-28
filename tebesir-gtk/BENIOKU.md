# Tebeşir — Pardus GTK sürümü (.deb)

Tebeşir'in Pardus'a kurulan masaüstü sürümü. Uygulama menüsünde kendi simgesiyle açılır,
tarayıcı gerektirmez, dersleri doğrudan **Belgeler** klasörüne dosya olarak kaydeder.

## Kurulum

`dist/tebesir_2.1.0_all.deb` dosyasını tahtaya kopyalayın, üzerine çift tıklayıp **Kur** deyin. Terminalden kurmak isterseniz:

```bash
sudo apt install ./tebesir_2.1.0_all.deb
```

`apt`, gereken paketleri (python3-gi, gir1.2-gtk-3.0, gir1.2-webkit2-4.1) kendisi kurar.
Kurulumdan sonra uygulama menüsünde **Tebeşir** görünür. Kaldırmak için:

```bash
sudo apt remove tebesir
```

## Web sürümünden farkları

| | Web sürümü (`../tebesir`) | GTK sürümü |
|---|---|---|
| Açılış | Chromium/Firefox içinde | Kendi penceresinde, uygulama menüsünden |
| Dersler | Tarayıcının içinde saklanır | **~/Belgeler/Tebeşir/** klasöründe `.tebesir` dosyaları |
| Kaydet / Aç / Dışa aktar | Tarayıcı indirme ve dosya seçme | Pardus'un kendi **Kaydet / Aç** pencereleri |
| Dosya yöneticisi | – | `.tebesir` dosyasına çift tıklayınca Tebeşir'de açılır; PDF'ler için "Birlikte aç → Tebeşir" |
| Ayarlar | Tarayıcı belleği | `~/.config/tebesir/ayarlar.json` |
| Kapatırken | – | Son değişiklik kaydedilmeden pencere kapanmaz |
| Klasörler | Tarayıcı içinde | **~/Belgeler/Tebeşir/<klasör>/** alt klasörleri |
| Çöp kutusu ve sürümler | Tarayıcı içinde | `~/.local/share/tebesir/cop` ve `~/.local/share/tebesir/surumler` |
| Yedek | `.tebesir-yedek` dosyası | Tüm derslerin **ZIP** arşivi (klasörleriyle) |
| Word / PowerPoint / Excel | Açılmaz | **LibreOffice** ile PDF'e çevrilip sayfa olarak açılır |

Çizim araçları, geometri araçları, PDF işlemleri ve tüm menüler iki sürümde aynıdır.

## Dersler nerede?

- Her ders, adıyla **~/Belgeler/Tebeşir/** klasörüne otomatik kaydedilir (ör. `Kesirler.tebesir`). Dersin adı değişince dosyanın adı da değişir.
- Bu klasöre (veya alt klasörlerine) USB'den kopyalanan `.tebesir` dosyaları **Menü → Derslerim** ekranında kendiliğinden görünür.
- **Menü → Derslerim klasörünü aç** klasörü dosya yöneticisinde açar.
- **Derslerim** ekranından silinen ders önce uygulamanın **çöp kutusuna** gider; oradan geri yüklenebilir ya da kalıcı silinir.
- Her ders için en fazla 10 dakikada bir eski sürüm saklanır (son 30 sürüm), **Derslerim → ⋮ → Sürüm geçmişi**.

## Nasıl çalışır?

- `src/tebesir_gtk.py`: Python + GTK 3 uygulaması. Pencereyi, dosya pencerelerini, ders arşivini ve ayarları yönetir.
- Çizim yüzeyi web sürümüyle aynı koddur (`../tebesir`). GTK penceresinin içinde **WebKitGTK** ile çalışır;
  iki taraf `tebesir` adlı mesaj kanalından haberleşir (`../tebesir/js/native.js`). Böylece yeni bir özellik
  bir kez yazılır ve iki sürüme birden gelir.
- İnternet bağlantısı kullanılmaz. Uygulama içinden dış bağlantılar açılmaz, varsayılan tarayıcıya yönlendirilir.

## Paketi yeniden oluşturmak

Web tarafında değişiklik yaptıktan sonra:

```bash
python3 build_deb.py
```

Çıktı: `dist/tebesir_<sürüm>_all.deb`. Yalnızca Python gerekir (Windows'ta da çalışır). Sürüm numarası
`src/tebesir_gtk.py` içindeki `VERSION` satırından okunur.

Paketi kendi adınızla dağıtacaksanız bakımcı bilgisini verin. Vermezseniz paket `tebesir@localhost`
yer tutucusuyla oluşur; `lintian` yalnızca bunu hata olarak gösterir.

```bash
TEBESIR_MAINTAINER="Ad Soyad <eposta@okul.k12.tr>" python3 build_deb.py
```

## Geliştirme ve test

Kurmadan çalıştırmak için (Pardus veya Debian tabanlı bir sistemde):

```bash
TEBESIR_WEB=../tebesir python3 src/tebesir_gtk.py
```

`TEBESIR_DEBUG=1` eklenirse sağ tık menüsündeki "Öğeyi incele" açılır ve konsol iletileri terminale yazılır.

Otomatik öz-test, uygulamayı ekransız açar. Çizim, kaydetme, yeniden açma, PDF içe aktarma, ayarlar ve
kapanırken kaydetmeyi dener, sonuçları JSON ve ekran görüntüsü olarak yazar:

```bash
xvfb-run -a -s "-screen 0 1920x1080x24" python3 tests/selftest.py /usr/share/tebesir /tmp/tebesir_test
```

## Bilinen sınırlar

- Testler Ubuntu 24.04 (WSL) üzerinde, ekransız (Xvfb) ortamda yapıldı. Pardus 23 da aynı paketleri
  (GTK 3, WebKitGTK 4.1) kullanır, ancak gerçek bir ETAP tahtasında dokunmatikle henüz denenmedi.
- Kamera izni uygulama içinde kendiliğinden verilir (yalnızca "Kameradan fotoğraf ekle" kullanıldığında açılır).
