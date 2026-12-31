# Avukat için: Waylo yasal metin taslakları

Hazırlayan: geliştirme ekibi, 31.12.2026. Metinlerin hepsi taslaktır. Bu belge hiçbir uygulamanın hukuka uygun olduğunu söylemez, yalnız yazılımın bugün ne yaptığını ve açık soruları anlatır.

## 1. Waylo nedir
Önemli: site henüz gerçek satış yapmıyor. Ödemeler test modunda çalışır, iyzico başvurusu açıktır, otobüs satışı kapalıdır ve sisteme hiçbir şirket bilgisi girilmemiştir. Aşağıdaki akışlar yazılımın tasarımını anlatır, işleyen bir ticareti değil.

1. Waylo otel, uçuş, otobüs, araç kiralama ve paket turu tek sepette satan bir web sitesi ve mobil uygulamadır. Metinlerde Waylo "aracı hizmet sağlayıcı" (6563) olarak geçer.
2. Hizmeti, siparişte kalem kalem adı yazan işletme sunar: otel, otobüs firması, araç kiralama firması, seyahat acentesi (paket tur). Havayolu biletleri ya Waylo'nun kendi uçuş envanterinden ya da Duffel Technology Ltd. (Birleşik Krallık) üzerinden havayolundan alınır.
3. Müşteri tüm sepeti tek seferde, ödeme kuruluşunun (iyzico) sayfasında kartla öder. Kart bilgisini Waylo görmez.
4. Para Waylo'da bekler. İşletmenin alacağı şu anlarda doğar: hizmet kullanıldığında (QR kod okutulduğunda), araç kiralamada firma aracın dönüşünü onayladığında, gelinmeyen hizmette hizmet zamanı geçtiğinde. Para, işletme talep ettikten sonra elle havale edilir. İptalde iade aynı karta yapılır.
5. Yazılım bugün vergi faturası düzenlemez. Ödeme ekranı müşteriden bireysel veya kurumsal fatura bilgisi alır ve "Faturayı Waylo değil, hizmeti satan firma düzenler" der. Waylo'nun kendi gelirinin (uçuş hizmet bedeli, komisyon) faturasını kimin keseceği açıktır (soru 8).

## 2. Metinler
Adresler web içindir (`https://<alan adı>/yasal/...`). Uygulamada aynı metinler Hesap > Yasal metinler altında açılır.

| Metin | Adres | Amaç |
|---|---|---|
| Gizlilik ve KVKK aydınlatma metni | /yasal/gizlilik | KVKK m.10 aydınlatma: hangi veri, hangi amaç, kime aktarım, haklar |
| Kullanım koşulları | /yasal/kullanim-kosullari | Hesap, sepet, ödeme, puan ve değerlendirme kuralları |
| Ön bilgilendirme formu (genel) | /yasal/on-bilgilendirme | Mesafeli Sözleşmeler Yönetmeliği m.5 bilgileri, genel hali |
| Mesafeli satış sözleşmesi (genel) | /yasal/mesafeli-satis | Sözleşmenin genel hali |
| İptal ve iade | /yasal/iptal-iade | Ürün başına iptal kuralları, iade yolu, puanlar |
| Çerezler ve tarayıcı depolama | /yasal/cerezler | İki tercih çerezi (dil, para birimi) ve tarayıcı depolaması |
| Hakkımızda | /yasal/hakkimizda | Şirket bilgileri, ETBİS |
| İletişim | /yasal/iletisim | Destek, KEP, KVKK başvurusu, şikâyet yolları |
| Paket tur bilgi formu ve sözleşmesi | /yasal/paket-tur | Paket Tur Sözleşmeleri Yönetmeliği m.5, 6, 9-16 |
| Siparişe özel form ve sözleşme | /orders/{sipariş}/sozlesme | Siparişin kalemleri, fiyatları, iptal koşulları, satıcıları; yazdırılabilir |

Ödemeden önce işaretlenmemiş bir kutu gösterilir: "Ön bilgilendirme formunu ve mesafeli satış sözleşmesini okudum, onaylıyorum." Onay sipariş, kullanıcı, metin sürümü, zaman ve kanal (web veya uygulama) ile kaydedilir. Hesap bölüşülürse her ödeyen kendi payı için onaylar. Onay e-postası siparişe ve sözleşmeye bağlantı içerir.

## 3. Şirket bilgisi bekleyen alanlar
Metinlerde "[... eklenecek]" olarak görünür: şirket unvanı, adres, MERSİS numarası, vergi dairesi, vergi numarası, telefon, e-posta, KEP adresi, seyahat acentası belge numarası (varsa), ETBİS kayıt numarası, barındırma hizmeti sağlayıcısı. Paket turda sigorta bilgisi "[Sigorta bilgisini acente ekleyecek]" olarak kalır.

