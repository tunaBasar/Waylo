# Otobüs değiştirme (arıza), öneri

Durum: 01.01.2027, otobüs firması (s3) iki gece üst üste sordu. Kod yok, yalnız karar için.

## Bugün ne var
- Sefer bir otobüse bağlıdır (`trips.bus_id`). Koltuk planı (2+1 / 2+2, sıra sayısı) otobüsten gelir, biletler koltuk
  numarası taşır.
- Arızada firmanın tek yolu seferi iptal etmektir (BUS-COMPLIANCE 5.4): bütün biletler iptal, tam para iadesi,
  "{firma} {tarih} {saat} seferini iptal etti, ödemeniz iade edildi." mesajı. Yolcu yola çıkamaz.

## Sorun
Arızalanan otobüsün yerine başka bir otobüs gidebilir, ama koltuk planı farklı olabilir:
- aynı düzen, aynı ya da daha çok koltuk: her bilet aynı numarayla yer bulur;
- daha az koltuk: bazı biletlerin yeri yoktur;
- düzen farklı (2+2 yerine 2+1): numaralar aynı kalsa da koltuk başka yerdedir (cam kenarı koridor olur, yan koltuk
  kuralı ve cinsiyet kuralı bozulabilir).

## Öneri
1. Firma panelinde seferde "Otobüsü değiştir": aynı firmanın aktif, belgeleri geçerli bir otobüsü seçilir. Sistem önce
   bir önizleme gösterir: kaç bilet aynı numarayla kalır, kaçı taşınır, kaçının yeri yok.
2. Kural: önce aynı numara. Numara yeni planda yoksa ya da cinsiyet kuralını bozuyorsa sistem en yakın boş koltuğu
   önerir (aynı sıra, sonra bir önceki ya da sonraki sıra), firma onaylar. Bir rezervasyonun yolcuları mümkünse yan
   yana kalır.
3. Yeni planda yer kalmayan bilet tam iade ile iptal edilir, bugünkü iptal yoluyla, aynı mesaj ve aynı para hareketi.
   Yeri olmayan yolcu sayısı önizlemede görünür. Firma isterse değişikliği yapmaz ve seferi iptal eder.
4. Koltuğu değişen ya da plan düzeni değişen her yolcuya e-posta ve bildirim: "{tarih} {saat} seferinde otobüs
   değişti. Yeni koltuğunuz: 14 (eski: 12)." ve aynı metinde hakkı: "Bu değişikliği kabul etmiyorsanız kalkıştan önce
   biletinizi ücretsiz iptal edebilirsiniz, ödemenizin tamamı iade edilir." Bu iptal firmanın iptal kuralından
   bağımsızdır, çünkü değişikliği firma yaptı.
5. E-bilet ve yolcu listesi (U-ETDS için de) yeni plaka ve koltukla yeniden düzenlenir. Eski otobüsün plakası
   e-bilette kalmaz. QR kodu değişmez (rezervasyona bağlı).
6. Değişiklik kayıt altına alınır: kim, ne zaman, eski ve yeni otobüs, her biletin eski ve yeni koltuğu. Destek ve
   operasyon bunu görür.
7. Kalkışa çok az zaman varsa (örneğin 2 saatten az) değişiklik yine mümkündür, yolcu mesajı ve ücretsiz iptal hakkı
   aynı kalır. Kalkıştan sonra değişiklik yapılamaz.

## Para
- Kalan yolcu için para değişmez. İptal eden ya da yeri kalmayan yolcuya tam iade, bugünkü iptal yoluyla.
- Firmanın hak edişi yalnız yolculuk yapan biletler için oluşur, bugün olduğu gibi.
- Fiyat farkı yoktur: yeni otobüs daha iyi de olsa ek ücret alınmaz.

## Kullanıcıya önerim
Önerim, 1-6'yı tek iş olarak yapmaktır. En çok zararı "yalnız iptal" veriyor: yolcu yola çıkamıyor, firma satışı
kaybediyor. Önce aynı numara ve en yakın boş koltuk yeter. Otomatik "en iyi dağıtım" gerekmiyor, firma önizlemede görüp
onaylıyor. Ücretsiz iptal hakkı ve açık mesaj bence pazarlık konusu değil: koltuğu değişen yolcu bunu kendisi seçmedi.

Açık soru sizin için: yolcunun başka bir sefere aktarılması (s3'ün ikinci isteği) ayrı bir iş olarak mı kalsın? Bence
evet. Orada fiyat farkı ve farklı güzergah var, otobüs değiştirmeden daha büyük bir karar.
