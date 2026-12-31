import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useEffect } from 'react';
import { Text } from 'react-native';
import { subHeading } from '@/components/a11y';
import { Button, Card, Screen } from '@/components/ui';
import { AppHeader } from '@/components/AppHeader';
import { usePaymentResult } from '@/features/orders/HostedPay';
import { resultText } from '@/features/orders/hosted';
import { useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

/** Return screen of the hosted payment (Linking.createURL('odeme/sonuc')): the state comes from the API, the query is a hint. */
export default function PaymentResultScreen() {
  const { order, intent } = useLocalSearchParams<{ order?: string; intent?: string }>();
  const router = useRouter();
  const { t } = useT();
  const { color, type } = useTheme();
  const orderId = typeof order === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(order) ? order : '';
  const intentId = typeof intent === 'string' ? intent : null;
  const result = usePaymentResult(orderId, orderId !== '' || intentId !== null, undefined, intentId);
  // Paid: close the plan flow and open the order inside the orders tab with the success block.
  useEffect(() => {
    if (result.kind !== 'success' || !orderId) return;
    if (router.canDismiss()) router.dismissAll();
    router.navigate(`/orders/${orderId}?yeni=1` as Href);
  }, [result.kind, orderId, router]);
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title={t('Ödeme sonucu')} onBack={() => router.replace('/orders' as Href)} />
      <Screen>
        <Card>
          <Text {...subHeading} accessibilityLiveRegion="polite"
            style={[type.titleMd, { color: result.kind === 'failed' || result.kind === 'expired' ? color.error : color.onSurface }]}>
            {orderId || intentId ? resultText(result.kind, result.failureMessage, t) : t('Sipariş bilgisi bulunamadı.')}
          </Text>
        </Card>
        <Button title={t('Siparişi görüntüle')} onPress={() => router.replace((orderId ? `/orders/${orderId}${result.kind === 'success' ? '?yeni=1' : ''}` : '/orders') as Href)} />
      </Screen>
    </>
  );
}
