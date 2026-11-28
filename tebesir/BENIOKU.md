# Tebeşir — Akıllı Tahta Defteri

Pardus ETAP akıllı tahtalar için yazı, çizim, geometri ve PDF defteri. İnternet gerektirmez.
Okullar için önerilen kurulum **GTK sürümüdür** (`../tebesir-gtk`, .deb paketi). Bu klasör aynı uygulamanın
tarayıcıda çalışan hâlidir.

- **Kurmadan denemek:** `index.html` dosyasına çift tıklayın.
- **Tarayıcı sürümünü kurmak:** `sh kur.sh` (tüm kullanıcılar için `sudo sh kur.sh`), kaldırmak için `sh kaldir.sh`.

## Defter türleri ve sayfalar
- **Standart defter:** sayfalar **alt alta kayar** (istenirse yan yana). Kaydırırken ortadaki sayfa geçerli sayfa olur;
  sağdaki kaydırma çubuğundan tutup hızlıca gezinebilirsiniz. Son sayfanın altında **+ Sayfa ekle** düğmesi vardır.
- **Sonsuz tuval:** her yöne sınırsız genişleyen tek yüzey.
- **Yeni ders** penceresinde tür, sayfa boyutu (Tahta 16:9, A4 dikey/yatay, Kare, Mektup ya da cm cinsinden özel boyut) ve arka plan seçilir.
  Düzen ve boyut sonradan **Kenar çubuğu → Sayfalar → Sayfa düzeni ve arka plan** bölümünden değiştirilebilir.
- **Arka plan:** beyaz, krem, yeşil tahta, kara tahta, lacivert; desenler: boş, çizgili, kareli, noktalı, dört çizgi, nota,
  koordinat, **Cornell**, **izometrik**.
- **Sayfa işlemleri:** taşı, çoğalt, **döndür**, sil (silinen sayfa birkaç saniye içinde **Geri al** ile geri gelir),
  **başka derse taşı / kopyala**. Küçük resimler yalnızca görünenler çizilerek hızlı yüklenir.
- Yakınlaştırma %10 – **%1000**.

## Yazma araçları
| Araç | Ne yapar |
|---|---|
| **Kalem** | Türler: **tükenmez**, **dolma kalem** (basınca/hıza göre kalınlaşır), **kurşun kalem**, **kaligrafi**, **gökkuşağı**. Saydamlık ayarı. Kalınlık kaydırıcısı 0,3'e kadar iner. **Akıllı şekil:** çizip bekleyince düzgün şekle döner; kalemi kaldırmadan sürüklerseniz tuttuğunuz köşe hareket eder. |
| **Fosforlu** | Serbest vurgulama ya da **PDF metnini işaretle**: PDF'te kelimeden kelimeye sürükleyince yazının satırlarına tam oturan vurgu / altı çizili / üstü çizili işaret. |
| **Silgi** | Kısmi, tüm çizgi ya da **alan silgi** (çevrelenen her şey silinir). Kalemin silgi ucu ve yan tuşu da siler; istenirse kalemle sertçe bastırınca silgi olur. |
| **Şekil** | Çizgi, ok, çift ok, dikdörtgen, elips, üçgen, dik üçgen, eşkenar dörtgen, tablo. |
| **Çokgen** | 3–12 köşeli düzgün çokgen; merkezden sürükleyerek boyutlandırılır. |
| **Metin** | Boyut, **kalın / italik / altı çizili**, hizalama, yazı tipi (düz, tırnaklı, el yazısı, daktilo), arka plan rengi. |
| **Seç** | Kement ya da dokunarak seç; taşı, büyüt, döndür, çokgen köşelerini sürükle. Taşırken **hizalama kılavuzları** (sayfanın ve diğer nesnelerin kenar/ortasına yapışır). |
| **Bant, Damga, Lazer, Kaydır** | Bant dokununca açılır/kapanır; damgalar ✓ ✗ ⭐ Aferin, sıra numarası; lazer işaretçi. |

