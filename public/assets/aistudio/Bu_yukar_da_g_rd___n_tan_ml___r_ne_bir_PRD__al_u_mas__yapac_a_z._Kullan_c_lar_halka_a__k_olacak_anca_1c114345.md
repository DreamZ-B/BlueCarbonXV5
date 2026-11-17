# **Response: BlueCarbonX — Bütünleşik Web ve Mobil Platformu Ürün Gereksinim Dokümanı (PRD / PDR)**

**BlueCarbonX**, deniz çayırlarını (*Posidonia oceanica* vb.) otonom olarak izleyen, su kalitesini ölçen, yapay zekâ ile mavi karbon haritalaması yapan ve biyobozunur kapsüllerle hedefli mikro-tohumlama gerçekleştiren elektrikli otonom katamaran sisteminin uçtan uca yazılım ve kontrol platformudur. Bu doküman; halka açık kullanıcılar ile teknik yöneticileri tek bir **Mobil-Öncelikli (Mobile-First)** web çatısında buluşturan, canlı veri tabanı senkronizasyonuna, manuel tele-operasyon kontrolüne ve gelişmiş veri karşılaştırma/raporlama motoruna sahip yazılım platformunun teknik ve işlevsel gereksinimlerini tanımlar.

## **1\. Ürün Vizyonu ve Temel Mimari Prensipler**

Platform, deniz ekosistemini koruma sürecini **"Gözlemden İçgörüye, İçgörüden Hedefli Eyleme"** taşırken iki farklı kullanıcı profilinin zıt ihtiyaçlarını aynı sistem mimarisinde çözer:

> * **Çift Katmanlı Deneyim (Dual-UX):** Teknolojik bilgisi düşük vatandaşlar ve kurum temsilcileri için sadeleştirilmiş, görsel hikâyeleştirme odaklı **Halka Açık Kullanıcı Paneli**; mühendisler, saha operatörleri ve deniz biyologları için tam yetkili **Yönetici ve Manuel Kontrol Paneli**.  
> * **Mobil-Öncelikli (Mobile-First) & PWA Mimarisi:** Kullanıcıların büyük çoğunluğu sisteme cep telefonu veya tabletle eriştiği için arayüz masaüstünden küçültülerek değil, doğrudan mobil ekran ergonomisine (başparmak erişim bölgeleri, dikey/yatay tam ekran harita, dokunmatik sanal joystick) göre tasarlanır.  
> * **Kesintisiz Canlı Veri Akışı (Real-Time Telemetry):** Katamaran üzerindeki yerli **Gemstone O1** kontrol ve yapay zekâ platformundan gelen sensör, görüntü ve konum verileri düşük gecikmeyle canlı veri tabanına aktarılır ve arayüzde anlık güncellenir.  
> * **Veri Hafızası ve Karşılaştırmalı Analitik:** Geçmiş tarama ve restorasyon görevleri zaman serisi olarak saklanır; farklı tarihler veya bölgeler arasında değişim analizi yapılarak **Excel (.xlsx)**, **CSV**, **PDF** ve **Grafik Görseli (.png)** formatlarında dışa aktarılır.

## **2\. Kullanıcı Profilleri (Personalar) ve Yetki Matrisi**

| Kullanıcı Rolü | Hedef Kitle Profili | Teknoloji Seviyesi | Temel Beklenti ve Kullanım Amacı | Erişim Yetkisi |
| :---- | :---- | :---- | :---- | :---- |
| **Halka Açık Kullanıcı (Genel / Vatandaş / Kurum İzleyicisi)** | Yerel halk, öğrenciler, kıyı belediyesi karar vericileri, ESG/Sürdürülebilirlik takipçileri | Düşük – Orta | Karmaşık sayısal veriler yerine anlaşılır "Deniz Sağlığı" özetleri görmek, haritada temizlenen/tohumlanan alanları incelemek ve basit karşılaştırma grafiklerini telefona indirmek. | **Salt Okunur (Read-Only):** Sadeleştirilmiş Canlı İzleme, Özet Haritalar, Basit Karşılaştırma ve Rapor İndirme. |
| **Yönetici (Operatör / Mühendis / Araştırmacı)** | Otonom sistem mühendisleri, saha operatörleri, deniz biyologları, Çevresel İzleme Kuruluşu uzmanları | Çok Yüksek | Otonom görev planlamak, katamaranı canlı telemetri ile izlemek, gerektiğinde **Manuel Kontrol Paneli** ile aracı bizzat sürmek/tohumlama yapmak, ham sensör verilerini kıyaslayıp Excel/tablo olarak dışa aktarmak. | **Tam Yetki (Full Access):** Görev Planlama, Canlı Manuel Kontrol, Ham Veri Tabanı Erişimi, Kalibrasyon, Sistem Ayarları. |

