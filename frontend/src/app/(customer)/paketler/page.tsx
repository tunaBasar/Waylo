'use client';

import { FormEvent, Suspense, useEffect, useState } from 'react';
import { DateField } from '@/components/calendar/DateField';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, connectionErrorText } from '@/lib/api';
import { curatedPackagePaths, PACKAGE_SHELF_TITLE, type CuratedPackage, type CuratedPackagePage } from '@/lib/curated-packages';
import { PackageCard } from '@/components/packages/PackageCard';
import { useT } from '@/lib/i18n-context';

const PAGE_SIZE = 12;

interface ListState { key: string; items: CuratedPackage[]; total: number; page: number; error: string | null }

function PackageList() {
  const { t } = useT();
  const params = useSearchParams();
  const router = useRouter();
  const city = (params.get('city') ?? '').trim();
  // z4: exact dates, only packages whose whole trip fits them (yyyy-MM-dd in the address)
  const dateFrom = /^\d{4}-\d{2}-\d{2}$/.test(params.get('dateFrom') ?? '') ? params.get('dateFrom')! : '';
  const dateTo = /^\d{4}-\d{2}-\d{2}$/.test(params.get('dateTo') ?? '') ? params.get('dateTo')! : '';
  const key = `${city}|${dateFrom}|${dateTo}`;
  const [text, setText] = useState(city);
  const [from, setFrom] = useState(dateFrom);
  const [until, setUntil] = useState(dateTo);
  const [list, setList] = useState<ListState | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let alive = true;
    api.get<CuratedPackagePage>(curatedPackagePaths.list({ city: city || null, dateFrom: dateFrom || null, dateTo: dateTo || null, page: 0, size: PAGE_SIZE }))
      .then(r => { if (alive) setList({ key, items: r.data?.items ?? [], total: r.data?.total ?? 0, page: 0, error: null }); })
      .catch((err: unknown) => { if (alive) setList({ key, items: [], total: 0, page: 0, error: connectionErrorText(err) ?? t('Paketler yüklenemedi. Lütfen tekrar deneyin.') }); });
    return () => { alive = false; };
  }, [city, dateFrom, dateTo, key, t]);

  function more() {
    if (!list) return;
    const next = list.page + 1;
    setLoadingMore(true);
    api.get<CuratedPackagePage>(curatedPackagePaths.list({ city: city || null, dateFrom: dateFrom || null, dateTo: dateTo || null, page: next, size: PAGE_SIZE }))
      .then(r => setList(l => (l && l.key === key ? { ...l, items: [...l.items, ...(r.data?.items ?? [])], total: r.data?.total ?? l.total, page: next } : l)))
      .catch((err: unknown) => setList(l => (l ? { ...l, error: connectionErrorText(err) ?? t('Paketler yüklenemedi. Lütfen tekrar deneyin.') } : l)))
      .finally(() => setLoadingMore(false));
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const q = new URLSearchParams();
    if (text.trim()) q.set('city', text.trim());
    if (from) q.set('dateFrom', from);
    if (until && (!from || until >= from)) q.set('dateTo', until);
    router.push(q.toString() ? `/paketler?${q}` : '/paketler');
  }

  const current = list && list.key === key ? list : null;
  const hasMore = !!current && current.items.length < current.total;

  return (
    <div className="space-y-space-md">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-on-surface">{t(PACKAGE_SHELF_TITLE)}</h1>
        <p className="mt-1 text-sm text-on-surface-variant">{t("İşletmelerin ve Waylo'nun hazırladığı otel, ulaşım ve araç içeren tatil paketleri. Fiyat, seçtiğiniz tarihlere göre canlı olarak hesaplanır.")}</p>
      </div>
      <form onSubmit={submit} role="search" className="flex flex-wrap items-end gap-2">
        <div className="min-w-[200px] flex-1 sm:max-w-xs">
          <label htmlFor="pkg-city" className="text-xs text-on-surface-variant">{t('Şehir')}</label>
          <input id="pkg-city" value={text} onChange={e => setText(e.target.value)} maxLength={80} placeholder={t('Tüm şehirler')}
            className="mt-1 min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm text-on-surface" />
        </div>
        <div className="min-w-[160px]">
          <DateField kind="filter" label={t('İlk tarih')} value={from} onChange={setFrom} />
        </div>
        <div className="min-w-[160px]">
          <DateField kind="filter" label={t('Son tarih')} min={from || undefined} value={until} onChange={setUntil} />
        </div>
        <button type="submit" className="min-h-11 rounded-lg bg-primary px-5 text-sm font-medium text-on-primary hover:bg-primary-hover">{t('Filtrele')}</button>
        {(city || dateFrom || dateTo) && (
          <button type="button" onClick={() => { setText(''); setFrom(''); setUntil(''); router.push('/paketler'); }}
            className="min-h-11 px-2 text-sm font-medium text-primary underline underline-offset-4">{t('Filtreyi temizle')}</button>
        )}
      </form>

      {!current && <p className="py-12 text-center text-sm text-on-surface-variant">{t('Paketler yükleniyor...')}</p>}
      {current?.error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{current.error}</p>}
      {current && !current.error && current.items.length === 0 && (
        <p className="py-12 text-center text-sm text-on-surface-variant">
          {city ? t('{city} için şu anda yayında hazır paket yok.', { city }) : t('Şu anda yayında hazır paket yok.')}
        </p>
      )}
      {current && current.items.length > 0 && (
        <ul className="grid gap-space-md sm:grid-cols-2 lg:grid-cols-3">
          {current.items.map(p => <li key={p.id}><PackageCard pkg={p} /></li>)}
        </ul>
      )}
      {hasMore && (
        <div className="text-center">
          <button type="button" onClick={more} disabled={loadingMore}
            className="min-h-11 rounded-lg border border-outline-variant bg-surface-container-lowest px-5 text-sm font-medium text-on-surface hover:bg-surface-container-high disabled:opacity-50">
            {loadingMore ? t('Yükleniyor...') : t('Daha fazla paket')}
          </button>
        </div>
      )}
    </div>
  );
}

export default function PackagesPage() {
  const { t } = useT();
  return (
    <Suspense fallback={<p className="py-12 text-center text-sm text-on-surface-variant">{t('Paketler yükleniyor...')}</p>}>
      <PackageList />
    </Suspense>
  );
}
