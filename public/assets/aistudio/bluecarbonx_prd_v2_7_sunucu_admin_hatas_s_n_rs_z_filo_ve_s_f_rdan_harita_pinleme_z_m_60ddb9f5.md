# BlueCarbonX — PRD v2.7 Sunucu (Render) Admin Paneli Hatası Çözümü, Sınırsız Bölge/Filo Mimarisi, Sıfırdan Pinleme ve Kıyı İskelesi Seçim Spesifikasyonu

Bu doküman; ana **BlueCarbonX Otonom Sürü Yönetim Platformu** sunucuda (Render) yayınlandığında Admin Panelinde ortaya çıkan çalışma zamanı hatalarını ve harita/görev planlama modülünde devam eden **3 kritik işlevsel engeli** (4 sabit filo sınırı, tüm pinleri silip yeni alanda pinleme sorunu ve Başlangıç Kıyı İskelesi seçimi) kesin olarak çözmek için hazırlanmıştır.

---

## 1. Kök Neden Analizi: Neden Bu Hatalar Oluşuyor?

1. **Sunucuda (Render) Admin Paneli Hatasının Kök Nedeni:**
   * Kodda yeni eklenen SQLite tabloları (`regions`, `saved_missions`) veya mevcut tablolara sonradan eklenen sütunlar (`password_plain`, `two_factor_code`, `region_key`, `dock_coords_json`) sunucudaki mevcut SQLite dosyasında (`./storage/bluecarbonx.db`) bulunmadığında `SQLITE_ERROR: no such column / table` hatası fırlatmakta ve Admin Paneli API istekleri `500 Internal Server Error` döndürmektedir.
   * Ayrıca sunucu ilk ayağa kalkarken `./storage`, `./storage/reports` ve `./storage/exports` klasörleri otomatik oluşturulmadığında veya Frontend'de `localhost` adresi unutulduğunda canlı ortamda Admin Paneli çökmektedir.
2. **Filoların Hâlâ 4 Tane İle Sınırlı Kalmasının Kök Nedeni:**
   * Arayüzdeki seçim kutularında (`<select>` / bölge butonları) veri tabanından gelen dinamik bölge listesi yerine hâlâ kodun içine gömülü (hardcoded) 4 elemanlı sabit dizi (`['Antalya Konyaaltı', 'Antalya Kaş', 'Muğla Göcek Koyu', 'Muğla Marmaris']`) kullanılmaktadır.
3. **Tüm Pinleri Kaldırıp Yeni Alanda Pinleme Yapılamamasının Kök Nedeni:**
   * Kullanıcı "Pinleri Temizle" dediğinde arka plandaki 1 saniyelik telemetri döngüsü (`setInterval`) veya `useEffect` kancası `polygonPoints.length === 0` olduğunu görüp otomatik olarak eski şablonun 4 pinini geri yüklemektedir.
   * Ayrıca pin sayısı $3$'ün altına düştüğünde (`0, 1 veya 2 pin` varken) harita bileşeni tekil pinleri (`Marker`) çizmemekte veya tıklama olayını (`onMapClick`) devre dışı bırakmaktadır.
4. **Görevi Kaydettikten / Alan Seçtikten Sonra "Başlangıç Kıyı İskelesi" Seçilememesinin Kök Nedeni:**
   * Yeni bir görev kaydedildiğinde veya yeni bir alanda pinleme yapıldığında, sistem kullanıcıya **Başlangıç Kıyı İskelesini (`Home Dock`)** harita üzerinde nereye koyacağını sormamakta ve eski bölgenin kıyı iskelesi koordinatını kullanmaya devam etmektedir.

---

## 2. Çözüm 1: Sunucu (Render) ve Admin Paneli Hata Giderimi (Zero-Crash Backend & DB)

Canlı sunucuda (Render) Admin Panelinin hiçbir koşulda hata vermemesi için aşağıdaki 4 teknik kural zorunludur:

1. **Otomatik SQLite Şema Onarımı (Auto-Migration & Safe Alter):**
   * Sunucu başlarken (`initDatabase`), `./storage`, `./storage/reports` ve `./storage/exports` dizinleri `fs.mkdirSync(..., { recursive: true })` ile kesin olarak oluşturulacaktır.
   * Tüm tablolar (`users`, `regions`, `drones`, `saved_missions`, `telemetry_logs`) oluşturulurken eksik sütun kontrolü (`PRAGMA table_info(...)`) yapılacak; eksik sütun varsa `ALTER TABLE ... ADD COLUMN ...` ile veri kaybı olmadan otomatik eklenecektir.
   * Ana yönetici hesabı (`admin@bluecarbonx.com.tr` / Parola: `Admin123456` / 2FA: `123456`) her sunucu başlangıcında `INSERT OR REPLACE` ile garanti altına alınacaktır.
