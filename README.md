# Tebeşir — Akıllı Tahta Defteri

Pardus ETAP akıllı tahtalar için yazı, çizim, geometri ve PDF defteri. İnternet gerektirmez.

| Klasör | İçerik |
|---|---|
| [`tebesir/`](tebesir/) | Uygulamanın kendisi (HTML + JavaScript). Tarayıcıda da çalışır. [Kılavuz](tebesir/BENIOKU.md) |
| [`tebesir-gtk/`](tebesir-gtk/) | Pardus için Python + GTK masaüstü sürümü ve `.deb` paketleyici. [Kılavuz](tebesir-gtk/BENIOKU.md) |

## Kurulum (Pardus)

[Releases](../../releases) sayfasından `tebesir_<sürüm>_all.deb` dosyasını indirin, çift tıklayıp **Kur** deyin ya da:

```bash
sudo apt install ./tebesir_2.1.0_all.deb
```

## Paketi kaynak koddan oluşturmak

```bash
cd tebesir-gtk
python3 build_deb.py
```

Çıktı: `tebesir-gtk/dist/tebesir_<sürüm>_all.deb`.

## Öne çıkanlar

- Sayfalar alt alta / yan yana kayar ya da sonsuz tuval; A4, 16:9, özel boyut
- Kalem türleri (tükenmez, dolma, kurşun, kaligrafi), fosforlu, silgi, akıllı şekil, düzgün çokgenler, iç açı gösterimi
- Cetvel, gönye, iletki, pergel, fonksiyon grafiği, sayı doğrusu, hesap makinesi
- PDF / Word / PowerPoint açma, PDF metni vurgulama ve arama, ana hat
- Katmanlar, yorum notları, bağlantılar, ses kaydı, bölge yakalama
- Derslerim: klasörler, favoriler, çöp kutusu, sürüm geçmişi, yedekleme
- PDF, PNG ve SVG dışa aktarma

Kullanılan açık kaynak kütüphaneler: [pdf.js](https://github.com/mozilla/pdf.js) (Apache-2.0), [jsPDF](https://github.com/parallax/jsPDF) (MIT).
