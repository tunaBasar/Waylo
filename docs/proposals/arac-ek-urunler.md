# Araç ek ürünleri (bebek koltuğu, ek sürücü), öneri

Durum: 01.01.2027, s2 (kiralama firması), i2 ve kullanıcının listesinde. Kod yok, yalnız karar için.

## Bugün ne var
- Kiralama tek kalemdir: kategori, şube, tarih, günlük fiyat (sezonlu), varsa tek yön ücreti. Müşteri Waylo'ya öder,
  para emanette kalır ve firma dönüşü kaydedince firmaya geçer (CAR-RENTAL 7).
- Depozitoyu firma teslimde alır, Waylo tutmaz. Ek tutarlar (km, yakıt, geç teslim, hasar) firma ile müşteri arasındadır.
- Ehliyet kontrolü tek kişiliktir: siparişi veren hesabın onaylı ehliyeti (ya da alıştan 24 saat öncesine kadar
  onaylanacak ehliyeti) kiralamaya bağlanır. Teslimde bu ehliyet yoksa araç verilmez.
- Bebek koltuğu bugün yalnız özel istekle sorulabilir (D129). Firma cevap verir, fiyatı ve stoğu yazılı değildir.

## Öneri: iki ek ürün, aynı kalıpla
Firma panelinde, bugünkü fiyat ekranının yanında şube başına:
| Ek ürün | Fiyat | Stok | Not |
|---|---|---|---|
| Bebek / çocuk koltuğu (0-4 yaş, 4-12 yaş ayrı) | gün başına, kiralama başına en çok N gün | şube başına adet | sıfır stok = gösterilmez |
| Ek sürücü | kiralama başına tek fiyat | stok yok | en çok 2 ek sürücü |

- **Fiyat:** bebek koltuğunda gün başına. Kiralamalar çoğunlukla kısa, gün başına fiyat müşteriye adil, firmalar da
  böyle düşünüyor. Üst sınır (örneğin 7 gün) uzun kiralamada koltuğun araçtan pahalı olmasını önler. Ek sürücüde
  kiralama başına tek fiyat, çünkü maliyet (sigorta) süreye değil kişiye bağlı.
- **Stok:** bebek koltuğu gerçek bir eşya. Tarih aralığında şubede kaç tane ayrıldığını sayarız (aracın kendi stoğuyla
  aynı mantık). Stok yoksa seçenek görünmez, ama "Bebek koltuğu kalmadı, özel istekle sorabilirsiniz." yazar.
- **Para:** ek ürün, kiralamanın fiyat satırlarına girer ("Bebek koltuğu 3 gün x ₺150"). Kiralama ile aynı ödeme, aynı
  emanet, aynı iade kuralı. Dönüş kaydında firmaya geçer. Waylo komisyonu kiralama oranıyla aynı. Depozito etkilenmez.
  İptalde kiralamanın iptal kuralı ek ürün için de geçerlidir.
- **Ek sürücü ve ehliyet:** ek sürücü de onaylı bir ehliyetle gelmelidir, yoksa ek sürücü satmanın anlamı yok (teslimde
  firma kontrol edemez ya da sigorta geçersiz olur). İki yol var:
  1. Ek sürücü kendi Waylo hesabıyla ehliyetini yükler, sipariş sahibi onu e-postasıyla ekler. Onay aynı 24 saat
     kuralına bağlıdır. Temiz ama ek sürücünün hesap açması gerekir.
  2. Sipariş sahibi ek sürücünün ehliyetini kendi siparişine yükler (ön, arka yüz, bilgiler). Operasyon aynı tik
     listesiyle onaylar. Hesap gerekmez, ama başkasının kişisel verisi bizde olur, KVKK metnine bir satır gerekir.
  Önerim 2'dir, çünkü aile ve arkadaş grubu (y4) için daha kolay. Yaş ve ehliyet yılı kuralı ek sürücü için de aynı
  şekilde kontrol edilir. Onaylanmazsa ek sürücü kalemi ücretsiz düşer, kiralama sürer.

## Sıra
1. Bebek koltuğu (en çok istenen, ehliyet işi yok): firma fiyatı ve stoğu, müşteride seçim, fiyat satırları, e-posta
   ve belgede satır.
2. Ek sürücü: ehliyet yükleme ve onayı, KVKK satırı, teslimde firmanın göreceği liste.
GPS, kış lastiği ve tam kasko aynı kalıba sonra eklenebilir. Bence şimdi değil.

## Kullanıcıya önerim
Önce bebek koltuğu: gün başına fiyat ve üst sınır, şube stoğu, kiralama ile aynı ödeme ve iade. Sonra ek sürücü:
siparişe yüklenen ehliyet ve aynı onay. Sizin karar vermeniz gereken iki nokta:
(a) ek sürücü ehliyetinin sipariş sahibinin siparişine yüklenmesi ve KVKK satırı;
(b) Waylo'nun ek üründen de komisyon alması.
