import { StyleSheet, Text, View } from 'react-native';
import type { CartItem } from '@/api';
import { Field } from '@/components/ui';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { IDENTITY_NOTE, duffelPassportNumbers } from './identity';

const PASSPORT_NUMBER = /^[A-Za-z0-9]{5,20}$/;

/**
 * PERSONA-FIXES-CONTRACT 7.2: passport number per passenger of a DUFFEL item whose offer asked for the passport (twin of
 * the web cart). The number is never stored, it lives in memory only.
 */
export function CartPassport({ item, onChange }: { item: CartItem; onChange: (numbers: string[]) => void }) {
  const s = useStyles(makeStyles);
  const { t } = useT();
  const numbers = duffelPassportNumbers(item);
  const rows = Array.isArray(item.request.flightPassengers) ? (item.request.flightPassengers as Record<string, unknown>[]) : [];
  return (
    <View style={s.wrap}>
      <Text style={s.note}>{t(IDENTITY_NOTE)}</Text>
      {numbers.map((n, idx) => {
        const name = `${String(rows[idx]?.firstName ?? '')} ${String(rows[idx]?.lastName ?? '')}`.trim() || t('{number}. yolcu', { number: idx + 1 });
        const bad = n.trim() !== '' && !PASSPORT_NUMBER.test(n.trim());
        return (
          <View key={idx} style={s.passenger}>
            <Field label={t('{name} Pasaport No', { name })} value={n} maxLength={20} autoCapitalize="characters" autoCorrect={false}
              onChangeText={(v) => onChange(numbers.map((x, j) => (j === idx ? v : x)))} />
            {bad ? <Text style={s.error}>{t('Geçerli bir pasaport numarası girin (5-20 harf veya rakam).')}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

const makeStyles = ({ color, type }: Theme) => StyleSheet.create({
  wrap: { gap: space.md, marginTop: space.md },
  note: { ...type.bodyMd, color: color.onSurfaceVariant },
  passenger: { gap: space.xs },
  error: { ...type.bodyMd, color: color.error },
});
