# BlueCarbonX — PRD v2.5 Dinamik Görev Ekleme/Kaydetme Modülü ve Bölgesel Filo & Hangar Denetimi

Bu doküman; **BlueCarbonX** platformunun `Görev Planlama` modülündeki sabit 4 görev sınırının kaldırılarak **Kullanıcı Tanımlı Yeni Görev Ekleme ve Kaydetme** özelliğinin getirilmesini ve bir bölge filosuna ait katamaranların başka bir bölgedeki görevde **kesinlikle seçilememesini (Bölgesel Filo Kilidi ve Hangar İzolasyonu)** tanımlayan teknik spesifikasyondur.

---

## 1. Revizyon Özeti ve Çözülecek Temel Sorunlar

| # | Modül | Mevcut Durum / Sorun | PRD v2.5 Yeni Mimari ve Çözüm |
| :--- | :--- | :--- | :--- |
| **1** | **Görev Planlama — Görev Ekleme & Kaydetme** | Ekranda yalnızca 4 adet sabit hazır kıyı şablonu (`Antalya Konyaaltı`, `Antalya Kaş`, `Muğla Göcek Koyu`, `Muğla Marmaris`) bulunuyor; yönetici yeni bir görev ismi ve bölge seçerek kendi görevini sisteme kaydedemiyor. | Görev Planlama ekranına **`+ Yeni Görev Oluştur & Kaydet`** modülü eklenecek. Yönetici **Görev İsmi**, **Bölge (Filo Hangarı) Seçimi**, **Görev Tipi**, **Tarama Açısı/Şerit Parametreleri** ve **Harita Poligonunu** belirleyerek yeni görevi SQLite veri tabanına kalıcı olarak kaydedebilecek. |
| **2** | **Bölgesel Filo Seçim Denetimi (Cross-Region Lock)** | Örneğin `Antalya Konyaaltı` filosuna kayıtlı bir araç, `Antalya Kaş` bölgesinde bir görev planlanırken de listede seçilebilir duruyor veya seçime dahil edilebiliyor. | Görev seçildiğinde sistem o görevin **Bölge Kimliğini (`regionId`)** denetleyecek. `Antalya Kaş` görevi seçiliyse **yalnızca `Antalya Kaş` filosuna kayıtlı araçlar** seçilebilecek; `Antalya Konyaaltı`, `Muğla Göcek` veya `Muğla Marmaris` filosundaki araçların seçilmesi hem arayüzde (UI) hem de sunucu tarafında (Backend API) **kesin olarak engellenecek**. |
| **3** | **Bölge Hangarında Boşta Bekleme (`HANGAR_IDLE`)** | Başka bölgedeki araçların durumu ve konumu net bir hangar statüsüyle korunmuyor. | Görev yapılmayan bölgelerdeki tüm araçlar ve aktif bölgede olup göreve seçilmeyen araçlar, kendi bölge filolarının bulunduğu **Bölge Hangarında (`Hangarda Boşta Beklemede — 0.0 kn`)** sabit kalacak; kesinlikle başka bölgeye taşınmayacak ve haritada kendi bölge hangarlarında/iskelelerinde görünecek. |

---

## 2. Modül 1: Dinamik Görev Ekleme ve Kaydetme Ekranı (`+ Yeni Görev Kaydet`)

`Görev Planlama` sekmesinin sol üst kısmında yer alan 4 hazır şablonun yanına tam fonksiyonel bir **Görev Oluşturma, Kaydetme ve Yönetme** sistemi entegre edilecektir:

### 2.1. Arayüz ve İşleyiş Gereksinimleri
1. **Görev Şablonları ve Kayıtlı Görevler Listesi:**
   * Mevcut 4 temel bölge görevine ek olarak, yöneticinin oluşturup kaydettiği tüm görevler **`Kayıtlı Görevler & Bölge Şablonları`** listesinde kart olarak görüntülenecektir.
   * Bölüm başlığının sağ üst köşesinde belirgin bir **`+ Yeni Görev Ekle`** butonu yer alacaktır.
