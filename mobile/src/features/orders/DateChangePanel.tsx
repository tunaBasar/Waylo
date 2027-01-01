// CHANGE-DATE-CONTRACT (D138): "Tarihi değiştir" on a paid HOTEL, CAR or BUS item. Twin of frontend/src/components/DateChangePanel.tsx.
import { useState } from 'react';
import { Text } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { api, ApiError, type Order } from '@/api';
import { Button, Card, ErrorBanner, Muted } from '@/components/ui';
import { useT } from '@/i18n/LanguageContext';
import { useTheme } from '@/theme/ThemeContext';
import {
  DATE_CHANGE_OLD_VALID, DATE_CHANGE_OVERLAP, DATE_CHANGE_PROMO, DATE_CHANGE_REASON, DATE_CHANGE_REFUND_LINE, DATE_CHANGE_STEPS,
  linkableOrders, rebookSearchUrl, type DateChangeOptions, type DateChangeView, type RebookItem,
} from './rebook';

const e = encodeURIComponent;

export const dateChangeApi = {
  open: () => api.get<DateChangeView[]>('/api/orders/date-changes'),
  options: (orderId: string, itemId: string) => api.get<DateChangeOptions>(`/api/orders/${e(orderId)}/items/${e(itemId)}/date-change`),
  start: (orderId: string, itemId: string, newOrderId: string) => api.post<DateChangeView>(`/api/orders/${e(orderId)}/items/${e(itemId)}/date-change`, { newOrderId }),
  complete: (id: string, seenRefund: number | null) => api.post<DateChangeView>(`/api/orders/date-changes/${e(id)}/complete`, { seenRefund }),
  keep: (id: string) => api.post<DateChangeView>(`/api/orders/date-changes/${e(id)}/keep`, {}),
};

export function DateChangePanel({ orderId, item, orders, openChange, money, onChanged }: {
  orderId: string; item: RebookItem & { id: string }; orders: Order[]; openChange: DateChangeView | null;
  money: (v: number) => string; onChanged: () => void;
}) {
  const { t } = useT();
  const { color, type } = useTheme();
  const router = useRouter();
  const [opt, setOpt] = useState<DateChangeOptions | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [seen, setSeen] = useState<number | null>(null);
  async function run(f: () => Promise<unknown>) {
    setBusy(true); setMsg(null);
    try { await f(); } catch (err) {
      if (err instanceof ApiError && err.code === 'DATE_CHANGE_COST_CHANGED') {
        setSeen((await dateChangeApi.options(orderId, item.id)).refund ?? 0);
      }
      setMsg(err instanceof ApiError ? err.message : t('İşlem yapılamadı.'));
    } finally { setBusy(false); }
  }

  if (openChange) {
    return (
      <Card>
        <Text style={{ ...type.titleMd, color: color.onSurface }}>{t(DATE_CHANGE_OLD_VALID)}</Text>
        {!openChange.newOrderPaid ? <Muted>{t('Yeni rezervasyonu ödediğinizde eskisini buradan iptal edebilirsiniz.')}</Muted> : null}
        {seen !== null ? <Muted>{t(DATE_CHANGE_REFUND_LINE, { refund: money(seen) })}</Muted> : null}
        {openChange.newOrderPaid ? <Button kind="danger" title={t('Eski rezervasyonu iptal et')} disabled={busy}
          onPress={() => { void run(async () => { await dateChangeApi.complete(openChange.id, seen); onChanged(); }); }} /> : null}
        <Button kind="secondary" title={t('İkisini de tut')} disabled={busy}
          onPress={() => { void run(async () => { await dateChangeApi.keep(openChange.id); onChanged(); }); }} />
        <ErrorBanner message={msg} />
      </Card>
    );
  }

  if (!opt) {
    return (
      <>
        <Button kind="secondary" title={busy ? t('İşleniyor...') : t('Tarihi değiştir')} disabled={busy}
          onPress={() => { void run(async () => setOpt(await dateChangeApi.options(orderId, item.id))); }} />
        <ErrorBanner message={msg} />
      </>
    );
  }

  const choices = linkableOrders(orders, orderId, item.vertical, []);
  return (
    <Card>
      {!opt.eligible ? (
        <>
          <Muted>{t(DATE_CHANGE_REASON[opt.reason ?? ''] ?? DATE_CHANGE_REASON.NOT_CANCELLABLE)}</Muted>
          {opt.reason !== 'CANCELLED' && opt.reason !== 'STARTED'
            ? <Button kind="secondary" title={t('Destek talebi aç')} disabled={busy} onPress={() => { void run(async () => { await api.post('/api/me/support-cases', { orderId, orderItemId: item.id, topic: 'DATE_CHANGE', subject: t('Tarih değişikliği'), message: t('Tarihi değiştir') }); setMsg(t('Tarih değişikliği talebi açıldı.')); }); }} /> : null}
        </>
      ) : (
        <>
          <Muted>{t(DATE_CHANGE_STEPS)}</Muted>
          <Text style={{ ...type.titleMd, color: color.onSurface }}>{t(DATE_CHANGE_REFUND_LINE, { refund: money(opt.refund ?? 0) })}</Text>
          {opt.promoCode ? <Muted>{t(DATE_CHANGE_PROMO)}</Muted> : null}
          {item.vertical === 'HOTEL' ? <Muted>{t(DATE_CHANGE_OVERLAP)}</Muted> : null}
          <Button kind="secondary" title={t('Yeni tarih ara')} onPress={() => router.push(rebookSearchUrl(item) as Href)} />
          {choices.length > 0 ? <Muted>{t('Yeni rezervasyonu seçin')}</Muted> : null}
          {choices.map(o => (
            <Button key={o.id} kind="secondary" disabled={busy}
              title={`${t('Bağla')}: ${o.items?.find(i => i.vertical === item.vertical)?.description ?? o.id.slice(0, 8)} · ${money(o.totalAmount)}`}
              onPress={() => { void run(async () => { await dateChangeApi.start(orderId, item.id, o.id); onChanged(); }); }} />
          ))}
        </>
      )}
      <Button kind="secondary" title={t('Vazgeç')} onPress={() => { setOpt(null); setMsg(null); }} />
      <ErrorBanner message={msg} />
    </Card>
  );
}