## **3\. Bilgi Mimarisi ve Ekran Tasarım Gereksinimleri**

### **3.1. Başlangıç (Karşılama) ve Giriş Ekranı**

Kullanıcı uygulamaya (mobil veya masaüstü tarayıcıdan) girdiğinde karmaşık menülerle karşılaşmaz. Ekran, yüksek kontrastlı ve mobil uyumlu iki ana giriş kartına ayrılır:

> 1. **Halka Açık Giriş ("Denizlerimizi Keşfet & İzle"):**  
   * **Giriş Yöntemi:** Kayıt veya şifre gerektirmeden **"Misafir Olarak Devam Et"** butonu (veya isteğe bağlı bildirim almak için tek tıkla e-posta/SMS doğrulaması).  
   * **Görsel Dil:** Sıcak, davetkâr, büyük ikonlu ve açıklayıcı alt metinli buton yapısı ("Bölgenizdeki deniz çayırlarının durumunu ve su kalitesini canlı inceleyin").  
> 2. **Yönetici Girişi ("Operatör & Sistem Yönetimi"):**  
   * **Giriş Yöntemi:** Kurumsal E-posta/Kullanıcı Adı \+ Şifre \+ İki Faktörlü Doğrulama (2FA / Authenticator). Saha operasyonlarında hızlı geçiş için mobil cihazlarda **Biyometrik Giriş (FaceID / Parmak İzi)** desteği.  
   * **Güvenlik:** Yetkisiz erişim denemelerine karşı Rate-Limiting ve JWT (JSON Web Token) tabanlı oturum yönetimi.

### **3.2. Halka Açık Kullanıcı Paneli (Düşük Teknoloji Okuryazarlığı Odaklı)**

Bu panelde ham mühendislik terimleri (ör. *NTU, Çözünmüş Oksijen mg/L, Waypoint Poligonu*) doğrudan gösterilmez; veriler **anlamlandırılmış görsel kartlara** dönüştürülür:

> * **Basitleştirilmiş Mobil Ana Ekran (4 Büyük Kart Yapısı):**  
  1. **Canlı Deniz Sağlığı Karnesi:** Sensör verilerinin (pH, *O*2​, Sıcaklık, Bulanıklık) arka planda ağırlıklı ortalamasıyla hesaplanan **0-100 arası "Ekosistem Sağlık Skoru"** ve anlaşılır durum etiketleri (*"Su Berraklığı: Çok İyi"*, *"Oksijen Seviyesi: Balık Yaşamı İçin İdeal"*).  
  2. **İnteraktif Mavi Karbon Haritası:** Kullanıcının parmak hareketleriyle (pinch-to-zoom) yakınlaşabileceği, yeşil (sağlıklı deniz çayırı), sarı (riskli bölge) ve mavi (yeni tohumlanan alan) renk kodlarıyla sadeleştirilmiş harita.  
  3. **Ekolojik Etki Sayacı:** *"Bugüne kadar taranan alan (m2)"*, *"Atılan biyobozunur tohum kapsülü sayısı"* ve *"Tutulan tahmini karbon miktarı (eşdeğer dikilen ağaç sayısı karşılığı ile)"*.  
  4. **Öncesi / Sonrası Karşılaştır & İndir:** Kullanıcının sadece iki tarih seçerek (ör. *Geçen Yıl* vs. *Bugün*) bölgedeki iyileşmeyi tek bir pasta veya sütun grafiğiyle görmesini ve **"Görsel/Tablo Olarak Telefonuma İndir"** butonuyla paylaşabilmesini sağlayan sade modül.

