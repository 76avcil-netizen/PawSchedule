# PawSchedule · Eğitmen takvimi

## Vercel üzerinde çalışan sürüm

- [Ana sayfa](https://paw-schedule.vercel.app/) bir demodur. [Eğitmen paneli](https://paw-schedule.vercel.app/panel) kişisel takvimi açar.
- Supabase Auth bir defalık bağlantı gönderir. Aynı cihazda ve aynı tarayıcı profilinde 10 dakika içinde açın. Varsayılan e-posta hizmeti yalnızca Supabase proje ekibi içindir. Dış eğitmenler için [özel SMTP](https://supabase.com/docs/guides/auth/auth-smtp) yapılandırın, gönderici alanını doğrulayın, gönderim sınırlarını gözden geçirin ve build.mjs içindeki pilot açıklamasını güncelleyin. Müşterileri proje yönetim ekibine eklemeyin.
- Vercel, master dalından build.mjs ile sadece istemci dosyalarını dist klasörüne derler ve api/paw.js işlevini çalıştırır. Üretim ortamı SUPABASE_URL ve SUPABASE_PUBLISHABLE_KEY kullanır. Yönetici anahtarına gerek yoktur. Önizlemeler üretim veritabanına bağlanmaz.
- Tarayıcıda doğrulama için PKCE ve HttpOnly, Secure, SameSite=Strict çerezleri kullanılır. Sunucu erişim belirtecini yenilemez. Panel 30 dakika hareketsizlikte veya belirteç süresi bitince yeniden giriş ister. Oturum için mutlak üst sınır 8 saattir.
- supabase/migrations içindeki SQL, paw_appointments tablosunu ve paw_private şemasını oluşturur. Mevcut eski randevular otomatik taşınmaz. SQL yalnızca ilk kurulum içindir. Bu projede doğrudan SQL editörüyle uygulandı. CLI üzerinden yeni geçişleri göndermeden önce geçiş geçmişini doğrulayın. Erişim için aktif oturum, doğrulanmış kullanıcı ve kayıt sahipliği gerekir.
- Canlı giriş alan adı değişirse api/paw.js, Supabase Site URL ve yönlendirme izin listesini birlikte güncelleyin. Özel verileri, anahtarları, çerezleri ve giriş URL'lerini günlüklere eklemeyin.
- Yerel entegrasyon testi test/cloud.test.mjs yalnızca 127.0.0.1 üzerinde Supabase (57321) ve Mailpit (57324) ile çalışır. SQL geçişini yerel veritabanına uygulayın, e-posta doğrulamasını açın, yerel yayınlanabilir anahtarı LOCAL_PAW_KEY olarak ayarlayın ve npm test çalıştırın. Bu değişken olmadan bulut testi atlanır.

## Ayrı yerel Node ve SQLite sürümü


Bir köpek eğitmeni, sahibiyle telefonda anlaştığı Luna için salı saat 10.00'a temel itaat seansı ekler. Seansı düzenleyebilir veya silebilir. Başka bir eğitmen aynı saate kendi seansını koyabilir. İki hesap takvim paylaşmaz.

- **Ana sayfa** bir demodur. Gerçek müşteri bilgisi girmeyin. Bekleme listesi e-postayı Formspree'ye gönderir. Bu işlem hesap açmaz.
- **/panel** e-posta doğrulamasıyla açılan kişisel takvimdir. İlk başarılı doğrulamada hesap oluşur. E-postaya erişim doğrulanır, mesleki yeterlilik kontrol edilmez. Her doğrulanmış adres kendi boş takvimini açabilir.
- **Köpek sahibi** için ayrı giriş ve rezervasyon ekranı henüz yok. Online randevu, paket, ödeme ve hatırlatma planlanan özelliklerdir.

## Yerel önizleme

Node.js 24.16 veya daha yeni bir 24.x sürümüyle proje dizininde çalıştırın. Harici npm bağımlılığı yoktur.

```sh
npm test
npm start
```

http://127.0.0.1:3210 adresinde demo açılır. E-posta ayarlanmamışsa /panel girişin kapalı olduğunu bildirir. Testler sahte bir posta kutusu ve geçici bellekte SQLite kullanır. Test kodları dışarı gönderilmez. index.html dosyasını tek başına açmak veya statik GitHub Pages yayını sadece demoyu çalıştırır.

## Bağımsız sunucuda Resend ile kod gönderimi

Tek bir Node süreci, kalıcı özel disk ve aynı makinede HTTPS ters vekil sunucusu kullanın. Sunucu ortamında şu değerleri tanımlayın. Gizli değerleri istemciye, Git'e veya ekran görüntülerine koymayın.

| Değişken | Değer |
| --- | --- |
| PAW_ORIGIN | Örneğin `https://takvim.example.org`, sonunda eğik çizgi olmadan |
| PAW_DATA | Web kökü ve proje dizini dışında, yalnızca uygulama hesabının erişebildiği mutlak klasör yolu |
| PAW_FROM | Resend'de doğrulanmış gönderici adresi |
| RESEND_API_KEY | Yalnızca gönderim yetkili sunucu anahtarı |
| PORT | Yerel port, varsayılan 3210 |

1. HTTPS vekilinde Host başlığını PAW_ORIGIN ile eşleştirin. Tüm istekleri 127.0.0.1 üzerindeki Node portuna iletin. Dışarıdan gelen X-Paw-Client-IP başlığını silip doğrudan doğruladığınız istemci IP'siyle değiştirin. Aksi halde IP kotaları ortak olabilir veya yanlış uygulanabilir.
2. Proje dizinini statik web kökü olarak sunmayın. Önbelleği kapatın. Kodlar, çerezler, e-posta adresleri ve istek gövdeleri erişim günlüklerine girmesin. Veritabanını ve yedeklerini şifreli diskte koruyun. SQLite dosyası uygulama seviyesinde şifrelenmez.
3. Ortam ayarlarıyla `npm start` çalıştırın. E-posta isteği Resend'e adresi ve tek kullanımlık kodu iletir. Giriş ekranı Formspree kullanmaz. İki kontrollü test adresiyle teslimatı ve hesapların ayrı kaldığını canlıya açmadan önce doğrulayın. E-posta ve bekleme listesi sağlayıcılarının erişimlerini ve veri saklama ayarlarını inceleyin.

## Kontroller ve sınırlar

- [store.mjs](store.mjs) kodu isteyen tarayıcıyı doğrular. Kod 8 hane, en fazla 5 deneme ve 10 dakika geçerlidir. Yenisi eskisini geçersiz kılar. Adres başına en az 60 saniye bekleme ve 15 dakikada en fazla 4 istek uygulanır. IP ve toplam gönderim sınırları da vardır.
- [app.mjs](app.mjs) oturumdan kullanıcı kimliğini bulur. Sunucu eklemede sahipliği atar. Listeleme, düzenleme ve silme sorguları bu kimlikle sınırlandırılır. Aynı eğitmen aynı tarih ve saatte iki seans açamaz.
- HTTPS oturum çerezi HttpOnly, SameSite=Strict, Secure ve __Host- önekini kullanır. Oturum anahtarı ve giriş kodu açık olarak veritabanına kaydedilmez. Sunucu 30 dakika API etkinliği olmadığında veya 8 saat sonunda oturumu kapatır. Çıkış o tarayıcının oturumunu iptal eder. Ortak bilgisayarda mutlaka çıkış yapın.
- [panel.js](panel.js) hesap değişiminde açık sekmeleri bilgilendirir. Sunucu önceki oturuma bağlı sekmenin kayıt işlemlerini reddeder. Özel veriler localStorage'a yazılmaz.
- [test/access.test.mjs](test/access.test.mjs) yerel yetki, sahiplik, kod, oturum ve kapanma davranışlarını denetler. Bu kontroller bağımsız bir sızma testi veya sağlayıcı denetimi değildir. E-posta kutusuna erişen biri hesaba girebilir. Posta hesabında çok faktörlü doğrulama kullanın.

Kaynaklar: [OWASP yetkilendirme rehberi](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html), [OWASP oturum rehberi](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html), [Resend e-posta API'si](https://resend.com/docs/api-reference/emails/send-email).

Yazı tipi lisansı [Manrope-LICENSE.txt](Manrope-LICENSE.txt) dosyasındadır.
