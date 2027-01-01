/**
 * Legal texts as drafts (LEGAL-DRAFTS-CONTRACT, DECISIONS-3112 section 6). One source per platform.
 * Import-free twins: frontend/src/lib/legal-texts.ts and mobile/src/features/legal/legalTexts.ts, keep both identical.
 * Company details are "{unvan}" style tokens, the renderer fills them with fillCompany from legal-company / legalCompany.
 * Every sentence describes what the software does today. Where the code has no rule the text says "[Süre belirlenecek]".
 */

export type LegalSlug =
  | 'gizlilik' | 'kullanim-kosullari' | 'on-bilgilendirme' | 'mesafeli-satis' | 'iptal-iade' | 'cerezler' | 'hakkimizda' | 'iletisim' | 'paket-tur';

export interface LegalSection { title: string; body: string[] }
export interface LegalPage { slug: LegalSlug; title: string; sections: LegalSection[] }

/** Stored with every acceptance (V34 document_version). Change it whenever a contract text changes. */
export const LEGAL_DOC_VERSION = 'taslak-2027-01-01-2';

/** D129 (SPECIAL-REQUESTS-CONTRACT.md 5): the special request may contain health data (KVKK m.6). */
export const SPECIAL_REQUEST_PRIVACY_TEXT = 'Özel istek ve diğer misafirler: otel, araç ve otobüs rezervasyonunda isterseniz yazdığınız özel istek (örneğin bebek yatağı, rehber köpek, tekerlekli sandalye) ve otelde diğer misafirlerin adı ve soyadı. Bu metin yalnız o rezervasyonun firmasına iletilir. Hiçbir alan hastalık veya tanı sormaz, sağlık bilgisi yazmanız gerekmez. Yine de yazdığınız bir bilgi sağlıkla ilgiliyse özel nitelikli kişisel veridir (KVKK m.6) ve yalnız isteğinizin firmaya iletilmesi için işlenir. Metin kayıt dosyalarına yazılmaz.';
export const LEGAL_DRAFT_NOTE = 'Taslak metin. Avukat onayından geçmedi.';
export const RETENTION_TBD = '[Süre belirlenecek]';
/** 9.4: shown above Turkish-only legal texts to visitors in another language (translated through t). */
export const LEGAL_TURKISH_BINDING_NOTE = 'Bu metin Türkçedir. Bağlayıcı olan Türkçe metindir.';
export const LEGAL_INDEX_TITLE = 'Yasal metinler';
export const LEGAL_BASE_PATH = '/yasal';

/** Web path of a page; the app uses `yasal/${slug}`. */
export const legalPath = (slug: LegalSlug): string => `${LEGAL_BASE_PATH}/${slug}`;
/** Web path of the order's own documents (pre-information form and distance sales contract). */
export const orderContractPath = (orderId: string): string => `/orders/${encodeURIComponent(orderId)}/sozlesme`;

/** 6.3: the box before paying, never preticked. */
export const LEGAL_ACCEPT_TEXT = 'Ön bilgilendirme formunu ve mesafeli satış sözleşmesini okudum, onaylıyorum.';
export const LEGAL_ACCEPT_SHARE_TEXT = 'Bu onay yalnız sizin ödeyeceğiniz pay içindir.';
export const LEGAL_ACCEPT_LINK = 'Ön bilgilendirme formu ve mesafeli satış sözleşmesi';
export const LEGAL_ACCEPT_REQUIRED = 'Ödemeye geçmek için ön bilgilendirme formunu ve mesafeli satış sözleşmesini onaylayın.';
export const LEGAL_ACCEPT_SAVE_ERROR = 'Onayınız kaydedilemedi. Bağlantınızı kontrol edip kutuyu yeniden işaretleyin.';
export const LEGAL_ACCEPT_SAVING = 'Onayınız kaydediliyor...';

/**
 * Which documents an order needs, from its item verticals. Same rule as the server (LegalAcceptanceService.documentsOf),
 * which decides what is stored: hotel, flight, bus and car items need the pre-information form and the distance sales
 * contract, a tour needs the package tour information form and contract (Paket Tur Sözleşmeleri Yönetmeliği), a mixed order both.
 */
export function orderDocuments(verticals: readonly string[]): { distance: boolean; tour: boolean } {
  const tour = verticals.includes('TOUR');
  return { distance: verticals.length === 0 || verticals.some((v) => v !== 'TOUR'), tour };
}
export const LEGAL_ACCEPT_TOUR_TEXT = 'Paket tur bilgi formunu ve paket tur sözleşmesini okudum, onaylıyorum.';
export const LEGAL_ACCEPT_TOUR_LINK = 'Paket tur bilgi formu ve paket tur sözleşmesi';
export const LEGAL_ACCEPT_TOUR_REQUIRED = 'Ödemeye geçmek için paket tur bilgi formunu ve paket tur sözleşmesini onaylayın.';
export const LEGAL_ACCEPT_MIXED_TEXT = 'Ön bilgilendirme formunu, mesafeli satış sözleşmesini, paket tur bilgi formunu ve paket tur sözleşmesini okudum, onaylıyorum.';
export const LEGAL_ACCEPT_MIXED_LINK = 'Ön bilgilendirme formu, mesafeli satış sözleşmesi ve paket tur sözleşmesi';
export const LEGAL_ACCEPT_MIXED_REQUIRED = 'Ödemeye geçmek için ön bilgilendirme formunu, mesafeli satış sözleşmesini, paket tur bilgi formunu ve paket tur sözleşmesini onaylayın.';

/** The box, link and reminder texts for the order's documents (Turkish keys, translated where shown). */
export function legalAcceptTexts(verticals: readonly string[]): { text: string; link: string; required: string; title: string } {
  const d = orderDocuments(verticals);
  if (d.tour && d.distance) return { text: LEGAL_ACCEPT_MIXED_TEXT, link: LEGAL_ACCEPT_MIXED_LINK, required: LEGAL_ACCEPT_MIXED_REQUIRED, title: LEGAL_ACCEPT_MIXED_LINK };
  if (d.tour) return { text: LEGAL_ACCEPT_TOUR_TEXT, link: LEGAL_ACCEPT_TOUR_LINK, required: LEGAL_ACCEPT_TOUR_REQUIRED, title: LEGAL_ACCEPT_TOUR_LINK };
  return { text: LEGAL_ACCEPT_TEXT, link: LEGAL_ACCEPT_LINK, required: LEGAL_ACCEPT_REQUIRED, title: 'Ön bilgilendirme formu ve mesafeli satış sözleşmesi' };
}

/** 6.2: registration information line (no box). */
export const REGISTER_NOTICE_TEXT = 'Kayıt olarak kullanım koşullarını kabul etmiş olursunuz. Kişisel verilerinizin nasıl işlendiğini aydınlatma metninde okuyabilirsiniz.';
/** 6.2: one line on the flight, hotel and car guest forms and on the licence form. */
export const GUEST_NOTICE_TEXT = 'Girdiğiniz bilgiler bu rezervasyon için işlenir ve hizmeti sağlayan firmaya aktarılır. Yolcularım listesine kaydettiğiniz kişiler sonraki rezervasyonlar için hesabınızda saklanır.';
export const LICENCE_NOTICE_TEXT = 'Ehliyet bilgilerinizin nasıl işlendiğini aydınlatma metninde okuyabilirsiniz.';
/** Search forms (only an age or dates are typed): one short line under the whole form. */
export const SEARCH_NOTICE_TEXT = 'Kişisel verilerinizin nasıl işlendiğini aydınlatma metninde okuyabilirsiniz.';
export const PRIVACY_LINK_TEXT = 'Gizlilik ve KVKK aydınlatma metni';
export const TERMS_LINK_TEXT = 'Kullanım koşulları';

