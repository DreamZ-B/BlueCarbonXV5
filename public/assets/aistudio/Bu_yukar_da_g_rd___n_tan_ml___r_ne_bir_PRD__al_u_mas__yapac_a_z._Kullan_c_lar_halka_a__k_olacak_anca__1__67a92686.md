# **Response: BlueCarbonX — Platform Revizyonu, Hata Düzeltmeleri ve Çoklu Otonom Sürü (Swarm) Mimarisi Ürün Gereksinim Dokümanı (PRD v2.0)**

Bu doküman, **BlueCarbonX** web ve mobil platformunun ilk sürümünde tespit edilen arayüz, harita geometrisi ve kullanıcı deneyimi eksiklerini gidermek; aynı zamanda sistemi **Çoklu Otonom Katamaran (Swarm / Sürü) İletişimi**, **Canlı Borsa Tipi Telemetri Grafikleri**, **Çift Kameralı \+ Haritalı Manuel Kontrol** ve **Mesafe Duyarlı Akıllı Batarya (%15 Rezerv RTL)** yetenekleriyle üst seviyeye taşımak için hazırlanmış teknik revizyon spesifikasyonudur.

## **1\. Mevcut Sorunların Analizi ve Revizyon Özeti**

| \# | Modül / Ekran | Mevcut Durum ve Tespit Edilen Hata | PRD v2.0 Çözüm ve Yeni Mimari Gereksinimi |
| :---- | :---- | :---- | :---- |
| **1** | **Başlangıç & Giriş Ekranı** | Ekran ortadan ikiye bölünmüş durumda; sağ tarafta devasa bir "Operatör & Sistem Yönetimi" giriş formu yer alıyor ve sade vatandaşın dikkatini dağıtıyor. | Site açıldığında doğrudan **%100 Halka Açık Deniz Sağlığı & Mavi Karbon Portalı** olarak açılacak. Yönetici girişi halkın gözüne çarpmayacak şekilde en alt barda (Footer) minimal bir 🔒 Operatör ikonu/bağlantısı ve Ctrl+Shift+L kısayolu ile açılan gizli bir **Modal Pencere** içine alınacak. |
| **2** | **Manuel Kontrol Paneli** | Ortada yalnızca tek bir kamera görüntüsü (sekme geçişli) var; sürüşü kolaylaştıracak canlı harita, koordinat ve yön bilgisi bu ekranda yer almıyor. | Orta panel **Çift Kamera (Su Üstü Sürüş HUD Kamerası \+ Su Altı AI Gözlem Kamerası)** aynı anda görünecek şekilde bölünecek. Hemen altına/yanına **Canlı Mini Uydu Haritası, GPS Koordinatları, Pruva Vektörü ve Kıyı Mesafesi** entegre edilecek. Üst bara **Hangi Dronun Kontrol Edileceğini Seçen (Araç Seçici)** eklenecek. |
| **3** | **Canlı İzleme Veri Kartları** | pH, *O*2​, Sıcaklık, Bulanıklık, Derinlik, Batarya, Solar, NPU ve RSSI kartlarının sağ üstündeki oklara basıldığında hiçbir aksiyon gerçekleşmiyor. | Her kartın sağ üstündeki oka tıklandığında **Canlı Borsa Takip Ekranı (Financial Ticker Chart)** tarzında saniye saniye akan karşılaştırmalı grafik ve altında **Canlı Veri Kayıt Tablosu (Log Stream)** açılacak. |
| **4** | **Hazır Kıyı Şablonları** | Antalya Kaş, Muğla Göcek ve Muğla Marmaris hazır rotalarında poligonlar ve tarama çizgileri karaya/dağlara çıkıyor. | Tüm hazır şablonların poligon köşe koordinatları (lat, lon) ve kıyı başlangıç (Home Dock) noktaları %100 deniz içinde ve güvenli derinlikte kalacak şekilde yeniden kalibre edilecek. |
| **5** | **Manuel Poligon Çizimi & Tarama Yönü** | Manuel rota çizerken araya köşe eklendiğinde (içbükey/concave çokgen) tarama çizgileri yeni köşeye entegre olmuyor, dış dikdörtgen (bounding box) çiziyor. | **Ray-Casting / Line-Polygon Clipping** algoritması ile tarama çizgileri her türlü çokgen köşesine birebir oturacak. Ayrıca **Yatay (0∘), Dikey (90∘), Çapraz (45∘/135∘) ve Serbest Açı** seçim paneli eklenecek. |
| **6** | **Görev Başlangıcı, İntikal & %15 Pil RTL** | Araç doğrudan denizin ortasında başlıyor; pil yönetimine bağlı kıyı mesafesi hesabı yok. | Araçlar göreve **kıyıya yakın başlangıç (Home/İskele) noktasında** başlayacak, "Göreve Başla" denince görev bölgesine **intikal** edecek. Pil seviyesi kıyıya döndüğünde **tam %15 kalacak eşiğe** indiğinde otomatik RTL yapıp yöneticiye **"Pil Değişimi Gerekli"** uyarısı verecek. |
| **7** | **Çoklu Drone (Sürü) & AI Görev Bölüşümü** | Haritada yalnızca tek bir BCX-CAT-01 var; çoklu araç yönetimi ve araçlar arası haberleşme yok. | Haritada eş zamanlı çalışan **birden fazla BlueCarbonX dronu** (CAT-01 .. CAT-04) yer alacak. Tek bölgeyi **AI ile otonom bölüşme** veya **ayrı bölgelere eş zamanlı görev atama** ile **Araçlar Arası İletişim (V2V Mesh) Karar Akışı** eklenecek. |

