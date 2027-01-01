import { Text, View } from 'react-native';
import { useT } from '@/i18n/LanguageContext';
import { useTheme } from '@/theme/ThemeContext';
import { space } from '@/theme/theme';
import { fmtLocal } from '@/features/format';

/** y10: the order on screen is the saved ticket (no connection): says so and from when it is. */
export function SavedTicketNote({ order }: { order: object }) {
  const { t } = useT();
  const { color, type } = useTheme();
  const savedAt = (order as { savedAt?: string }).savedAt;
  if (!savedAt) return null;
  return (
    <View accessibilityRole="summary" testID="saved-ticket"
      style={{ gap: space.xs, padding: space.md, borderRadius: 12, backgroundColor: color.warningContainer }}>
      <Text style={[type.titleMd, { color: color.onWarningContainer }]}>{t('Kaydedilmiş bilet. Son güncelleme: {time}', { time: fmtLocal(savedAt) })}</Text>
      <Text style={[type.bodyMd, { color: color.onWarningContainer }]}>{t('İnternet bağlantısı yok. Bilet bilgileri telefonunuzda kayıtlı; iptal ve ödeme için bağlantı gerekir.')}</Text>
    </View>
  );
}