### **3.3. Yönetici Paneli (Yüksek Teknik Seviye & Tam Kontrol)**

Sunumdaki masaüstü ve mobil arayüz mimarisi temel alınarak 7 ana modülden oluşur:

#### **A. Görevler (Otonom Görev Planlama)**

> * Harita üzerinde dokunmatik olarak çokgen (poligon) tarama alanı çizme veya hazır kıyı şablonlarını seçme.  
> * **Otonom Çim Biçme (Lawnmower) Algoritması:** Seçilen poligon içinde katamaranın tarama şerit genişliğini, seyir hızını (knot / m/s) ve dönüş yarıçapını otomatik hesaplama.  
> * **Görev Tipi Seçimi:** *Sadece Tarama*, *Tarama \+ Su Kalitesi Ölçümü*, *AI Analiz \+ Otomatik Mikro-Tohumlama*.

#### **B. Canlı İzleme (Gerçek Zamanlı Telemetri & Görev Durumu)**

> * **Anlık Görev Akışı:** Tarama (✓) → Analiz (✓) → Tohumlama (...) aşamalarının canlı ilerleme çubuğu.  
> * **Anlık Çevresel Veri Kartları:**  
  * **pH Değeri** (ör. 8.1 \- anlık trend oku ile)  
  * **Çözünmüş Oksijen (*O*2​)** (ör. 7.6 mg/L)  
  * **Su Sıcaklığı** (ör. 22.3 °C)  
  * **Bulanıklık (Turbidity)** (ör. 1.8 NTU)  
  * **Derinlik (Batimetri)** (metre cinsinden)  
> * **Gemstone O1 & Güç Telemetrisi:** Batarya doluluk yüzdesi (%), Solar panel anlık üretim (Watt), AI işlemci (NPU/GPU) kullanımı, iletişim sinyali kalitesi (RSSI / 4G / RF).

#### **C. EKSTRA MODÜL: Canlı Manuel Kontrol Paneli (Tele-Operasyon Ekranı)**

Otonom görev sırasında dar liman içlerinde, engelli bölgelerde veya hassas nokta atışı restorasyon gereken anlarda yöneticinin katamaranı **canlı olarak** yönetmesini sağlayan özel kontrol ekranıdır:

> * **Sürüş Modu Anahtarı (Mode Switcher):** Üst barda kilitli kaydırıcı (Yanlış dokunmayı önleyen *Slide-to-Confirm* yapısı) ile **Otonom Mod** ↔ **Manuel Mod** ↔ **Konum Sabitle (Hold/Loiter)** ↔ **Eve Dön (RTL/RTH)** geçişi.  
> * **Çift Modlu Dokunmatik Sürüş Arayüzü (Mobil Yatay Ekran Uyumlu):**  
  * **Sol Başparmak Alanı (Sanal Joystick / Gaz & İtki):** İleri tam yol, yarım yol, dur ve geri manevra kontrolü; İskele (Sol) ve Sancak (Sağ) elektrikli motorların anlık RPM/PWM yüzdelerini ayrı ayrı görme ve trim ayarı yapabilme.  
  * **Sağ Başparmak Alanı (Dümen & Görev Aksiyonları):** Hassas açısal dönüş kontrolü (Diferansiyel itki kontrolü).  
> * **Canlı Kamera Görüntüsü (Picture-in-Picture / Tam Ekran):**  
  * **Su Üstü Seyir Kamerası:** Engel sakınma ve navigasyon için düşük gecikmeli (\< 300 ms WebRTC) canlı yayın.  
  * **Su Altı Gözlem Kamerası:** Deniz çayırı tabanının canlı görüntüsü, üzerinde **Gemstone O1 AI** tarafından çizilen gerçek zamanlı nesne/yoğunluk tespit kutuları (Bounding Box / Segmentation Mask).  
  * Su altı LED aydınlatma parlaklık kontrolü ve kamera kayıt/anlık fotoğraf yakalama butonu.  
