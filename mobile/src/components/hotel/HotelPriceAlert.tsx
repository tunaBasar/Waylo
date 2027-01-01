/** D130: twin of the web HotelPriceAlert: "Fiyat alarmı kur" for the stay on the screen, with an optional wished total. */
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Field } from '@/components/ui';
import { useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { PriceAlertButton } from '@/features/priceAlerts/PriceAlertButton';
import { HOTEL_ALERT_HINT, WISHED_PRICE_LABEL, hotelAlertRequest, type HotelStayForAlert } from '@/features/priceAlerts/hotelAlert';

export function HotelPriceAlert({ stay, returnPath }: { stay: HotelStayForAlert; returnPath: string }) {
  const { t } = useT();
  const { color, type } = useTheme();
  const [wished, setWished] = useState('');
  const amount = Number(wished.replace(/\./g, '').replace(',', '.'));
  return (
    <View style={{ gap: 8 }} testID="hotel-price-alert">
      <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t(HOTEL_ALERT_HINT)}</Text>
      <Field label={t(WISHED_PRICE_LABEL)} value={wished} onChangeText={(v) => setWished(v.replace(/[^\d.,]/g, ''))} keyboardType="decimal-pad" placeholder="₺" />
      <PriceAlertButton request={hotelAlertRequest(stay, Number.isFinite(amount) && amount > 0 ? amount : null)} returnPath={returnPath} />
    </View>
  );
}
