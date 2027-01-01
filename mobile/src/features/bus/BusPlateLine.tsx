import { Text } from 'react-native';
import { useAsync } from '@/features/useAsync';
import { loadPlatesOrTicket } from '@/features/orders/ticketStore';
import { fmtLocal } from '@/features/format';
import { useT } from '@/i18n/LanguageContext';
import { useTheme } from '@/theme/ThemeContext';

/**
 * y10-3 (01.01.2027): "Plaka: 34 ABC 123 (değişebilir)" on the order, the e-ticket and the offline ticket, from 24 hours
 * before the departure; offline the last plate read with its time. Nothing when it is not known yet.
 */
export const PLATE_LINE = 'Plaka: {plate} (değişebilir)';
export const PLATE_SAVED_LINE = 'Plaka: {plate} (değişebilir, {time} itibarıyla)';

export function BusPlateLine({ orderId, itemId }: { orderId: string; itemId: string }) {
  const { t } = useT();
  const { color, type } = useTheme();
  const state = useAsync(() => loadPlatesOrTicket(orderId), [orderId]);
  const p = state.data?.plates.find((x) => x.orderItemId === itemId);
  if (!p) return null;
  return (
    <Text testID="bus-plate" style={[type.bodyLg, { color: color.onSurface, fontWeight: '700' }]}>
      {state.data?.saved ? t(PLATE_SAVED_LINE, { plate: p.plate, time: fmtLocal(p.readAt) }) : t(PLATE_LINE, { plate: p.plate })}
    </Text>
  );
}