2. **Yeni Görev Ekleme / Kaydetme Formu Alanları:**
   * **Görev Adı (Zorunlu):** Kullanıcının serbestçe yazabileceği görev başlığı (ör. `"Kaş Liman İçi Deniz Çayırı Restorasyonu - Faz 2"` veya `"Konyaaltı Doğu Sektörü Su Kalitesi Taraması"`).
   * **Bölge ve Bağlı Filo Hangarı Seçimi (Zorunlu Dropdown):**
     * `Antalya Konyaaltı (Konyaaltı Bölge Hangarı)`
     * `Antalya Kaş (Kaş Bölge Hangarı)`
     * `Muğla Göcek Koyu (Göcek Bölge Hangarı)`
     * `Muğla Marmaris (Marmaris Bölge Hangarı)`
     * *(Seçilen bölgeye göre harita otomatik olarak o bölgenin deniz koordinatlarına odaklanır ve o bölgenin Kıyı Hangarı/İskelesi baz alınır).*
   * **Görev Operasyon Tipi:**
     * `Sadece Tarama (Batimetri & Kamera Haritalama)`
     * `Tarama + Su Kalitesi Ölçümü (pH, O2, NTU, Sıcaklık)`
     * `AI Analiz + Otomatik Mikro-Tohumlama (Tam Restorasyon)`
   * **Harita Poligonu ve Tarama Parametreleri:**
     * Kullanıcı seçtiği bölgenin varsayılan deniz poligonunu kullanabileceği gibi harita üzerinde köşeleri sürükleyerek veya yeni köşeler ekleyerek özel görev alanını belirleyebilir.
     * Tarama Yönü (`Yatay 0°`, `Dikey 90°`, `Çapraz 45°`, `Ters Çapraz 135°` veya `Özel Açı`), Şerit Genişliği ($m$) ve Otonom Seyir Hızı ($knot$) değerleri görevle birlikte kaydedilir.
   * **`💾 Görevi Kaydet` Butonu:**
     * Tıklandığında yeni görev SQLite veri tabanındaki `saved_missions` tablosuna kaydedilir, anında görev listesine eklenir ve aktif görev şablonu olarak seçilir.
     * Sonradan eklenen özel görevlerin üzerinde gerektiğinde silebilmek için küçük bir **`🗑️ Sil`** ikonu yer alır.

### 2.2. Veri Tabanı Şeması (`saved_missions`)
* `saved_missions`:
  * `id` (`TEXT PRIMARY KEY`)
  * `name` (`TEXT NOT NULL` — Görev İsmi)
  * `region_key` (`TEXT NOT NULL` — `konyaalti` | `kas` | `gocek` | `marmaris`)
  * `region_label` (`TEXT NOT NULL` — ör. `Antalya Kaş`)
  * `mission_type` (`TEXT NOT NULL`)
  * `scan_angle` (`INTEGER DEFAULT 0`)
  * `swath_width` (`REAL DEFAULT 15`)
  * `cruise_speed` (`REAL DEFAULT 2.2`)
  * `polygon_json` (`TEXT NOT NULL` — Deniz içi köşe koordinatları dizisi)
  * `dock_coords_json` (`TEXT NOT NULL` — Bölge Hangar/İskele koordinatı)
  * `created_at` (`TEXT`)

---

## 3. Modül 2: Bölgesel Filo Kilidi ve Hangar Bekleme Denetimi

### 3.1. Görev Planlamada "Sadece Görev Bölgesindeki Araçların Seçilebilmesi" Kuralı
Sistemde her katamaran (`BCX-CAT-01`, `BCX-CAT-02`, ... ve sonradan eklenen tüm araçlar) belirli bir **Bölge Filosuna (`region_key` / `region_label`)** kayıtlıdır. Bir görev planlanırken veya başlatılırken şu katı denetim uygulanır:

1. **Aktif Bölge Filtrelemesi ve Seçim Kilidi:**
   * Kullanıcı `Görev Planlama` ekranında hangi görevi seçerse (ister hazır şablon, ister yeni kaydettiği bir görev olsun), sistem o görevin **Bölgesini (`activeMission.region_label`)** okur.
   * Örneğin seçilen görev **`Antalya Kaş`** bölgesindeyse:
     * **`3. Sürü (Swarm) Araç Seçimi & Görev Bölüşümü`** listesinin üst kısmında **yalnızca `Antalya Kaş` filosuna kayıtlı olan araçlar** aktif ve seçilebilir (`checkbox` tıklanabilir) olarak listelenir.
     * `Antalya Konyaaltı`, `Muğla Göcek Koyu` veya `Muğla Marmaris` filosuna kayıtlı olan araçlar bu görev için **kesinlikle seçilemez (`disabled / locked`)**.
