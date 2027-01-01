'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { OBJECTION_TOPIC, type ReturnDetail } from '@/lib/car-return';
import { carReturnApi } from '@/lib/car-return-api';
import { supportApi } from '@/lib/support';
import { FormError, fieldErrorProps, useFormError } from '@/lib/form-errors';
import { ReturnRecordView } from '@/components/car/ReturnRecordView';
import { PhotoGrid } from '@/components/car/HandoverPhotos';
import { DEPOSIT_NOTICE } from '@/lib/car-return';
import { useT } from '@/lib/i18n-context';

/**
 * DECISIONS-3112 1.5: on the customer's order, a picked up car shows its return record with the photos and an "İtiraz et"
 * button that opens a support case of the order (topic "Araç iadesi ve hasar"). The objection does not stop the money.
 * Renders nothing for a car that was not handed over yet.
 */
export function CarReturnPanel({ orderId, itemId }: { orderId: string; itemId: string }) {
  const [rentalId, setRentalId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ReturnDetail | null>(null);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [caseId, setCaseId] = useState<string | null>(null);
  const { error, attempt, setError } = useFormError();
  const { t, locale } = useT();

  useEffect(() => {
    let alive = true;
    carReturnApi.orderCars(orderId).then(async r => {
      const mine = (r.data ?? []).find(c => c.orderItemId === itemId);
      if (!mine || !alive) return;
      setRentalId(mine.rentalId);
      const d = await carReturnApi.customerDetail(mine.rentalId);
      if (alive) setDetail(d.data);
    }).catch(() => { /* no record to show */ });
    return () => { alive = false; };
  }, [orderId, itemId]);

  if (!rentalId) return null;
  const pickupPhotos = detail?.facts.pickupPhotoIds ?? [];
  // car return lane 2 E: who holds the deposit, once on the customer's page
  const deposit = <p className="text-xs text-on-surface-variant" data-testid="deposit-notice">{t(DEPOSIT_NOTICE)}</p>;
  if (!detail?.current) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-on-surface-variant" data-testid="car-picked-up"><span className="font-semibold text-on-surface">{t('Araçta')}.</span> {t('Araç teslim alındı. Dönüşte firma iade kaydını girer.')}</p>
        <PhotoGrid title={t('Teslimde')} ids={pickupPhotos} loadPhoto={p => carReturnApi.customerPhoto(rentalId, p)} t={t} />
        {deposit}
      </div>
    );
  }

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) { setError(t('İtirazınızı kısaca yazın.')); return; }
    setBusy(true);
    setError(null);
    try {
      const c = await supportApi.open({ orderId, orderItemId: itemId, subject: OBJECTION_TOPIC, message: message.trim() });
      setCaseId(c.data.id);
      setOpen(false);
    } catch {
      setError(t('Gönderilemedi. Yeniden deneyin.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 rounded-xl border border-outline-variant p-3" data-testid="car-return-record">
      <p className="font-semibold text-on-surface">{t('Araç iade kaydı')} <span className="ml-1 rounded-full bg-tertiary-container px-2 py-0.5 text-xs text-on-tertiary-container" data-testid="car-stage">{t('Tamamlandı')}</span></p>
      <PhotoGrid title={t('Teslimde')} ids={pickupPhotos} loadPhoto={p => carReturnApi.customerPhoto(rentalId, p)} t={t} />
      {pickupPhotos.length > 0 && <p className="text-sm font-semibold text-on-surface">{t('Dönüşte')}</p>}
      <ReturnRecordView record={detail.current} loadPhoto={p => carReturnApi.customerPhoto(rentalId, p)} t={t} locale={locale} deposit={detail.facts.depositAmount} />
      {deposit}
      {caseId ? (
        <p role="status" className="text-sm">
          {t('İtirazınız alındı.')} <Link href="/support" className="font-semibold text-primary underline">{t('Talebi görüntüle')}</Link>
        </p>
      ) : open ? (
        <form onSubmit={send} noValidate className="space-y-2">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-on-surface-variant">{t('İtirazınız')}</span>
            <textarea value={message} onChange={e => setMessage(e.target.value)} rows={3} maxLength={2000}
              className="w-full rounded-xl border border-outline-variant bg-surface-container-lowest p-2 text-sm"
              {...fieldErrorProps('car-objection-error', error)} />
          </label>
          <FormError id="car-objection-error" message={error} attempt={attempt} />
          <p className="text-xs text-on-surface-variant">{t('İtirazınız firmaya ve Waylo operasyon ekibine iletilir.')}</p>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy}
              className="min-h-11 rounded-2xl bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-hover active:bg-primary-pressed disabled:opacity-60">
              {busy ? t('Gönderiliyor...') : t('İtirazı gönder')}
            </button>
            <button type="button" onClick={() => setOpen(false)}
              className="min-h-11 rounded-2xl border border-outline-variant px-4 text-sm font-semibold text-primary hover:bg-surface-container-low active:bg-surface-container">
              {t('Vazgeç')}
            </button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setOpen(true)}
          className="min-h-11 rounded-2xl border border-outline-variant px-4 text-sm font-semibold text-primary hover:bg-surface-container-low active:bg-surface-container">
          {t('İtiraz et')}
        </button>
      )}
    </div>
  );
}