/**
 * 6.2, for lane otobus (bus passenger form): the box confirms reading the notice. The U-ETDS transfer is the carrier's legal duty
 * (Karayolu Taşıma Yönetmeliği) and the ticket needs the passenger data, so neither is asked as consent (KVKK m.5/2-c, m.5/2-ç).
 */
export const BUS_PASSENGER_NOTICE_TEXT = 'Yolcu aydınlatma metnini okudum. Yolcu bilgilerinin biletin düzenlenmesi için otobüs firmasına aktarıldığını ve firmanın bunları yasal yükümlülüğü gereği U-ETDS sistemine bildirdiğini biliyorum.';

/** Waylo's role on every item (seller box, order documents). The legal qualification is a question for the lawyer. */
export const WAYLO_ROLE_TEXT = 'Waylo bu hizmetin satışına aracılık eder. Ödemeyi Waylo alır ve hizmeti sağlayan firmaya aktarır: hizmet kullanıldığında (QR kod okutulduğunda), araç kiralamada firma aracın dönüşünü onayladığında, gelinmeyen hizmette hizmet zamanı geçtiğinde.';
/** 6.3: Waylo collects nothing else, except at the car desk (contract 1.5). */
export const CAR_EXTRA_CHARGES_TEXT = 'Araç kiralamada firma teslimde depozito alır. Ek kilometre, yakıt, geç teslim, hasar veya temizlik bedellerini firma depozitodan düşebilir. Bu tutarları Waylo tahsil etmez.';
const NO_LATER_CHARGE = 'Waylo sonradan ek ücret almaz.';
export const SELLER_MISSING = 'eklenecek';

const COMPLAINT_TEXT = [
  'Şikâyet ve taleplerinizi önce hesabınızdaki destek sayfasından ya da siparişin destek bölümünden bize iletebilirsiniz.',
  'Uyuşmazlıkta, her yıl Ticaret Bakanlığının belirlediği parasal sınırın altındaki başvurular için yerleşim yerinizdeki ya da işlemi yaptığınız yerdeki tüketici hakem heyetine, sınırın üstündeki uyuşmazlıklar için tüketici mahkemesine başvurabilirsiniz (6502 sayılı Kanun m.68 ve m.73). Dava açmadan önce arabulucuya başvurmanız gerekebilir (m.73/A). Hakem heyetine e-Devlet üzerindeki Tüketici Bilgi Sistemi (TÜBİS) ile de başvurabilirsiniz.',
];

const COMPANY_LINES = [
  'Unvan: {unvan}',
  'Adres: {adres}',
  'MERSİS numarası: {mersis}',
  'Vergi dairesi ve numarası: {vergiDairesi}, {vergiNo}',
  'Telefon: {telefon}',
  'E-posta: {eposta}',
  'KEP adresi: {kep}',
  'Seyahat acentası belge numarası: {acenteBelgeNo}',
];

const NO_WITHDRAWAL_DATED = 'Konaklama, araç kiralama ve belirli bir tarihte ya da dönemde yapılması gereken boş zaman hizmetlerinde 14 günlük cayma hakkı yoktur (Mesafeli Sözleşmeler Yönetmeliği m.15/1-g). İptal ve iade, ödemeden önce gösterilen iptal koşuluna göre yapılır.';
const NO_WITHDRAWAL_TRANSPORT = 'Uçak ve otobüs gibi yolcu taşıma hizmetlerine Mesafeli Sözleşmeler Yönetmeliği uygulanmaz (m.2/2-h). Yalnız hizmetin temel niteliklerini, satıcı ve aracı bilgisini ve vergiler dahil toplam fiyatı bildirme yükümlülüğü ile ilave ödemeler için açık onay kuralı (m.19) geçerlidir. Bu nedenle 14 günlük cayma hakkı yoktur. İptal ve iade, taşıyıcının kuralına ve ödemeden önce gösterilen iptal koşuluna göre yapılır.';

/** Why there is no 14 day withdrawal right for this item. */
export function noWithdrawalText(vertical: string): string {
  if (vertical === 'TOUR') return NO_WITHDRAWAL_TOUR;
  return vertical === 'FLIGHT' || vertical === 'BUS' ? NO_WITHDRAWAL_TRANSPORT : NO_WITHDRAWAL_DATED;
}

const NO_WITHDRAWAL_TOUR = 'Paket turlar Mesafeli Sözleşmeler Yönetmeliği kapsamı dışındadır (m.2/2-f), 14 günlük cayma hakkı yoktur. Paket Tur Sözleşmeleri Yönetmeliği uygulanır: turdan önce sözleşmeyi feshedebilir veya yerinize başkasını gönderebilirsiniz (m.15, m.16). Turun başlamasından en az 30 gün önceki fesihte yasal vergi ve harçlar dışında kesinti yapılmaz, daha geç fesihte yalnız turun iptal koşulunda yazan kesinti yapılabilir.';

const CAR_CANCEL_TEXT = 'Araç kiralamada Waylo\'nun kuralı geçerlidir: teslim saatinden 24 saat öncesine kadar ücretsiz iptal, sonrasında iade yapılmaz, araç teslim alındıktan sonra iptal yapılamaz. Ehliyetiniz incelemedeyken verdiğiniz siparişte ehliyet süresinde onaylanmazsa araç ücretsiz iptal edilir ve tutarın tamamı iade edilir.';
const FLIGHT_CANCEL_TEXT = 'Uçuşlar iki türdür. Waylo\'nun kendi uçuşlarında kalkıştan 24 saat öncesine kadar ücretsiz iptal yapılır, online check-in yapıldıktan sonra iptal yapılamaz. Duffel üzerinden alınan havayolu biletlerinde havayolunun ücret kuralları geçerlidir. Waylo hizmet bedeli müşterinin iptalinde iade edilmez, havayolu veya Waylo uçuşu iptal ederse iade edilir.';
const CAR_TERMS_MISSING = 'Depozito, kilometre sınırı ve ek kilometre ücreti: sipariş sayfasında ve teslimde firma tarafından gösterilir.';
const TOUR_INSURANCE_TEXT = 'Sigorta: acente poliçe bilgisini henüz girmedi. Zorunlu paket tur sigortasının (1618 sayılı Kanun m.12) şirketini ve poliçe numarasını ödemeden önce acenteden isteyebilirsiniz.';
/** TOUR-TRUST-CONTRACT 1: general page line; the order's own contract names the policy (ContractItemFacts.tourInsurance). */
const TOUR_INSURANCE_GENERAL = 'Zorunlu paket tur sigortası (1618 sayılı Kanun m.12): acentenin sigorta şirketi, poliçe numarası ve poliçenin süresi turun sayfasında ve siparişinizde yazar. Sigorta, acentenin iflası dahil, taahhüt edilen hizmetlerin verilmemesi veya taahhüt edildiği gibi verilmemesinden doğan sorumluluğu en az tur bedeli kadar karşılar.';
/** Tours (DECISIONS-3112 section 8): only what the software does. */
const TOUR_MIN_TEXT = 'Bir kalkışın en az katılımcı sayısı olabilir. Bu sayı turun sayfasında ve sepette, karar günü (hareketten 20 gün önce) turun sayfasında yazar. Ödenmiş yer sayısı bu sayıya ulaşınca kalkış kendiliğinden kesinleşir. Karar gününe kadar ulaşılmazsa ertesi günden itibaren kalkışa yeni satış yapılmaz ve acente turu yine de yapmaya ya da iptal etmeye karar verir. Acente iptal ederse ödediğiniz tutarın tamamı, kullandığınız indirim ve puanlar dahil, ödemeyi yaptığınız karta iade edilir ve iptal size e-postayla bildirilir (Paket Tur Sözleşmeleri Yönetmeliği m.5/1-f, m.14/1-d).';
const TOUR_DATA_TEXT = 'Katılımcıların adı ve soyadı, kimlik türü ve numarası, uyruğu, doğum tarihi, 18 yaşından küçüklerde veli veya vasinin adı ve telefonu, yetişkinin isteğe bağlı verdiği cep telefonu ve siparişin iletişim e-postası, yalnız o kalkışın katılımcı listesinde acenteye ve rehberine gösterilir.';
const TOUR_VOUCHER_TEXT = 'Siparişteki QR kodu hareket günü acente okutur. Tutar, QR kod okutulduğunda ya da hareket zamanı geçtiğinde acenteye aktarılır.';
const CAR_RETURN_TEXT = 'Araç dönüşünde firma dönüş kaydını yapar: dönüş zamanı, kilometre, yakıt, hasar durumu, not, fotoğraflar ve varsa ek bedeller. Kaydı sipariş sayfanızda görürsünüz ve itiraz edebilirsiniz. İtirazınız firmaya ve Waylo operasyon ekibine iletilir, destek sayfanızda bir talep olarak izlenir.';
const FLIGHT_CHILD_TEXT = 'Waylo\'nun kendi uçuşlarında 2-17 yaş çocuklar yetişkin fiyatından %25 indirimli öder, kucakta seyahat eden 2 yaşından küçük bebek ücretsizdir. Hizmet bedeli koltukta oturan her yolcu için alınır, kucaktaki bebek için alınmaz. Havayolundan alınan biletlerde çocuk ve bebek fiyatını havayolu belirler.';
const GROUP_TEXT = 'Arama formlarının sınırını aşan gruplar Kurumsal sayfasındaki formla teklif isteyebilir. Talebi Waylo operasyon ekibi inceler, teklif hazır olduğunda e-postayla haber verilir ve teklif, geçerlilik süresiyle birlikte talebin sayfasında gösterilir. Yüklenen yolcu listesi şifreli saklanır ve son seyahat gününden 30 gün sonra silinir.';
const INVOICE_TEXT = 'Ödeme ekranında bireysel veya kurumsal fatura bilgisi girebilirsiniz. Kurumsal faturada şirket unvanı, vergi dairesi, vergi numarası, adres ve e-posta istenir. Faturayı Waylo değil, hizmeti satan firma düzenler.';
const POINTS_TEXT = 'Puanlar Waylo siparişlerinde kullanılır. Bir kalem iptal edilirse o kalemde kullandığınız puan iade edilen tutar oranında size geri verilir, o kalemle kazandığınız puan geri alınır.';