- **Favori kalemler:** araç çubuğunun üstündeki çubuğa en fazla 20 kalem (tür, renk, kalınlık) kaydedilir.
- **Şekillerde iç açılar ve kenar uzunlukları** (Ayarlar veya Ölçme menüsünden açılıp kapanır).
- **Yalnız kalem yazsın, parmak kaydırsın** seçeneği (kalem ayarlarında).
- **Okuma modu** (üst çubuktaki kilit): yalnızca kaydırma ve lazer çalışır.

## Ekle menüsü
Görsel, kamera, **yorum notu** (yapışkan not, renkli), **bağlantı** (bu dersteki bir sayfaya, web adresine ya da başka bir derse;
sayfa bağlantıları çift yönlüdür), **bölge yakala** (bir alanı resme çevirir), damga, tablo, metin kutusu, PDF / görsel / **Word / PowerPoint** sayfası
(Word ve PowerPoint yalnızca GTK sürümünde, LibreOffice ile), **ses kaydı**: kayıt sırasında yazılan çizgiye dokununca kayıt o andan çalar.

## Ölçme ve matematik
Cetvel, gönye 45° ve 30°–60° (kenarları kalemi düzler), iletki, pergel, fonksiyon grafiği, sayı doğrusu, hesap makinesi, çokgen çizimi.

## Kenar çubuğu
**Sayfalar** (küçük resimler, düzen, boyut, arka plan) · **Ana hat** (yer imleri; PDF'in içindekiler listesi otomatik gelir; sayfanın gelen/giden
bağlantıları) · **Yorumlar** (tüm notlar ve PDF işaretleri) · **Katmanlar** (ekle, gizle, kilitle, sırala, adlandır, seçimi katmana taşı) ·
**Ara** (yazılan metinler, notlar, bağlantılar ve PDF yazılarında arama; bulunan yer parlatılarak gösterilir).

## Derslerim
**Menü → Derslerim:** klasörler, favoriler, arama, sıralama (son değişiklik, oluşturma, ad), **çöp kutusu** (geri yükle / kalıcı sil),
yeniden adlandır, klasöre taşı, çoğalt, **sürüm geçmişi** (en fazla 10 dakikada bir, son 30 sürüm), dosya olarak kaydet,
**tümünü yedekle / yedekten geri yükle**.

## Dışa aktarma
Ders → PDF; sayfa → PNG; sayfa → **SVG** (çizgiler, şekiller ve yazılar vektör olarak).

## Ayarlar
Dokunma (iki parmakla yakınlaştır, iki/üç parmakla dokunarak geri al/yinele, avuçla silme, basınçlı silgi), kalem
(yakınlaştırınca ince yaz, favori çubuğu), şekiller (iç açı, kenar uzunluğu, hizalama kılavuzları), görünüm (**koyu arayüz**,
**ekran kapanmasın**, araç çubuğu üstte, büyük düğmeler, düğme adları), **araç çubuğunda hangi araçların görüneceği**.

## Klavye kısayolları
`1–9` araçlar · `Ctrl+Z / Ctrl+Y` geri al / yinele · `Ctrl+S` kaydet · `Ctrl+O` aç · `Ctrl+C / Ctrl+V` kopyala / yapıştır ·
`Ctrl+D` çoğalt · `Ctrl+A` tümünü seç · `Delete` sil · `Page Up / Page Down` sayfa · `+ / - / 0` yakınlaştır / uzaklaştır / sığdır ·
`R` cetvel · `F11` tam ekran · `Ctrl + tekerlek` yakınlaştır.

## Notein'de olup burada olmayanlar
- Yapay zekâ özellikleri (soru çözme, özet, sınav, el yazısını yazıya çevirme) — istenmediği için eklenmedi.
- Bulut eşitleme (Google Drive / OneDrive) — uygulama internetsiz çalışır; yerine yedekleme ve USB ile taşınabilen dosyalar var.
- Sözlük / çeviri, uygulama içinde iki belgeyi yan yana açma.

## Klasör yapısı
```
index.html, css/, js/          uygulama (js/native.js: GTK sürümüyle köprü)
vendor/pdfjs, vendor/jspdf     PDF okuma / oluşturma (Apache-2.0 / MIT)
kur.sh, kaldir.sh, tebesir.sh  tarayıcı sürümü kurulumu
```
