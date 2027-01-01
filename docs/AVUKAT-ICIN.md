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

Ödemeden önce işaretlenmemiş bir kutu gösterilir. Kutunun metni siparişin içeriğine göre değişir: turu olmayan siparişte "Ön bilgilendirme formunu ve mesafeli satış sözleşmesini okudum, onaylıyorum.", yalnız turdan oluşan siparişte "Paket tur bilgi formunu ve paket tur sözleşmesini okudum, onaylıyorum.", ikisini birlikte içeren siparişte "Ön bilgilendirme formunu, mesafeli satış sözleşmesini, paket tur bilgi formunu ve paket tur sözleşmesini okudum, onaylıyorum." Hangi belgelerin onaylandığını istemci değil sunucu siparişin kalemlerinden belirler ve metin sürümünün yanına kaydeder (örnek: "taslak-2027-01-01-1|OBF+MSS+PT"; OBF ön bilgilendirme formu, MSS mesafeli satış sözleşmesi, PT paket tur bilgi formu ve sözleşmesi). Siparişe özel belge de aynı kurala göre bölümlenir. Onay sipariş, kullanıcı, metin sürümü, zaman ve kanal (web veya uygulama) ile kaydedilir. Hesap bölüşülürse her ödeyen kendi payı için onaylar. Onay e-postası siparişe ve sözleşmeye bağlantı içerir.

## 3. Şirket bilgisi bekleyen alanlar
Metinlerde "[... eklenecek]" olarak görünür: şirket unvanı, adres, MERSİS numarası, vergi dairesi, vergi numarası, telefon, e-posta, KEP adresi, seyahat acentası belge numarası (varsa), ETBİS kayıt numarası, barındırma hizmeti sağlayıcısı. Paket turda sigorta bilgisi "[Sigorta bilgisini acente ekleyecek]" olarak kalır.

## 4. Açık saklama süreleri
Yazılımda bugün yalnız şu kurallar vardır: süresi dolmuş oturum anahtarları 7 gün sonra silinir, grup taleplerindeki yolcu listeleri son seyahat gününden 30 gün sonra silinir, özel istek metinleri ve diğer misafir adları hizmet bittikten 30 gün sonra silinir, hesap silinince ad ve e-posta kaldırılır, sipariş ve ödeme kayıtları kalır. Diğer her yerde "[Süre belirlenecek]" yazar.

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
11. Bir tur kalkışının en az katılımcı sayısı olabilir. Yazılım bugün şunu yapar: sayı turun sayfasında ("En az 20 kişiyle kesinleşir, şu an 12 kişi"), sepette ve siparişe özel sözleşmede yazar; karar günü hareketten 20 gün öncedir (sabittir, acente seçmez) ve turun sayfasında ve siparişe özel sözleşmede yazar. Ödenmiş yer sayısı en aza ulaşınca kalkış kendiliğinden kesinleşir. Karar gününe kadar satış yapılır, ertesi günden itibaren acente karar verene kadar satış durur. Acenteye karar gününden 3 gün önce ve karar günü e-posta gider. Acente "Yine de yap" (kalkış kesinleşir) ya da "İptal et" (her müşteriye indirim ve puanlar dahil tutarın tamamı iade edilir, müşteriye acentenin gerekçesiyle iptal e-postası gider) seçer. Kendiliğinden iptal yoktur, operasyon ekibi karar bekleyen kalkışları listede görür. Soru: Paket Tur Sözleşmeleri Yönetmeliği m.14/1-d'deki sorumsuzluk, iptal bildiriminin hareketten en az 20 gün önce yazılı olarak veya kalıcı veri saklayıcısıyla ulaşmasına bağlıdır. Acente karar gününden sonra iptal ederse bildirim 20 günden geç ulaşır. Bu durumda acente tazminattan sorumlu mu kalır, yazılım karar günü kendiliğinden iptal etmeli ya da karar gününü daha erken mi koymalı? m.5/1-f bilgisi (sayı ve son bildirim günü) için sayfa, sepet ve sözleşmedeki gösterim yeterli mi? Önemi: acentenin sorumluluğu ve müşterinin tazminat hakkı.
12. Tur ve başka hizmet içeren siparişte tek kutu dört belgeyi birlikte onaylatır. Ayrı kutu gerekir mi? Önemi: teyidin ispatı. Bugün: tek kutu, sunucu belge listesini kaydeder.
13. Tur katılımcılarının adı, kimlik türü ve numarası, uyruğu, doğum tarihi, 18 yaşından küçüklerde veli veya vasi adı ve telefonu ve siparişin iletişim e-postası acentenin katılımcı listesinde gösterilir. Acente bu veriler için ayrı veri sorumlusu mudur, aktarımın işleme şartı nedir (KVKK m.5/2-c)? Önemi: aydınlatma metni. Bugün: metin aktarımı ve alanları yazar.
14. Araç dönüş kaydına müşterinin itirazı için bir süre sınırı yoktur, ek bedelleri firma teslimde aldığı depozitodan düşer. Bir süre yazılmalı mı, Waylo'nun bu süreçteki rolü nasıl anlatılmalı? Önemi: hasar uyuşmazlığı. Bugün: itiraz firmaya ve Waylo operasyon ekibine gider, destek talebi olarak izlenir.
15. Grup taleplerinde teklifi Waylo operasyon ekibi hazırlar. Bu durumda Waylo aracı mı, satıcı mı? Önemi: soru 2 ile aynı. Bugün: metin yalnız akışı anlatır.
16. Otel, araç ve otobüs rezervasyonunda isteğe bağlı bir "Özel istek" alanı vardır (en fazla 500 karakter; hazır seçenekler: bebek yatağı, geç giriş, yan yana odalar, sessiz oda, tekerlekli sandalyeye uygun oda, rehber köpek, bebek ve çocuk koltuğu, ek sürücü, ön sıra, binişte yardım). Hiçbir alan hastalık veya tanı sormaz, alanın yanında "Sağlık bilgisi yazmanız gerekmez." yazar. Müşteri yine de "tekerlekli sandalye kullanıyorum" gibi sağlıkla ilgili bir bilgi yazabilir; metin yalnız o rezervasyonun firmasına gider, kayıt dosyalarına yazılmaz, hizmet bittikten 30 gün sonra (iptal veya süresi dolan siparişte ertesi gün) silinir. Soru: bu metin KVKK m.6 anlamında özel nitelikli kişisel veri sayılırsa m.6/3'teki hangi şarta dayanılır (açık rıza gerekir mi, yoksa ilgili kişinin kendi isteğiyle yazması ve aktarımın yalnız hizmetin ifası için olması yeterli mi), ayrıca bir onay kutusu gerekir mi ve 30 günlük silme süresi uygun mu? Önemi: özel nitelikli veri için açık rıza eksikliği idari para cezası sebebidir. Bugün: onay kutusu yok, aydınlatma metni alanı ve silmeyi yazar.