export const LEGAL_PAGES: LegalPage[] = [
  {
    slug: 'gizlilik',
    title: 'Gizlilik ve KVKK aydınlatma metni',
    sections: [
      {
        title: 'Veri sorumlusu',
        body: [
          'Kişisel verileriniz 6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) m.10 gereği bu metinde anlatıldığı gibi işlenir. Veri sorumlusu Waylo hizmetini sunan şirkettir.',
          ...COMPANY_LINES.slice(0, 3), 'E-posta: {eposta}', 'KEP adresi: {kep}',
        ],
      },
      {
        title: 'Hangi verileri hangi amaçla işliyoruz',
        body: [
          'Hesap: ad, soyad, e-posta adresi ve şifrenizin geri çevrilemeyen özeti. Google ile girişi seçerseniz Google hesabınızın kimliği ve e-posta adresi. Amaç hesabınızı açmak, girişinizi doğrulamak ve size sipariş bildirimleri göndermektir.',
          'Rezervasyon: otelde misafir adı ve kişi sayısı; uçuşta yolcuların adı, soyadı, doğum tarihi, cinsiyeti, iletişim bilgileri ve gerektiğinde pasaport bilgileri; otobüste yolcuların adı, soyadı, cinsiyeti, doğum tarihi, koltuğu, T.C. kimlik numarası (yabancı yolcularda pasaport numarası ve uyruk), 18 yaşından küçük yolcularda velinin veya vasinin adı ve telefonu, iletişim bilgileri; turda katılımcıların kimlik bilgileri ve doğum tarihi (18 yaşından küçüklerde veli veya vasi bilgisi); araç kiralamada sürücü bilgileri ve profilinizde varsa telefon numaranız (kiralama firması bunu yalnız kiralama süresince ve dönüşten sonraki 3 gün görür). Kurumsal faturada şirket unvanı, vergi dairesi, vergi numarası, adres ve e-posta. Amaç rezervasyonu yapmak, faturayı düzenleyecek tarafa iletmek ve hizmeti sağlayan firmaya iletmektir.',
          'Araç dönüşü: firmanın kaydettiği dönüş kaydı (dönüş zamanı, kilometre, yakıt, hasar durumu, not, fotoğraflar, ek bedeller) ve sizin itirazınız. Amaç kiralamanın kapatılması ve olası uyuşmazlığın kaydıdır.',
          SPECIAL_REQUEST_PRIVACY_TEXT,
          'Tur katılımı: turu düzenleyen acentenin rehberi kalkış günü her katılımcı için "Geldi" veya "Gelmedi" kaydeder (kim, ne zaman). Amaç turun yürütülmesi ve katılımcıların sayılmasıdır. Kayıt ödemeyi, iadeyi ve hak edişi etkilemez ve yalnız o acente ile Waylo görür.',
          'Tur katılımcı listesi: katılımcıların kimlik bilgileri, doğum tarihi, veli bilgileri, isteğe bağlı cep telefonu ve siparişin iletişim bilgileri turun son gününden 30 gün sonra silinir. Acentenin kaydı için yalnız ad soyad, yaş ve oda bilgisi kalır. İadesi süren bir siparişte silme iade bitince yapılır.',
          'Grup talepleri: talep bilgileri ve yüklenen yolcu listesi. Yolcu listesi şifreli saklanır, ekranlarda maskeli gösterilir ve son seyahat gününden 30 gün sonra silinir.',
          'Yasal onay: ödeme öncesi ön bilgilendirme formu ve mesafeli satış sözleşmesi onayınız, metnin sürümü, zamanı ve kanalı (web veya uygulama) ile kaydedilir. Amaç sözleşmenin kurulduğunu ispat edebilmektir.',
          'Ehliyet: ehliyetin ön ve arka yüzünün fotoğrafı, ehliyeti veren ülke, yabancı ehliyette isteğe bağlı üçüncü dosya (tercüme veya uluslararası sürücü belgesi) ve ehliyet bilgileri. Amaç araç kiralamadan önce ehliyetin geçerliliğini kontrol etmektir. Fotoğrafları yalnız siz ve Waylo yetkilileri görür, ehliyet kaydınızı hesabınızdan silebilirsiniz.',
          'Ödeme ve fatura: ödeme tutarları, ödeme durumu ve ödeme kuruluşunun istediği fatura bilgileri (telefon, adres, il). Kart bilgilerinizi ödeme kuruluşunun sayfasına girersiniz, Waylo kart numaranızı görmez ve saklamaz.',
          'Hesabınızdaki diğer kayıtlar: destek talepleri ve yazışmalar, değerlendirmeler, favoriler, fiyat alarmları, arkadaş listesi ve bölüşülen ödemeler, puan hareketleri. Mobil uygulamada bildirim gönderebilmek için cihazınızın bildirim anahtarı.',
          'Bu veriler sözleşmenin kurulması ve ifası (KVKK m.5/2-c), yasal yükümlülükler (m.5/2-ç), bir hakkın tesisi ve korunması (m.5/2-e) ve hizmetin güvenliği gibi meşru menfaatler (m.5/2-f) sebebiyle işlenir. Hangi verinin hangi sebebe dayandığı avukat onayıyla kesinleşecektir.',
          'Waylo pazarlama amaçlı ticari ileti göndermez ve bunun için izin istemez. Fiyat alarmı yalnız sizin kurduğunuz alarm için bildirim gönderir.',
        ],
      },
      {
        title: 'Verileri nasıl topluyoruz',
        body: ['Verilerinizi web sitesindeki ve mobil uygulamadaki formlara girdiğinizde elektronik ortamda topluyoruz. Ödeme sonucu ödeme kuruluşundan, uçuş bileti bilgileri Duffel ve havayolundan gelir.'],
      },
      {
        title: 'Kimlere aktarıyoruz',
        body: [
          'Rezervasyonun ilgili olduğu otele, araç kiralama firmasına, otobüs firmasına veya turu düzenleyen seyahat acentesine, yalnız o rezervasyonun bilgilerini.',
          TOUR_DATA_TEXT,
          'Duffel üzerinden alınan havayolu biletlerinde Duffel Technology Ltd. (Birleşik Krallık) ve ilgili havayoluna. Waylo\'nun kendi uçuşlarında bilgiler Duffel\'e gitmez. Bu bir yurt dışına aktarımdır ve KVKK m.9 hükümlerine göre yapılır.',
          'Ödeme için ödeme kuruluşuna (iyzico), e-posta gönderimi için e-posta hizmeti sağlayıcısına, mobil bildirimler için Expo bildirim hizmetine, Google ile girişte Google\'a, sitedeki haritalar için harita sağlayıcısına (OpenFreeMap). Haritalar açıldığında harita sağlayıcısı IP adresinizi ve görüntülenen bölgeyi görür.',
          'Sunucu altyapısı: {barindirma}.',
          'Kanunen yetkili kamu kurum ve kuruluşlarına, talep ettiklerinde ve yalnız kanunun öngördüğü ölçüde.',
          'Yurt dışında bulunan alıcılara aktarımın hangi KVKK m.9 güvencesine dayandığı avukat onayıyla kesinleşecektir.',
        ],
      },
      {
        title: 'Ne kadar saklıyoruz',
        body: [
          'Süresi dolan veya kapatılan oturum anahtarları 7 gün sonra silinir.',
          'Özel istek metni, diğer misafir adları ve firmanın notu hizmet bittikten 30 gün sonra silinir. Sipariş iptal edilir veya ödeme süresi dolarsa en geç ertesi gün silinir.',
          'Otellerin kendi girdiği telefon ve resepsiyon rezervasyonlarında misafir adı, telefonu ve not yalnız o otele gösterilir ve çıkıştan 30 gün sonra silinir.',
          'Hesabınızı sildiğinizde adınız ve e-posta adresiniz hesaptan kaldırılır, giriş yapılamaz. Siparişler ve ödeme kayıtları yasal saklama yükümlülükleri için kalır: [Süre belirlenecek].',
          `Hesap, rezervasyon, yolcu, ödeme, destek ve diğer kayıtlar: ${RETENTION_TBD}. Süre dolduğunda veriler silinir, yok edilir veya anonim hale getirilir.`,
        ],
      },
      {
        title: 'Haklarınız',
        body: [
          'KVKK m.11 gereği verilerinizin işlenip işlenmediğini öğrenme, bilgi isteme, işleme amacını öğrenme, aktarıldığı kişileri bilme, eksik veya yanlış verinin düzeltilmesini, şartları varsa silinmesini isteme, bu işlemlerin aktarılan kişilere bildirilmesini isteme, otomatik analizle aleyhinize bir sonuç çıkmasına itiraz etme ve zararınızın giderilmesini isteme haklarına sahipsiniz.',
          'Başvurunuzu destek sayfasından, {eposta} adresine veya {kep} KEP adresine iletebilirsiniz. Başvurunuz en geç 30 gün içinde ücretsiz yanıtlanır (KVKK m.13). Yanıt sizi tatmin etmezse Kişisel Verileri Koruma Kuruluna şikâyette bulunabilirsiniz (m.14).',
        ],
      },
    ],
  },
  {
    slug: 'kullanim-kosullari',
    title: 'Kullanım koşulları',
    sections: [
      {
        title: 'Waylo nedir',
        body: [
          'Waylo; otel, uçak bileti, otobüs bileti, araç kiralama ve seyahat acentelerinin paket turlarını tek bir yerde aramanızı, sepete eklemenizi ve ödemenizi sağlayan bir platformdur. Hizmetin kendisini otel, havayolu, otobüs firması, araç kiralama firması veya seyahat acentesi sağlar. Her kalemde kimin sağladığı ödemeden önce gösterilir.',
          'Platformu sunan şirket: {unvan}, {adres}, MERSİS {mersis}.',
        ],
      },
      {
        title: 'Hesap',
        body: [
          'Sipariş vermek için bir hesap açmanız ve e-posta adresinizi doğrulamanız gerekir. Hesap bilgilerinizin doğru olmasından ve şifrenizin gizliliğinden siz sorumlusunuz.',
          'Hesabınızı hesap ayarlarından silebilirsiniz. Bir işletmenin tek sahibiyseniz önce başka bir sahip eklemeniz gerekir.',
        ],
      },
      {
        title: 'Fiyat, ödeme ve sepet',
        body: [
          'Gösterilen fiyatlara vergiler dahildir. Uçuşlarda Waylo hizmet bedeli ayrı satırda gösterilir. Kesin tutar satın alırken hizmeti sağlayan firmadan alınır ve ödemeden önce siparişte gösterilir.',
          CAR_EXTRA_CHARGES_TEXT,
          'Sepetteki kalemleri tek ödemeyle alırsınız, ama her kalem ayrı bir hizmettir: kendi sağlayıcısı, kendi fiyatı ve kendi iptal koşulu vardır. Ödenmeyen sipariş süresi dolunca düşer.',
          `Ödemeyi ödeme kuruluşunun sayfasında yaparsınız. ${WAYLO_ROLE_TEXT}`,
          'Hesabı bölüştürürseniz her kişi kendi payını öder ve kendi payı için ön bilgilendirme formunu ve sözleşmeyi onaylar. Payını ödemeyen kişi olursa sipariş süresi dolunca ödenen paylar iade edilir.',
          FLIGHT_CHILD_TEXT,
          INVOICE_TEXT,
        ],
      },
      {
        title: 'Paket turlar',
        body: [
          'Turları, turun sayfasında adı ve TÜRSAB belge numarası yazan seyahat acentesi düzenler. Waylo satışa aracılık eder ve ödemeyi alır. Turlara mesafeli satış sözleşmesi değil, "Paket tur bilgi formu ve sözleşmesi" uygulanır. Sepetinizde tur varsa ödemeden önce bu belgeleri onaylarsınız.',
          'Her katılımcı için ad, soyad, kimlik bilgisi ve doğum tarihi girilir. Hareket günü 18 yaşından küçük katılımcılar için veli veya vasi bilgisi gerekir. Turun yaş sınırı varsa sayfasında yazar.',
          TOUR_MIN_TEXT,
          TOUR_DATA_TEXT,
          TOUR_VOUCHER_TEXT,
        ],
      },
      {
        title: 'Araç kiralama',
        body: [
          'Araç kiralamak için ehliyetinizi hesabınıza yüklersiniz, Waylo ehliyeti inceler. Ehliyetiniz incelemedeyken de sipariş verebilirsiniz. Ehliyet süresinde onaylanmazsa araç ücretsiz iptal edilir ve tutarın tamamı iade edilir.',
          CAR_RETURN_TEXT,
        ],
      },
      { title: 'Grup talepleri', body: [GROUP_TEXT] },
      {
        title: 'Puanlar ve değerlendirmeler',
        body: [
          POINTS_TEXT,
          'Değerlendirmeyi yalnız hizmeti kullanmış müşteriler yazabilir. Değerlendirmeler Waylo tarafından incelenebilir, hakaret, kişisel veri veya reklam içerenler yayından kaldırılabilir.',
        ],
      },
      {
        title: 'Kullanım kuralları',
        body: ['Platformu başkası adına izinsiz rezervasyon yapmak, sahte bilgi girmek, sistemi aşırı yüklemek veya güvenliğini aşmaya çalışmak için kullanamazsınız. Bu durumda hesabınız kapatılabilir.'],
      },
      {
        title: 'Sorumluluk',
        body: ['Hizmetin kendisinden onu sağlayan firma sorumludur. Waylo, satışa aracılığından, ödemenin güvenle alınıp aktarılmasından ve ödemeden önce verdiği bilgilerin doğruluğundan sorumludur. Sorumluluğun sınırı avukat onayıyla kesinleşecektir.'],
      },
      { title: 'Uyuşmazlıklar', body: ['Bu koşullara Türk hukuku uygulanır.', ...COMPLAINT_TEXT] },
      { title: 'Değişiklikler', body: ['Koşullar değişirse yeni metin bu sayfada yayımlanır. Verilmiş siparişlere, siparişi verdiğiniz andaki metin uygulanır.'] },
    ],
  },
  {
    slug: 'on-bilgilendirme',
    title: 'Ön bilgilendirme formu',
    sections: [
      {
        title: 'Bu form ne işe yarar',
        body: [
          '6502 sayılı Kanun m.48 ve Mesafeli Sözleşmeler Yönetmeliği m.5 gereği, ödeme yapmadan önce aşağıdaki bilgileri okumanız gerekir. Bu sayfa genel metindir. Siparişinize özel form, ödeme ekranındaki bağlantıda siparişinizin kalemleri, fiyatları ve iptal koşullarıyla birlikte açılır.',
        ],
      },
      { title: 'Aracı hizmet sağlayıcı', body: [WAYLO_ROLE_TEXT, ...COMPANY_LINES] },
      {
        title: 'Hizmeti sağlayan',
        body: ['Her kalemi sağlayan firma (otel, havayolu, otobüs firması, araç kiralama firması, seyahat acentesi), adı ve bilindiğinde belge numarası ile siparişte kalem kalem gösterilir. Bilgisi henüz olmayan alanlarda "eklenecek" yazar.', 'Siparişinizde tur varsa tur için bu form değil, "Paket tur bilgi formu ve sözleşmesi" geçerlidir. Siparişe özel belgede ikisi birlikte yer alır.'],
      },
      {
        title: 'Hizmetin temel nitelikleri ve fiyat',
        body: [
          `Kalemin tarihi, yeri, kişi sayısı ve içeriği siparişte yazar. Fiyata vergiler dahildir, vergi kırılımı ve varsa hizmet bedeli ayrı satırda gösterilir. Toplam tutar ödeme ekranında yazan tutardır. ${NO_LATER_CHARGE}`,
          CAR_EXTRA_CHARGES_TEXT,
          'Ödeme, ödeme kuruluşunun güvenli sayfasında kartla bir kerede yapılır. Hesap bölüştürüldüyse her kişi kendi payını öder.',
        ],
      },
      { title: 'Cayma hakkı', body: [NO_WITHDRAWAL_DATED, NO_WITHDRAWAL_TRANSPORT, 'Seyahat acentelerinin paket turları için ayrı "Paket tur bilgi formu ve sözleşmesi" geçerlidir.'] },
      { title: 'İptal ve iade', body: ['Her kalemin iptal koşulu ödemeden önce tarih ve saatiyle gösterilir. Ayrıntılar İptal ve iade sayfasındadır.'] },
      { title: 'Şikâyet ve başvuru yolları', body: COMPLAINT_TEXT },
    ],
  },
  {
    slug: 'mesafeli-satis',
    title: 'Mesafeli satış sözleşmesi',
    sections: [
      {
        title: 'Taraflar',
        body: [
          'Tüketici: siparişi veren ve ödeyen Waylo hesabı sahibi. Hesap bölüştürüldüyse her ödeyen kendi payı kadar taraftır.',
          'Hizmeti sağlayan: siparişte kalem kalem yazan otel, havayolu, otobüs firması veya araç kiralama firması.',
          'Siparişteki turlar bu sözleşmenin konusu değildir, onlara "Paket tur bilgi formu ve sözleşmesi" uygulanır.',
          'Aracı hizmet sağlayıcı: {unvan}, {adres}, MERSİS {mersis}, {eposta}.',
        ],
      },
      { title: 'Konu', body: ['Sözleşmenin konusu, siparişte yazan hizmetlerin mesafeli olarak satışı ve tarafların hak ve yükümlülükleridir (6502 sayılı Kanun m.48, Mesafeli Sözleşmeler Yönetmeliği).'] },
      { title: 'Bedel ve ödeme', body: ['Bedel, ödeme ekranında ve sipariş belgesinde yazan vergiler dahil toplam tutardır. Waylo ödemeyi ödeme kuruluşu aracılığıyla alır.', WAYLO_ROLE_TEXT, CAR_EXTRA_CHARGES_TEXT] },
      { title: 'Hizmetin sunulması', body: ['Hizmet, siparişte yazan tarih ve yerde, hizmeti sağlayan tarafından sunulur. Rezervasyon kodu veya QR kod sipariş sayfasında yer alır, onay e-postası siparişe ve bu sözleşmeye bağlantı içerir.'] },
      { title: 'Cayma hakkı', body: [NO_WITHDRAWAL_DATED, NO_WITHDRAWAL_TRANSPORT] },
      { title: 'İptal ve iade', body: ['İptal ve iade, kalemin ödemeden önce gösterilen iptal koşuluna göre yapılır. Sağlayıcı hizmeti sunamazsa ödediğiniz tutar iade edilir.'] },
      { title: 'Uyuşmazlıklar', body: COMPLAINT_TEXT },
      {
        title: 'Yürürlük',
        body: ['Sözleşme, ödeme ekranında onay kutusunu işaretleyip ödemeyi tamamladığınızda kurulur. Onayınız sipariş, kullanıcı, metin sürümü, zaman ve kanal (web veya uygulama) ile kaydedilir. Sözleşmenin siparişe özel hali sipariş sayfasında ve onay e-postasındaki bağlantıda her zaman açılır ve yazdırılabilir.'],
      },
    ],
  },
  {
    slug: 'iptal-iade',
    title: 'İptal ve iade',
    sections: [
      {
        title: 'İptal koşulu',
        body: [
          'Her kalemin iptal koşulu ödemeden önce sepet ve siparişte, ödemeden sonra sipariş sayfasında ve onay e-postasında tarih ve saatiyle yazar. Saatler Türkiye saatidir.',
          'Otelde koşulu otelin seçtiği kural belirler: belirli bir tarihe kadar ücretsiz iptal ya da iade edilmez.',
          CAR_CANCEL_TEXT,
          'Otobüste kalkıştan belirli bir süre öncesine kadar tam iade yapılır. Sonrasında kalkışa kadar iptalde 6 ay geçerli açık bilet verilir, kalkıştan sonra iptal yapılamaz.',
          FLIGHT_CANCEL_TEXT,
          'Turda acentenin belirlediği iptal koşulu geçerlidir: hareketten belirli gün (1 ile 30 gün arası) öncesine kadar ücretsiz iptal, sonrasında yalnız Paket Tur Sözleşmeleri Yönetmeliği m.16\'nın izin verdiği kesinti yapılır. Acente turu iptal ederse ödediğiniz tutarın tamamı iade edilir.',
          TOUR_MIN_TEXT,
        ],
      },
      {
        title: 'Nasıl iptal edilir',
        body: ['Siparişi veya tek bir kalemi sipariş sayfasından iptal edebilirsiniz. İptalden önce iade edilecek tutar gösterilir, onayınızla iptal yapılır.'],
      },
      {
        title: 'İade',
        body: [
          'İade, ödemeyi yaptığınız karta ödeme kuruluşu üzerinden aynı anda başlatılır ve e-postayla bildirilir. Tutarın kartınıza yansıması bankanıza göre birkaç iş günü sürebilir.',
          'Hesap bölüştürüldüyse her ödeyene kendi payı oranında iade yapılır.',
          'Hizmete gitmezseniz ve iptal etmezseniz, hizmet zamanı geçtiğinde tutar sağlayıcıya aktarılır ve iade yapılmaz.',
          POINTS_TEXT,
        ],
      },
      { title: 'Cayma hakkı', body: [NO_WITHDRAWAL_DATED, NO_WITHDRAWAL_TRANSPORT, NO_WITHDRAWAL_TOUR] },
    ],
  },
  {
    slug: 'cerezler',
    title: 'Çerezler ve tarayıcı depolama',
    sections: [
      {
        title: 'Çerez kullanıyor muyuz',
        body: [
          'Waylo web sitesi yalnız siz bir seçim yaptığınızda iki çerez yerleştirir: dil seçiminiz için "waylo_lang" ve gösterim para birimi seçiminiz için "waylo_currency". İkisi de yalnız bu seçimi hatırlamak içindir ve 1 yıl saklanır. Seçimi değiştirdiğinizde güncellenir, tarayıcı ayarlarından silebilirsiniz.',
          'Reklam, ziyaretçi analizi veya takip aracı kullanılmaz. Bu çerezler sizin istediğiniz bir seçimi hatırladığı için ayrıca çerez tercihi sorulmaz. Bu durum değişirse önce bu metin ve tercih seçeneği eklenir.',
        ],
      },
      {
        title: 'Tarayıcıda sakladıklarımız',
        body: [
          'Siteyi çalıştırmak için tarayıcınızın depolama alanına (localStorage, sessionStorage) şunları yazarız: oturum bilgileriniz ("Beni hatırla" seçiliyse tarayıcı kapansa da kalır, seçili değilse tarayıcı kapanınca silinir), sepetiniz, son aramalarınız, son baktığınız oteller, seyahat planınız, tema tercihiniz ve bildirimleri son görme zamanınız.',
          'Bu bilgiler sizin cihazınızda kalır. Çıkış yaptığınızda oturum bilgileri silinir. Hepsini tarayıcı ayarlarından silebilirsiniz.',
          'Mobil uygulama aynı amaçlarla cihazınızın kendi depolama alanını kullanır.',
        ],
      },
      {
        title: 'Üçüncü taraflar',
        body: ['Haritalı sayfalarda harita görüntüleri harita sağlayıcısından (OpenFreeMap) yüklenir, sağlayıcı IP adresinizi ve görüntülenen bölgeyi görür. Ödeme sayfası ödeme kuruluşunun sitesindedir ve kendi çerez kuralları geçerlidir.'],
      },
    ],
  },
  {
    slug: 'hakkimizda',
    title: 'Hakkımızda',
    sections: [
      {
        title: 'Waylo',
        body: [
          'Waylo; otel, uçuş, otobüs, araç kiralama ve seyahat acentelerinin paket turlarını tek sepette bir araya getiren bir seyahat platformudur. Seyahatinizi planlar, kalemleri tek ödemeyle alır, isterseniz hesabı arkadaşlarınızla bölüşürsünüz.',
          'Oteller, otobüs firmaları, araç kiralama firmaları ve seyahat acenteleri Waylo İşletme ile kendi ürünlerini yayımlar. Uçuşların bir kısmı Waylo\'nun kendi uçuşlarıdır, havayolu biletleri Duffel üzerinden alınır.',
        ],
      },
      { title: 'Şirket bilgileri', body: [...COMPANY_LINES, 'ETBİS kayıt numarası: {etbis}'] },
    ],
  },
  {
    slug: 'iletisim',
    title: 'İletişim',
    sections: [
      {
        title: 'Bize ulaşın',
        body: [
          'Siparişinizle ilgili sorular için en hızlı yol hesabınızdaki destek sayfasıdır. Talebiniz siparişinize bağlanır ve yanıtı aynı yerde görürsünüz.',
          'Telefon: {telefon}', 'E-posta: {eposta}', 'KEP adresi: {kep}', 'Adres: {adres}',
        ],
      },
      { title: 'Kişisel veri başvuruları', body: ['KVKK m.11 kapsamındaki başvurularınızı destek sayfasından, {eposta} adresine veya {kep} KEP adresine iletebilirsiniz.'] },
      { title: 'Şikâyet ve başvuru yolları', body: COMPLAINT_TEXT },
    ],
  },
  {
    slug: 'paket-tur',
    title: 'Paket tur bilgi formu ve sözleşmesi',
    sections: [
      {
        title: 'Kapsam',
        body: [
          'Bu metin, seyahat acentelerinin Waylo üzerinden sattığı paket turlar içindir. Paket tura 6502 sayılı Kanun m.51 ve Paket Tur Sözleşmeleri Yönetmeliği uygulanır. Mesafeli Sözleşmeler Yönetmeliği paket turlara uygulanmaz (m.2/2-f).',
          'Paket turu düzenleyen taraf, turun sayfasında ve siparişte adı ve TÜRSAB belge numarasıyla yazan seyahat acentesidir. Waylo satışa aracılık eder ve ödemeyi alır.',
          'Otel ve ulaşımın sepette ayrı ayrı alınması paket tur sayılıp sayılmayacağı avukat görüşüyle kesinleşecektir. Bu metin yalnız acentenin paket tur olarak yayımladığı turlar için geçerlidir.',
        ],
      },
      {
        title: 'Ön bilgilendirme (Yönetmelik m.5)',
        body: [
          'Sözleşmeden önce turun sayfasında ve siparişte şunlar gösterilir: acentenin adı ve TÜRSAB belge numarası, turun başlangıç ve bitiş tarihi, buluşma noktası, gün gün program, fiyata dahil olan ve olmayan hizmetler, yetişkin ve çocuk sayısı, vergiler dahil toplam fiyat ve iptal koşulu.',
          TOUR_INSURANCE_GENERAL,
          'Turun özelliğine göre pasaport, vize, yaş ve sağlık şartlarını acente bildirir.',
          'Bu bilgiler acente için bağlayıcıdır. Sözleşme kurulduktan sonra ancak sizin ve acentenin açık mutabakatıyla değiştirilebilir.',
        ],
      },
      {
        title: 'Sözleşme (Yönetmelik m.6)',
        body: [
          'Taraflar: siz (katılımcı), paket tur düzenleyicisi acente ve aracı olarak Waylo, {unvan}.',
          'Sözleşme, ödemeden önce onay kutusunu işaretleyip ödemeyi tamamladığınızda kurulur ve sipariş sayfasından her zaman indirilebilir. Onayınız metin sürümü, zaman ve kanal ile kaydedilir.',
          'Katılımcıların bilgileri yalnız turun düzenlenmesi için acenteye aktarılır.',
          TOUR_DATA_TEXT,
        ],
      },
      {
        title: 'Fiyat ve değişiklikler (Yönetmelik m.9, m.10)',
        body: [
          'Fiyat, ödeme ekranında yazan vergiler dahil tutardır.',
          'Fiyat ancak şu şartların hepsi varsa değiştirilebilir: fiyatın değişebileceği sözleşmede açıkça yazar, değişikliğin gerekçesi ve hesabı hareket tarihinden en az 20 gün önce size yazılı olarak veya kalıcı veri saklayıcısıyla bildirilir ve değişiklik sözleşme bedelinin yüzde beşini geçmez. Sebep yalnız şunlardan biri olabilir: bedeli döviz olarak belirlenen yurt dışı turlarda döviz kurundaki olağandışı değişiklik, yakıt giderlerindeki olağandışı değişiklik, liman ve havaalanı gibi yerlerde alınan vergi, resim ve harçlardaki değişiklik (Yönetmelik m.9).',
          'Acente turdan önce, sizden kaynaklanmayan bir sebeple sözleşmenin önemli bir unsurunu değiştirirse veya fiyatı bu sebepler dışında değiştirirse bu esaslı değişikliktir ve size hemen bildirilir. Değişikliği kabul edebilirsiniz. Kabul etmediğinizi acenteye yazılı olarak veya kalıcı veri saklayıcısıyla bildirirseniz şunlardan birini seçebilirsiniz: acentenin önerdiği eşit veya daha yüksek değerde başka bir tura ek bedel ödemeden katılmak, fiyat farkı size iade edilerek daha düşük değerde bir tura katılmak ya da tazminat ödemeden sözleşmeden dönmek. Sözleşmeden dönerseniz ödediğiniz tutarın tamamı, bildiriminizin acenteye ulaşmasından itibaren en geç 14 gün içinde kesintisiz iade edilir (Yönetmelik m.10).',
        ],
      },
      {
        title: 'Turun iptali ve fesih (Yönetmelik m.11, m.16)',
        body: [
          'Acente turu sizden kaynaklanmayan bir sebeple turdan önce iptal ederse esaslı değişiklikteki seçimlik haklarınızı kullanabilirsiniz (Yönetmelik m.11). Waylo\'da acentenin iptalinde ödediğiniz tutarın tamamı karta iade edilir. Başka bir tura katılmak isterseniz destek sayfasından yazın.',
          'Siz sözleşmeyi turdan önce istediğiniz zaman, acenteye yazılı olarak veya kalıcı veri saklayıcısıyla bildirerek feshedebilirsiniz. Waylo\'da bu bildirim sipariş sayfasındaki iptal ile yapılır.',
          'Turun başlamasından en az 30 gün önce feshederseniz, ödenmesi zorunlu vergi, harç ve benzeri yasal yükümlülükler dışında hiçbir kesinti yapılmaz.',
          'Daha geç feshederseniz yalnız sözleşmede, yani turun iptal koşulunda yazan kesinti yapılabilir.',
          'İade, fesih bildiriminizin acenteye ulaşmasından itibaren en geç 14 gün içinde ödemeyi yaptığınız karta yapılır.',
          'Turun başlamasına 30 günden az kala, gerekli tüm özeni göstermenize rağmen öngöremediğiniz ve engelleyemediğiniz bir durum veya mücbir sebep yüzünden feshederseniz, iptal koşulundaki kesinti uygulanmaz. Bu durumda yalnız ödenmesi zorunlu vergi, harç ve benzeri yasal yükümlülüklerden doğan masraflar ile üçüncü kişilere ödenmiş, belgelenebilen ve geri alınamayan bedeller düşülür, kalanı iade edilir (Yönetmelik m.16/4).',
          'Bu durumu destek sayfasından yazın ve durumu gösteren belgelerinizi ekleyin. Talebiniz acenteye iletilir.',
        ],
      },
      { title: 'En az katılımcı sayısı', body: [TOUR_MIN_TEXT] },
      {
        title: 'Devir (Yönetmelik m.15)',
        body: [
          'Tura katılamayacaksanız sözleşmeyi, tur için geçerli tüm şartları taşıyan birine devredebilirsiniz. Bunu turun başlamasından en az 7 gün önce acenteye yazılı olarak veya kalıcı veri saklayıcısıyla bildirmeniz gerekir. Waylo\'da bu bildirimi destek sayfasından yaparsınız.',
          'Kalan bedelden ve devrin doğurduğu ek masraflardan siz ve devralan kişi acenteye karşı birlikte sorumlusunuz. Bu masraflar makul olmalı ve acentenin katlandığı gerçek maliyeti aşmamalıdır (Yönetmelik m.15).',
        ],
      },
      {
        title: 'Eksik ifa ve sorumluluk (Yönetmelik m.12, m.13, m.14)',
        body: [
          'Tur sırasında fark ettiğiniz her eksikliği hemen hizmeti veren işletmeye veya acenteye bildirin. Destek sayfasından Waylo\'ya da yazabilirsiniz. Eksiklik giderilmezse bedelden indirim isteyebilirsiniz (Yönetmelik m.12/1).',
          'Tur başladıktan sonra acente önemli bir yükümlülüğünü yerine getiremezse, turun devamı için size ek maliyet getirmeyen eşdeğer bir düzenleme sunar ve vaat edilen ile verilen hizmet arasındaki farkı karşılar. Bu düzenlemeyi kabul etmeyip sözleşmeden dönebilirsiniz. O zaman ödemeleriniz en geç 14 gün içinde iade edilir, acente yalnız o ana kadar yararlandığınız hizmet oranında uygun bir bedel isteyebilir. Ayrıca sizi turun başladığı yere veya anlaştığınız başka bir yere ücretsiz götürür, zorunlu konaklama giderlerini karşılar (Yönetmelik m.12/2-4).',
          'Acente, sözleşmenin hiç veya gereği gibi yerine getirilmemesinden doğan zararınızdan, hizmeti veren işletmelerden kaynaklanan aykırılıklar dahil sorumludur. Boşa geçen tatil zamanı için de uygun bir tazminat isteyebilirsiniz. Acente; sizin kusurunuz, tura dahil olmayan üçüncü bir kişinin beklenmeyen ve önlenemez davranışı, mücbir sebep, tüm özene rağmen öngörülemeyen ve engellenemeyen bir olay ya da sözleşmede yazan sürede ve en az 20 gün önce bildirilen asgari katılımcı sayısına ulaşılamaması hallerinde sorumlu tutulamaz (Yönetmelik m.13, m.14).',
        ],
      },
      { title: 'Şikâyet ve başvuru yolları', body: COMPLAINT_TEXT },
    ],
  },
];

