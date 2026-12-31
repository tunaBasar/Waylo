/** Flight passenger privacy notice (DUFFEL-ADAPTER-CONTRACT.md section 5), public, linked from the flight offer page. Turkish only (9.4). */
import { TurkishBindingNote } from '@/components/bus/TurkishBindingNote';

export default function FlightPassengerPrivacyPage() {
  return (
    <article lang="tr" className="max-w-2xl space-y-4 text-sm text-on-surface">
      <TurkishBindingNote />
      <h1 className="text-xl font-semibold tracking-tight">Uçuş yolcu aydınlatma metni</h1>
      <p>
        Waylo üzerinden uçak bileti satın alırken girdiğiniz yolcu bilgileri, veri sorumlusu Waylo tarafından 6698 sayılı
        Kişisel Verilerin Korunması Kanunu (KVKK) kapsamında aşağıdaki amaçlarla işlenir.
      </p>
      <h2 className="text-base font-semibold">Hangi bilgiler alınır</h2>
      <p>
        Her yolcu için ad ve soyad, doğum tarihi, cinsiyet (unvan), iletişim için e-posta adresi ve telefon numarası. Bilet
        yurt dışı uçuş için pasaport istiyorsa ayrıca pasaport numarası, pasaportu veren ülke ve son geçerlilik tarihi alınır.
      </p>
      <h2 className="text-base font-semibold">Neden işlenir</h2>
      <p>
        Bilgiler yalnız biletin düzenlenmesi (biletleme) amacıyla işlenir. Pazarlama amacıyla kullanılmaz ve paylaşılmaz.
        İşleme, bir sözleşmenin kurulması veya ifasıyla doğrudan ilgili olması nedeniyle KVKK madde 5/2-c uyarınca yapılır.
      </p>
      <h2 className="text-base font-semibold">Kime aktarılır</h2>
      <p>
        Yolcu bilgileriniz biletin düzenlenebilmesi için Duffel Technology Ltd. (Birleşik Krallık) ve ilgili havayoluna
        aktarılır. Bu aktarım yurt dışına yapılan bir aktarımdır ve KVKK madde 9 hükümlerine uygun olarak gerçekleştirilir.
        Rezervasyonunuz havayolunun ücret kurallarına ve Taşıma Koşullarına tabidir, check-in işlemini havayolunun sitesinden
        yaparsınız.
      </p>
      <h2 className="text-base font-semibold">Haklarınız</h2>
      <p>
        KVKK madde 11 kapsamında verilerinize erişme, düzeltilmesini veya silinmesini isteme ve işlemeye itiraz etme
        haklarına sahipsiniz. Taleplerinizi destek sayfasından iletebilirsiniz.
      </p>
    </article>
  );
}
