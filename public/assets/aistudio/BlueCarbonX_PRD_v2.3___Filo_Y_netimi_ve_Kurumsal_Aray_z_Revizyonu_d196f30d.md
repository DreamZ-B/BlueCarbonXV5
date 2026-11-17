# BlueCarbonX — PRD v2.3 Dinamik Filo Yönetimi, Gerçekçi Simülasyon ve Kurumsal Arayüz Standardizasyonu

Bu doküman; **BlueCarbonX** platformunda tespit edilen kamera-hız senkronizasyonu, hazır rota koordinatları, dinamik drone ekleme ve bölgesel görev izolasyonu, üst menü tasarımı, tekil yönetici girişi, yeni yönetici kayıt sistemi, harita katmanı ve kurumsal metin/logo standartlarını tanımlayan revizyon spesifikasyonudur.

---

## 1. Kamera Görüntülerinin Araç Hızına Bağlanması (Durunca Kameranın Durması)
* **Mevcut Sorun:** Katamaranlar durduğunda (`0.0 kn`, `HOLD / LOITER`, `DOCKED` veya Manuel Kontrolde gaz `%0` iken) Kamera 1 (Su Üstü Sürüş Kamerası) ve Kamera 2 (Su Altı AI Gözlem Kamerası) içindeki deniz çayırları ve su yüzeyi hızla akmaya devam ediyor.
* **Kesin Çözüm:**
  1. Kamera 1 ve Kamera 2'deki ilerleme/akış animasyon hızı (`scrollSpeed` / `frameOffset`), doğrudan o an seçili olan aracın anlık hızına (`selectedDrone.speedKnots`) matematiksel olarak bağlanacaktır:
     $$v_{\text{kamera\_akış}} = k \times v_{\text{araç\_knot}}$$
  2. Araç hızı `0.0 kn` olduğunda (araç kıyı iskelesinde beklerken, görev duraklatıldığında, `Konum Sabitle (Hold)` modunda veya manuel kontrolde `Dur (0)` seçildiğinde) su altı deniz çayırlarının (`Posidonia oceanica`) ve su üstü perspektif çizgilerinin/şamandıranın ilerlemesi **tamamen duracaktır (`0 px/sn`)**.
  3. Araç dururken kamerada yalnızca suyun doğal hafif dalga salınımı (yerinde hafif dikey/yatay salınım) ve canlı sensör HUD değerleri aktif kalacaktır. Araç hızlandıkça (`1.0 kn -> 2.5 kn`) görüntü akışı hızla orantılı olarak hızlanacaktır.

---

## 2. Canlı Sensör İzleme Terminolojisi ("Borsa Grafiği" İfadesinin Kaldırılması)
* **Mevcut Sorun:** Canlı sensör kartlarında ve detay penceresinde finans/borsa terminolojisi ("Borsa Grafiği" vb.) yer alıyor.
* **Kesin Çözüm:**
  1. Arayüzdeki tüm *"Borsa Grafiği"*, *"Borsa Takibi"*, *"Ticker"* ifadeleri kaldırılacaktır.
  2. Kartların üzerindeki aksiyon butonu **`Grafiği Görüntüle ↗`** olarak değiştirilecektir.
  3. Tıklandığında açılan analiz penceresinin başlığı **`Canlı Sensör Grafiği & Zaman Serisi Kayıtları`** olarak adlandırılacaktır.

---

## 3. Hazır Kıyı Şablonlarının %100 Açık Deniz Koordinatlarına Taşınması
* **Mevcut Sorun:** Antalya Kaş ve Muğla Göcek gibi hazır şablonlarda poligon (`1-2-3-4`) ve `Kıyı İskelesi (Home Dock)` yarımada veya kıyı yapılaşmasının üzerine denk geliyor.
* **Kesin Çözüm:** Tüm hazır bölgelerin koordinatları kıyı girintilerinden ve adalardan tamamen uzak, **%100 açık deniz su yüzeyinde** olacak şekilde aşağıdaki sabit tabloyla güncellenecektir:

| Bölge Adı | Kıyı İskelesi (`Home Dock` - Deniz İçi) | Tarama Poligonu (`1 - 2 - 3 - 4` Köşe Koordinatları - Açık Deniz) | Harita Merkez & Zoom |
| :--- | :--- | :--- | :--- |
| **1. Antalya Konyaaltı** | `[36.8520, 30.6315]` | `1: [36.8535, 30.6365]`, `2: [36.8535, 30.6445]`, `3: [36.8475, 30.6445]`, `4: [36.8475, 30.6365]` | `[36.8505, 30.6380]`, Zoom: `14` |
| **2. Antalya Kaş** | `[36.1965, 29.6345]` | `1: [36.1960, 29.6215]`, `2: [36.1960, 29.6280]`, `3: [36.1915, 29.6280]`, `4: [36.1915, 29.6215]` | `[36.1945, 29.6275]`, Zoom: `14` |
| **3. Muğla Göcek Koyu** | `[36.7465, 28.9395]` | `1: [36.7395, 28.9220]`, `2: [36.7395, 28.9300]`, `3: [36.7335, 28.9300]`, `4: [36.7335, 28.9220]` | `[36.7395, 28.9300]`, Zoom: `14` |
| **4. Muğla Marmaris** | `[36.8390, 28.2710]` | `1: [36.8330, 28.2660]`, `2: [36.8330, 28.2760]`, `3: [36.8255, 28.2760]`, `4: [36.8255, 28.2660]` | `[36.8315, 28.2710]`, Zoom: `14` |