export function legalPage(slug: string): LegalPage | null {
  return LEGAL_PAGES.find((p) => p.slug === slug) ?? null;
}

/** Facts of one item for the seller box and the order documents; the caller computes the texts it already shows. */
export interface ContractItemFacts {
  vertical: string;
  title: string;
  /** who provides the service (hotel, airline, bus company, car company), null when unknown */
  provider?: string | null;
  /** the provider's licence or authorization number when the item has one */
  licence?: string | null;
  amountText: string;
  taxText?: string | null;
  feeText?: string | null;
  cancelText?: string | null;
  /** FLIGHT: 'DUFFEL' or 'INTERNAL'; only DUFFEL items name Duffel */
  supplier?: string | null;
  /** CAR: deposit, km limit and extra km fee lines */
  carTerms?: string[] | null;
  /** TOUR: the departure's minimum and decision day as written for the customer (tour-minimum departureMinimumLines) */
  tourMinimum?: string[] | null;
  /** TOUR: the policy line kept at the sale (tour-trust insuranceLine); absent on old orders, then the placeholder */
  tourInsurance?: string | null;
}

export interface ContractOrderFacts {
  orderId: string;
  createdText: string;
  totalText: string;
  items: ContractItemFacts[];
  /** split: the reader's own share, shown as the amount he accepts */
  shareText?: string | null;
}