## **2\. Modül Bazlı Detaylı Teknik ve İşlevsel Gereksinimler**

### **2.1. Halka Açık Ana Sayfa ve Minimal (Gizli) Yönetici Girişi Mimarisi**

Platformun birincil yüzü halka, belediyelere ve çevre gönüllülerine hitap ettiği için karşılama deneyimi tamamen sadeleştirilir:

> 1. **Doğrudan Halka Açık Açılış (Zero-Friction Public Landing):**  
   * Kullanıcı siteye girdiğinde karşısına "Halka Açık Giriş vs. Yönetici Girişi" ayrımı çıkmaz; doğrudan canlı **Deniz Sağlığı Karnesi (86/100)**, **Mavi Karbon Haritası**, **Ekolojik Etki Sayacı** ve **Öncesi/Sonrası Karşılaştırma** ekranı açılır.  
> 2. **Minimal ve Göz Önünde Olmayan Yönetici Erişim Noktası (Stealth Admin Access):**  
   * Halka açık ekrandaki devasa yönetici giriş kartı tamamen kaldırılır.  
   * Bunun yerine yalnızca sistemi bilen uzmanların ve yöneticilerin fark edeceği **3 gizli/minimal erişim yolu** tanımlanır:  
     * **Footer (Alt Bar) Mikro Bağlantısı:** Sayfanın en altındaki telif/sistem satırının sağ ucunda düşük kontrastlı (opacity: 0.45, üzerine gelince belirginleşen) küçük bir **🔒 Sistem Yönetimi** ikonu.  
     * **Üst Bar Durum Rozeti Çift Tıklama:** Üst bardaki • GEMSTONE O1 TELEMETRİ AKTİF durum göstergesine çift tıklama.  
     * **Klavye Kısayolu:** Masaüstünde **Ctrl \+ Shift \+ L** tuş kombinasyonu.  
   * Bu noktalardan birine tıklandığında ekranın ortasında şık, karanlık temalı bir **Yönetici Kimlik Doğrulama Modalı (Pop-up)** açılır ve buradan şifreli giriş veya **"Sahada Hızlı Demo Yönetici Girişi"** yapılır.

### **2.2. Manuel Kontrol Paneli Revizyonu (Çift Kamera \+ Canlı Harita \+ Drone Seçici)**

Mevcut Manuel Kontrol sekmesi (), operatörün başka hiçbir sekmeye geçiş yapmadan tam durumsal farkındalıkla (Situational Awareness) sürüş ve tohumlama yapabileceği **Entegre Tele-Operasyon Kokpiti** haline getirilir:

