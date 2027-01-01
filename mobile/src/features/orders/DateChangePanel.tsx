// CHANGE-DATE-CONTRACT (D138): "Tarihi değiştir" on a paid HOTEL, CAR or BUS item. Twin of frontend/src/components/DateChangePanel.tsx.
import { useState } from 'react';
import { AccessibilityInfo, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { api, ApiError, type Order } from '@/api';
import { Button, Card, ErrorBanner, Muted } from '@/components/ui';
import { useT } from '@/i18n/LanguageContext';
import { useTheme } from '@/theme/ThemeContext';
import {
  DATE_CHANGE_OLD_VALID, DATE_CHANGE_OVERLAP, DATE_CHANGE_PROMO, DATE_CHANGE_REASON, DATE_CHANGE_REFUND_LINE, DATE_CHANGE_STEPS,
  linkableOrders, type DateChangeOptions, type DateChangeView, type RebookItem,
} from './rebook';
import { DATE_CHANGE_CONFIRM, dateChangeLabel, keepNights, rebookHref, saveDateChange, type DateChangeItem } from './dateChangeFlow';
import { appHref } from './CompanyCancelHelp';
import { DateField } from '@/components/DateField';
import { addDays, isoDate, istanbulToday, parseIsoDate } from '@/features/dates';

const e = encodeURIComponent;

export const dateChangeApi = {
  open: () => api.get<DateChangeView[]>('/api/orders/date-changes'),
  options: (orderId: string, itemId: string) => api.get<DateChangeOptions>(`/api/orders/${e(orderId)}/items/${e(itemId)}/date-change`),
  start: (orderId: string, itemId: string, newOrderId: string) => api.post<DateChangeView>(`/api/orders/${e(orderId)}/items/${e(itemId)}/date-change`, { newOrderId }),
  complete: (id: string, seenRefund: number | null) => api.post<DateChangeView>(`/api/orders/date-changes/${e(id)}/complete`, { seenRefund }),
  keep: (id: string) => api.post<DateChangeView>(`/api/orders/date-changes/${e(id)}/keep`, {}),
};

export function DateChangePanel({ orderId, item, orders, openChange, money, onChanged }: {
  orderId: string; item: RebookItem & DateChangeItem & { currency?: string }; orders: Order[]; openChange: DateChangeView | null;
  money: (v: number) => string; onChanged: () => void;
}) {
  const { t, locale } = useT();
  const { color, type } = useTheme();
  const router = useRouter();
  const [opt, setOpt] = useState<DateChangeOptions | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [seen, setSeen] = useState<number | null>(null);
  // i4-cift-3: one question with name, days and exact refund before the old booking is cancelled
  const [ask, setAsk] = useState<number | null>(null);
  // i4-cift-3: the new days are chosen here and travel to the hotel screen (old days until changed)
  const [newIn, setNewIn] = useState<Date | null>(item.checkIn ? parseIsoDate(item.checkIn) : null);
  const [newOut, setNewOut] = useState<Date | null>(item.checkOut ? parseIsoDate(item.checkOut) : null);
  async function run(f: () => Promise<unknown>) {
    setBusy(true); setMsg(null);
    try { await f(); } catch (err) {
      if (err instanceof ApiError && err.code === 'DATE_CHANGE_COST_CHANGED') {
        const r = (await dateChangeApi.options(orderId, item.id)).refund ?? 0;
        setSeen(r);
        setAsk(r);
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
        {ask !== null ? (
          <>
            <Text style={{ ...type.bodyMd, color: color.onSurface }}>{t(DATE_CHANGE_CONFIRM, { label: dateChangeLabel(item, locale), refund: money(ask) })}</Text>
            <Button kind="danger" title={busy ? t('İşleniyor...') : t('Evet, eski rezervasyonu iptal et')} disabled={busy}
              onPress={() => { void run(async () => { await dateChangeApi.complete(openChange.id, ask); setAsk(null); onChanged(); }); }} />
            <Button kind="secondary" title={t('Vazgeç')} disabled={busy} onPress={() => setAsk(null)} />
          </>
        ) : (
          <>
            {openChange.newOrderPaid ? <Button kind="danger" title={t('Eski rezervasyonu iptal et')} disabled={busy}
              onPress={() => { void run(async () => { setAsk((await dateChangeApi.options(orderId, item.id)).refund ?? 0); }); }} /> : null}
            <Button kind="secondary" title={t('İkisini de tut')} disabled={busy}
              onPress={() => { void run(async () => { await dateChangeApi.keep(openChange.id); onChanged(); }); }} />
          </>
        )}
        <View accessibilityLiveRegion="polite"><ErrorBanner message={msg} /></View>
      </Card>
    );
  }

  if (!opt) {
    return (
      <>
        <Button kind="secondary" title={busy ? t('İşleniyor...') : t('Tarihi değiştir')} disabled={busy}
          onPress={() => { void run(async () => setOpt(await dateChangeApi.options(orderId, item.id))); }} />
        <View accessibilityLiveRegion="polite"><ErrorBanner message={msg} /></View>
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
          {item.vertical === 'HOTEL' && newIn ? (
            <>
              <DateField compact label={t('Yeni giriş')} value={newIn} minimumDate={istanbulToday()} onChange={(d) => { setNewIn(d); if (!newOut || newOut <= d) setNewOut(parseIsoDate(keepNights(newIn ? isoDate(newIn) : '', newOut ? isoDate(newOut) : '', isoDate(d))) ?? addDays(d, 1)); }} />
              {newOut ? <DateField compact label={t('Yeni çıkış')} value={newOut} minimumDate={addDays(newIn, 1)} onChange={setNewOut} /> : null}
            </>
          ) : null}
          <Button kind="secondary" title={t('Yeni tarih ara')} onPress={() => {
            // D138 one path: the search remembers this item; the new order links by itself on its order screen
            saveDateChange({ oldOrderId: orderId, oldItemId: item.id, vertical: item.vertical, label: dateChangeLabel(item, locale), currency: item.currency ?? 'TRY',
              oldFrom: (item.vertical === 'HOTEL' ? item.checkIn : item.pickupAt) ?? null, oldTo: (item.vertical === 'HOTEL' ? item.checkOut : item.returnAt) ?? null,
              wantFrom: item.vertical === 'HOTEL' && newIn && newOut && newOut > newIn ? isoDate(newIn) : null, wantTo: item.vertical === 'HOTEL' && newIn && newOut && newOut > newIn ? isoDate(newOut) : null });
            const to = rebookHref(item, newIn && newOut ? { checkIn: isoDate(newIn), checkOut: isoDate(newOut) } : null);
            router.push(typeof to === 'string' ? to as Href : appHref(to));
          }} />
          {choices.length > 0 ? <Muted>{t('Yeni rezervasyonu zaten yaptıysanız buradan seçebilirsiniz.')}</Muted> : null}
          {choices.length > 0 ? <Muted>{t('Yeni rezervasyonu seçin')}</Muted> : null}
          {choices.map(o => (
            <Button key={o.id} kind="secondary" disabled={busy}
              title={`${t('Bağla')}: ${o.items?.find(i => i.vertical === item.vertical)?.description ?? o.id.slice(0, 8)} · ${money(o.totalAmount)}`}
              onPress={() => { void run(async () => { await dateChangeApi.start(orderId, item.id, o.id); AccessibilityInfo.announceForAccessibility(t('Yeni rezervasyon bağlandı. Eski rezervasyonun iptali için sorulacaksınız.')); onChanged(); }); }} />
          ))}
        </>
      )}
      <Button kind="secondary" title={t('Vazgeç')} onPress={() => { setOpt(null); setMsg(null); }} />
      <View accessibilityLiveRegion="polite"><ErrorBanner message={msg} /></View>
    </Card>
  );
}
