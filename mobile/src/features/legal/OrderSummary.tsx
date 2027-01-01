import { specialRequestsApi } from '@/features/specialRequests/api';
import { ArrivalSummaryLines } from '@/features/orders/HotelArrivalFacts';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Order } from '@/api';
import { useT } from '@/i18n/LanguageContext';
import { ApproxForeign } from '@/i18n/ForeignPrice';
import { displayItemText, orderItemPolicyText } from '@/features/format';
import { sellerFacts } from './sellerFacts';
import { ORDER_SUMMARY_KIND, ORDER_SUMMARY_TEXTS, splitRoomNumbers, summaryItemLines, summaryRefundLines, summaryOrderLines, type SummaryFormat, type SummaryLineFacts } from './orderSummary';
import { orderInvoiceTitle, orderSummaryFacts } from './orderSummaryFacts';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles } from '@/theme/ThemeContext';

/**
 * Twin of the web OrderSummary (foreign tourists i7, 01.01): a short summary of THIS order above the acceptance box and
 * on top of the contract, only from the order's data: who sells what, the total in lira with the approximate amount, each
 * item's cancellation rule, how the refund comes and where to write. In English it ends with "The Turkish text is binding."
 */
export function OrderSummary({ order }: { order: Order }) {
  const { t, lang, locale } = useT();
  const s = useStyles(makeStyles);
  const items = order.items ?? [];
  const [sellers, setSellers] = useState<Record<string, { provider: string | null }>>({});
  const ids = items.map((i) => i.id).join(',');
  // y4: one item per room (split rooms): each room's typed names come from its special request row
  const hotelCount = items.filter(x => x.vertical === 'HOTEL').length;
  const [splitNames, setSplitNames] = useState<Record<string, string[]>>({});
  const roomNumbers = splitRoomNumbers(items);
  useEffect(() => {
    if (hotelCount < 2) return;
    let alive = true;
    specialRequestsApi.forOrder(order.id).then(r => {
      if (!alive) return;
      const m: Record<string, string[]> = {};
      for (const row of r ?? []) if (row.guestNames?.[0]?.length) m[row.orderItemId] = row.guestNames[0];
      setSplitNames(m);
    }).catch(() => {});
    return () => { alive = false; };
  }, [order.id, hotelCount]);
  useEffect(() => {
    let alive = true;
    void sellerFacts(items, undefined, t).then((f) => { if (alive) setSellers(f); }).catch(() => {});
    return () => { alive = false; };
    // the item ids decide; the array itself is new on every render
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps
  const money = (v: number, c: string) => new Intl.NumberFormat(locale, { style: 'currency', currency: c }).format(v);
  const [facts, setFacts] = useState<Record<string, SummaryLineFacts>>({});
  const [invoiceTitle, setInvoiceTitle] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void orderSummaryFacts(items, t, money).then((f) => { if (alive) setFacts(f); }).catch(() => {});
    void orderInvoiceTitle(order.id).then((v) => { if (alive) setInvoiceTitle(v); });
    return () => { alive = false; };
    // the item ids and the language decide
  }, [ids, lang, order.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const fmt = summaryFormat(locale, money);
  const orderLines = summaryOrderLines({ invoiceTitle, payUntil: null }, t, fmt) // i6-2: the pay-by time is said once, next to the pay button (Istanbul time);
  return (
    <View style={s.box} testID="order-summary">
      <Text accessibilityRole="header" style={s.title}>{t(ORDER_SUMMARY_TEXTS.title)}</Text>
      {items.map((i) => (
        <View key={i.id} style={{ gap: 2 }}>
          <Text style={s.item}>{`${t(ORDER_SUMMARY_KIND[i.vertical] ?? 'Hizmet')}: ${displayItemText(i.description, t)}`}</Text>
          {summaryItemLines(i, { ...(facts[i.id] ?? {}), roomNames: splitNames[i.id] ?? null, roomNumber: roomNumbers[i.id] ?? null }, t, fmt).map((line, k) => (
            <Text key={k} style={s.muted} testID="order-summary-line">{line}</Text>
          ))}
          {sellers[i.id]?.provider ? <Text style={s.muted}>{t(i.vertical === 'BUS' ? ORDER_SUMMARY_TEXTS.busCarrier : ORDER_SUMMARY_TEXTS.seller, { name: sellers[i.id].provider as string })}</Text> : null}
          {i.vertical === 'HOTEL' ? <ArrivalSummaryLines hotelId={i.hotelId} style={s.muted} /> : null}
          <Text style={s.muted}>{orderItemPolicyText(i, new Date(), t)}</Text>
        </View>
      ))}
      <Text style={s.item}>{t(ORDER_SUMMARY_TEXTS.total, { amount: money(order.totalAmount, order.currency) })}</Text>
      <ApproxForeign amount={order.totalAmount} />
      {orderLines.map((line, k) => <Text key={k} style={s.item} testID="order-summary-order-line">{line}</Text>)}
      {summaryRefundLines(order, t, (d) => displayItemText(d, t)).map((l) => <Text key={l} style={s.muted}>{l}</Text>)}
      <Text style={s.muted}>{t(ORDER_SUMMARY_TEXTS.contact)}</Text>
      {lang !== 'tr' ? <Text style={s.item} testID="order-summary-binding">{t(ORDER_SUMMARY_TEXTS.binding)}</Text> : null}
    </View>
  );
}

/** Same rule as the web: local "yyyy-MM-ddTHH:mm" as written, an instant (Z or offset) in Istanbul time. */
export function summaryFormat(locale: string, money: (v: number, c: string) => string): SummaryFormat {
  const day = (iso: string) => {
    const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
  };
  const dateTime = (v: string) => {
    const instant = /(Z|[+-]\d{2}:?\d{2})$/.test(v);
    const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(v);
    const date = instant ? new Date(v) : m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])) : new Date(NaN);
    if (Number.isNaN(date.getTime())) return v;
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: instant ? 'Europe/Istanbul' : 'UTC' }).format(date);
  };
  return { day, dateTime, money };
}

const makeStyles = ({ color, type }: Theme) => StyleSheet.create({
  box: { gap: space.sm, padding: space.md, borderRadius: 12, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest },
  title: { ...type.titleMd, color: color.onSurface },
  item: { ...type.bodyMd, color: color.onSurface, fontWeight: '600' },
  muted: { ...type.bodyMd, color: color.onSurfaceVariant },
});
