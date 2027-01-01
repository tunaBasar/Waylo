'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ALERT_SET_TEXT, alertChannelText, sameAlert } from '@/lib/hotel-price-alert';
import { useRouter } from 'next/navigation';
import { useT } from '@/lib/i18n-context';
import { useAuth } from '@/lib/auth';
import { currentLoginUrl } from '@/lib/surface';
import {
  PRICE_ALERT_BUTTON_LABEL, createResultText, priceAlertsApi,
  type PriceAlertRequest,
} from '@/lib/price-alerts';

/**
 * "Fiyat alarmı kur" for exactly the search that is shown. Guests go through login and come back to the same
 * search (nothing is posted before login); members get the result text in a live region.
 */
/** context (i5-3): the search in words ("İstanbul - Ankara, 20.01.2027"), so the button's name says which alert it sets. */
export function PriceAlertButton({ request, context }: { request: PriceAlertRequest; context?: string | null }) {
  const { user, loading } = useAuth();
  const { t } = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const [failed, setFailed] = useState(false);
  // o3: an alert already set for this search turns the button into "Alarm kurulu, düzenle" (to the alert list)
  const [isSet, setIsSet] = useState(false);
  const key = JSON.stringify(request);
  useEffect(() => {
    if (!user) return;
    let live = true;
    void priceAlertsApi.list().then(r => { if (live) setIsSet(!!sameAlert(r.data ?? [], JSON.parse(key))); }).catch(() => {});
    return () => { live = false; };
  }, [user, key]);

  async function click() {
    if (loading || busy) return;
    if (!user) { router.push(currentLoginUrl()); return; }
    setBusy(true);
    try {
      const res = await priceAlertsApi.create(request);
      setFailed(false);
      setText(`${createResultText(res.status, t)} ${alertChannelText(request.vertical, t)}`);
      setIsSet(true);
    } catch (e) {
      setFailed(true);
      setText(createResultText((e as { code?: string | null }).code ?? null, t));
    } finally {
      setBusy(false);
    }
  }

  if (isSet) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/price-alerts" data-testid="price-alert-set"
          aria-label={context ? `${t(ALERT_SET_TEXT)}: ${context}` : undefined}
          className="flex min-h-11 items-center gap-2 rounded-lg border border-outline-variant px-4 text-sm font-medium text-primary">
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">notifications_active</span>
          {t(ALERT_SET_TEXT)}
        </Link>
        <p aria-live="polite" className="text-sm text-on-surface-variant">{text}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" onClick={() => void click()} disabled={busy} aria-busy={busy} data-testid="price-alert-button"
        aria-label={context ? `${t(PRICE_ALERT_BUTTON_LABEL)}: ${context}` : undefined}
        className="flex min-h-11 items-center gap-2 rounded-lg border border-outline-variant px-4 text-sm font-medium text-primary disabled:opacity-50">
        <span className="material-symbols-outlined text-[20px]" aria-hidden="true">notifications</span>
        {t(PRICE_ALERT_BUTTON_LABEL)}
      </button>
      <p aria-live="polite" className={`text-sm ${failed ? 'text-error' : 'text-on-surface-variant'}`}>{text}</p>
    </div>
  );
}
