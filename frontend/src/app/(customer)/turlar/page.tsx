'use client';

/** DECISIONS-3112 8.3 "/turlar": published package tours of travel agencies, filtered by departure city. */
import { FormEvent, Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { connectionErrorText } from '@/lib/api';
import { durationText, formatDate, formatTry, tourApi, tourPhotoSrc, type TourCard } from '@/lib/tours';

function Card({ t }: { t: TourCard }) {
  const src = tourPhotoSrc(t.coverUrl);
  return (
    <Link href={`/turlar/${t.id}`}
      className="group block overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest transition-colors hover:border-primary/60 active:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
      {/* eslint-disable-next-line @next/next/no-img-element -- photos come from the API host */}
      {src ? <img src={src} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover" />
        : <div className="flex aspect-[4/3] w-full items-center justify-center bg-surface-container" aria-hidden="true">
            <span className="material-symbols-outlined text-[40px] text-on-surface-variant">tour</span>
          </div>}
      <div className="space-y-1 p-4">
        <h2 className="text-base font-semibold text-on-surface group-hover:text-primary">{t.title}</h2>
        <p className="text-sm text-on-surface-variant">{t.departureCity} kalkışlı, {durationText(t.days, t.nights)}</p>
        {t.places.length > 0 && <p className="line-clamp-1 text-sm text-on-surface-variant">{t.places.join(', ')}</p>}
        <p className="pt-1 text-sm text-on-surface">
          <span className="font-semibold">{formatTry(t.priceFrom)}</span> <span className="text-on-surface-variant">kişi başı başlayan fiyat</span>
        </p>
        <p className="text-xs text-on-surface-variant">
          {t.nextDeparture ? `En yakın kalkış ${formatDate(t.nextDeparture)}` : 'Şu anda satışta kalkış yok'}, {t.agencyName}
        </p>
      </div>
    </Link>
  );
}

function TourList() {
  const params = useSearchParams();
  const router = useRouter();
  const city = (params.get('city') ?? '').trim();
  const [text, setText] = useState(city);
  const [state, setState] = useState<{ key: string; items: TourCard[]; error: string | null } | null>(null);

  useEffect(() => {
    let alive = true;
    tourApi.list(city || undefined)
      .then(r => { if (alive) setState({ key: city, items: r.data?.items ?? [], error: null }); })
      .catch((e: unknown) => { if (alive) setState({ key: city, items: [], error: connectionErrorText(e) ?? 'Turlar yüklenemedi. Lütfen tekrar deneyin.' }); });
    return () => { alive = false; };
  }, [city]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const c = text.trim();
    router.push(c ? `/turlar?city=${encodeURIComponent(c)}` : '/turlar');
  }

  const current = state && state.key === city ? state : null;
  return (
    <div className="space-y-space-md">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-on-surface">Turlar</h1>
        <p className="mt-1 text-sm text-on-surface-variant">TÜRSAB üyesi seyahat acentelerinin rehberli paket turları. Program, fiyat ve iptal koşulları her turun sayfasında.</p>
      </div>
      <form onSubmit={submit} role="search" className="flex flex-wrap items-end gap-2">
        <div className="min-w-[200px] flex-1 sm:max-w-xs">
          <label htmlFor="tour-city" className="text-xs text-on-surface-variant">Kalkış şehri</label>
          <input id="tour-city" value={text} onChange={e => setText(e.target.value)} maxLength={80} placeholder="Tüm şehirler"
            className="mt-1 min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm text-on-surface" />
        </div>
        <button type="submit" className="min-h-11 rounded-lg bg-primary px-5 text-sm font-medium text-on-primary hover:bg-primary-hover active:bg-primary-pressed">Filtrele</button>
      </form>
      {!current && <p className="py-12 text-center text-sm text-on-surface-variant">Turlar yükleniyor...</p>}
      {current?.error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{current.error}</p>}
      {current && !current.error && current.items.length === 0 && (
        <p className="py-12 text-center text-sm text-on-surface-variant">{city ? `${city} kalkışlı yayında tur yok.` : 'Şu anda yayında tur yok.'}</p>
      )}
      {current && current.items.length > 0 && (
        <ul className="grid gap-space-md sm:grid-cols-2 lg:grid-cols-3">
          {current.items.map(t => <li key={t.id}><Card t={t} /></li>)}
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