## 4. Açık saklama süreleri
Yazılımda bugün yalnız şu kurallar vardır: süresi dolmuş oturum anahtarları 7 gün sonra silinir, grup taleplerindeki yolcu listeleri son seyahat gününden 30 gün sonra silinir, hesap silinince ad ve e-posta kaldırılır, sipariş ve ödeme kayıtları kalır. Diğer her yerde "[Süre belirlenecek]" yazar.

| Veri | Öneri (karar sizin) | Dayanak adayı |
|---|---|---|
| Mesafeli sözleşme işlemleri, ön bilgilendirme ve onay kayıtları | en az 3 yıl | Mesafeli Sözleşmeler Yönetmeliği m.20/2 (aracı hizmet sağlayıcı kayıtları 3 yıl tutar) |
| Ticari defterler ve belgeler (sipariş, ödeme) | 10 yıl | 6102 sayılı TTK m.82 |
| Vergi kayıtları ve belgeleri | 5 yıl (ilgili yılı izleyen takvim yılından başlar) | 213 sayılı VUK m.253 |
| Otobüs yolcu bilgileri | firmanın U-ETDS yükümlülüğüne bağlı | Karayolu Taşıma Yönetmeliği, firmaya sorulmalı |
| Ehliyet fotoğrafları | kiralamadan sonra kısa süre | amaçla sınırlılık (KVKK m.4) |
| Destek yazışmaları, değerlendirmeler | belirlenecek | KVKK m.4, m.7 |

## 5. Sorular
1. Otel ve ulaşım aynı sepette tek ödemeyle alınınca paket tur sayılır mı (6502 m.51)? Önemi: paket tur sayılırsa ayrı yükümlülükler doğar. Bugün: her kalemin kendi fiyatı, sağlayıcısı ve iptal kuralı vardır, paket tur yalnız acentenin yayımladığı turdur.
2. Waylo ürün başına aracı hizmet sağlayıcı mı, seyahat acentesi mi (1618), satıcı mı? Önemi: sorumluluk ve belge yükümlülüğü buna göre değişir. Bugün: metinler "aracı" der, acente belge numarası boş.
3. Müşteri parasının hizmete kadar Waylo'da beklemesi ödeme kuruluşu izni (6493) gerektirir mi, iyzico pazar yeri modeli yeter mi? Önemi: para akışının kurulabilirliği. Bugün: para Waylo'da bekler, aktarım elle yapılır.
4. Her veri grubunun işleme şartı (KVKK m.5/2-c, ç, f) ve Duffel (Birleşik Krallık), Expo, Google aktarımlarının m.9 dayanağı nedir? Önemi: aydınlatma metni bunu açıkça yazmalı. Bugün: metin sebepleri listeler, eşleştirme size bırakılmıştır.
5. Müşteri iptalinde iade edilmeyen uçuş hizmet bedeli olabilir mi, yeterince açık mı gösteriliyor? Önemi: iade uyuşmazlığı. Bugün: bedel ayrı satırda ve iptal metninde yazar.
6. Kutu ve kayıtlı sürüm Mesafeli Sözleşmeler Yönetmeliği m.7 teyidi için yeterli mi, sipariş sayfası ve e-posta bağlantısı kalıcı veri saklayıcısı sayılır mı? Önemi: teyit yoksa sözleşme kurulmamış sayılır. Bugün: kutu işaretlenmeden ödeme düğmesi açılmaz, sunucu kontrolü bir ayarla açılabilir (şu an kapalı).
7. Bölüm 4'teki saklama süreleri. Önemi: KVKK m.7 ve imha politikası. Bugün: yukarıdaki tablo.
8. Uçuş hizmet bedeli (Waylo'nun kendi geliri) ve diğer hizmetlerin faturasını kim keser, belgede bilet yanında nasıl gösterilir? Önemi: vergi ve tüketici belgesi. Bugün: yazılım fatura düzenlemez.
9. Paket turda son günlerde iptal edilirse, turun iptal koşulu öyle yazıyorsa acente bedelin tamamını tutabilir mi (Paket Tur Sözleşmeleri Yönetmeliği m.16/3)? Önemi: acentelerin seçebileceği kural. Bugün: 1 ile 30 gün arası ücretsiz iptal süresi seçilir, sonrasında iade yoktur.
10. Metinler yalnız Türkçe, İngilizce ziyaretçi üstte "This text is in Turkish. The Turkish text is binding." görür. Yabancı tüketici için bu yeterli mi? Önemi: anlaşılabilir dil şartı (MSY m.6, Paket Tur Yön. m.8). Bugün: arayüz İngilizce, metinler Türkçe.