2. **Göreli (Relative) API Rotaları ve Global Hata Yakalayıcı:**
   * Frontend içindeki tüm `fetch` / `axios` çağrıları kesinlikle göreli yol (`/api/...`) kullanacaktır; kodun hiçbir yerinde `http://localhost:...` kalmayacaktır.
   * Admin panelindeki tüm API uç noktaları (`GET/POST/DELETE /api/regions`, `/api/missions`, `/api/drones`, `/api/users`) `try / catch` bloğu içinde çalışacak ve hata durumunda sunucuyu çökertmek yerine anlamlı JSON yanıtı döndürecektir.

---

## 3. Çözüm 2: 4 Sabit Filo Sınırının Kökten Kaldırılması (Dinamik Filo & Bölge Sistemi)

Sistemdeki "4 sabit bölge/filo" kısıtlaması hem Frontend hem Backend'den tamamen kaldırılacaktır:

1. **Sabit (Hardcoded) 4 Bölge Dizisinin Silinmesi:**
   * Kod tabanında yer alan sabit 4 bölgeli diziler yalnızca ilk kurulumda (`seed`) SQLite `regions` tablosuna başlangıç verisi olarak yazılacak; arayüzdeki **hiçbir bileşen sabit diziden beslenmeyecektir.**
2. **Harita ve Görev Oluşturmaya Bağlı Dinamik Filo Yönetimi:**
   * `Görev Planlama`, `Yeni Görev Kaydet`, `Yeni Drone Ekle` ve `Yönetici & Filo` ekranlarındaki tüm bölge/filo seçim alanları doğrudan `/api/regions` uç noktasından gelen dinamik listeyi gösterecektir.
   * Kullanıcı **`+ Yeni Bölge / Filo Hangarı Oluştur`** butonuna bastığında (veya Görev Planlama ekranında doğrudan yeni bölge adı yazdığında):
     * **Bölge / Filo Adı** (ör. `Muğla Bodrum Filosu`, `İzmir Çeşme Filosu`, `Marmara Adalar Filosu` vb.) girilir.
     * Harita üzerinden bu yeni filonun **Başlangıç Kıyı İskelesi (`Home Dock`)** ve **Görev Alanı Pinleri** seçilir.
     * Kaydedildiği anda bu yeni filo; hem Harita Bölge Seçicisinde, hem Görev Planlama Şablonlarında, hem de Yeni Drone Ekleme listesinde **5., 6., 7. ... N. filo olarak** anında yerini alır.

---

## 4. Çözüm 3: Tüm Pin Noktalarını Kaldırma ve Sıfırdan Yeni Alanda Pin Ekleme Mimarisi

Kullanıcının mevcut 4 pini tamamen silip haritanın istediği herhangi bir yerinde sıfırdan yeni pinler koyabilmesi için **Kesintisiz Pinleme Durum Makinesi (Pinning State Machine)** uygulanacaktır:

### 4.1. Adım Adım Pin Kaldırma ve Yeniden Ekleme İşleyişi
1. **`🗑️ Tüm Pinleri Kaldır (Alanı Sıfırla)` Butonu:**
   * Kullanıcı bu butona bastığında:
     * Haritadaki mevcut tüm köşe pinleri (`1, 2, 3, 4...`), turuncu/mavi poligon alanı ve içindeki tarama çizgileri **anında ve tamamen silinir (`polygonPoints = []`)**.
     * `isEditingPolygon = true` ve `pinMode = 'ADD_PINS'` durumu aktif olur.
     * **Kritik Kural:** Arka plandaki telemetri döngüsü (`setInterval`) veya bölge şablonu izleyicisi (`useEffect`), kullanıcı `Tüm Pinleri Kaldır` dedikten sonra **kesinlikle eski pinleri geri yüklemeyecektir!**
