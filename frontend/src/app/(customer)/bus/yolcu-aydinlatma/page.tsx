/** Bus passenger privacy notice (BUS-COMPLIANCE-CONTRACT.md section 3.2), linked from the KVKK consent checkbox. Turkish only (9.4). */
import { TermHelp } from '@/components/TermHelp';
import { TurkishBindingNote } from '@/components/bus/TurkishBindingNote';

export default function BusPassengerPrivacyPage() {
  return (
    <article lang="tr" className="max-w-2xl space-y-4 text-sm text-on-surface">
      <TurkishBindingNote />
      <h1 className="text-xl font-semibold tracking-tight">Otobüs yolcu aydınlatma metni</h1>
      <p>
        Otobüs bileti satın alırken girdiğiniz yolcu bilgileri 6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK)
        kapsamında aşağıdaki amaçlarla işlenir.
      </p>
      <h2 className="text-base font-semibold">Hangi bilgiler alınır</h2>
      <p>
        Her yolcu için ad, soyad, cinsiyet, doğum tarihi, koltuk numarası, T.C. kimlik numarası (yabancı uyruklu
        yolcular için pasaport numarası ve uyruk) ve isteğe bağlı engelli yolcu bilgisi; kalkış günü 18 yaşından küçük
        yolcular için velinin adı soyadı ve telefonu; biletleme için iletişim telefonu ve e-posta adresi.
      </p>
      <h2 className="text-base font-semibold">Neden ve kime aktarılır</h2>
      <p>
        Bilgiler biletin düzenlenmesi ve yolculuğun yapılması için seferi yapan otobüs firmasına aktarılır. Firma,
        Karayolu Taşıma Yönetmeliği gereği yolcu listesini Ulaştırma ve Altyapı Bakanlığı&apos;nın U-ETDS<TermHelp term="U-ETDS" /> sistemine
        bildirmekle yükümlüdür. Bilgiler bu amaçlar dışında kullanılmaz ve pazarlama amacıyla paylaşılmaz.
      </p>
      <h2 className="text-base font-semibold">Ne kadar saklanır</h2>
      <p>
        Bilgiler, taşımacının ve acentenin yasal saklama yükümlülüğü süresince saklanır, süre dolunca silinir veya
        anonim hale getirilir. Kimlik numaraları müşteri ve personel ekranlarında maskeli gösterilir; tam hali yalnız
        seferi yapan firmanın yolcu listesinde görünür.
      </p>
      <h2 className="text-base font-semibold">Haklarınız</h2>
      <p>
        KVKK madde 11 kapsamında verilerinize erişme, düzeltilmesini veya silinmesini isteme ve işlemeye itiraz etme
        haklarına sahipsiniz. Taleplerinizi destek sayfasından iletebilirsiniz.
      </p>
    </article>
  );
}