16. Onay kutusunun üstünde ve siparişe özel sözleşmenin başında, siparişin kendi verisinden kurulan kısa bir özet gösterilir: her kalemin türü ve adı, satıcısı, iptal koşulu, Türk lirası toplam ve yaklaşık döviz karşılığı, "İptal ederseniz iade, ödemeyi yaptığınız karta yapılır.", "Sorularınız için siparişin destek bölümünden bize yazın." Türkçe arayüzde başlığı "Kısaca"dır, İngilizce arayüzde aynı bilgiler İngilizce yazılır ve "The Turkish text is binding." ile biter. Özet yeni bir taahhüt içermez. Soru: yabancı tüketici için böyle bir İngilizce özet, bağlayıcı Türkçe metnin yanında anlaşılabilirlik şartını (MSY m.6, Paket Tur Yön. m.8) karşılar mı, yoksa özetin kendisi de bir taahhüt sayılıp özetle metin arasındaki bir fark tüketici lehine mi yorumlanır? Önemi: çeviri yükümlülüğü ve uyuşmazlık. Bugün: metinler Türkçe, özet yalnız siparişin verisini tekrarlar.

## 6. 01.01.2027'de eklenen cümleler
Metin sürümü: taslak-2027-01-01-2 (web `frontend/src/lib/legal-texts.ts`, uygulama `mobile/src/features/legal/legalTexts.ts`, iki dosya aynıdır). -2 ile gizlilik metnine "Özel istek ve diğer misafirler" paragrafı ve silme süresi eklendi (soru 16).

