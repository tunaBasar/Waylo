'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { balanceText, historyRows, type MyLoyalty } from '@/lib/loyalty';
import { useT } from '@/lib/i18n-context';
import { MIN_SPEND_POINTS, pendingLine, spendHiddenLine, type EarnOrder } from '@/lib/points-earn';

const day = (iso: string, locale: string) => new Date(iso).toLocaleDateString(locale, { timeZone: 'Europe/Istanbul' });

/** LOYALTY-CONTRACT.md 5: balance in points and TL, "Nasıl çalışır?" and the ledger history (profile). */
export function LoyaltyCard() {
  const { t, locale } = useT();
  const [data, setData] = useState<MyLoyalty | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [orders, setOrders] = useState<EarnOrder[]>([]);

  useEffect(() => {
    let alive = true;
    api.get<MyLoyalty>('/api/customers/me/loyalty?size=20')
      .then(r => { if (alive && r.success && r.data) setData(r.data); })
      .catch(() => { if (alive) setFailed(true); });
    // TOUR-TRUST-CONTRACT 7: points of paid orders not credited yet (credited when the service is used)
    api.get<EarnOrder[]>('/api/orders').then(r => { if (alive) setOrders(r.data ?? []); }).catch(() => { /* no pending line */ });
    return () => { alive = false; };
  }, []);

  if (failed) return <p className="text-sm text-on-surface-variant">{t('Puan bilgisi şu an alınamadı.')}</p>;
  if (!data) return null;
  return (
    <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-5 space-y-3" data-testid="loyalty-card">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold text-on-surface">{t('Puanlarım')}</h4>
        <span className="text-sm font-semibold text-primary" data-testid="loyalty-balance">{balanceText(data.points, t, locale)}</span>
      </div>
      {data.heldPoints > 0 && (
        <p className="text-xs text-on-surface-variant">{t('{count} puan ödemesi bekleyen siparişte ayrıldı.', { count: data.heldPoints.toLocaleString(locale) })}</p>
      )}
      {data.earningEnabled && pendingLine(t, orders, data.history, locale) && (
        <p className="text-xs text-on-surface-variant" data-testid="loyalty-pending">{pendingLine(t, orders, data.history, locale)}</p>
      )}
      {data.points < MIN_SPEND_POINTS && (
        <p className="text-xs text-on-surface-variant">{spendHiddenLine(t, data.points, locale)}</p>
      )}
      <button type="button" onClick={() => setOpen(o => !o)} className="inline-flex min-h-11 items-center text-xs font-medium text-primary" aria-expanded={open}>
        {t('Nasıl çalışır?')}
      </button>
      {open && (
        <ul className="list-disc pl-5 text-xs text-on-surface-variant space-y-1">
          {data.howItWorks.map(t => <li key={t}>{t}</li>)}
        </ul>
      )}
      {data.history.length === 0 ? (
        <p className="text-xs text-on-surface-variant">{t('Henüz puan hareketi yok.')}</p>
      ) : (
        <ul className="divide-y divide-outline-variant/40 text-sm" data-testid="loyalty-history">
          {historyRows(data.history, t).map(r => (
            <li key={r.id} className="flex items-center justify-between py-2">
              <span className="text-on-surface-variant"><span className="text-xs">{day(r.createdAt, locale)}</span> · {r.text}</span>
              <span className={`num font-semibold ${r.delta.startsWith('-') ? 'text-error' : 'text-success'}`}>{r.delta}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
