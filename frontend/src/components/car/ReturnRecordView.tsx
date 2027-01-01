'use client';

import { useEffect, useState } from 'react';
import { CHARGES_NOTICE, chargeText, conditionText, depositAfterReturnText, fuelLabel, type ReturnView } from '@/lib/car-return';
import { trT, type TFn } from '@/lib/i18n';

function money(n: number, currency: string, locale = 'tr-TR') {
  return new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(n);
}

/** Loads the photos as blob URLs (the files need the session token) and frees them on unmount. */
export function usePhotoUrls(ids: string[], load: (id: string) => Promise<Blob>) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = ids.join(',');
  useEffect(() => {
    let alive = true;
    const made: string[] = [];
    void Promise.all(ids.map(async id => {
      try {
        const url = URL.createObjectURL(await load(id));
        made.push(url);
        if (alive) setUrls(u => ({ ...u, [id]: url }));
      } catch {
        // a missing file stays without a picture
      }
    }));
    return () => { alive = false; made.forEach(u => URL.revokeObjectURL(u)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return urls;
}

/** DECISIONS-3112 1.5: the whole return record with its photos, read only (company, customer, operations). */
export function ReturnRecordView({ record, loadPhoto, t = trT, locale = 'tr-TR', deposit }: {
  record: ReturnView; loadPhoto: (id: string) => Promise<Blob>; t?: TFn; locale?: string;
  /** z2-2: the deposit of the rental, so the saved record keeps "5.000 depozito, 1.800 kesinti, 3.200 müşteriye kalır" */
  deposit?: number | null;
}) {
  const depositLine = depositAfterReturnText(deposit, record.chargesTotal ?? 0, n => money(n, record.currency, locale), t);
  const urls = usePhotoUrls(record.photoIds, loadPhoto);
  return (
    <div className="space-y-3 text-sm">
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
        <dt className="text-on-surface-variant">{t('Dönüş')}</dt><dd className="num">{new Date(record.returnedAt).toLocaleString(locale, { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' })}</dd>
        <dt className="text-on-surface-variant">{t('Durum')}</dt>
        <dd className={record.condition === 'DAMAGE' ? 'font-semibold text-error' : ''}>{conditionText(record.condition, t)}</dd>
        {record.pickupOdometer != null && <><dt className="text-on-surface-variant">{t('Alışta km')}</dt><dd className="num">{record.pickupOdometer}</dd></>}
        {record.returnOdometer != null && <><dt className="text-on-surface-variant">{t('Dönüşte km')}</dt><dd className="num">{record.returnOdometer}</dd></>}
        {record.pickupFuel != null && <><dt className="text-on-surface-variant">{t('Alışta yakıt')}</dt><dd>{fuelLabel(record.pickupFuel, t)}</dd></>}
        {record.returnFuel != null && <><dt className="text-on-surface-variant">{t('Dönüşte yakıt')}</dt><dd>{fuelLabel(record.returnFuel, t)}</dd></>}
      </dl>
      {record.note && <p className="whitespace-pre-line rounded-xl bg-surface-container-low p-3">{record.note}</p>}
      {record.photoIds.length > 0 && (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label={t('İade fotoğrafları')}>
          {record.photoIds.map((id, i) => (
            <li key={id}>
              {urls[id] ? (
                <a href={urls[id]} target="_blank" rel="noreferrer" className="block min-h-11 overflow-hidden rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={urls[id]} alt={`${t('İade fotoğrafı')} ${i + 1}`} className="aspect-square w-full object-cover" />
                </a>
              ) : (
                <div className="aspect-square w-full rounded-xl bg-surface-container" aria-label={`${t('İade fotoğrafı')} ${i + 1}`} />
              )}
            </li>
          ))}
        </ul>
      )}
      {record.charges.length > 0 && (
        <div className="space-y-1">
          <ul className="space-y-1">
            {record.charges.map((c, i) => (
              <li key={i} className="flex justify-between gap-2">
                <span>{chargeText(c.type, t)}{c.note ? `: ${c.note}` : ''}</span>
                <span className="num">{money(c.amount, record.currency, locale)}</span>
              </li>
            ))}
          </ul>
          <p className="flex justify-between gap-2 font-semibold"><span>{t('Toplam')}</span><span className="num">{money(record.chargesTotal, record.currency, locale)}</span></p>
          <p className="text-xs text-on-surface-variant">{t(CHARGES_NOTICE)}</p>
        </div>
      )}
      {depositLine && <p className="font-semibold text-on-surface" data-testid="deposit-after">{depositLine}</p>}
      {record.byOperations && (
        <p className="text-xs text-on-surface-variant">{t('Bu kaydı Waylo operasyon ekibi firma adına girdi.')}</p>
      )}
    </div>
  );
}