Kullanım koşulları:
- "Waylo nedir": "... araç kiralama ve seyahat acentelerinin paket turlarını ..." ve "... araç kiralama firması veya seyahat acentesi sağlar."
- "Fiyat, ödeme ve sepet": "Waylo'nun kendi uçuşlarında 2-17 yaş çocuklar yetişkin fiyatından %25 indirimli öder, kucakta seyahat eden 2 yaşından küçük bebek ücretsizdir. Hizmet bedeli koltukta oturan her yolcu için alınır, kucaktaki bebek için alınmaz. Havayolundan alınan biletlerde çocuk ve bebek fiyatını havayolu belirler." / "Ödeme ekranında bireysel veya kurumsal fatura bilgisi girebilirsiniz. Kurumsal faturada şirket unvanı, vergi dairesi, vergi numarası, adres ve e-posta istenir. Faturayı Waylo değil, hizmeti satan firma düzenler."
- Yeni bölüm "Paket turlar": "Turları, turun sayfasında adı ve TÜRSAB belge numarası yazan seyahat acentesi düzenler. Waylo satışa aracılık eder ve ödemeyi alır. Turlara mesafeli satış sözleşmesi değil, "Paket tur bilgi formu ve sözleşmesi" uygulanır. Sepetinizde tur varsa ödemeden önce bu belgeleri onaylarsınız." / "Her katılımcı için ad, soyad, kimlik bilgisi ve doğum tarihi girilir. Hareket günü 18 yaşından küçük katılımcılar için veli veya vasi bilgisi gerekir. Turun yaş sınırı varsa sayfasında yazar." / en az katılımcı cümlesi (aşağıda) / katılımcı verisi cümlesi (aşağıda) / "Siparişteki QR kodu hareket günü acente okutur. Tutar, QR kod okutulduğunda ya da hareket zamanı geçtiğinde acenteye aktarılır."
- Yeni bölüm "Araç kiralama": "Araç kiralamak için ehliyetinizi hesabınıza yüklersiniz, Waylo ehliyeti inceler. Ehliyetiniz incelemedeyken de sipariş verebilirsiniz. Ehliyet süresinde onaylanmazsa araç ücretsiz iptal edilir ve tutarın tamamı iade edilir." / "Araç dönüşünde firma dönüş kaydını yapar: dönüş zamanı, kilometre, yakıt, hasar durumu, not, fotoğraflar ve varsa ek bedeller. Kaydı sipariş sayfanızda görürsünüz ve itiraz edebilirsiniz. İtirazınız firmaya ve Waylo operasyon ekibine iletilir, destek sayfanızda bir talep olarak izlenir."
- Yeni bölüm "Grup talepleri": "Arama formlarının sınırını aşan gruplar Kurumsal sayfasındaki formla teklif isteyebilir. Talebi Waylo operasyon ekibi inceler, teklif hazır olduğunda e-postayla haber verilir ve teklif, geçerlilik süresiyle birlikte talebin sayfasında gösterilir. Yüklenen yolcu listesi şifreli saklanır ve son seyahat gününden 30 gün sonra silinir."

En az katılımcı cümlesi (kullanım koşulları, iptal ve iade, paket tur sayfasında yeni "En az katılımcı sayısı" bölümü): "Bir kalkışın en az katılımcı sayısı olabilir. Bu sayı turun sayfasında ve sepette, karar günü (hareketten 20 gün önce) turun sayfasında yazar. Ödenmiş yer sayısı bu sayıya ulaşınca kalkış kendiliğinden kesinleşir. Karar gününe kadar ulaşılmazsa ertesi günden itibaren kalkışa yeni satış yapılmaz ve acente turu yine de yapmaya ya da iptal etmeye karar verir. Acente iptal ederse ödediğiniz tutarın tamamı, kullandığınız indirim ve puanlar dahil, ödemeyi yaptığınız karta iade edilir ve iptal size e-postayla bildirilir (Paket Tur Sözleşmeleri Yönetmeliği m.5/1-f, m.14/1-d)."

Siparişe özel sözleşmede tur kaleminin altında bu kalkışın en az katılımcı sayısı, onaylı katılımcı sayısı ve karar günü, turun sayfasındaki cümlelerle yazar ("En az {n} kişiyle kesinleşir, şu an {m} kişi.", "Kalkışın kesinleşip kesinleşmediği en geç {tarih} tarihinde belli olur.", "Yeterli katılım olmazsa tur iptal edilir ve ödediğiniz tutarın tamamı iade edilir.") ya da kesinleşmişse "Kesin hareket".

Katılımcı verisi cümlesi (kullanım koşulları, gizlilik "Kimlere aktarıyoruz", paket tur "Sözleşme"): "Katılımcıların adı ve soyadı, kimlik türü ve numarası, uyruğu, doğum tarihi, 18 yaşından küçüklerde veli veya vasinin adı ve telefonu ve siparişin iletişim e-postası, yalnız o kalkışın katılımcı listesinde acenteye gösterilir."

Diğerleri:
- Gizlilik "Kimlere aktarıyoruz": "... otobüs firmasına veya turu düzenleyen seyahat acentesine, ..."
- Ön bilgilendirme "Hizmeti sağlayan": "... seyahat acentesi ..." ve "Siparişinizde tur varsa tur için bu form değil, "Paket tur bilgi formu ve sözleşmesi" geçerlidir. Siparişe özel belgede ikisi birlikte yer alır."
- Mesafeli satış "Taraflar": "Siparişteki turlar bu sözleşmenin konusu değildir, onlara "Paket tur bilgi formu ve sözleşmesi" uygulanır."
- İptal ve iade "Cayma hakkı": paket tur cümlesi eklendi (Mesafeli Sözleşmeler Yönetmeliği m.2/2-f, Paket Tur Sözleşmeleri Yönetmeliği m.15, m.16).
- Hakkımızda: "... araç kiralama ve seyahat acentelerinin paket turlarını ..."
- Siparişe özel belge: tur içeren siparişte "Paket tur sözleşmesi" bölümü (taraflar, m.51 ve Paket Tur Sözleşmeleri Yönetmeliği, cayma yok ve fesih, acente iptalinde tam iade, acenteye aktarılan katılımcı verisi, kuruluş); yalnız turdan oluşan siparişte ilk bölümün adı "Paket tur bilgi formu" (Yönetmelik m.5).
