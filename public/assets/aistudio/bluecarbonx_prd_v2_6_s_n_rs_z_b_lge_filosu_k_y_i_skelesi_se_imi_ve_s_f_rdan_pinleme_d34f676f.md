# BlueCarbonX — PRD v2.6 Dinamik Bölge Filosu Oluşturma, Başlangıç Kıyı İskelesi Seçimi ve Sıfırdan Harita Pinleme Sistemi

Bu doküman; **BlueCarbonX** platformunda tespit edilen **4 sabit bölge/filo sınırının kaldırılması**, görev kaydederken veya yeni bir alan belirlerken **Başlangıç Kıyı İskelesi (Home Dock) noktasının haritadan seçilebilmesi** ve haritadaki **tüm mevcut pin noktalarını tamamen kaldırıp yeni bir bölgede sıfırdan pin ekleyerek görev alanı oluşturma** gereksinimlerini tanımlar.

---

## 1. Revizyon Özeti ve Çözülecek 3 Kritik Sorun

| # | Modül / Özellik | Mevcut Durum ve Tespit Edilen Sorun | PRD v2.6 Kesin Çözüm ve Yeni Mimari |
| :--- | :--- | :--- | :--- |
| **1** | **Harita ve Göreve Bağlı Filoların 4 İle Sınırlı Olması** | Sistemde yalnızca 4 sabit bölge filosu (`Antalya Konyaaltı`, `Antalya Kaş`, `Muğla Göcek Koyu`, `Muğla Marmaris`) bulunuyor; yeni bir coğrafi bölge/filo hangarı oluşturulamıyor. | Bölge ve Filo Hangarı sayısı **sınırsız/dinamik** hale getirilecek. Yönetici istediği isimle yeni bir **Bölge / Filo Hangarı** (ör. `Muğla Bodrum Filosu`, `İzmir Çeşme Filosu`, `Antalya Kemer Filosu` vb.) oluşturabilecek; hem görevleri hem de yeni droneları bu yeni filolara kaydedebilecek. |
| **2** | **Tüm Pin Noktalarını Kaldırıp Sıfırdan Alan Pinleme** | Haritada her zaman mevcut 4 köşeli bir poligon duruyor; tüm pinleri tamamen silip haritanın bambaşka bir yerinde sıfırdan tek tek pin koyarak yeni alan çizilemiyor. | Harita üstüne ve Görev Planlama paneline **`🗑️ Tüm Pinleri Kaldır (Alanı Sıfırla)`** ve **`📍 Yeni Pin Ekleme Modu`** eklenecek. Tüm pinler tek tıkla silinebilecek ve kullanıcı haritada istediği deniz alanına tıklayarak `Pin 1 -> Pin 2 -> Pin 3 -> Pin 4...` şeklinde sıfırdan yeni görev alanı oluşturabilecek. |
| **3** | **Başlangıç Kıyı İskelesi (`Home Dock`) Seçimi** | Yeni görev oluştururken veya yeni bir alan seçildiğinde katamaranların göreve başlayacağı `Başlangıç Kıyı İskelesi (Home Dock)` noktasını harita üzerinden belirleme özelliği yok. | Görev oluşturma ve harita düzenleme araç çubuğuna **`⚓ Başlangıç Kıyı İskelesi Seç`** butonu eklenecek. Kullanıcı haritada istediği kıyı noktasına tıklayarak (veya iskele ikonunu sürükleyerek) o görevin ve filonun **Başlangıç Kıyı İskelesini** belirleyebilecek. |

---

## 2. Modül 1: Sınırsız Dinamik Bölge ve Filo Hangarı Mimarisi

Harita oluşturmaya ve drone atamaya bağlı filoların 4 sabit seçenekle (`Konyaaltı`, `Kaş`, `Göcek`, `Marmaris`) sınırlı kalması kaldırılarak **Dinamik Bölge & Filo Tablosu (`regions`)** mimarisine geçilecektir:

### 2.1. İşleyiş ve Arayüz Gereksinimleri
1. **Yeni Bölge / Filo Hangarı Ekleme (`+ Yeni Bölge / Filo Oluştur`):**
   * Hem `Görev Planlama -> + Yeni Görev Kaydet` ekranında hem de `Yönetici & Filo` sekmesinde bölge seçim kutusunun (`Dropdown`) yanında **`+ Yeni Bölge / Filo Ekle`** seçeneği yer alacaktır.
   * Kullanıcı yeni bir bölge/filo adı girdiğinde (ör. `"Muğla Fethiye Körfezi Filosu"` veya `"İzmir Foça Deniz Filosu"`), bu bölge SQLite veri tabanındaki `regions` tablosuna yeni bir filo merkezi olarak kaydedilir.
2. **Tüm Seçim Listelerinin Dinamik Hale Gelmesi:**
   * **Görev Kaydetme Ekranı:** Bölge seçim listesi sadece 4 bölgeyi değil, veri tabanındaki tüm kayıtlı bölge filolarını listeler; ayrıca görev kaydederken doğrudan yeni bir bölge/filo ismi yazılmasına izin verir.
   * **Yeni Drone Ekleme (`+ Yeni Drone Ekle`) Ekranı:** Yeni bir katamaran kaydedilirken atanacağı bölge filosu listesinde, kullanıcının yeni oluşturduğu tüm bölge filoları da seçilebilir olarak yer alır.
   * **Bölgesel Filo Kilidi Uyumluluğu:** Yeni oluşturulan bir bölge filosuna (ör. `Bodrum Filosu`) kaydedilen araçlar, tıpkı diğer filolarda olduğu gibi yalnızca `Bodrum Filosu` görevlerinde seçilebilir olur ve görev yokken kendi belirlenen **Başlangıç Kıyı İskelesinde (Hangarında)** boşta bekler.

