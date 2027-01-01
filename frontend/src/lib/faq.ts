/**
 * Help and FAQ content (SUPPORT-HOURS-CONTRACT.md section 2). One data file: edit the texts here, no layout code.
 * Pure, no imports, so node tests can load it. Facts come from the contracts (CANCELLATION, BUS-COMPLIANCE,
 * CHECKIN, SPLIT-BILL, SUPPORT-HOURS, LOYALTY) and the screens, not from memory.
 */
// No imports on purpose: node tests load this file on its own. The inline `t` default keeps the Turkish output.
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

export interface FaqItem { q: string; a: string }
export interface FaqGroup { id: string; title: string; items: FaqItem[] }

export const faqGroups = (t: TFn = trT): FaqGroup[] => [
  {
    id: 'rezervasyon', title: t('Rezervasyon ve bilet'),
    items: [
      { q: t('Biletim ve QR kodum nerede?'), a: t('Ödeme tamamlanınca siparişiniz onaylanır. QR kodunuz Seyahatlerim sayfasında, onay e-postasında da sipariş bilgileriniz yer alır.') },
      { q: t('Aynı sepette otel, uçuş, araç ve otobüs alabilir miyim?'), a: t('Evet. Sepete farklı türden ürünler ekleyip tek siparişte satın alabilirsiniz. Sepetteki ürünlerin para birimi aynı olmalıdır.') },
      { q: t('Uçuş için online check-in ne zaman açılır?'), a: t('Waylo\'nun kendi uçuşlarında check-in uçuştan 24 saat önce açılır ve 1 saat önce kapanır. Check-in yaptığınız uçuşu artık iptal edemezsiniz. Havayolundan alınan biletlerde check-in işlemini havayolunun sitesinden yaparsınız.') },
      { q: t('Çocuk ve bebek bileti ne kadar?'), a: t('Waylo\'nun kendi uçuşlarında 2-17 yaş çocuklar yetişkin fiyatından %25 indirimli öder, kucakta seyahat eden 2 yaşından küçük bebek ücretsizdir. Hizmet bedeli koltukta oturan her yolcu için alınır, kucaktaki bebek için alınmaz. Havayolundan alınan biletlerde çocuk ve bebek fiyatını havayolu belirler, toplam fiyatı teklifte görürsünüz.') },
      { q: t('Seçtiğim fiyat ne kadar süre geçerli?'), a: t('Teklifler ve sizin için ayrılan yerler kısa süre geçerlidir. Teklif sayfasındaki geri sayım bitince aramayı yenilemeniz gerekir.') },
      { q: t('Evcil hayvanımla (köpek, kedi) gelebilir miyim?'), a: t('Otel sayfasında, teklifte ve siparişte otelin evcil hayvan kuralı yazar: hangi hayvanlar, en fazla kaç kilo, gecelik ücret ve odalar. Ücret otelde ödenir, fiyatımıza dahil değildir. Bilgi eksikse "Kuralı otele sorun" ile özel isteğe tür ve kiloyu yazın, otel cevap verir. Otobüs ve araç firmasının kuralı varsa satın almadan önce gösterilir. Rehber köpek evcil hayvan sayılmaz, ücretsiz kabul edilir.') },
    ],
  },
  {
    id: 'iptal', title: t('İptal ve iade'),
    items: [
      { q: t('Otel rezervasyonunu ne zamana kadar ücretsiz iptal edebilirim?'), a: t('Her otelin iptal koşulu farklıdır. Teklif ve siparişte "gün sonuna kadar ücretsiz iptal" tarihi yazar. Bu tarihten sonra iade yapılmaz. İade edilmeyen tarifelerde iptal hakkı yoktur.') },
      { q: t('Uçuşu ne zaman iptal edebilirim?'), a: t('Her uçuşun iptal koşulu teklifte ve siparişte yazar. Waylo\'nun kendi uçuşlarını kalkıştan 24 saat öncesine kadar iptal edebilirsiniz. Havayolundan alınan biletlerde havayolunun ücret kurallarına göre iptal ve iade yapılır. İade tutarını iptali onaylamadan önce görürsünüz. Hizmet bedeli sizin iptalinizde iade edilmez, havayolu veya Waylo uçuşu iptal ederse iade edilir. Check-in yapılmış bir uçuşu içeren sipariş iptal edilemez.') },
      { q: t('Araç kiralamayı ne zaman iptal edebilirim?'), a: t('Araç alış saatinden 24 saat öncesine kadar ücretsiz iptal edebilirsiniz. Sonrasında iade yapılmaz.') },
      { q: t('Otobüs biletimi iptal edersem ne olur?'), a: t('Kalkıştan 12 saat öncesine kadar iptal ederseniz ödediğiniz tutarın tamamı iade edilir. Sonrasında kalkışa kadar iptal ederseniz para iadesi olmaz, ödediğiniz tutar kadar 6 ay geçerli bir açık bilet kuponu alırsınız. Kalkıştan sonra iptal edilemez. Yolcu taşımacılığında 14 günlük cayma hakkı yoktur.') },
      { q: t('İade ne zaman hesabıma geçer?'), a: t('İptal onaylanınca iade ödeme yönteminize yapılır. Tutarın kartınıza yansıması bankanıza göre birkaç iş günü sürebilir.') },
      { q: t('İptal etmem ya da gelmezsem ne olur?'), a: t('İptal koşulu geçmişse veya hizmeti kullanmazsanız iade yapılmaz. Sipariş ekranında her ürünün iptal koşulu açıkça yazar.') },
    ],
  },
  {
    id: 'odeme', title: t('Ödeme'),
    items: [
      { q: t('Nasıl ödeme yaparım?'), a: t('Siparişinizi oluşturduktan sonra ödeme adımında kartınızla ödersiniz. Ödemeniz hizmet kullanılana kadar Waylo\'da bekler, sonra hizmeti sağlayan firmaya aktarılır.') },
      { q: t('Arkadaşlarımla ödemeyi nasıl bölüşürüm?'), a: t('Ödeme bekleyen bir siparişi arkadaşlarınızla bölüşebilirsiniz. Her katılımcı eşit payını öder. Birinin payını başkası ancak o kişinin tek kullanımlık onay koduyla ödeyebilir. Herkesin ödemesi için en fazla 1 gün süre vardır, yolculuk yakınsa daha kısa. Havayolunun fiyatı 24 saat tutmadığı bir uçuş içeren sipariş bölüştürülemez.') },
      { q: t('Herkes süre içinde ödemezse ne olur?'), a: t('Süre dolduğunda ödeme tamamlanmamışsa sipariş iptal edilir ve yapılan her ödeme iade edilir.') },
      { q: t('Promosyon kodunu nereye yazarım?'), a: t('Kodu sepette ya da ürün kartındaki promosyon alanına yazarsınız. Kod geçerliyse indirim ödenecek tutara yansır.') },
    ],
  },
  {
    id: 'puanlar', title: t('Puanlar'),
    items: [
      { q: t('Puan nasıl kazanılır?'), a: t('Ödediğiniz her 1 TL için 1 puan kazanırsınız. Puanlar hizmeti kullandıktan sonra hesabınıza yüklenir, bu yüzden satın alırken hemen görünmez.') },
      { q: t('Puanlarımı nasıl kullanırım?'), a: t('Sepette "Puanlarımı kullan" seçeneğini açın. 100 puan 1 TL indirim sağlar ve puanlar 100\'ün katları olarak kullanılır. Siparişin en fazla yarısı puanla ödenebilir, kalanı kartla ödersiniz.') },
      { q: t('Siparişimi iptal edersem puanlarım ne olur?'), a: t('Kullandığınız puanlar iade tutarıyla orantılı olarak hesabınıza geri yüklenir. Ücretsiz iptal süresi geçtiği için iade edilmeyen siparişte puan da geri verilmez.') },
      { q: t('Puan bakiyemi ve geçmişimi nerede görürüm?'), a: t('Profil sayfasındaki Puanlarım bölümünde bakiyenizi ve puan hareketlerinizi görürsünüz. Sipariş kartında o siparişte kullanılan ve kazanılan puan yazar.') },
    ],
  },
  {
    id: 'arac-depozito', title: t('Araç depozitosu, hasar ve itiraz'),
    items: [
      { q: t('Araç depozitosunu kim alır?'), a: t('Depozitoyu kiralama firması aracı teslim ederken alır. Waylo depozitoyu tutmaz. Tutar siparişte ve sipariş özetinde yazar.') },
      { q: t('Dönüşte hasar ya da ek ücret çıkarsa ne olur?'), a: t('Firma dönüş kaydını fotoğraflarla girer, kaydı siparişinizde görürsünüz. Ek tutarları Waylo tahsil etmez, firma depozitodan düşer.') },
      { q: t('Dönüş kaydına nasıl itiraz ederim?'), a: t('Siparişinizde araç satırındaki "İtiraz et" düğmesi bir destek talebi açar. Waylo kaydı ve fotoğrafları inceler, gerekirse firmaya sorar, sonucu talebe yazar. Waylo para hareketi yapmaz.') },
      { q: t('Depozitom ne zaman geri gelir?'), a: t('Depozitoyu firma aldığı için firma iade eder. Sürede bir sorun olursa destek talebi açın.') },
    ],
  },
  {
    id: 'hesap', title: t('Hesap'),
    items: [
      { q: t('Doğrulama kodu nedir?'), a: t('Kayıt olduğunuzda e-posta adresinize 6 haneli bir kod gönderilir. Kodu girerek hesabınızı doğrular ve giriş yaparsınız.') },
      { q: t('"Beni hatırla" ne işe yarar?'), a: t('İşaretlerseniz oturumunuz bu cihazda açık kalır. İşaretlemezseniz tarayıcıyı kapattığınızda oturum sona erer.') },
      { q: t('Şifremi unuttum, ne yapmalıyım?'), a: t('Giriş sayfasındaki "Şifremi unuttum" bağlantısını kullanın. E-postanıza 6 haneli bir sıfırlama kodu gelir, kodla yeni şifrenizi belirlersiniz.') },
    ],
  },
  {
    id: 'destek', title: t('Destek'),
    items: [
      { q: t('Destek ekibine ne zaman ulaşabilirim?'), a: t('Destek ekibimiz hafta içi 09.00-18.00 arasında çalışır. Taleplerinize en geç 24 iş saati içinde yanıt veririz.') },
      { q: t('Destek talebini nasıl açarım?'), a: t('Destek taleplerim sayfasında Yeni talep ile, sipariş vermeden önce de talep açabilirsiniz. Bir siparişle ilgili sorunuzu Seyahatlerim sayfasında o siparişten de sorabilirsiniz. Yanıtlar Destek taleplerim sayfasında görünür, yanıt geldiğinde e-posta alırsınız. Canlı sohbet ve telefon hattı yoktur.') },
    ],
  },
  {
    id: 'kurumsal', title: t('Kurumsal ve grup'),
    items: [
      { q: t('Kurumsal fatura nasıl alırım, faturayı kim keser?'), a: t('Sipariş ekranında Fatura bölümünden Kurumsal seçip unvan, vergi dairesi, vergi numarası, adres ve e-posta yazarsınız. Bilgileri Şirket bilgilerim sayfasına kaydedebilirsiniz, sonraki siparişler Kurumsal ile başlar. Faturayı Waylo değil, hizmeti satan firma keser. Ödeme yapıldıktan sonra siparişin fatura bilgisi değiştirilemez.') },
      { q: t('Ay sonu dökümü ya da Excel listesi nasıl alırım?'), a: t('Seyahatlerim sayfasında Döküm al ile tarih aralığını seçersiniz, satın alma ya da seyahat tarihine göre. Dökümü yazdırabilir, PDF olarak kaydedebilir ya da Excel için CSV indirebilirsiniz. Her siparişe isteğe bağlı masraf ya da proje kodu yazabilirsiniz, dökümde görünür.') },
      { q: t('Havale, EFT ya da vadeli ödeme yapabilir miyim?'), a: t('Sitedeki siparişler kartla ödenir, havale ve vade seçeneği yoktur. Kurumlar ve kalabalık gruplar grup teklifi isteyebilir: teklifte ödeme yolu (havale, vade, kapora) operasyon ekibiyle birlikte belirlenir ve sözleşmede yazar.') },
      { q: t('Kalabalık bir grup için nasıl teklif alırım?'), a: t('Kurumsal ve grup sayfasındaki formla grup teklifi isteyin. Arama formlarının sınırını (9 uçak yolcusu, 5 otobüs koltuğu, 10 oda) aşan gruplar da bu yolu kullanır. Teklif Grup taleplerim sayfasına ve e-postanıza gelir, soru sorabilir ya da değişiklik isteyebilirsiniz. Kabul ettikten sonra katılımcı listesini yüklersiniz.') },
    ],
  },
];

/** The Turkish groups (search tests, server). */
export const FAQ_GROUPS: FaqGroup[] = faqGroups(trT);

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
