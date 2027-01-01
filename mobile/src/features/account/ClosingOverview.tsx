/** D144 1 (twin of the web ClosingOverview): what is open before the account can be closed, from the server. */
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { api } from '@/api';
import { Button } from '@/components/ui';
import { money } from '@/features/format';
import { displayItemText } from '@/features/format';
import { useT } from '@/i18n/LanguageContext';
import { useTheme } from '@/theme/ThemeContext';
import {
  AFTER_TRIP_TEXT, BLOCKED_TEXT, CANCEL_AND_REFUND_TEXT, INVITE_TEXT, NOTHING_AHEAD_TEXT, PAID_SHARE_TEXT, UNPAID_TEXT, freeCancelLine, nothingAhead,
  openOrderLine, paidTripsHeadline, type OpenBusiness,
} from './closing';

interface Preview { cancellable: boolean; blockedReason: string | null; currency: string; totalRefund: number }

export function ClosingOverview({ business, points, onLater }: { business: OpenBusiness; points: number; onLater?: () => void }) {
  const { t } = useT();
  const { color, type } = useTheme();
  const router = useRouter();
  const [previews, setPreviews] = useState<Record<string, Preview | null>>({});
  useEffect(() => {
    let alive = true;
    for (const o of business.paidFuture) {
      api.get<Preview>(`/api/orders/${encodeURIComponent(o.orderId)}/cancellation-preview`)
        .then((r) => { if (alive) setPreviews((p) => ({ ...p, [o.orderId]: r })); })
        .catch(() => { if (alive) setPreviews((p) => ({ ...p, [o.orderId]: null })); });
    }
    return () => { alive = false; };
  }, [business]);
  const text = [type.bodyMd, { color: color.onSurface }];
  const muted = [type.bodyMd, { color: color.onSurfaceVariant }];
  const invites = business.splits.filter((s) => s.role === 'PAYER' && s.shareStatus !== 'PAID');
  const paidShares = business.splits.filter((s) => s.role === 'PAYER' && s.shareStatus === 'PAID');
  const nothing = nothingAhead(business);
  const headline = paidTripsHeadline(business, t);
  const open = (id: string) => router.push(`/orders/${encodeURIComponent(id)}` as Href);
  return (
    <View style={{ gap: 8 }}>
      {headline ? <Text style={[type.bodyMd, { color: color.onSurface, fontWeight: '600' }]} testID="closing-headline">{headline}</Text> : null}
      {business.blocking ? <Text style={[type.bodyMd, { color: color.error, fontWeight: '600' }]} accessibilityLiveRegion="assertive">{t(BLOCKED_TEXT)}</Text> : null}
      {business.paidFuture.map((o) => {
        const p = previews[o.orderId];
        return (
          <View key={o.orderId} style={{ gap: 4 }}>
            <Text style={[text, { textDecorationLine: 'underline' }]} accessibilityRole="link" onPress={() => open(o.orderId)}>{openOrderLine(o, line => displayItemText(line, t))}</Text>
            {freeCancelLine(o.freeCancelUntil, t) ? <Text style={muted}>{freeCancelLine(o.freeCancelUntil, t)}</Text> : null}
            <Text style={muted}>{p === undefined ? t('İade tutarı hesaplanıyor...') : p === null ? t('İade tutarı şu an alınamadı; sipariş sayfasında görebilirsiniz.')
              : p.cancellable ? t('Şimdi iptal ederseniz iade: {amount}', { amount: money(p.totalRefund, p.currency) }) : (p.blockedReason ?? t('Bu sipariş artık iptal edilemez.'))}</Text>
            <Button kind="danger" title={t(CANCEL_AND_REFUND_TEXT)} onPress={() => open(o.orderId)} />
            {onLater ? <Button kind="secondary" title={t(AFTER_TRIP_TEXT)} onPress={onLater} /> : null}
          </View>
        );
      })}
      {(business.refunds ?? []).map((r) => (
        <Text key={`${r.orderId}-${r.refundedAt}`} style={[text, { textDecorationLine: 'underline' }]} accessibilityRole="link" onPress={() => open(r.orderId)}>
          {t('{amount} iade edildi (#{code}). Tutarın kartınıza yansıması bankanıza göre birkaç iş günü sürebilir; bu, hesabınızı kapatmanıza engel değildir. Hesabınız kapandıktan sonra sormak isterseniz İletişim sayfasındaki adrese sipariş numarası #{code} ile yazın.', { amount: money(r.amount, r.currency), code: r.code })}
        </Text>
      ))}
      {paidShares.length ? <Text style={[type.bodyMd, { color: color.error }]}>{t(PAID_SHARE_TEXT)}</Text> : null}
      {business.unpaid.length ? <Text style={muted}>{`${t(UNPAID_TEXT)} ${business.unpaid.map(o => openOrderLine(o, line => displayItemText(line, t))).join('; ')}`}</Text> : null}
      {invites.length ? <Text style={muted}>{t(INVITE_TEXT)}</Text> : null}
      {points > 0 ? <Text style={muted}>{t('{count} puanınız hesabınızla birlikte kaybolur.', { count: points.toLocaleString('tr-TR') })}</Text> : null}
      {nothing ? <Text style={muted} testID="closing-nothing">{t(NOTHING_AHEAD_TEXT)}</Text> : null}
    </View>
  );
}
