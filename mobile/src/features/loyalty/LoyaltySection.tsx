import { useState } from 'react';
import { Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { Pressable } from '@/components/Tap';
import { Card, Muted } from '@/components/ui';
import { useAsync } from '@/features/useAsync';
import { useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { loyaltyApi } from './api';
import { balanceText, historyRows, orderLoyaltyLines } from './rules';
import { MIN_SPEND_POINTS, earnLine, pendingForOrder, pendingLine, spendHiddenLine, type EarnOrder } from './pointsEarn';
import { ordersApi } from '@/features/orders/api';

const day = (iso: string, locale: string) => new Date(iso).toLocaleDateString(locale, { timeZone: 'Europe/Istanbul' });

/** LOYALTY-CONTRACT.md 5 (profile): balance in points and TL, "Nasıl çalışır?" and the ledger history. */
export function LoyaltySection() {
  const { color, type } = useTheme();
  const { t, locale } = useT();
  const state = useAsync(() => loyaltyApi.mine(20), []);
  const [open, setOpen] = useState(false);
  // TOUR-TRUST-CONTRACT 7: points of paid orders not credited yet
  const orders = useAsync(() => ordersApi.list(), []);
  const d = state.data;
  if (!d) return state.error ? <Muted>{t('Puan bilgisi şu an alınamadı.')}</Muted> : null;
  return (
    <Card>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text {...subHeading} style={[type.titleMd, { color: color.onSurface }]}>{t('Puanlarım')}</Text>
        <Text style={[type.labelLg, { color: color.primary }]}>{balanceText(d.points, t, locale)}</Text>
      </View>
      {d.heldPoints > 0 ? <Muted>{t('{count} puan ödemesi bekleyen siparişte ayrıldı.', { count: d.heldPoints.toLocaleString(locale) })}</Muted> : null}
      {d.earningEnabled && pendingLine(t, (orders.data ?? []) as EarnOrder[], d.history, locale) ? <Muted>{pendingLine(t, (orders.data ?? []) as EarnOrder[], d.history, locale)}</Muted> : null}
      {d.points < MIN_SPEND_POINTS ? <Muted>{spendHiddenLine(t, d.points, locale)}</Muted> : null}
      <Pressable accessibilityRole="button" onPress={() => setOpen((o) => !o)}>
        <Text style={[type.labelLg, { color: color.primary }]}>{t('Nasıl çalışır?')}</Text>
      </Pressable>
      {open ? d.howItWorks.map((line) => <Muted key={line}>{`• ${line}`}</Muted>) : null}
      {d.history.length === 0 ? <Muted>{t('Henüz puan hareketi yok.')}</Muted> : historyRows(d.history, t).map((r) => (
        <View key={r.id} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          {/* The text wraps and the points keep their full width (11.12 emulator: "+5.000" was cut off at the card edge). */}
          <View style={{ flex: 1, minWidth: 0 }}><Muted>{`${day(r.createdAt, locale)} · ${r.text}`}</Muted></View>
          <Text style={[type.labelLg, { flexShrink: 0, color: r.delta.startsWith('-') ? color.error : color.success }]}>{r.delta}</Text>
        </View>
      ))}
    </Card>
  );
}

/** Order detail: "Bu siparişte 1.250 puan kullanıldı" / "Bu siparişten 980 puan kazandınız". */
export function OrderLoyaltyLines({ orderId, order }: { orderId: string; order?: EarnOrder }) {
  const { t, locale } = useT();
  const state = useAsync(() => loyaltyApi.forOrder(orderId), [orderId]);
  const mine = useAsync(() => loyaltyApi.mine(1), [], !!order);
  // TOUR-TRUST-CONTRACT 7: a paid order whose points are not credited yet says how many it earns and when
  const pending = state.data && order && mine.data?.earningEnabled ? earnLine(t, pendingForOrder(order, state.data), locale) : null;
  const lines = state.data ? [...orderLoyaltyLines(state.data, t, locale), ...(pending ? [pending] : [])] : [];
  if (lines.length === 0) return null;
  return <>{lines.map((l) => <Muted key={l}>{l}</Muted>)}</>;
}
