# PawSchedule

Köpek eğitmenleri için erken erişim sayfası ve etkileşimli takvim demosu.

## Çalıştırma

Klasörü açıp index.html dosyasını tarayıcıda çalıştırın. Derleme gerekmez.
Yerel HTTP sunucusu için bu klasörde `python -m http.server 8000 --bind 127.0.0.1` komutunu çalıştırın ve http://127.0.0.1:8000 adresini açın.

## Veri akışı

- Takvim tarayıcının yerel tarihini kullanır. Seanslar bellekte tutulur ve sayfa yenilenince sıfırlanır. Örnek isimler kullanın.
- Seanslar 08.00 ile 20.00 arasında tam saatlerde başlar ve bir saat sürer. Dolu başlangıç saatleri seçim listesinden çıkarılır.
- Erken erişim formu e-posta adresini ve sabit konu bilgisini Formspree'ye gönderir. Gerçek gönderim için internet bağlantısı gerekir.
- Hesap, oturum, ödeme, kalıcı rezervasyon veya bildirim hizmeti yoktur.

## Kontrol

Bugün için bir seans ekleyin, satıra dokunup saatini değiştirin. Yeni seans ekranında dolu saatlerin görünmediğini kontrol edin. Bir hafta ileri gidip Bugün düğmesiyle geri dönün. Seansı silin ve sayfayı yenileyerek başlangıç verilerini doğrulayın.

Manrope yazı tipinin lisansı Manrope-LICENSE.txt dosyasındadır.