> * **1\. Üst Kontrol Barı — Aktif Drone Seçici (Multi-Drone Selector):**  
  * Sürüş modu kilidinin hemen üstünde aktif filodaki araçları gösteren hızlı seçim barı yer alır:  
    * \[ 🚤 BCX-CAT-01 (Otonom \- %81) \] \| \[ 🎮 BCX-CAT-02 (MANUELDE \- %68) \] \| \[ 🚤 BCX-CAT-03 (Otonom \- %92) \]  
  * Operatör listeden hangi dronu seçip **Manuel Mod**'a geçirirse yalnızca o dronun kamera, joystick ve motor kontrolünü devralır; **diğer dronlar arka planda otonom tarama/tohumlama görevlerine kesintisiz devam eder.**  
> * **2\. Orta Üst Panel — Eş Zamanlı Çift Kamera Görünümü (Dual-Stream HUD):**  
  * Sekmeli yapı kaldırılarak iki kamera **aynı anda** gösterilir:  
    * **Üst Kamera (Su Üstü Sürüş & Seyir Kamerası \- WebRTC):** Katamaranın pruva (ön) görüşünü, ufuk çizgisini, su üstü engellerini/şamandıraları, anlık pruva açısını (307° NW), hızı (2.2 kn) ve kıyıya mesafeyi gösteren **Sürüş HUD (Head-Up Display)** katmanlı canlı yayın.  
    * **Alt Kamera (Su Altı AI Gözlem & Tohumlama Kamerası):** Deniz tabanını, *Posidonia oceanica* çayır yoğunluk kutularını (Bounding Box) ve mikro-tohumlama hedef çemberini gerçek zamanlı gösteren kamera.  
    * Her iki kamera görüntüsünün sağ üst köşesinde **"Tam Ekran Yap"** ve **"Kameraları Yer Değiştir (Swap)"** butonları bulunur.  
> * **3\. Orta Alt Panel — Entegre Canlı Navigasyon Haritası ve Koordinat Kutusu:**  
  * Çift kameranın hemen altında (CBS Haritalar sekmesindeki özelliklerin kompakt versiyonu olarak) canlı uydu haritası yer alır.  
  * Harita üzerinde seçili katamaranın anlık konumu, **pruva yönü vektör oku**, diğer dronların anlık konumları, aktif poligon sınırları, bırakılan tohum kapsülü noktaları ve alt bilgi şeridinde **canlı koordinat (36.19824°N, 29.63912°E), derinlik (4.4 m), baş açısı (307°) ve kıyı istasyonuna uzaklık (340 m)** anlık olarak gösterilir.

### **2.3. Canlı İzleme — "Borsa Ekranı" Tarzı Canlı Grafik (Ticker Chart) ve Veri Kayıt Tablosu**

Canlı İzleme ekranındaki () **9 telemetri kartının** tamamı interaktif hale getirilir:

> 1. **Kapsanan Veri Kartları:**  
   * **Çevresel Sensörler (5 Kart):** pH Değeri, Çözünmüş Oksijen (mg/L), Su Sıcaklığı (°C), Bulanıklık (NTU), Derinlik / Batimetri (m).  
   * **Sistem ve Güç Telemetrisi (4 Kart):** LiFePO4 Batarya Doluluğu (%), Solar Panel Anlık Üretim (W), Gemstone O1 NPU / GPU Yükü (%), İletişim Sinyali (4G / RF RSSI dBm).  
> 2. **Sağ Üst Oka (↗ / ↘) Tıklandığında Açılacak "Canlı Borsa & Kayıt Analiz Paneli":**  
   * Kullanıcı herhangi bir kartın sağ üstündeki oka veya kart yüzeyine tıkladığında ekranın sağından kayarak açılan (veya orta geniş modal olarak beliren) **Canlı Veri Terminali** açılır:  
     * **Bölüm A — Borsa Tipi Canlı Akan Grafik (Real-Time Ticker Chart):**  
       * Tıpkı canlı borsa/kripto grafiklerinde olduğu gibi her saniye (1 Hz) yeni veri geldikçe sağa doğru akan, son noktası yanıp sönen (pulsing dot), geçmiş değerler ile şu anki anlık değeri yatay kılavuz çizgisiyle (Current Price/Value Line) kıyaslayan dinamik grafik.  
       * **Üst Özet Şeridi:** Anlık Değer \| Görev Başlangıcına Göre Değişim (Δ ve %) \| Min / Maks \| Hareketli Ortalama (MA-30) \| Güvenli Eşik Aralığı.  
       * **Zaman Aralığı Seçicileri:** Son 1 Dk (Canlı) \| Son 5 Dk \| Son 15 Dk \| Tüm Görev.  
       * **Çoklu Drone Kıyaslama Anahtarı:** Grafikte aynı anda BCX-CAT-01, BCX-CAT-02 ve BCX-CAT-03'ün ölçtüğü pH veya Oksijen eğrilerini üst üste bindirerek anlık karşılaştırma imkânı.  
     * **Bölüm B — Canlı Kaydedilen Veriler Tablosu (Live Database Log Table):**  
       * Grafiğin hemen altında, veri tabanına o saniye yazılan her bir kaydın canlı olarak en üst satıra eklendiği (Auto-Scroll ve incelemek için Akışı Duraklat butonlu) tablo:

