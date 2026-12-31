/**
 * Help and FAQ content (SUPPORT-HOURS-CONTRACT.md section 2). One data file: edit the texts here, no layout code.
 * Pure, no imports, so node tests can load it. Facts come from the contracts (CANCELLATION, BUS-COMPLIANCE,
 * CHECKIN, SPLIT-BILL, SUPPORT-HOURS, LOYALTY) and the screens, not from memory.
 */
export interface FaqItem { q: string; a: string }
export interface FaqGroup { id: string; title: string; items: FaqItem[] }

export const FAQ_GROUPS: FaqGroup[] = [
  {
    id: 'rezervasyon', title: 'Rezervasyon ve bilet',
    items: [
      { q: 'Biletim ve QR kodum nerede?', a: 'Ödeme tamamlanınca siparişiniz onaylanır. QR kodunuz Seyahatlerim sayfasında, onay e-postasında da sipariş bilgileriniz yer alır.' },
      { q: 'Aynı sepette otel, uçuş, araç ve otobüs alabilir miyim?', a: 'Evet. Sepete farklı türden ürünler ekleyip tek siparişte satın alabilirsiniz. Sepetteki ürünlerin para birimi aynı olmalıdır.' },
      { q: 'Uçuş için online check-in ne zaman açılır?', a: 'Waylo\'nun kendi uçuşlarında check-in uçuştan 24 saat önce açılır ve 1 saat önce kapanır. Check-in yaptığınız uçuşu artık iptal edemezsiniz. Havayolundan alınan biletlerde check-in işlemini havayolunun sitesinden yaparsınız.' },
      { q: 'Seçtiğim fiyat ne kadar süre geçerli?', a: 'Teklif ve rezervasyon tutmaları kısa süre geçerlidir. Teklif sayfasındaki geri sayım bitince aramayı yenilemeniz gerekir.' },
    ],
  },
  {
    id: 'iptal', title: 'İptal ve iade',
    items: [
      { q: 'Otel rezervasyonunu ne zamana kadar ücretsiz iptal edebilirim?', a: 'Her otelin iptal koşulu farklıdır. Teklif ve siparişte "gün sonuna kadar ücretsiz iptal" tarihi yazar. Bu tarihten sonra iade yapılmaz. İade edilmeyen tarifelerde iptal hakkı yoktur.' },
      { q: 'Uçuşu ne zaman iptal edebilirim?', a: 'Her uçuşun iptal koşulu teklifte ve siparişte yazar. Waylo\'nun kendi uçuşlarını kalkıştan 24 saat öncesine kadar iptal edebilirsiniz. Havayolundan alınan biletlerde havayolunun ücret kurallarına göre iptal ve iade yapılır. İade tutarını iptali onaylamadan önce görürsünüz. Hizmet bedeli sizin iptalinizde iade edilmez, havayolu veya Waylo uçuşu iptal ederse iade edilir. Check-in yapılmış bir uçuşu içeren sipariş iptal edilemez.' },
      { q: 'Araç kiralamayı ne zaman iptal edebilirim?', a: 'Araç alış saatinden 24 saat öncesine kadar ücretsiz iptal edebilirsiniz. Sonrasında iade yapılmaz.' },
      { q: 'Otobüs biletimi iptal edersem ne olur?', a: 'Kalkıştan 12 saat öncesine kadar iptal ederseniz ödediğiniz tutarın tamamı iade edilir. Sonrasında kalkışa kadar iptal ederseniz para iadesi olmaz, ödediğiniz tutar kadar 6 ay geçerli bir açık bilet kuponu alırsınız. Kalkıştan sonra iptal edilemez. Yolcu taşımacılığında 14 günlük cayma hakkı yoktur.' },
      { q: 'İade ne zaman hesabıma geçer?', a: 'İptal onaylanınca iade ödeme yönteminize yapılır. Tutarın kartınıza yansıması bankanıza göre birkaç iş günü sürebilir.' },
      { q: 'İptal etmem ya da gelmezsem ne olur?', a: 'İptal koşulu geçmişse veya hizmeti kullanmazsanız iade yapılmaz. Sipariş ekranında her ürünün iptal koşulu açıkça yazar.' },
    ],
  },
  {
    id: 'odeme', title: 'Ödeme',
    items: [
      { q: 'Nasıl ödeme yaparım?', a: 'Siparişinizi oluşturduktan sonra ödeme adımında kartınızla ödersiniz. Ödemeniz, hizmet kullanılana kadar güvence altında tutulur.' },
      { q: 'Arkadaşlarımla ödemeyi nasıl bölüşürüm?', a: 'Ödeme bekleyen bir siparişi arkadaşlarınızla bölebilirsiniz. Her katılımcı eşit payını öder. Birinin payını başkası ancak o kişinin tek kullanımlık onay koduyla ödeyebilir. Herkesin ödemesi için 1 gün süre vardır. Havayolunun fiyatı 24 saat tutmadığı bir uçuş içeren sipariş bölüştürülemez.' },
      { q: 'Herkes süre içinde ödemezse ne olur?', a: 'Süre dolduğunda ödeme tamamlanmamışsa sipariş iptal edilir ve yapılan her ödeme iade edilir.' },
      { q: 'Promosyon kodunu nereye yazarım?', a: 'Kodu sepette ya da ürün kartındaki promosyon alanına yazarsınız. Kod geçerliyse indirim ödenecek tutara yansır.' },
    ],
  },
  {
    id: 'puanlar', title: 'Puanlar',
    items: [
      { q: 'Puan nasıl kazanılır?', a: 'Ödediğiniz her 1 TL için 1 puan kazanırsınız. Puanlar hizmeti kullandıktan sonra hesabınıza yüklenir, bu yüzden satın alırken hemen görünmez.' },
      { q: 'Puanlarımı nasıl kullanırım?', a: 'Sepette "Puanlarımı kullan" seçeneğini açın. 100 puan 1 TL indirim sağlar ve puanlar 100\'ün katları olarak kullanılır. Siparişin en fazla yarısı puanla ödenebilir, kalanı kartla ödersiniz.' },
      { q: 'Siparişimi iptal edersem puanlarım ne olur?', a: 'Kullandığınız puanlar iade tutarıyla orantılı olarak hesabınıza geri yüklenir. Ücretsiz iptal süresi geçtiği için iade edilmeyen siparişte puan da geri verilmez.' },
      { q: 'Puan bakiyemi ve geçmişimi nerede görürüm?', a: 'Profil sayfasındaki Puanlarım bölümünde bakiyenizi ve puan hareketlerinizi görürsünüz. Sipariş kartında o siparişte kullanılan ve kazanılan puan yazar.' },
    ],
  },
  {
    id: 'hesap', title: 'Hesap',
    items: [
      { q: 'Doğrulama kodu nedir?', a: 'Kayıt olduğunuzda e-posta adresinize 6 haneli bir kod gönderilir. Kodu girerek hesabınızı doğrular ve giriş yaparsınız.' },
      { q: '"Beni hatırla" ne işe yarar?', a: 'İşaretlerseniz oturumunuz bu cihazda açık kalır. İşaretlemezseniz tarayıcıyı kapattığınızda oturum sona erer.' },
      { q: 'Şifremi unuttum, ne yapmalıyım?', a: 'Giriş sayfasındaki "Şifremi unuttum" bağlantısını kullanın. E-postanıza 6 haneli bir sıfırlama kodu gelir, kodla yeni şifrenizi belirlersiniz.' },
    ],
  },
  {
    id: 'destek', title: 'Destek',
    items: [
      { q: 'Destek ekibine ne zaman ulaşabilirim?', a: 'Destek ekibimiz hafta içi 09.00-18.00 arasında çalışır. Taleplerinize en geç 24 iş saati içinde yanıt veririz.' },
      { q: 'Destek talebini nasıl açarım?', a: 'Destek taleplerim sayfasında Yeni talep ile, sipariş vermeden önce de talep açabilirsiniz. Bir siparişle ilgili sorunuzu Seyahatlerim sayfasında o siparişten de sorabilirsiniz. Yanıtlar Destek taleplerim sayfasında görünür, yanıt geldiğinde e-posta alırsınız. Canlı sohbet ve telefon hattı yoktur.' },
    ],
  },
];

/** Lower-case in Turkish (I -> ı, İ -> i) and drop the Turkish letters' marks, so "iptal", "İPTAL" and "ıptal" all match. */
export function foldTr(text: string): string {
  return text.toLocaleLowerCase('tr')
    .replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c');
}

/** Keeps the questions whose question or answer contains every word of the query. Empty query returns everything. */
export function filterFaq(groups: FaqGroup[], query: string): FaqGroup[] {
  const words = foldTr(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return groups;
  return groups
    .map(g => ({ ...g, items: g.items.filter(i => { const hay = foldTr(`${i.q} ${i.a}`); return words.every(w => hay.includes(w)); }) }))
    .filter(g => g.items.length > 0);
}