---

## 4. Dinamik Drone Kaydı (+ Drone Ekle) ve Bölgesel Görev İzolasyonu (Işınlanma Yasağı)
* **Mevcut Sorunlar:**
  1. Drone sayısı 4 ile sınırlandırılmış durumda.
  2. Farklı bir bölgede (ör. Kaş'tan Göcek'e geçip) görev başlatıldığında, önceki bölgede çalışan dronelar oradan kaybolup yeni bölgeye "ışınlanıyor".
  3. Bir bölgede 2 droneluk görev başlatıldığında seçilmeyen diğer 2 drone da o bölgeye gelip yanda bekliyor.
* **Kesin Çözüm (Dinamik Filo & Bağımsız Bölge Ataması):**
  1. **Sınırsız Yeni Drone Ekleme Modülü (`+ Yeni Drone Kaydet`):**
     * Yönetici panelinde (Görev Planlama ve Filo sekmesinde) **`+ Yeni Drone Ekle`** butonu yer alacaktır.
     * Yönetici; **Drone Kodu / Adı** (ör. `BCX-CAT-05` veya `BCX-KAŞ-02`), **Bağlı Olduğu Bölge / İskele** (`Antalya Konyaaltı`, `Antalya Kaş`, `Muğla Göcek`, `Muğla Marmaris`) ve **Başlangıç Batarya / Kapsül Kapasitesi** bilgilerini girerek yeni dronu SQLite veri tabanına (`drones` tablosu) kaydedebilecektir.
  2. **Görev Planlamada "Hangi Droneların Görev Yapacağını" Tek Tek Seçme:**
     * Görev Planlama ekranında sadece sayı seçmek yerine, **Aktif/Müsait Drone Seçim Listesi (Checkbox / Çoklu Seçim)** yer alacaktır.
     * Kullanıcı listeden hangi droneları işaretlerse (ör. sadece `BCX-CAT-01` ve yeni eklediği `BCX-CAT-05`), **yalnızca seçilen o dronelar** o bölgedeki göreve atanacaktır.
  3. **Bölgesel İzolasyon ve Işınlanma Yasağı:**
     * Her dronun veri tabanında `currentRegion`, `assignedMissionId` ve `status` (`ACTIVE_MISSION`, `IDLE_AT_DOCK`, `OFFLINE`, `RTL`) alanı bulunacaktır.
     * Kaş bölgesinde görev yapan `BCX-CAT-01` ve `BCX-CAT-02`, yönetici Göcek bölgesine geçip orada `BCX-CAT-03` ve `BCX-CAT-04` ile yeni bir görev başlattığında **kesinlikle Göcek'e ışınlanmayacak**; Kaş'taki görevlerine gerçek zamanlı olarak devam edecektir.
     * Seçilmeyen veya başka bölgede olan dronelar yeni görev bölgesinin yanına gelip beklemeyecek; kendi bölgelerinde hizmet vermeye veya kendi iskelelerinde (`İstasyon Beklemede / Çevrimdışı`) durmaya devam edecektir. Haritada bir bölgeye bakılırken sadece o bölgede bulunan/görev yapan dronelar o koyda görünecektir.

---

## 5. Üst Menü (Header) Kaydırma (Scroll) Sorununun Kaldırılması ve Sabit Buton Yapısı
* **Mevcut Sorun:** Yönetici paneli üst barında sekmeler yatay kaydırmalı (scroll) bir alan içinde sıkışmış duruyor ve metinler kesiliyor; ayrıca üst barda gereksiz `"Uygulamayı Yükle"` butonu ve çok yer kaplayan rozetler var.
* **Kesin Çözüm:**
  1. Üst bardaki **`Uygulamayı Yükle`** butonu, iki satırlı **`AUTONOMOUS SWARM V2.2`** rozeti ve uzun alt başlık metinleri tamamen kaldırılacaktır.
  2. Üst navigasyon barında **kesinlikle yatay scroll (`overflow-x: auto/scroll`) olmayacaktır**.
  3. Sol tarafta **BlueCarbonX Logosu + Başlık**, tam ortada yan yana sabit ve tek tıkla geçiş yapılan kompakt sekme butonları (`Canlı İzleme`, `Görev Planlama`, `Manuel Kontrol`, `CBS Haritalar`, `Yönetici & Filo`, `Raporlar & Arşiv`), sağ tarafta ise yalnızca `Tema Değiştir`, `Halk Görünümü` ve `Çıkış` butonları sabit olarak yer alacaktır.

---

