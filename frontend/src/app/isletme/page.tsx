import { Suspense } from 'react';
import Link from 'next/link';
import { APPROVAL_SEQUENCE, BUSINESS_TYPE_INFO, documentGroups } from '@/lib/org-application';
import { IndividualListingsNotice } from '@/components/partner/IndividualListingsNotice';
import { LiveMoneySection, MoneySectionView } from '@/components/isletme/MoneySection';

const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface';
const CTA = `inline-flex min-h-12 items-center rounded-full bg-primary px-7 text-base font-bold text-on-primary transition-colors hover:bg-primary-hover active:bg-primary-pressed ${FOCUS}`;

export default function BusinessLandingPage() {
  return (
    <main>
      <section className="mx-auto max-w-5xl px-5 pb-16 pt-14 sm:px-10 sm:pt-20">
        <h1 className="max-w-[18ch] font-display text-5xl leading-[1.02] tracking-tight text-on-surface sm:text-7xl">
          İşletmenizi Waylo&apos;da listeleyin.
        </h1>
        <p className="mt-6 max-w-[48ch] text-lg text-on-surface-variant">
          Waylo otel, otobüs, araç kiralama ve paket turları tek planda sunar. Otelinizi, araç filonuzu, otobüs firmanızı veya
          seyahat acentenizi başvuruyla ekleyin;
          belgeleriniz onaylanınca ilanlarınızı yayına alırsınız.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-5">
          <Link href="/isletme/basvuru" className={CTA}>İşletme başvurusu yap</Link>
          <Link href="/isletme#belgeler" className={`inline-flex min-h-11 items-center rounded-full px-2 text-base font-bold text-primary underline-offset-4 hover:underline active:text-primary-pressed ${FOCUS}`}>Gerekli belgelere bakın</Link>
        </div>
        <p className="mt-4 text-sm text-on-surface-variant">
          Başvurudan önce sorunuz mu var? <Link href="/support?topic=BUSINESS" className="font-semibold text-primary underline" data-testid="write-to-waylo-before">Waylo&apos;ya yazın</Link>
        </p>
      </section>

      <section id="belgeler" className="border-y border-outline-variant bg-surface-container-lowest">
        <div className="mx-auto max-w-5xl px-5 py-16 sm:px-10">
          <h2 className="max-w-[20ch] font-display text-4xl leading-tight text-on-surface sm:text-5xl">Dört tür işletme listelenebilir</h2>
          <div className="mt-10 grid gap-0 border-t border-outline-variant md:grid-cols-2 lg:grid-cols-4">
            {BUSINESS_TYPE_INFO.map((t, i) => (
              <article key={t.type} className={`py-7 md:pr-7 ${i > 0 ? 'border-t border-outline-variant md:border-l md:border-t-0 md:pl-7' : ''}`}>
                <h3 className="font-display text-3xl text-on-surface">{t.title}</h3>
                <p className="mt-2 text-on-surface-variant">{t.blurb}</p>
                <p className="mt-5 text-sm font-bold text-on-surface">{t.type === 'HOTEL' ? 'Onay beklerken de girebilirsiniz, satış onaydan sonra başlar' : 'Panelde eklersiniz'}</p>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-on-surface">
                  {t.lists.map(l => <li key={l}>{l}</li>)}
                </ul>
                <p className="mt-5 text-sm font-bold text-on-surface">İstenen belgeler</p>
                {documentGroups(t.type).map(g => (
                  <div key={g.title ?? 'all'} className="mt-1">
                    {g.title && <p className="mt-2 text-sm font-semibold text-on-surface-variant">{g.title}</p>}
                    <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-on-surface">
                      {g.documents.map(d => <li key={d}>{d}</li>)}
                    </ul>
                    {g.title?.startsWith('Şahıs') && <IndividualListingsNotice type={t.type} legalType="INDIVIDUAL" className="mt-3" />}
                  </div>
                ))}
              </article>
            ))}
          </div>
        </div>
      </section>

      <Suspense fallback={<MoneySectionView pricing={null} />}>
        <LiveMoneySection />
      </Suspense>

      <section className="mx-auto max-w-5xl px-5 py-16 sm:px-10">
        <h2 className="max-w-[20ch] font-display text-4xl leading-tight text-on-surface sm:text-5xl">Hazır paket oluşturun</h2>
        <p className="mt-4 max-w-[56ch] text-on-surface-variant">
          Otelinizi veya aracınızı ulaşımla birlikte hazır bir tatil paketi olarak sunun. Waylo ekibi paketinizi inceler ve yayınlar; müşteri her şeyi tek sepette, tek ödemeyle alır.
        </p>
      </section>

      <section id="nasil-isler" className="mx-auto max-w-5xl px-5 py-16 sm:px-10">
        <h2 className="font-display text-4xl leading-tight text-on-surface sm:text-5xl">Başvurudan yayına</h2>
        <ol className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {APPROVAL_SEQUENCE.map((s, i) => (
            <li key={s.title}>
              <span className="block num text-4xl font-semibold tabular-nums text-primary" aria-hidden="true">{i + 1}</span>
              <h3 className="mt-2 font-display text-2xl text-on-surface">{s.title}</h3>
              <p className="mt-1 text-sm text-on-surface-variant">{s.text}</p>
            </li>
          ))}
        </ol>
        <p className="mt-10 flex max-w-prose gap-3 rounded-xl bg-secondary-container px-5 py-4 text-sm text-on-secondary-container">
          <span className="material-symbols-outlined shrink-0" aria-hidden="true">info</span>
          <span>İşletme onayı oteli yayınlamaz, otel yayın onayı ayrı verilir. Oteller için vergi levhası ve her tesisin turizm işletmesi belgesi onaylanmadan &quot;Siteye koy&quot; isteği gönderilemez.</span>
        </p>
      </section>

      <section className="bg-primary text-on-primary">
        <div className="mx-auto flex max-w-5xl flex-col items-start gap-6 px-5 py-14 sm:flex-row sm:items-center sm:justify-between sm:px-10">
          <div className="min-w-0">
            <h2 className="font-display text-4xl leading-tight sm:text-5xl">Belgeleriniz hazırsa başvurabilirsiniz.</h2>
            <p className="mt-2 max-w-[46ch] text-on-primary">Başvurunuz incelendikten sonra sonuç e-posta ile de size bildirilir. Varsa eksik belgeleri işletme panelinde görürsünüz.</p>
          </div>
          <Link href="/isletme/basvuru" className={`inline-flex min-h-12 shrink-0 items-center whitespace-nowrap rounded-full bg-surface-container-lowest px-7 text-base font-bold text-primary transition-colors hover:bg-primary-container active:bg-surface-container ${FOCUS}`}>İşletme başvurusu yap</Link>
        </div>
      </section>
    </main>
  );
}