---

## 3. Modül 2: Tüm Pin Noktalarını Kaldırma ve Sıfırdan Yeni Alan Pinleme

Kullanıcının mevcut poligon pinlerini sürüklemek zorunda kalmadan, haritanın istediği herhangi bir deniz noktasında sıfırdan alan oluşturabilmesi için **İnteraktif Harita Pinleme Motoru** kurulacaktır:

### 3.1. Harita Üzeri Pin Kontrol Araç Çubuğu (Map Pinning Toolbar)
`Görev Planlama` ve `CBS Haritalar` ekranında haritanın hemen üst kısmında aşağıdaki net kontrol butonları yer alacaktır:

1. **`🗑️ Tüm Pinleri Kaldır (Alanı Sıfırla)` Butonu:**
   * Tıklandığı anda harita üzerindeki tüm mevcut poligon köşe pinleri (`1, 2, 3, 4...`), poligon dolgusu ve içindeki tarama çizgileri **tamamen temizlenir (`polygonPoints = []`)**.
   * Kullanıcı haritayı kaydırıp yakınlaştırarak Türkiye kıyılarında (veya dünyada) istediği herhangi bir yeni koy/deniz alanına gidebilir.
2. **`📍 Alan Pinleme Modu (Haritaya Tıklayarak Pin Ekle)`:**
   * Tüm pinler kaldırıldıktan sonra (veya `📍 Pin Ekle` modu aktifken) kullanıcının harita üzerinde tıkladığı her nokta sırasıyla **`1`**, **`2`**, **`3`**, **`4`**, **`5`**... numaralı yeni bir poligon köşe pini olarak haritaya eklenir.
   * En az $3$ pin eklendiği anda kapalı çokgen (poligon) ve içindeki otonom tarama şeritleri ($0^\circ$, $90^\circ$, $45^\circ$ vb.) anında otomatik olarak çizilir.
   * Kullanıcı istediği kadar yeni köşe pini ekleyebilir, eklediği her pini fare/dokunmatik ile sürükleyerek yerini ince ayarlayabilir.
3. **`↩ Son Pini Sil` ve `Pini Kaldır` Özelliği:**
   * Yanlış konulan son pini tek tıkla geri almak için **`↩ Son Pini Geri Al`** butonu bulunur.
   * Ayrıca haritadaki herhangi bir numaralı pinin üzerine sağ tıklandığında (veya çift tıklandığında) o pin silinir ve kalan pinlerle poligon anında yeniden hesaplanır.

---

## 4. Modül 3: Başlangıç Kıyı İskelesi (`⚓ Home Dock`) Seçme ve Konumlandırma

Yeni bir görev kaydedilirken veya yeni bir alanda pinleme yapılırken katamaranların göreve nereden başlayacağını ve nereye döneceğini belirleyen **Başlangıç Kıyı İskelesi Seçici** eklenecektir:

### 4.1. Başlangıç Kıyı İskelesi Belirleme Akışı
1. **`⚓ Başlangıç Kıyı İskelesi Seç` Butonu (Harita Modu):**
   * Harita araç çubuğunda ve Görev Planlama/Kaydetme panelinde **`⚓ Başlangıç Kıyı İskelesi Seç (Konumlandır)`** butonu yer alır.
   * Bu butona basıldığında imleç **"İskele Konumlandırma Modu"**na geçer; kullanıcı haritada kıyıya yakın istediği noktaya tıkladığında **`⚓ KIYI İSKELESİ (HOME DOCK)`** pini tam o koordinata yerleştirilir (`dockCoords = [lat, lon]`).
   * Ayrıca harita üzerindeki `⚓ KIYI İSKELESİ (HOME DOCK)` işaretçisi her zaman fare veya parmakla **sürüklenebilir (`draggable: true`)** olacak; kullanıcı sürükleyip bıraktığı anda yeni kıyı iskelesi koordinatı güncellenecektir.
2. **Yeni Görev Kaydı İle Entegrasyon (`Görevi Kaydet`):**
   * Kullanıcı yeni bir görev oluştururken veya mevcut görevi düzenlerken adım adım şu akışı tamamlayıp kaydedebilir:
     1. **Görev Adı ve Bölge Filosu Seçimi / Yeni Filo Girişi**
     2. **`🗑️ Tüm Pinleri Kaldır`** $\rightarrow$ Haritada yeni deniz alanına git.
     3. **`⚓ Başlangıç Kıyı İskelesi Seç`** $\rightarrow$ Kıyıdaki başlangıç noktasını haritaya pinle.
     4. **`📍 Alan Pinlerini Ekle`** $\rightarrow$ Haritaya tıklayarak `1, 2, 3, 4...` görev alanı pinlerini yerleştir.
     5. **`💾 Görevi ve Harita Alanını Kaydet`** butonuna basıldığında; hem seçilen **Başlangıç Kıyı İskelesi (`dockCoords`)**, hem yeni çizilen **Alan Pinleri (`polygonPoints`)**, hem de **Bölge Filosu** SQLite veri tabanına kalıcı olarak kaydedilir.
3. **Otonom İntikal ve RTL Senkronizasyonu:**
   * Görev kaydedildiği anda o bölge filosundaki katamaranlar, kullanıcının yeni seçtiği bu **`⚓ Başlangıç Kıyı İskelesi`** noktasına konuşlanır.
   * **"Göreve Başla"** dendiğinde katamaranlar bu seçilen kıyı iskelesinden çıkıp yeni pinlenen alana intikal eder; **"Eve Dön (RTL)"** dendiğinde veya batarya $\%15$ kıyı rezervi eşiğine geldiğinde yine kullanıcının seçtiği bu kıyı iskelesine geri döner.