2. **Diğer Bölge Araçlarının Görsel Gösterimi (Kilitli Hangar Görünümü):**
   * Seçili görev bölgesine ait olmayan araçlar, alt kısımda daraltılabilir veya soluklaştırılmış (`opacity: 0.45`, `cursor: not-allowed`, `pointer-events: none`) ayrı bir bilgi satırı/bölümü halinde gösterilir:
     * Başlık: **`🔒 Diğer Bölge Filolarındaki Araçlar (Bu Bölge Görevinde Seçilemez — Kendi Hangarlarında Beklemede)`**
     * Kart Etiketi: `BCX-CAT-01 • Antalya Konyaaltı Filosu` $\rightarrow$ Durum Rozeti: **`🏠 Konyaaltı Hangarında Boşta`** (Onay kutusu kilitli `🔒` ikonlu ve tıklanamaz).
   * Kullanıcı yanlışlıkla tıklasa bile seçim fonksiyonu (`toggleMissionDrone`) aracın bölgesini kontrol eder:
     ```javascript
     if (drone.region !== currentMission.region) {
       showWarning("Bu araç " + drone.region + " filosuna aittir. " + currentMission.region + " görevinde seçilemez ve kendi bölge hangarında beklemektedir.");
       return;
     }
     ```
3. **Eğer Seçili Bölgede Hiç Araç Yoksa Hızlı Yönlendirme:**
   * Eğer kullanıcının seçtiği bölgede (ör. `Muğla Göcek Koyu`) o an kayıtlı hiç drone yoksa, ekranda *"Bu bölge filosunda henüz kayıtlı araç bulunmuyor. Lütfen `+ Yeni Drone Ekle` butonundan bu bölge filosuna araç kaydedin."* uyarısı çıkar ve `+ Yeni Drone Ekle` modalı açıldığında bölge otomatik olarak o bölge seçili gelir.

### 3.2. Dokunulmayan / Seçilmeyen Araçların "Hangarda Boşta Bekleme" (`HANGAR_IDLE`) Durumu
1. **Kendi Bölge Hangarında Sabit Kalma:**
   * Bir bölge filosuna dahil olan ancak o an bir göreve atanmamış (veya başka bir bölgede görev başlatıldığı için hiç dokunulmamış) tüm araçların durumu **`HANGARDA BOŞTA (HANGAR_IDLE)`** olarak işaretlenir.
   * Bu araçların konumu kendi bölgelerinin **Kıyı Hangarı / İskelesi (`Home Dock`)** koordinatında sabitlenir, hızları `0.0 kn` olur ve bataryaları hangarda tam dolu (`%100` veya mevcut şarjında sabit) bekler.
2. **Çoklu Bölge Eş Zamanlı Görev ve Hangar Senaryosu:**
   * Örneğin `Antalya Konyaaltı` filosunda 3 araç (`CAT-01`, `CAT-02`, `CAT-03`) ve `Antalya Kaş` filosunda 2 araç (`CAT-04`, `CAT-05`) olsun:
     * Yönetici `Antalya Kaş` görevinde sadece `CAT-04`'ü seçip görevi başlattığında:
       * `CAT-04` Kaş Hangarından çıkıp Kaş görev bölgesini tarar.
       * Seçilmeyen `CAT-05` **Kaş Hangarında boşta bekler**.
       * `CAT-01`, `CAT-02` ve `CAT-03` ise `Antalya Kaş` görevinde zaten seçilemez ve **Antalya Konyaaltı Hangarında boşta beklemeye** devam eder.
3. **Backend API Seviyesinde Zorunlu Denetim (`/api/missions/start`):**
   * Görev başlatma isteği sunucuya geldiğinde Backend, gönderilen `selectedDroneIds` listesindeki her bir aracın `region` alanını görevin `region` alanıyla karşılaştırır. Bölgesi uyuşmayan hiçbir aracı göreve dahil etmez ve diğer tüm araçların kendi hangarlarındaki konumunu korur.