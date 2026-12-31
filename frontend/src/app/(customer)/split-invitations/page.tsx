'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import { deadlineCountdown, splitApi, splitErrorText, type SplitInvitation } from '@/lib/split';
import { displayItemText } from '@/lib/order-text';
import { useT } from '@/lib/i18n-context';

const money = (v: number, currency: string) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency }).format(v);

export default function SplitInvitationsPage() {
  const { t } = useT();
  const [list, setList] = useState<SplitInvitation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);

  const load = useCallback(() => {
    splitApi.invitations()
      .then(r => { setList(r.data ?? []); setError(null); })
      .catch((err: unknown) => setError(err instanceof ApiError ? splitErrorText(err) : t('Davetler yüklenemedi')));
  }, [t]);
  useEffect(() => { load(); }, [load]);

  const answer = async (inv: SplitInvitation, accept: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await (accept ? splitApi.accept(inv.orderId, inv.myShareId) : splitApi.decline(inv.orderId, inv.myShareId));
      load();
    } catch (err) {
      setError(err instanceof ApiError ? splitErrorText(err) : t('İşlem tamamlanamadı'));
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-space-md max-w-lg mx-auto">
      <h2 className="text-xl font-semibold text-on-surface tracking-tight">{t('Bölüşme davetleri')}</h2>
      {error && <p className="rounded-xl bg-error-container p-3 text-sm text-on-error-container">{error}</p>}
      {list === null ? (
        !error && <p className="text-sm text-on-surface-variant">{t('Yükleniyor...')}</p>
      ) : list.length === 0 ? (
        <p className="text-sm text-on-surface-variant">{t('Bekleyen davet yok.')}</p>
      ) : list.map(inv => (
        <div key={`${inv.orderId}-${inv.myShareId}`} className="rounded-xl bg-surface-container-lowest p-4 shadow-sm space-y-1" data-testid="split-invitation">
          <p className="text-sm font-semibold text-on-surface">{t('{name} hesabı sizinle bölüşmek istiyor', { name: inv.ownerDisplayName })}</p>
          {inv.items.map((d, i) => <p key={i} className="text-xs text-on-surface-variant">{displayItemText(d, t)}</p>)}
          <p className="text-xs text-on-surface-variant">{t('Toplam: {amount}', { amount: money(inv.totalAmount, inv.currency) })}</p>
          <p className="text-lg font-bold text-primary">{t('Payınız: {amount}', { amount: money(inv.myShareAmount, inv.currency) })}</p>
          <p className="text-xs font-medium text-error">{deadlineCountdown(inv.deadlineAt, now)}</p>
          <div className="flex flex-wrap gap-2 pt-1">
            {inv.myShareStatus === 'INVITED' && (
              <>
                <button type="button" disabled={busy} onClick={() => void answer(inv, true)}
                  className="rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary disabled:opacity-50">{t('Kabul et')}</button>
                <button type="button" disabled={busy} onClick={() => void answer(inv, false)}
                  className="rounded-xl bg-surface-container px-3 py-1.5 text-xs font-semibold text-on-surface disabled:opacity-50">{t('Reddet')}</button>
              </>
            )}
            <Link href="/orders" className="rounded-xl bg-secondary-container px-3 py-1.5 text-xs font-semibold text-on-secondary-container">{t('Siparişi aç')}</Link>
          </div>
        </div>
      ))}
    </div>
  );
}