| Zaman Damgası | Araç ID | Enlem / Boylam | Ölçülen Değer | Önceki Fark (Δ) | Ekolojik / Sistem Durumu |
| :---- | :---- | :---- | :---- | :---- | :---- |
| 17:42:09.00 | BCX-CAT-01 | 36.1984°N, 29.6395°E | **8.14 pH** | \+0.01 ▲ | Nominal (Alkali Denge) |
| 17:42:08.00 | BCX-CAT-01 | 36.1983°N, 29.6394°E | **8.13 pH** | 0.00 ─ | Nominal (Alkali Denge) |
| 17:42:07.00 | BCX-CAT-02 | 36.1979°N, 29.6401°E | **8.09 pH** | \-0.02 ▼ | Nominal (Alkali Denge) |

> * Panelin sağ üstünde **"Bu Grafiği (.PNG) İndir"** ve **"Canlı Kayıt Tablosunu (.XLSX / .CSV) İndir"** butonları yer alır.

### **2.4. Görev Planlama: Deniz İçi Hazır Rotalar, Poligon Geometri Motoru ve Tarama Yönü Seçimi**

#### **A. Hazır Kıyı Şablonlarının Deniz Koordinatlarına Taşınması**

Mevcut ekran görüntülerinde () Kaş, Göcek ve Marmaris şablonlarının karaya/dağlara binmesi hatası, aşağıdaki doğrulanmış **%100 deniz içi (açık koy/liman ağzı su yüzeyi)** koordinat matrisiyle kalıcı olarak düzeltilir:

| Hazır Kıyı Şablonu | Kıyı Başlangıç / İskele Noktası (Home Dock) | Deniz İçi Poligon Köşe Koordinatları (\[Lat, Lon\]) | Güvenli Su Derinliği |
| :---- | :---- | :---- | :---- |
| **1\. Antalya Konyaaltı** *(Kıyı Sektörü A)* | 36.8585°N, 30.6335°E *(Setur Marina / Sahil Çıkışı)* | P1: \[36.8565, 30.6350\], P2: \[36.8565, 30.6420\], P3: \[36.8515, 30.6420\], P4: \[36.8515, 30.6350\] | 4.0 m – 12.5 m |
| **2\. Antalya Kaş** *(Liman Ağzı & Bucak Denizi)* | 36.1992°N, 29.6385°E *(Kaş Liman Mendirek Çıkışı)* | P1: \[36.1978, 29.6330\], P2: \[36.1978, 29.6390\], P3: \[36.1935, 29.6390\], P4: \[36.1935, 29.6330\] | 5.2 m – 18.0 m |
| **3\. Muğla Göcek Koyu** *(Göcek Adası Kuzey Su Koridoru)* | 36.7510°N, 28.9415°E *(Göcek Belediye İskelesi Açığı)* | P1: \[36.7485, 28.9380\], P2: \[36.7485, 28.9465\], P3: \[36.7430, 28.9465\], P4: \[36.7430, 28.9380\] | 6.0 m – 16.0 m |
| **4\. Muğla Marmaris** *(İçmeler Açık Koyu Su Alanı)* | 36.8025°N, 28.2365°E *(İçmeler Sahil İskelesi)* | P1: \[36.8045, 28.2385\], P2: \[36.8045, 28.2465\], P3: \[36.7985, 28.2465\], P4: \[36.7985, 28.2385\] | 4.8 m – 15.0 m |

#### **B. Manuel Poligon Çiziminde Köşe Ekleme (Concave / İçbükey) Geometri Düzeltmesi**