const PROVIDER_LABEL: Record<string, string> = { HOTEL: 'Otel', FLIGHT: 'Taşıyıcı havayolu', BUS: 'Taşıyıcı otobüs firması', CAR: 'Araç kiralama firması', TOUR: 'Paket tur düzenleyicisi (seyahat acentesi)' };
const LICENCE_LABEL: Record<string, string> = { HOTEL: 'Turizm işletme belgesi no', FLIGHT: 'Belge no', BUS: 'Yetki belgesi no', CAR: 'Yetki belgesi no', TOUR: 'TÜRSAB belge no' };

/**
 * 6.5: the seller box lines of an item. Unknown values say "eklenecek", never a sample. tr: the screen's t() for the
 * labels of the box on the order and cart screens; the contract calls it without one and stays Turkish. The values (names,
 * numbers, the "eklenecek" marker that goat handles) are never translated.
 */
export function sellerBoxLines(i: { vertical: string; provider?: string | null; licence?: string | null; supplier?: string | null },
  tr: (text: string, values?: Readonly<Record<string, string | number>>) => string = (x, v) => (v ? x.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : x)): { label: string; value: string }[] {
  const provider = i.provider && i.provider.trim() ? i.provider.trim() : SELLER_MISSING;
  const licence = i.licence && i.licence.trim() ? i.licence.trim() : SELLER_MISSING;
  const lines = [{ label: tr('Hizmeti sağlayan ({role})', { role: tr(PROVIDER_LABEL[i.vertical] ?? 'Sağlayıcı') }), value: provider }];
  // D142: the customer never reads "Turizm işletme belgesi no: eklenecek"; an unknown licence number is left out
  // (tours keep the TÜRSAB line, the law asks for it on every package tour)
  if (licence !== SELLER_MISSING || i.vertical === 'TOUR') lines.push({ label: tr(LICENCE_LABEL[i.vertical] ?? 'Belge no'), value: licence });
  if (i.vertical === 'FLIGHT' && i.supplier === 'DUFFEL') lines.push({ label: tr('Bilet sağlayıcısı'), value: 'Duffel Technology Ltd.' });
  lines.push({ label: tr('Satışa aracılık eden'), value: 'Waylo, {unvan}' });
  lines.push({ label: tr('Acente belge no'), value: '{acenteBelgeNo}' });
  return lines;
}

