/** DECISIONS-3112 6.3: the order's own pre-information form and distance sales contract in the app (same sections as web /orders/{id}/sozlesme). */
import { Stack, useLocalSearchParams } from 'expo-router';
import { AsyncView, Screen } from '@/components/ui';
import { ordersApi } from '@/features/orders/api';
import { useAsync } from '@/features/useAsync';
import { displayItemText, fmtLocal, money, orderItemPolicyText, taxLinesText } from '@/features/format';
import { DraftNote, LegalSections } from '@/features/legal/LegalUi';
import { orderContractSections } from '@/features/legal/legalTexts';

const KIND: Record<string, string> = { HOTEL: 'Otel', FLIGHT: 'Uçuş', BUS: 'Otobüs', CAR: 'Araç kiralama' };

export default function OrderContract() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useAsync(() => ordersApi.get(String(id)), [id]);
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Sözleşme' }} />
      <DraftNote />
      <AsyncView state={state} emptyText="Sipariş bulunamadı.">
        {(o) => (
          <LegalSections sections={orderContractSections({
            orderId: o.id, createdText: fmtLocal(o.createdAt), totalText: money(o.totalAmount, o.currency),
            items: (o.items ?? []).map((i) => ({
              vertical: i.vertical,
              title: `${KIND[i.vertical] ?? 'Hizmet'}: ${displayItemText(i.description)}`,
              provider: i.vertical === 'FLIGHT' ? i.flight?.airline ?? null : null,
              amountText: money(i.subtotal, i.currency),
              taxText: taxLinesText(i.taxLines, i.currency) || null,
              feeText: i.serviceFeeAmount && i.serviceFeeAmount > 0 ? `Waylo hizmet bedeli: ${money(i.serviceFeeAmount, i.currency)}` : null,
              cancelText: orderItemPolicyText(i),
            })),
          })} />
        )}
      </AsyncView>
    </Screen>
  );
}
