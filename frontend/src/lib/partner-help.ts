/**
 * D137 item 7: the part of /yardim for businesses. Turkish only like the partner screens (DECISIONS-3112 9.3). Facts from
 * the code of this lane: quick room (D137), calendar range fill, own sales, VoucherService/NoShowService, payout D124.
 * Nothing about reply times of applications (the user's decision).
 */
export const BUSINESS_HELP_ANCHOR = 'isletmeler';
export const BUSINESS_HELP_HREF = `/yardim#${BUSINESS_HELP_ANCHOR}`;

export interface BusinessHelpItem { q: string; a: string; href?: string; link?: string }

export const BUSINESS_HELP: BusinessHelpItem[] = [
  {
    q: 'Başvuru nasıl yapılır?',
    a: 'İşletme türünü seçin, firma ve yetkili bilgilerini yazın, otel için ilk tesisinizi ekleyin ve vergi levhası ile turizm işletmesi belgesini yükleyin. Vergi numaranızı (şahıs firmasında T.C. kimlik numaranızı) yalnız bir kez, belge adımında yazarsınız. Turizm belgesi numarasını yıl, numara ve sınıfıyla yazın, örneğin 2019/48-1234, Sınıf: Pansiyon.',
    href: '/isletme/basvuru', link: 'Başvuruya git',
  },
  {
    q: 'Odamı ve fiyatımı nasıl girerim?',
    a: 'Oda tipleri sayfasında "Oda ekle"ye basın: odanın adını, bu odadan kaç tane olduğunu, kaç kişi kaldığını, bir gecenin fiyatını, kahvaltı olup olmadığını ve ücretsiz iptalin girişten kaç gün öncesine kadar olduğunu yazın. Kaydedince önümüzdeki 365 gün satışa açılır. Kod yazmanız gerekmez.',
    href: '/partner/room-types', link: 'Oda tiplerine git',
  },
  {
    q: 'Birkaç güne birden fiyat veya oda sayısı nasıl yazılır?',
    a: 'Takvimde "Tarih aralığına oda sayısı ve fiyat"a basın, başlangıç ve bitiş gününü seçin, "Hepsine oda sayısı" ve "Hepsine fiyat" yazıp Kaydet\'e basın: hemen kaydedilir. Takvim kutularına tek tek yazdıklarınız Kaydet\'e basana kadar kaydedilmez, ekranın üstünde "Kaydedilmemiş N gün" yazar ve sayfadan çıkarken sorulur.',
    href: '/partner/calendar', link: 'Takvime git',
  },
  {
    q: 'Kapalı olduğum günleri nasıl kapatırım?',
    a: 'Takvimde "Tarih aralığını kapat / aç"a basın, günleri seçip Kapat deyin. Mevcut rezervasyonlar etkilenmez. Telefonla sattığınız odayı "Telefonla gelen rezervasyonu ekle" ile yazın, o gün Waylo o odayı satmaz.',
    href: '/partner/calendar', link: 'Takvime git',
  },
  {
    q: 'Paramı ne zaman alırım?',
    a: 'Misafirin kodu girişte okutulunca (misafir gelmezse çıkış günü 12:00\'de) payınız açılır. Ödeme kuruluşu iyzico bu tutarı banka hesabınıza kendisi gönderir, göndermediği kısım Kazançlar sayfasında çekilebilir bakiye olarak bekler ve talep ettiğinizde gönderilir. Waylo\'nun payı ve stopaj örneği Kazançlar ve İşletmeler sayfasında rakamla yazar.',
    href: '/partner/earnings', link: 'Kazançlara git',
  },
  {
    q: 'Müşteri rezervasyonu iptal ederse ne olur?',
    a: 'Ücretsiz iptal süresi içinde iptal edilirse müşteriye tam iade yapılır, size ödeme yapılmaz ve oda yeniden satışa açılır. Süre geçtikten sonra veya iade edilmez seçenekte iade yapılmaz; iptal edilen satırı Siparişler sayfasında görürsünüz.',
    href: '/partner/orders', link: 'Siparişlere git',
  },
];