Kullanıcı harita üzerinde manuel poligon çizerken veya mevcut bir poligonun kenarından tutup yeni bir köşe (vertex) çektiğinde () tarama çizgilerinin dışarı taşmaması ve yeni köşeyi birebir kapsaması için **Sutherland-Hodgman / Ray-Casting Line-Polygon Intersection** algoritması uygulanır:

> 1. Poligonun tüm köşeleri *V*\={(*x*1​,*y*1​),(*x*2​,*y*2​),…,(*xn*​,*yn*​)} kapalı bir halka olarak okunur.  
> 2. Seçilen tarama açısına (*θ*) göre paralel tarama doğruları oluşturulur.  
> 3. Her bir tarama doğrusunun poligonun tüm kenarlarıyla (Edge\_i \= V\_i \-\> V\_{i+1}) kesişim noktaları hesaplanır ve noktalar doğru boyunca sıralanır: *I*1​,*I*2​,…,*I*2*k*​.  
> 4. Yalnızca poligonun **içinde kalan** çift-tek kesişim segmentleri (\[*I*1​,*I*2​\],\[*I*3​,*I*4​\]) geçerli tarama yolu olarak çizilir ve ardışık şeritlerin uçları poligon sınırları içinde birbirine bağlanır. Böylece L-şekli, yıldız, hilal veya çok köşeli koy şekillerinde rota **%100 çizilen alanın içine** oturur.

#### **C. Tarama Yönü ve Deseni Seçim Paneli**

Görev Planlama sol menüsüne **"Tarama Deseni ve Yönü"** kontrol kutusu eklenir:

