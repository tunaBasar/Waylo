'use client';

import { ShareSheet } from '@/components/ShareSheet';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import { todayIso } from '@/lib/hotel-stay';
import { creditText } from '@/lib/hotel-media';
import { planApi, savePlan, stayText, type CalendarDay } from '@/lib/plan';
import {
  creatorText, curatedPackagePaths, includedLines, inBounds, maxAdultsFor, nightsText, PACKAGE_INCLUDED_TITLE,
  PACKAGE_PLAN_BUTTON, PACKAGE_PRICE_NOTE, startBounds, stayFor, tagFrom, type CuratedPackage,
} from '@/lib/curated-packages';
import { packagePlanPath, planFromPackage, saveTag, startAvailable, stayFromText, stayTotal } from '@/lib/package-plan';
import { packageCoverUrl } from '@/components/packages/PackageCard';
import { useT } from '@/lib/i18n-context';

const CAL_DAYS = 90;

export default function PackageDetailPage() {
  const { t, locale } = useT();
  const params = useParams();
  const id = params?.id as string;
  const router = useRouter();
  const [today] = useState(todayIso);
  const [pkg, setPkg] = useState<CuratedPackage | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'missing' | 'error'>('loading');
  const [start, setStart] = useState('');
  const [adults, setAdults] = useState(2);
  const [days, setDays] = useState<{ key: string; list: CalendarDay[] } | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    api.get<CuratedPackage>(curatedPackagePaths.get(id))
      .then(r => { if (!alive) return; if (r.data) { setPkg(r.data); setState('ok'); } else setState('missing'); })
      .catch((err: unknown) => { if (alive) setState(err instanceof ApiError && err.status === 404 ? 'missing' : 'error'); });
    return () => { alive = false; };
  }, [id]);

  const bounds = pkg ? startBounds(pkg, today) : null;
  const maxAdults = pkg ? maxAdultsFor(pkg.transport.mode) : 10;
  const partySize = Math.min(adults, maxAdults);
  const calKey = pkg && bounds ? `${pkg.hotel.id}|${bounds.min}|${partySize}` : null;

  useEffect(() => {
    if (!pkg || !bounds || !calKey) return;
    let alive = true;
    planApi.calendar(pkg.hotel.id, { from: bounds.min, adults: partySize, days: CAL_DAYS })
      .then(r => { if (alive) setDays({ key: calKey, list: r.data ?? [] }); })
      .catch(() => { if (alive) setDays({ key: calKey, list: [] }); });
    return () => { alive = false; };
    // bounds is derived from pkg and today (calKey covers it)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calKey]);

  const calendar = useMemo(() => (days && days.key === calKey ? days.list : []), [days, calKey]);
  const validStart = !!start && inBounds(start, bounds);
  const available = pkg && validStart ? startAvailable(calendar, start, pkg.nights) : null;
  const total = pkg && validStart && available ? stayTotal(calendar, start, pkg.nights) : null;
  const firstFree = useMemo(() => {
    if (!pkg || !bounds) return null;
    for (const d of calendar) if (inBounds(d.date, bounds) && startAvailable(calendar, d.date, pkg.nights)) return d.date;
    return null;
  }, [calendar, pkg, bounds]);

  if (state === 'loading') return <p className="py-16 text-center text-sm text-on-surface-variant">{t('Yükleniyor...')}</p>;
  if (state !== 'ok' || !pkg) {
    return (
      <div className="py-16 text-center" data-testid="package-missing">
        <p className="text-sm text-on-surface-variant">{state === 'missing' ? t('Paket bulunamadı veya artık yayında değil.') : t('Paket yüklenemedi. Lütfen tekrar deneyin.')}</p>
        <Link href="/paketler" className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">{t('Tüm paketlere dön')}</Link>
      </div>
    );
  }

  const cover = packageCoverUrl(pkg);
  const credit = cover && !imgFailed ? creditText(pkg.hotel.coverCredit, t) : null;
  const stay = validStart ? stayFor(start, pkg.nights) : null;
  const startError = start && !validStart ? t('Bu paket için seçilebilecek tarih aralığının dışında.') : available === false ? t('Otel bu tarihlerde dolu. Başka bir giriş tarihi seçin.') : null;
  const canPlan = validStart && available !== false && partySize >= 1;

  function plan() {
    if (!pkg || !canPlan) return;
    savePlan(planFromPackage(pkg, start, partySize));
    saveTag(tagFrom(pkg), pkg.hotel.name);
    router.push(packagePlanPath(pkg));
  }

  return (
    <div className="space-y-space-md">
      <Link href="/paketler" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline">
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span> {t('Tüm paketler')}
      </Link>
      <div className="overflow-hidden rounded-photo bg-surface-container-lowest shadow-card">
        <div className="relative aspect-[16/9] max-h-[420px] w-full overflow-hidden bg-surface-container">
          {cover && !imgFailed ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={cover} alt={pkg.hotel.name} onError={() => setImgFailed(true)} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-surface-container-high">
              <span aria-hidden="true" className="material-symbols-outlined text-7xl text-outline">luggage</span>
            </div>
          )}
          <div className="absolute inset-x-0 bottom-0 space-y-1 bg-photo-scrim px-4 pb-3 pt-6 text-on-photo sm:px-6">
            <h1 className="text-2xl font-bold leading-tight sm:text-3xl">{pkg.title}</h1>
            <ShareSheet testId="package-share" data={() => ({ title: pkg.title, text: pkg.title, url: window.location.href })} />
            <p className="text-sm">{pkg.city} · {nightsText(pkg.nights, t)} · {creatorText(pkg, t)}</p>
            {credit && <p className="truncate text-[11px] leading-4 opacity-90" title={credit ?? undefined} data-testid="cover-credit">{credit}</p>}
          </div>
        </div>
        <div className="space-y-3 p-4 sm:p-6">
          <p className="text-base text-on-surface">{pkg.summary}</p>
          {pkg.description && <p className="whitespace-pre-line text-sm text-on-surface-variant">{pkg.description}</p>}
        </div>
      </div>

      <div className="grid gap-space-md lg:grid-cols-[3fr_2fr]">
        <section aria-labelledby="pkg-included" className="rounded-2xl border border-outline-variant bg-surface-container-lowest p-4 sm:p-6">
          <h2 id="pkg-included" className="text-lg font-semibold text-on-surface">{t(PACKAGE_INCLUDED_TITLE)}</h2>
          <ul className="mt-3 space-y-2">
            {includedLines(pkg, t).map(line => (
              <li key={line} className="flex items-start gap-2 text-sm text-on-surface">
                <span aria-hidden="true" className="material-symbols-outlined mt-0.5 text-[18px] text-primary">check_circle</span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-on-surface-variant">{t(PACKAGE_PRICE_NOTE)}</p>
        </section>

        <section aria-labelledby="pkg-plan" className="space-y-4 rounded-2xl border border-outline-variant bg-surface-container-lowest p-4 sm:p-6">
          <h2 id="pkg-plan" className="text-lg font-semibold text-on-surface">{t('Tarih ve kişi sayısı')}</h2>
          {!bounds ? (
            <p className="text-sm text-on-surface-variant">{t('Bu paketin satış dönemi sona erdi.')}</p>
          ) : (
            <>
              <div>
                <label htmlFor="pkg-start" className="text-xs text-on-surface-variant">{t('Giriş tarihi')}</label>
                <input id="pkg-start" type="date" value={start} min={bounds.min} max={bounds.max}
                  onChange={e => setStart(e.target.value)} aria-describedby="pkg-start-help"
                  aria-invalid={startError ? true : undefined}
                  className="mt-1 min-h-11 w-full rounded-lg border border-outline-variant bg-surface px-3 text-sm text-on-surface" />
                <p id="pkg-start-help" className="mt-1 text-xs text-on-surface-variant">
                  {stay ? stayText(stay.checkIn, stay.checkOut, t) : t('Çıkış tarihi giriş tarihinden {nights} sonradır.', { nights: nightsText(pkg.nights, t) })}
                </p>
                {!start && firstFree && (
                  <button type="button" onClick={() => setStart(firstFree)} className="mt-1 min-h-11 text-sm font-medium text-primary underline underline-offset-4">
                    {t('İlk müsait tarihi seç')}
                  </button>
                )}
                {startError && <p role="alert" className="mt-1 text-sm text-error">{startError}</p>}
              </div>
              <div>
                <label htmlFor="pkg-adults" className="text-xs text-on-surface-variant">{t('Yetişkin')}</label>
                <select id="pkg-adults" value={partySize} onChange={e => setAdults(Number(e.target.value))}
                  className="mt-1 min-h-11 w-full rounded-lg border border-outline-variant bg-surface px-3 text-sm text-on-surface">
                  {Array.from({ length: maxAdults }, (_, i) => i + 1).map(n => <option key={n} value={n}>{t('{count} yetişkin', { count: n })}</option>)}
                </select>
              </div>
              {total && (
                <p className="text-sm font-semibold text-on-surface" data-testid="pkg-stay-from">{stayFromText(total.total, total.currency, t, locale)}</p>
              )}
              <button type="button" onClick={plan} disabled={!canPlan} data-testid="pkg-plan"
                className="min-h-11 w-full rounded-lg bg-primary px-5 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-50">
                {t(PACKAGE_PLAN_BUTTON)}
              </button>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
