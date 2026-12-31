'use client';

/** DECISIONS-3112 8.3 "/turlar": published package tours of travel agencies, filtered by departure city. */
import { FormEvent, Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { connectionErrorText } from '@/lib/api';
import { useT } from '@/lib/i18n-context';
import { ApproxForeign } from '@/components/i18n/ForeignPrice';
import { durationLabel, formatDate, formatTry, tourApi, tourPhotoSrc, type TourCard } from '@/lib/tours';

function Card({ t: tour }: { t: TourCard }) {
  const { t, locale } = useT();
  const src = tourPhotoSrc(tour.coverUrl);
  // a photo that does not load shows the same placeholder as a tour without a photo
  const [broken, setBroken] = useState(false);
  return (
    <Link href={`/turlar/${tour.id}`}
      className="group block overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest transition-colors hover:border-primary/60 active:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
      {/* eslint-disable-next-line @next/next/no-img-element -- photos come from the API host */}
      {src && !broken ? <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} className="aspect-[4/3] w-full object-cover" />
        : <div className="flex aspect-[4/3] w-full items-center justify-center bg-surface-container" aria-hidden="true">
            <span aria-hidden="true" className="material-symbols-outlined text-[40px] text-on-surface-variant">tour</span>
          </div>}
      <div className="space-y-1 p-4">
        <h2 className="text-base font-semibold text-on-surface group-hover:text-primary">{tour.title}</h2>
        <p className="text-sm text-on-surface-variant">{t('{city} kalkışlı, {duration}', { city: tour.departureCity, duration: durationLabel(t, tour.days, tour.nights) })}</p>
        {tour.places.length > 0 && <p className="line-clamp-1 text-sm text-on-surface-variant">{tour.places.join(', ')}</p>}
        <p className="pt-1 text-sm text-on-surface">
          {t('Kişi başı {price}\'den başlayan', { price: formatTry(tour.priceFrom, locale) })} <ApproxForeign amount={tour.priceFrom} />
        </p>
        <p className="text-xs text-on-surface-variant">
          {tour.nextDeparture ? t('En yakın kalkış {date}', { date: formatDate(tour.nextDeparture, locale) }) : t('Şu anda satışta kalkış yok')}, {tour.agencyName}
        </p>
      </div>
    </Link>
  );
}

function TourList() {
  const { t } = useT();
  const params = useSearchParams();
  const router = useRouter();
  const city = (params.get('city') ?? '').trim();
  const [text, setText] = useState(city);
  const [state, setState] = useState<{ key: string; items: TourCard[]; error: string | null } | null>(null);

  useEffect(() => {
    let alive = true;
    tourApi.list(city || undefined)
      .then(r => { if (alive) setState({ key: city, items: r.data?.items ?? [], error: null }); })
      .catch((e: unknown) => { if (alive) setState({ key: city, items: [], error: connectionErrorText(e) ?? t('Turlar yüklenemedi. Lütfen tekrar deneyin.') }); });
    return () => { alive = false; };
  }, [city, t]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const c = text.trim();
    router.push(c ? `/turlar?city=${encodeURIComponent(c)}` : '/turlar');
  }

  const current = state && state.key === city ? state : null;
  return (
    <div className="space-y-space-md">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-on-surface">{t('Turlar')}</h1>
        <p className="mt-1 text-sm text-on-surface-variant">{t('TÜRSAB üyesi seyahat acentelerinin rehberli paket turları. Program, fiyat ve iptal koşulları her turun sayfasında.')}</p>
      </div>
      <form onSubmit={submit} role="search" className="flex flex-wrap items-end gap-2">
        <div className="min-w-[200px] flex-1 sm:max-w-xs">
          <label htmlFor="tour-city" className="text-xs text-on-surface-variant">{t('Kalkış şehri')}</label>
          <input id="tour-city" value={text} onChange={e => setText(e.target.value)} maxLength={80} placeholder={t('Tüm şehirler')}
            className="mt-1 min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm text-on-surface" />
        </div>
        <button type="submit" className="min-h-11 rounded-lg bg-primary px-5 text-sm font-medium text-on-primary hover:bg-primary-hover active:bg-primary-pressed">{t('Filtrele')}</button>
      </form>
      {!current && <p className="py-12 text-center text-sm text-on-surface-variant">{t('Turlar yükleniyor...')}</p>}
      {current?.error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{current.error}</p>}
      {current && !current.error && current.items.length === 0 && (
        <p className="py-12 text-center text-sm text-on-surface-variant">{city ? t('{city} kalkışlı yayında tur yok.', { city }) : t('Şu anda yayında tur yok.')}</p>
      )}
      {current && current.items.length > 0 && (
        <ul className="grid gap-space-md sm:grid-cols-2 lg:grid-cols-3">
          {current.items.map(tour => <li key={tour.id}><Card t={tour} /></li>)}
        </ul>
      )}
    </div>
  );
}

export default function ToursPage() {
  return (
    <Suspense fallback={<p className="py-12 text-center text-sm text-on-surface-variant">Turlar yükleniyor...</p>}>
      <TourList />
    </Suspense>
  );
}
