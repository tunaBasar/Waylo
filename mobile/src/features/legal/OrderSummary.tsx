import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Order } from '@/api';
import { useT } from '@/i18n/LanguageContext';
import { ApproxForeign } from '@/i18n/ForeignPrice';
import { displayItemText, orderItemPolicyText } from '@/features/format';
import { sellerFacts } from './sellerFacts';
import { ORDER_SUMMARY_KIND, ORDER_SUMMARY_TEXTS } from './orderSummary';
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
  useEffect(() => {
    let alive = true;
    void sellerFacts(items, undefined, t).then((f) => { if (alive) setSellers(f); }).catch(() => {});
    return () => { alive = false; };
    // the item ids decide; the array itself is new on every render
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps
  const money = (v: number, c: string) => new Intl.NumberFormat(locale, { style: 'currency', currency: c }).format(v);
  return (
    <View style={s.box} testID="order-summary">
      <Text accessibilityRole="header" style={s.title}>{t(ORDER_SUMMARY_TEXTS.title)}</Text>
      {items.map((i) => (
        <View key={i.id} style={{ gap: 2 }}>
          <Text style={s.item}>{`${t(ORDER_SUMMARY_KIND[i.vertical] ?? 'Hizmet')}: ${displayItemText(i.description, t)}`}</Text>
          {sellers[i.id]?.provider ? <Text style={s.muted}>{t(i.vertical === 'BUS' ? ORDER_SUMMARY_TEXTS.busCarrier : ORDER_SUMMARY_TEXTS.seller, { name: sellers[i.id].provider as string })}</Text> : null}
          <Text style={s.muted}>{orderItemPolicyText(i, new Date(), t)}</Text>
        </View>
      ))}
      <Text style={s.item}>{t(ORDER_SUMMARY_TEXTS.total, { amount: money(order.totalAmount, order.currency) })}</Text>
      <ApproxForeign amount={order.totalAmount} />
      <Text style={s.muted}>{t(ORDER_SUMMARY_TEXTS.refund)}</Text>
      <Text style={s.muted}>{t(ORDER_SUMMARY_TEXTS.contact)}</Text>
      {lang !== 'tr' ? <Text style={s.item} testID="order-summary-binding">{t(ORDER_SUMMARY_TEXTS.binding)}</Text> : null}
    </View>
  );
}

const makeStyles = ({ color, type }: Theme) => StyleSheet.create({
  box: { gap: space.sm, padding: space.md, borderRadius: 12, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest },
  title: { ...type.titleMd, color: color.onSurface },
  item: { ...type.bodyMd, color: color.onSurface, fontWeight: '600' },
  muted: { ...type.bodyMd, color: color.onSurfaceVariant },
});