> * **Manuel Mikro-Tohumlama Kontrolcüsü:**  
  * **"Kapsül Bırak (Tekli / Seri)"** manuel tetikleme butonu.  
  * Haznedeki kalan biyobozunur kapsül sayacı (ör. Kalan Kapsül: 142 / 200), sıkışma/hata sensörü uyarısı ve bırakılan her kapsülün GPS koordinatını haritaya anında "Tohumlama Noktası" olarak işleme özelliği.  
> * **Acil Durdurma (Emergency Kill Switch):** Ekranın sağ üst köşesinde her an erişilebilir kırmızı güvenlik butonu (Motorları anında keser ve uyarı şamandırası/fenerini aktif eder).

#### **D. Haritalar (CBS / GIS & Mavi Karbon Isı Haritası)**

> * Katmanlı harita yönetimi: Uydu Görünümü, Batimetri (Derinlik) Katmanı, Deniz Çayırı Yoğunluk Isı Haritası (Heatmap), Karbon Tutulum Potansiyeli Katmanı ve Tohumlama Noktaları Katmanı.

## **4\. Geçmiş Veri Kaydı, Karşılaştırma ve Dışa Aktarma (Export) Motoru**

Hem halka açık kullanıcıların (sadeleştirilmiş görünümle) hem de yöneticilerin (tüm mühendislik parametreleriyle) geçmiş verileri inceleyip karşılaştırabileceği merkezi analitik modülüdür:

### **4.1. Veri Karşılaştırma Yetenekleri**

> 1. **Zamansal Karşılaştırma (Tarih A vs. Tarih B):**  
   * Seçilen bir kıyı poligonunun iki farklı tarihteki (ör. *15 Mayıs 2026 Tohumlama Öncesi* ile *15 Kasım 2026 Tohumlama Sonrası*) verilerini kıyaslar.  
   * **Harita Üzerinde Kaydırmalı Kıyaslama (Split-Screen Slider):** Ekranın ortasındaki çubuğu sağa-sola kaydırarak eski ve yeni deniz çayırı yoğunluk ısı haritasını görsel olarak karşılaştırma.  
   * **Değişim Metrikleri (Δ):** Deniz çayırı kaplama alanındaki artış (%), ortalama bulanıklık değişimi (Δ NTU), pH ve *O*2​ farkları ile kazanılan ek mavi karbon tutulum kapasitesi (*tCO*2​*e*).  