## 6. Tekil "Yönetici Paneli" Girişi ve Yeni Yönetici Kayıt / Otomatik Şifre & 2FA Üretim Sistemi
* **Mevcut Sorun:** Giriş modalında `⚓ Kaptan & Sürü Operatörü` ve `🛡️ Sistem Yönetimi & Baş Mühendis` diye iki ayrı buton var ancak ikisi de birebir aynı yetkiyle aynı ekrana çıkıyor.
* **Kesin Çözüm:**
  1. **Tekil Yönetici Girişi:** Giriş ekranındaki iki ayrı rol butonu kaldırılarak yerine tek ve net bir **`🛡️ Yönetici Paneli Girişi (admin@bluecarbonx.org)`** hızlı giriş butonu ve altında standart **Kurumsal E-Posta + Kurumsal Parola + 2FA Doğrulama Kodu** formu konulacaktır.
  2. **Yönetici Paneli İçinde "Yeni Yönetici Ekleme & Otomatik Kimlik Üretimi" Modülü:**
     * Yönetici paneline giriş yapıldıktan sonra (`Yönetici & Filo` sekmesi içinde) **"Yeni Sistem Yöneticisi Kaydet"** paneli yer alacaktır.
     * Mevcut yönetici; eklenecek kişinin **Ad Soyad**, **Unvan / Kurum** ve **Kurumsal E-Posta** (ör. `ahmet.yilmaz@bluecarbonx.org`) bilgisini girip **`Yönetici Kaydı Oluştur`** butonuna basacaktır.
     * Sistem otomatik olarak kriptografik bir **Kurumsal Parola** (ör. `BCX-8492-TR!`) ve **6 Haneli 2FA Doğrulama Kodu** (ör. `592841`) üretecek, SQLite `users` tablosuna kaydedecek ve ekranda **"Yeni Yönetici Giriş Kimlik Kartı (Tek Tıkla Kopyala)"** olarak gösterecektir.
     * Kaydedilen bu yeni yönetici, kendisine verilen E-Posta, Otomatik Parola ve 2FA Kodu ile giriş ekranından doğrudan sisteme giriş yapabilecektir.

---

## 7. Harita Katmanı ("Koyu Deniz" API Key Hatasının Giderilmesi)
* **Mevcut Sorun:** Haritada `Uydu (ESRI)` yanında bulunan `Koyu Deniz` katmanı seçildiğinde harita sağlayıcısı API Key istiyor.
* **Kesin Çözüm:**
  1. API anahtarı gerektiren `Koyu Deniz` katman seçeneği kaldırılacak ve harita varsayılan olarak hiçbir anahtar gerektirmeyen yüksek çözünürlüklü **`Uydu (ESRI World Imagery)`** modunda çalışacaktır (ek olarak yalnızca deniz derinlik ve çayır ısı haritası katman anahtarları kalacaktır).

---

## 8. Resmi BlueCarbonX Logosunun Entegrasyonu
* **Mevcut Sorun:** Sol üst köşede turkuaz kare içinde düz yazı ile `BCX` yazıyor.
* **Kesin Çözüm:**
  1. Sol üst köşedeki `BCX` kutusu, giriş modalı logosu ve indirilen PDF/PNG rapor başlıkları, paylaşılan **resmi BlueCarbonX dairesel dalga ve sonar/tohum düğümleri logosu** ile değiştirilecektir.
  2. Logo görselinin arka planındaki dama (checkerboard) deseni temizlenerek şeffaf (transparent) dairesel formda veya yüksek çözünürlüklü vektörel (SVG) karşılığıyla tam uyumlu yerleştirilecektir.

---

## 9. Arayüzden Teknik Altyapı İfadelerinin ("OpenRouter", "SQLite", "./storage") Temizlenmesi
* **Mevcut Sorun:** Raporlama ve dışa aktarma ekranlarında *"İndirilen tüm raporlar aynı zamanda sunucudaki ./storage/reports dizinine ve SQLite veri tabanına kaydedilir. OpenRouter AI ile ESG Rapor Metni Oluştur"* gibi geliştiriciye yönelik ham teknik ifadeler yazıyor.
* **Kesin Çözüm:**
  1. Arka planda veriler yine SQLite veri tabanına ve `./storage/reports` dizinine kaydedilmeye ve ücretsiz OpenRouter modellerini kullanmaya devam edecek; ancak **kullanıcı arayüzünde (Halka açık veya Yönetici panelinde) hiçbir yerde `OpenRouter`, `SQLite`, `./storage/reports` gibi teknik altyapı isimleri yazmayacaktır.**
  2. Bunların yerine tamamen kurumsal ve genel ifadeler kullanılacaktır:
     * `"OpenRouter AI ile ESG Rapor Metni Oluştur"` $\rightarrow$ **`"AI ile ESG Rapor Metni Oluştur"`**
     * `"Sunucudaki ./storage/reports dizinine ve SQLite veri tabanına kaydedilir"` $\rightarrow$ **`"Oluşturulan tüm raporlar Kurumsal Veri ve Rapor Arşivine otomatik olarak kaydedilir."`**