> * **↔ Yatay Tarama (Doğu-Batı / 0°)**  
> * **↕ Dikey Tarama (Kuzey-Güney / 90°)**  
> * **⤡ Çapraz Tarama (Kıyı Paraleli / 45°)**  
> * **⤢ Ters Çapraz (135°)**  
> * **🔄 Özel Açı Kaydırıcısı (0° – 180° Hassas Açı Slider'ı)** — Kullanıcı kaydırıcıyı oynattıkça haritadaki yeşil tarama çizgileri gerçek zamanlı olarak o açıda döner.

### **2.5. Çoklu Drone (Sürü / Swarm) Görev Atama, AI Alan Bölüşümü ve V2V İletişim**

BlueCarbonX'in tek bir prototipten ibaret olmadığını, aynı anda birden fazla otonom katamaranın birbiriyle haberleşerek (Swarm Intelligence) çalıştığını göstermek için aşağıdaki sürü mimarisi kurulur:

#### **1\. Görev Planlama Ekranında "Sürü (Swarm) & Drone Seçim" Adımı**

Kullanıcı görev bölgesini ve tarama yönünü (Yatay/Dikey/Çapraz) seçtikten hemen sonra sol paneldeki **"Göreve Atanacak Drone Sayısı ve Sürü Modu"** bölümünden seçim yapar:

> * **Aktif Drone Sayısı Seçimi:** \[ 1 Drone \] \| \[ 2 Drone \] \| \[ 3 Drone \] \| \[ 4 Drone (Tam Filo) \]  
> * **Görev Dağılım Modu:**  
  * **Mod A — Yapay Zekâ Otonom Alan Bölüşümü (AI Swarm Partitioning):**  
    * Kullanıcı tek bir büyük poligon çizip örneğin **3 Drone** (BCX-CAT-01, BCX-CAT-02, BCX-CAT-03) seçtiğinde, **Gemstone O1 Sürü Algoritması** seçilen poligonu dronların batarya kapasitelerine ve tarama yönüne göre otomatik olarak **3 komşu alt sektöre** böler.  
    * Harita üzerinde her sektör, ilgili dronun kendi renginde (CAT-01: Turuncu, CAT-02: Turkuaz, CAT-03: Zümrüt Yeşili, CAT-04: Kehribar/Mor) ayrı tarama çizgileriyle gösterilir. Görev süresi otomatik olarak ≈1/*N* oranında kısalır.  
  * **Mod B — Ayrı Dronlara Bağımsız Görev / Rol Atama (Multi-Zone / Scout-Seeder):**  
    * Operatör haritada BCX-CAT-01 için A Koyu'nda bir rota çizerken, BCX-CAT-02 için B Koyu'nda ayrı bir rota çizebilir; veya CAT-01'i **Öncü Tarama & Haritalama (Scout)**, CAT-02'yi ise CAT-01'in tespit ettiği seyrelmiş noktalara gidip tohum bırakan **Restorasyon Aracı (Seeder)** olarak görevlendirebilir.

#### **2\. Araçlar Arası İletişim (V2V Swarm Mesh) ve Otonom Karar Akışı Paneli**

Harita ve Canlı İzleme ekranında dronlar arasında kesikli animasyonlu haberleşme çizgileri (RF / LoRa / 4G Mesh Link) gösterilir ve **"Sürü İletişimi & Otonom Karar Günlüğü"** kutusunda canlı mesajlar akar:

> * \[17:44:12\] V2V-MESH \| BCX-CAT-01 ➔ BCX-CAT-02: *"Sektör-1 güney ucunda yoğun Posidonia kaybı (%28 örtü) tespit edildi. 3 adet öncelikli tohumlama koordinatı kuyruğa eklendi."*  
> * \[17:44:35\] SWARM-AI \| BCX-CAT-02 ➔ FİLO: *"Batarya kritik dönüş eşiğine (%22) ulaştı, kıyıya RTL başlatılıyor. Kalan 4 tarama şeridi BCX-CAT-03 tarafından otonom devralındı."*

### **2.6. Kıyıdan İntikal, Eve Dönüş (RTL) ve Mesafe Duyarlı %15 Akıllı Batarya Yönetimi**

> 1. **Kıyı Başlangıç Noktası (Home Base / İskele) ve İntikal Aşaması:**  
   * Görev başlamadan önce tüm dronlar denizin ortasında değil, kıyıya yakın tanımlı **Kıyı İstasyonu / İskele (Home Dock)** noktasında bekler.  
   * **"Göreve Başla"** butonuna basıldığında:  
     * **Aşama 1 (İNTİKAL / TRANSIT):** Dronlar kıyıdaki başlangıç noktasından kendi görev sektörlerinin başlangıç köşesine doğru (haritada kesikli mavi intikal çizgisi boyunca) ilerler.  
     * **Aşama 2 (AKTİF TARAMA & TOHUMLAMA):** Görev alanına ulaştıklarında sensör kaydı ve tarama başlar.  
     * **Aşama 3 (EVE DÖNÜŞ / RTL):** Kullanıcı **"Eve Dön (RTL)"** butonuna bastığında veya görev bittiğinde, dronlar bulundukları noktadan en kısa güvenli deniz rotasıyla ilk çıktıkları **Kıyı Başlangıç Noktasına (Home Dock)** geri döner.  
> 2. **Mesafe Hesaplamalı %15 Akıllı Batarya RTL Algoritması:**  
   * Her bir dron, her saniye mevcut koordinatı (*latanl*ı*k*​,*lonanl*ı*k*​) ile kıyıdaki Home Dock koordinatı (*lathome*​,*lonhome*​) arasındaki mesafeyi (*dk*ı*y*ı​) hesaplar.  
   * **Kıyıya %15 Rezervle Ulaşma Denklemi:**  
     *BRTL*\_*Tetik*​\=%15+(*vdo*¨*nu*¨*s*\\c​​*dk*ı*y*ı​​×*Ptu*¨*ketim*\_*saniye*​)\+%2gu¨venlik payı​  
   * Örneğin katamaran kıyıdan 800 metre açıktayken dönüş yolu %9 şarj harcayacaksa, sistem pilin %15'e düşmesini beklemez; pil **%26'ya indiği anda** otomatik olarak **"Akıllı Pil Koruması RTL"** modunu tetikler, o anki görev noktasını kaydeder ve kıyıya doğru yola çıkar.  
   * Katamaran kıyıdaki başlangıç noktasına vardığında bataryası tam **%15** seviyesindedir. Kıyıya yanaştığı anda ekranın üst kısmında sesli ve görsel bir **Yönetici Uyarı Banner'ı** açılır:**🔋 BATARYA DEĞİŞİM / ŞARJ UYARISI:** BCX-CAT-02 kıyıya uzaklığını hesaplayarak görev arasından döndü ve **%15 batarya rezervi** ile Kıyı İstasyonuna yanaştı. Lütfen batarya değişimini onaylayın *(Tek tıkla: "Batarya Değiştirildi (%100) — Kaldığı Noktadan Göreve Devam Et")*.

