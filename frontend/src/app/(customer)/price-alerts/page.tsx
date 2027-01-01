'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  PRICE_ALERTS_EMPTY_TEXT, alertDateText, alertFirstPriceText, alertNowPriceText, alertPassengersText, alertRoute,
  alertSearchUrl, alertStatusText, priceAlertsApi,
} from '@/lib/price-alerts';
import { alertChannelText, hotelAlertExtraText } from '@/lib/hotel-price-alert';
import type { PriceAlert } from '@/lib/price-alerts';
import { useT } from '@/lib/i18n-context';
import { errorText } from '@/lib/error-text';

export default function PriceAlertsPage() {
  const { t, lang, locale } = useT();
  const [alerts, setAlerts] = useState<PriceAlert[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<string[]>([]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await priceAlertsApi.list();
        if (alive) setAlerts(res.data ?? []);
      } catch (e) {
        if (alive) setError(errorText(e, t, lang, 'Fiyat alarmları yüklenemedi'));
      }
    })();
    return () => { alive = false; };
  }, [t, lang]);

  async function remove(id: string) {
    setDeleteError(null);
    setBusyIds(b => [...b, id]);
    try {
      await priceAlertsApi.remove(id);
      setAlerts(list => (list ? list.filter(a => a.id !== id) : list));
    } catch {
      setDeleteError(t('Fiyat alarmı silinemedi. Tekrar deneyin.'));
    } finally {
      setBusyIds(b => b.filter(x => x !== id));
    }
  }

  return (
    <div className="space-y-space-md">
      <h2 className="text-xl font-semibold tracking-tight text-on-surface">{t('Fiyat alarmlarım')}</h2>
      <p className="text-sm text-on-surface-variant" data-testid="price-alert-channel">{alertChannelText(alerts?.some(a => a.vertical === 'HOTEL') && alerts.every(a => a.vertical === 'HOTEL') ? 'HOTEL' : 'FLIGHT', t)}{alerts?.some(a => a.vertical === 'HOTEL') && !alerts.every(a => a.vertical === 'HOTEL') ? ` ${t('Otel alarmlarında e-posta adresinize de göndeririz.')}` : ''}</p>
      {error && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
      {deleteError && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{deleteError}</p>}
      {!error && !alerts && <p className="py-12 text-center text-sm text-on-surface-variant">{t('Fiyat alarmları yükleniyor...')}</p>}
      {alerts && alerts.length === 0 && (
        <div className="py-12 text-center">
          <span className="material-symbols-outlined mb-3 block text-5xl text-outline" aria-hidden="true">notifications</span>
          <p className="text-sm text-on-surface-variant">{t(PRICE_ALERTS_EMPTY_TEXT)}</p>
        </div>
      )}
      {alerts && alerts.length > 0 && (
        <ul className="space-y-space-sm">
          {alerts.map(a => {
            const passengers = alertPassengersText(a, t);
            const first = alertFirstPriceText(a, t, locale);
            return (
              <li key={a.id} data-testid="price-alert-row" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-container-lowest p-4 shadow-sm">
                <div className="space-y-1">
                  <p className="text-base font-semibold text-on-surface">{alertRoute(a, t)}</p>
                  <p className="text-xs text-on-surface-variant">{alertDateText(a.travelDate, locale)}{passengers ? ` · ${passengers}` : ''}</p>
                  {hotelAlertExtraText(a, d => alertDateText(d, locale), n => new Intl.NumberFormat(locale, { style: 'currency', currency: a.currency ?? 'TRY', maximumFractionDigits: 0 }).format(n), t) && (
                    <p className="text-sm text-on-surface" data-testid="price-alert-hotel-extra">{hotelAlertExtraText(a, d => alertDateText(d, locale), n => new Intl.NumberFormat(locale, { style: 'currency', currency: a.currency ?? 'TRY', maximumFractionDigits: 0 }).format(n), t)}</p>
                  )}
                  <p className="text-sm text-on-surface">{first ? `${first} · ` : ''}{alertNowPriceText(a, t, locale)}</p>
                  <p className="text-xs font-medium text-on-surface-variant">{alertStatusText(a.status, t)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Link href={alertSearchUrl(a)} className="flex min-h-11 items-center rounded-lg border border-outline-variant px-4 text-sm font-medium text-primary">{t('Aramayı aç')}</Link>
                  <button type="button" onClick={() => void remove(a.id)} disabled={busyIds.includes(a.id)}
                    className="min-h-11 rounded-lg px-4 text-sm font-medium text-error disabled:opacity-50">{t('Sil')}</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}