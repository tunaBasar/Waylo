/** DECISIONS-3112 6.3: the order's own pre-information form and distance sales contract in the app (same sections as web /orders/{id}/sozlesme). */
import { Stack, useLocalSearchParams } from 'expo-router';
import { AsyncView, Screen } from '@/components/ui';
import { ordersApi } from '@/features/orders/api';
import { sellerFacts } from '@/features/legal/sellerFacts';
import { useT } from '@/i18n/LanguageContext';
import { useAsync } from '@/features/useAsync';
import { displayItemText, fmtLocal, money, orderItemPolicyText, taxLinesText } from '@/features/format';
import { DraftNote, LegalSections } from '@/features/legal/LegalUi';
import { orderContractSections } from '@/features/legal/legalTexts';

const KIND: Record<string, string> = { HOTEL: 'Otel', FLIGHT: 'Uçuş', BUS: 'Otobüs', CAR: 'Araç kiralama', TOUR: 'Paket tur' };

export default function OrderContract() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useT();
  const state = useAsync(async () => {
    const o = await ordersApi.get(String(id));
    return { o, sellers: await sellerFacts(o.items ?? []) };
  }, [id]);
  return (
    <Screen>
      <Stack.Screen options={{ title: t('Sözleşme') }} />
      <DraftNote />
      <AsyncView state={state} emptyText={t('Sipariş bulunamadı.')}>
        {({ o, sellers }) => (
          <LegalSections sections={orderContractSections({
            orderId: o.id, createdText: fmtLocal(o.createdAt), totalText: money(o.totalAmount, o.currency),
            items: (o.items ?? []).map((i) => ({
              vertical: i.vertical,
              title: `${KIND[i.vertical] ?? 'Hizmet'}: ${displayItemText(i.description)}`,
              provider: sellers[i.id]?.provider ?? null,
              licence: sellers[i.id]?.licence ?? null,
              supplier: i.flight?.supplier ?? null,
              carTerms: sellers[i.id]?.carTerms ?? null,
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