/** 6.3: the order's own pre-information form and distance sales contract, as sections. */
export function orderContractSections(o: ContractOrderFacts): LegalSection[] {
  const verticals = [...new Set(o.items.map((i) => i.vertical))];
  const items: LegalSection[] = o.items.map((i, n) => ({
    title: `${n + 1}. ${i.title}`,
    body: [
      ...sellerBoxLines(i).map((l) => `${l.label}: ${l.value}`),
      `Tutar: ${i.amountText}`,
      ...(i.taxText ? [`Vergiler dahil: ${i.taxText}`] : []),
      ...(i.feeText ? [i.feeText] : []),
      ...(i.vertical === 'CAR' ? (i.carTerms && i.carTerms.length ? i.carTerms : [CAR_TERMS_MISSING]) : []),
      ...(i.vertical === 'TOUR' ? [...(i.tourMinimum ?? []), i.tourInsurance || TOUR_INSURANCE_TEXT] : []),
      `İptal koşulu: ${i.cancelText && i.cancelText.trim() ? i.cancelText : 'Ödemeden önce sipariş sayfasında gösterilir.'}`,
      noWithdrawalText(i.vertical),
    ],
  }));
  const docs = orderDocuments(verticals);
  const tourSection: LegalSection = {
    title: 'Paket tur sözleşmesi',
    body: [
      'Turlar için taraflar: siz (katılımcı), kalemde adı ve TÜRSAB belge numarası yazan seyahat acentesi (paket tur düzenleyicisi) ve aracı olarak Waylo.',
      'Tura 6502 sayılı Kanun m.51 ve Paket Tur Sözleşmeleri Yönetmeliği uygulanır. Turun programı, buluşma noktası, fiyata dahil olan ve olmayan hizmetler turun sayfasında ve siparişte yazar.',
      NO_WITHDRAWAL_TOUR,
      'Acente kalkışı iptal ederse ödediğiniz tutarın tamamı ödemeyi yaptığınız karta iade edilir.',
      'Katılımcıların adı, kimlik bilgileri, doğum tarihi, 18 yaşından küçüklerde veli veya vasi bilgisi ve iletişim bilgileri turun düzenlenmesi için acenteye aktarılır.',
      'Haklarınızın tamamı "Paket tur bilgi formu ve sözleşmesi" sayfasında yazar. Sözleşme, onay kutusunu işaretleyip ödemeyi tamamladığınızda kurulur. Onayınız metin sürümü, zaman ve kanal ile kaydedilir.',
    ],
  };
  const sellerLines = [WAYLO_ROLE_TEXT, ...COMPANY_LINES];
  return [
    docs.distance
      ? {
        title: 'Ön bilgilendirme formu',
        body: [
          `Sipariş ${o.orderId}, ${o.createdText}. Bu form 6502 sayılı Kanun m.48 ve Mesafeli Sözleşmeler Yönetmeliği m.5 gereği ödemeden önce okunmak içindir.${docs.tour ? ' Siparişteki turlar için aşağıdaki paket tur sözleşmesi geçerlidir.' : ''}`,
          ...sellerLines,
        ],
      }
      : {
        title: 'Paket tur bilgi formu',
        body: [`Sipariş ${o.orderId}, ${o.createdText}. Bu form Paket Tur Sözleşmeleri Yönetmeliği m.5 gereği ödemeden önce okunmak içindir.`, ...sellerLines],
      },
    ...items,
    {
      title: 'Toplam ve ödeme',
      body: [
        `Vergiler dahil toplam: ${o.totalText}. ${NO_LATER_CHARGE}`,
        ...(verticals.includes('CAR') ? [CAR_EXTRA_CHARGES_TEXT] : []),
        ...(o.shareText ? [`Sizin payınız: ${o.shareText}. Onayınız yalnız bu pay içindir.`] : []),
        'Ödeme ödeme kuruluşunun güvenli sayfasında kartla yapılır. Waylo kart numaranızı görmez.',
      ],
    },
    ...(docs.distance ? [{
      title: 'Mesafeli satış sözleşmesi',
      body: [
        `Taraflar: siz (tüketici), her kalemin yukarıda yazan sağlayıcısı ve aracı hizmet sağlayıcı olarak Waylo.${docs.tour ? ' Turlar bu sözleşmenin değil, aşağıdaki paket tur sözleşmesinin konusudur.' : ''}`,
        'Konu: yukarıdaki kalemlerin yazan tarih, yer ve fiyatla mesafeli satışı. Hizmeti, kalemde yazan sağlayıcı sunar.',
        ...verticals.filter((v) => v !== 'TOUR').map(noWithdrawalText).filter((t, n, all) => all.indexOf(t) === n),
        'İptal ve iade her kalemin yukarıdaki iptal koşuluna göre yapılır, iade ödemeyi yaptığınız karta yapılır.',
        'Sözleşme, onay kutusunu işaretleyip ödemeyi tamamladığınızda kurulur. Onayınız metin sürümü, zaman ve kanal ile kaydedilir.',
      ],
    }] : []),
    ...(docs.tour ? [tourSection] : []),
    { title: 'Şikâyet ve başvuru yolları', body: COMPLAINT_TEXT },
  ];
}