2. **Sıfırdan Tek Tek Pin Ekleme (`Pin 1 -> Pin 2 -> Pin 3 -> Pin N`):**
   * Pinler temizlendikten sonra (veya `📍 Pin Ekleme Modu: AÇIK` iken) kullanıcı haritada istediği yeni deniz alanına gider ve haritaya tıklar:
     * **1. Tıklama:** Haritaya **`1`** numaralı pin (`Marker`) konur (Tek pin varken sistem hata vermez, sadece `1` numaralı pini gösterir).
     * **2. Tıklama:** Haritaya **`2`** numaralı pin konur ve `1` ile `2` arasında kesikli kılavuz çizgisi (`Polyline`) çizilir.
     * **3. Tıklama:** Haritaya **`3`** numaralı pin konur; $N \ge 3$ olduğu anda kapalı poligon alanı ve içindeki otonom tarama çizgileri ($0^\circ, 90^\circ, 45^\circ$ vb.) otomatik olarak oluşturulur.
     * **4., 5., ... N. Tıklamalar:** Kullanıcı tıklamaya devam ettikçe her yeni nokta poligona yeni bir köşe pini olarak eklenir ve tarama rotası içbükey/dışbükey tüm köşeleri kapsayacak şekilde anında güncellenir.
3. **Tekil Pin Silme ve Sürükleme:**
   * Haritadaki herhangi bir numaralı pin fareyle/dokunmatikle sürüklenerek (`draggable: true`) kaydırılabilir.
   * Herhangi bir pinin üzerine tıklandığında (veya **`↩ Son Pini Geri Al`** butonuna basıldığında) o pin silinir.

---

## 5. Çözüm 4: Görev Kaydetme ve Alan Seçiminde "Başlangıç Kıyı İskelesi (`Home Dock`)" Seçimi

Kullanıcı yeni bir görev kaydettiğinde veya tüm pinleri kaldırıp yeni bir alanda görev bölgesi oluşturduğunda, araçların göreve başlayacağı **Başlangıç Kıyı İskelesi (`⚓ Home Dock`)** noktasını seçebilmesi zorunludur:

### 5.1. Kıyı İskelesi Seçim İş Akışı
1. **Harita Üstü ve Panel İçi `⚓ Başlangıç Kıyı İskelesi Seç` Aracı:**
   * Görev Planlama panelinde ve haritanın hemen üstündeki araç çubuğunda yan yana iki net mod butonu yer alır:
     * **`📍 1. Görev Alanı Pinlerini Seç / Ekle`**
     * **`⚓ 2. Başlangıç Kıyı İskelesi (Home Dock) Seç`**
     * **`🗑️ Tüm Pinleri Kaldır`**
2. **Görevi Kaydet / Alan Seç Akışında Otomatik Yönlendirme:**
   * Kullanıcı yeni bir görev oluştururken veya `Tüm Pinleri Kaldır` deyip yeni bir alanda pinleme yaptıktan sonra **`⚓ Başlangıç Kıyı İskelesi Seç`** butonuna tıklar (veya görev kaydedilirken henüz yeni alana yakın bir kıyı iskelesi seçilmemişse sistem *"Lütfen haritaya tıklayarak Başlangıç Kıyı İskelesi noktasını seçin"* uyarısıyla bu modu otomatik açar).
   * Kullanıcı haritada kıyıya yakın istediği noktaya tıkladığı anda **`⚓ KIYI İSKELESİ (HOME DOCK)`** pini tam o noktaya taşınır (`dockCoords = [lat, lon]`).
3. **Kaydetme ve Filo Konum Senkronizasyonu (`💾 Görevi ve Alanı Kaydet`):**
   * Kullanıcı **`💾 Görevi ve Harita Alanını Kaydet`** butonuna bastığında:
     * Seçilen **Görev Adı**, **Bölge Filosu** (mevcut veya yeni oluşturulan 5., 6. filo), **Yeni Pinlenen Poligon Köşeleri (`polygonPoints`)** ve **Yeni Seçilen Başlangıç Kıyı İskelesi (`dockCoords`)** birlikte SQLite veri tabanına kaydedilir.
     * O bölge filosuna bağlı olan ve boşta (`HANGAR_IDLE`) bekleyen tüm katamaranların bekleme konumu anında bu yeni seçilen **`⚓ Başlangıç Kıyı İskelesi`** koordinatına güncellenir.
     * **"Göreve Başla"** dendiğinde araçlar bu yeni seçilen kıyı iskelesinden çıkıp yeni pinlenen alana intikal eder; **"Eve Dön (RTL)"** dendiğinde de yine bu seçilen kıyı iskelesine geri döner.