> 2. **Çoklu Görev / Bölge Karşılaştırması:**  
   * Farklı koyların veya farklı görevlerin (ör. *Görev \#12 Antalya Konyaaltı* vs. *Görev \#15 Kaş*) su kalitesi ve restorasyon başarısını aynı tablo ve çakıştırılmış çizgi/sütun grafik üzerinde kıyaslama.

### **4.2. Dışa Aktarma (İndirme) Formatları**

Kullanıcılar karşılaştırdıkları veya filtreledikleri verileri tek tıkla aşağıdaki formatlarda indirebilir:

| İndirme Formatı | İçerik ve Yapı Detayı | Kullanım Amacı / Hedef Kitle |
| :---- | :---- | :---- |
| **Excel (.xlsx)** | Çok sayfalı (Multi-sheet) çalışma kitabı: 1\. Sayfa: Yönetici Özeti ve Karşılaştırma Tablosu, 2\. Sayfa: Zaman Damgalı Ham Sensör Verileri (GPS, pH, *O*2​, Sıcaklık, Bulanıklık), 3\. Sayfa: Gömülü Otomatik Excel Grafikleri. | Akademik çalışmalar, mühendislik analizleri, kurumsal veri işleme. |
| **CSV (.csv)** | Standart virgülle ayrılmış ham veri seti (UTF-8). | Python, MATLAB, R veya harici veri bilimi araçlarına aktarım. |
| **Görsel Grafik & Tablo (.png / .svg)** | Ekranda oluşturulan karşılaştırma grafiklerinin (Çizgi, Sütun, Radar, Isı Haritası) ve özet veri tablosunun yüksek çözünürlüklü, filigranlı (BlueCarbonX logolu) görsel çıktısı. | Sunumlara, sosyal medyaya veya belediye bilgilendirme panolarına doğrudan ekleme. |
| **Kurumsal Rapor (.pdf)** | Kapak sayfası, görev haritası, karşılaştırmalı su kalitesi grafikleri, mavi karbon tutulum tahmini ve ESG uyumluluk özetini içeren otomatik biçimlendirilmiş resmi rapor. | Kamu kurumları, belediyeler, liman işletmeleri ve şirketlerin ESG raporlamaları. |
| **Mekansal Veri (.geojson / .kml)** | Koordinatlı ısı haritası poligonları ve tohumlama noktaları. | CBS (QGIS, ArcGIS, Google Earth) yazılımlarında haritalama. |

## **5\. Veri Tabanı ve Sistem Mimarisi (Canlı Veri Akışı)**

Katamarandan gelen verilerin kesintisiz işlenmesi ve geçmişe dönük hızlı sorgulanabilmesi için **Hibrit Veri Tabanı Mimarisi** kullanılır:

### **5.1. Uçtan Buluta (Edge-to-Cloud) Veri Akış Şeması**

> 1. **Uç Katman (Katamaran \- Gemstone O1):** Su altı kamerası, derinlik, pH, *O*2​, sıcaklık, bulanıklık sensörleri ve GPS verileri **Gemstone O1** üzerinde toplanır. AI modeli su altı görüntüsünden deniz çayırı yoğunluk skorunu gerçek zamanlı üretir.  
> 2. **İletişim Katmanı (Telemetri & Komut):**  
   * **Canlı Veri Akışı:** MQTT (Message Queuing Telemetry Transport) ve WebSockets protokolleri üzerinden saniyede 1–10 Hz frekansında bulut sunucuya aktarılır.  
   * **Manuel Kontrol Komutları:** Yöneticinin mobil ekrandaki sanal joystick hareketleri WebSockets / WebRTC Data Channel üzerinden \< 100 ms gecikmeyle katamarana iletilir.  
   * **Bağlantı Kopması Koruması (Local Edge Buffer):** Açık denizde 4G/LTE bağlantısı anlık koptuğunda Gemstone O1 verileri kendi yerel belleğine (SQLite / Edge Buffer) kaydeder; bağlantı geldiği anda veri tabanına kayıpsız senkronize eder.

### **5.2. Veri Tabanı Şeması (Database Design)**

> * **Zaman Serisi Veri Tabanı (TimescaleDB / InfluxDB):** Saniyelik akan sensör telemetrilerini ve geçmişe dönük karşılaştırma sorgularını milisaniyeler içinde getirmek için kullanılır.  
  * telemetry\_logs: (timestamp, mission\_id, vessel\_id, lat, lon, depth\_m, ph, dissolved\_o2\_mgl, temp\_c, turbidity\_ntu, seagrass\_density\_index, battery\_pct, speed\_knots, control\_mode)  
> * **Mekansal ve İlişkisel Veri Tabanı (PostgreSQL \+ PostGIS):** Kullanıcıları, görev poligonlarını, ısı haritası katmanlarını ve mikro-tohumlama koordinatlarını tutar.  
  * users: (user\_id, role \[public \| admin \| operator\], name, email, password\_hash, two\_factor\_enabled)  
  * missions: (mission\_id, title, region\_name, polygon\_geom, start\_time, end\_time, status \[planned \| active \| completed\], total\_area\_m2, estimated\_carbon\_tco2, capsules\_deployed)  
  * seeding\_events: (event\_id, mission\_id, timestamp, point\_geom, trigger\_type \[auto\_ai \| manual\_operator\], depth\_m, soil\_suitability\_score)  
> * **Nesne Depolama (Object Storage \- S3 / MinIO):** Su altı kamera görüntüleri, ortofoto harita katmanları ve oluşturulan .xlsx / .pdf rapor dosyaları.

## **6\. Mobil-Öncelikli (Mobile-First) UX ve Performans Gereksinimleri**

Kullanıcıların sisteme ağırlıklı olarak mobil cihazlardan (mobil tarayıcı / PWA) girmesi sebebiyle aşağıdaki teknik standartlar zorunludur:

> * **Duyarlı (Responsive) Yerleşim ve Alt Navigasyon:**  
  * Masaüstünde sol kenar çubuğunda (Görevler, Canlı İzleme, Haritalar, Veriler, Raporlar, Ayarlar) yer alan menü, mobil ekranlarda ekranın alt kısmında **Sabit Alt Bar (Bottom Navigation Bar)** ve hızlı aksiyon kartlarına (Görev Planla, Canlı İzle, Verileri Görüntüle, Rapor Al) dönüşür.  
> * **Saha ve Güneş Işığı Modu (High-Contrast / Dark & Marine Mode):**  
  * Deniz kenarında veya teknede doğrudan güneş ışığı altında telefon ekranının net okunabilmesi için yüksek kontrastlı renk paleti (Lacivert \#0A2540, Turuncu Vurgu \#FF6B00, Turkuaz \#00B4D8) ve karanlık/aydınlık tema geçişi.  
> * **Mobil Veri Tasarrufu ve Hız:**  
  * Harita karoları (Map Tiles) ve grafikler vektörel olarak yüklenir; 4G mobil bağlantıda ilk ekran açılış süresi (**LCP \- Largest Contentful Paint**) **1.8 saniyenin altında** olmalıdır.  
  * Excel ve Grafik indirme işlemleri mobil tarayıcının yerel paylaşım tepsisiyle (*Web Share API*) entegre çalışarak indirilen tablonun doğrudan WhatsApp, E-posta veya Drive'a gönderilmesini sağlar.

## **7\. Güvenlik ve Hata Toleransı (Fail-Safe) Gereksinimleri**

> 1. **Komut İzolasyonu:** Halka açık kullanıcı arayüzü ile yönetici kontrol API uç noktaları (Endpoints) ağ seviyesinde birbirinden izoledir; halka açık API'ler yalnızca GET (okuma) isteklerine izin verir.  
> 2. **Manuel Kontrolde "Dead-Man Switch" (Canlılık Kontrolü):** Yönetici mobil cihazdan **Canlı Manuel Kontrol** modundayken telefonunun şarjı biterse, tarayıcı kapanırsa veya 3 saniye boyunca sunucudan "Heartbeat (Kalp Atışı)" paketi gelmezse, katamaran otomatik olarak motorlarını durdurur, konum sabitleme (*Loiter*) moduna geçer ve yöneticiye uyarı bildirimi gönderir.  
> 3. **Coğrafi Çit (Geofencing) Koruması:** Manuel kontrolde dahi operatör katamaranı yanlışlıkla sığ kayalıklara, kıyı duvarına veya izin verilen operasyon alanı dışına sürerse sistem sesli/titreşimli uyarı verir ve çarpışma önleme frenini devreye sokar.

## **8\. Fazlandırılmış Geliştirme Yol Haritası (Milestones)**

Sunumdaki doğrulama aşamalarıyla (*Prototip → Havuz Testleri → Pilot Kıyı Uygulaması → Geniş Ölçekli Kullanım*) uyumlu yazılım takvimi:

> * **Faz 1 (MVP \- Prototip & Havuz Testleri):** Başlangıç ekranı (Kullanıcı/Yönetici ayrımı), Gemstone O1 canlı telemetri veri tabanı bağlantısı (pH, *O*2​, Sıcaklık, Bulanıklık), Canlı Manuel Kontrol Paneli (Sanal Joystick \+ Tohumlama Tetikleme) ve temel mobil web arayüzü.  
> * **Faz 2 (Pilot Kıyı Uygulaması):** Otonom görev planlama poligonları, Canlı Mavi Karbon Isı Haritası, Geçmiş Veri Karşılaştırma Modülü ve Excel/CSV/Grafik/PDF indirme motorunun devreye alınması.  
> * **Faz 3 (Geniş Ölçekli Kullanım & Çoklu Araç Yönetimi):** Halka açık vatandaş portalının yayınlanması, aynı anda birden fazla BlueCarbonX katamaranının (Filo Yönetimi) tek harita üzerinden izlenmesi ve kurumsal ESG/Belediye otomatik raporlama abonelikleri.

