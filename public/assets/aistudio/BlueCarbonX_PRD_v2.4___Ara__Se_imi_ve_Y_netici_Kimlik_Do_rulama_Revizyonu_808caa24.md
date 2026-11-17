# BlueCarbonX — PRD v2.4 Sürü Araç Seçim Özgürlüğü, Yönetici Parola Gösterimi ve Kurumsal Giriş Standardizasyonu

Bu doküman; **BlueCarbonX** platformunda tespit edilen **Görev Planlama Araç Seçim Kilidi**, **Yetkili Sistem Yöneticileri Parola Üretimi/Gösterimi** ve **Yönetici Giriş Ekranı Kimlik Doğrulama Yapısı** üzerindeki 3 kritik revizyonu tanımlar.

---

## 1. Görev Planlama: Serbest Araç Seçimi (Seç / Kaldır) ve Liste Görünümü Düzeltmesi

* **Mevcut Sorun:**
  1. Filoya yeni araçlar eklendikten sonra `Görev Planlama -> 3. Sürü (Swarm) Araç Seçimi & Görev Bölüşümü` bölümünde, seçili olan bölgeye ait araçların (ör. Muğla Marmaris'teki `BCX-CAT-05`, `BCX-CAT-06`, `BCX-CAT-07`) üzerindeki işaret (`checkbox`) kaldırılamıyor. Bölgede 3 araç kayıtlıysa sistem 3 araçla görev yapmayı zorunlu tutuyor ve kullanıcının istediği aracı görevden çıkarmasına veya tek tek seçmesine izin vermiyor.
  2. Araç listesinin bulunduğu kapsayıcı kutuda yükseklik sınırı (`max-height` / `overflow: hidden`) nedeniyle 7. sıradaki araç kartının (`BCX-CAT-07`) alt kısmı kesik görünüyor.

* **Kesin Çözüm:**
  1. **Bağımsız Tıklama ve Seçim Durumu (`selectedMissionDroneIds`):**
     * Görev Planlama ekranındaki her bir drone kartı ve içindeki onay kutusu (`checkbox`), doğrudan kullanıcının tıklamasıyla çalışan bağımsız bir `toggleMissionDrone(droneId)` fonksiyonuna bağlanacaktır.
     * Kullanıcı bir bölgede 3, 5 veya 10 araç kayıtlı olsa bile bunlardan **istediği kadarını (örneğin sadece 1 tanesini veya istediği 2 tanesini) seçebilmeli, seçili olan bir aracı tıklayarak listeden çıkarabilmeli veya başka bir aracı ekleyebilmelidir.**
  2. **Otomatik Sıfırlama / Zorunlu Seçim Kilidinin Kaldırılması:**
     * Arka planda çalışan canlı telemetri döngüsü (`setInterval` / `useEffect`) veya bölge şablonu (`Muğla Marmaris`, `Antalya Kaş` vb.) yenilemeleri, kullanıcının yaptığı araç seçimini **kesinlikle ezmemeli ve o bölgedeki tüm araçları zorla tekrar seçili hale getirmemelidir.**
     * Bölge ilk kez değiştirildiğinde varsayılan olarak o bölgedeki araçlar seçili gelebilir; ancak kullanıcı bu araçlardan herhangi birinin işaretini kaldırdığında (`uncheck`), sistem bu seçimi kilitlemeli ve görev yalnızca kullanıcının **işaretli bıraktığı araçlarla** başlatılmalıdır.
     * Aynı bölgede olup kullanıcının işaretini kaldırdığı araçlar göreve katılmamalı, kıyı istasyonunda (`IDLE_AT_DOCK / Beklemede`) kalmalıdır.
     * Panelin sağ üst kısmına hızlı işlem için **`Tümünü Seç`** ve **`Seçimi Temizle`** yardımcı butonları eklenecektir.
  3. **Kart Listesi Kesilme (Overflow) Düzeltmesi:**
     * Drone seçim ızgarasının (`grid`) bulunduğu kapsayıcıdan sabit yükseklik/kesme (`overflow-hidden`) kaldırılacak; kaç tane drone eklenirse eklensin tüm kartların (`BCX-CAT-07` ve sonrası dahil) tam boyutta ve düzgün boşluklarla (`gap-3`) görünmesi sağlanacaktır.

---

## 2. Yetkili Sistem Yöneticileri: Otomatik Kurumsal Parola Üretimi ve Tabloda Gösterimi

* **Mevcut Sorun:**
  * `Yönetici & Filo` sekmesindeki **"Yetkili Sistem Yöneticileri"** tablosunda yalnızca `AD SOYAD & UNVAN`, `KURUMSAL E-POSTA`, `2FA KODU`, `KAYIT TARİHİ` ve `İŞLEM` sütunları bulunuyor.
  * Yeni yönetici kaydedildiğinde sistem `2FA Kodu` veriyor ancak **Kurumsal Parola (Şifre)** üretme ve bu şifreyi tabloda görme alanı bulunmuyor. Bu nedenle yeni eklenen yöneticiye giriş yapabilmesi için gerekli olan şifre iletilemiyor.

* **Kesin Çözüm:**
  1. **Yeni Yönetici Kaydında Otomatik Parola + 2FA Üretimi:**
     * Yeni yönetici ekleme formunda yönetici `Ad Soyad`, `Unvan` ve `Kurumsal E-Posta` bilgisini girip kaydettiğinde, sistem otomatik olarak güçlü ve okunabilir bir **Kurumsal Parola** (ör. `BcxAdmin8492` veya isteğe bağlı yönetici tarafından da belirlenebilen/yenilenebilen parola) ve **6 Haneli 2FA Doğrulama Kodu** üretecek ve SQLite `users` tablosuna kaydedecektir.
  2. **Yetkili Sistem Yöneticileri Tablosuna `KURUMSAL PAROLA` Sütunu Eklenmesi:**
     * Tablo sütun yapısı şu şekilde güncellenecektir:
       `AD SOYAD & UNVAN` | `KURUMSAL E-POSTA` | `KURUMSAL PAROLA` | `2FA KODU` | `KAYIT TARİHİ` | `İŞLEM`
     * Her yöneticinin (Ana Yönetici ve sonradan eklenen tüm yöneticiler dahil) **Kurumsal Parolası** ve **2FA Kodu** tabloda açıkça görüntülenecek, yanında **tek tıkla kopyalama (`📋 Bilgileri Kopyala`)** butonu yer alacaktır.
     * Böylece ana yönetici, yeni eklediği yöneticinin **E-Posta**, **Kurumsal Parola** ve **2FA Kodu** bilgilerinin üçünü de bu tablodan görüp ilgili kişiye iletebilecek ve o kişi giriş ekranında bu 3 bilgiyi girerek sorunsuzca oturum açabilecektir.

---

## 3. Yönetici Giriş Ekranı: Yeşil Butonun Kaldırılması, Boş Inputlar ve Ana Admin Bilgileri

* **Mevcut Sorun:**
  1. Yönetici giriş penceresinde (`BlueCarbonX Sistem Yönetimi & Tele-Operasyon Girişi`) üst kısımda yeşil renkli `"Yönetici Paneli Girişi (admin@bluecarbonx.org)"` hızlı giriş tuşu duruyor.
  2. Alt kısımdaki `Kurumsal E-Posta`, `Kurumsal Parola` ve `2FA Doğrulama Kodu` kutularında bilgiler hazır yazılı (`admin@bluecarbonx.org`, `••••••••••••`, `202601`) olarak geliyor.

* **Kesin Çözüm:**
  1. **Yeşil Hızlı Giriş Butonunun Kaldırılması:**
     * Giriş penceresindeki `"YETKİLİ KURUMSAL OTURUM:"` başlığı, yeşil renkli **`Yönetici Paneli Girişi (admin@bluecarbonx.org)`** butonu ve `"YÖNETİCİ HESABI İLE GİRİŞ YAP"` ayırıcı çizgisi **tamamen kaldırılacaktır**.
     * Pencere açıldığında yalnızca **`Kurumsal E-Posta`**, **`Kurumsal Parola`**, **`2FA Doğrulama Kodu`** giriş alanları ve **`Doğrula ve Yönetim Konsolunu Aç`** butonu yer alacaktır.
  2. **Giriş Kutularının Boş Gelmesi (Pre-fill Yasağı):**
     * Giriş ekranı açıldığında e-posta, parola ve 2FA kodu alanlarının içine **hiçbir değer önceden yazılı (`value` / `defaultValue`) gelmeyecektir.**
     * Kutular tamamen boş açılacak (yalnızca soluk ipucu metni `placeholder` olarak `ornek@bluecarbonx.com.tr`, `••••••••`, `6 Haneli Kod` bulunacaktır) ve kullanıcı kendi bilgilerini klavyeden yazarak giriş yapacaktır.
  3. **Ana Yönetici (Primary Admin) Giriş Bilgilerinin Güncellenmesi:**
     * Veri tabanındaki (`users` tablosu) ve kimlik doğrulama sistemindeki **Ana Yönetici** bilgileri kesin olarak aşağıdaki şekilde tanımlanacaktır:
       * **Kurumsal E-Posta:** `admin@bluecarbonx.com.tr`
       * **Kurumsal Parola:** `Admin123456`
       * **2FA Doğrulama Kodu:** `123456`
     * Backend `/api/auth/login` doğrulaması; yalnızca SQLite `users` tablosunda kayıtlı olan (Ana Yönetici `admin@bluecarbonx.com.tr` veya "Yetkili Sistem Yöneticileri" ekranından yeni eklenen) kullanıcıların **E-Posta + Kurumsal Parola + 2FA Kodu** üçlüsü doğru girildiğinde girişe izin verecektir.