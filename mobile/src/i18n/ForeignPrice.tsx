// DECISIONS-3112-CONTRACT 9.1/9.2 (app): foreign estimate next to a lira price, the lira payment note, and the language
// and currency choice for the settings screen.

import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { MIN_TOUCH, space, type Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { DISPLAY_CURRENCIES, type DisplayCurrency } from './fx';
import type { Lang } from './i18n';
import { useForeignPrice, useLanguageChoice, useT } from './LanguageContext';

/** "yaklaşık € 65" for a lira amount; nothing for TRY or a missing or old rate. Put it after the lira price. */
export function ApproxForeign({ amount }: { amount: number | null | undefined }) {
  const { approx } = useForeignPrice();
  const { color, type } = useTheme();
  const text = approx(amount);
  if (!text) return null;
  return <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{text}</Text>;
}

/** Pay screens: the charge is in Turkish lira, whatever currency is shown. */
export function LiraPaymentNote() {
  const { t } = useT();
  const { color, type } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: space.xs, alignItems: 'flex-start' }}>
      <MaterialCommunityIcons name="information-outline" size={16} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
      <Text style={[type.bodyMd, { color: color.onSurfaceVariant, flex: 1 }]}>{t('Ödeme Türk lirası (TRY) ile alınır. Diğer para birimlerindeki tutarlar yaklaşıktır.')}</Text>
    </View>
  );
}

const LANG_OPTIONS: { value: Lang; label: string }[] = [{ value: 'tr', label: 'Türkçe' }, { value: 'en', label: 'English' }];
const CURRENCY_LABEL: Record<DisplayCurrency, string> = { TRY: '₺ TRY', EUR: '€ EUR', USD: '$ USD', GBP: '£ GBP' };

const makeStyles = ({ color, radius, type }: Theme) => StyleSheet.create({
  row: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  chip: { flexGrow: 1, minWidth: 64, minHeight: MIN_TOUCH, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.md },
  chipOn: { borderColor: color.primary, backgroundColor: color.surfaceContainer },
  label: { ...type.titleMd, color: color.onSurface },
  heading: { ...type.titleMd, color: color.onSurface },
  hint: { ...type.bodyMd, color: color.onSurfaceVariant },
});

/** Settings: language (radio) and display currency (radio). */
export function LanguageSettings() {
  const { t } = useT();
  const { lang, currency, setLang, setCurrency } = useLanguageChoice();
  const s = useStyles(makeStyles);
  return (
    <View style={{ gap: space.md }}>
      <Text accessibilityRole="header" style={s.heading}>{t('Dil')}</Text>
      <View accessibilityRole="radiogroup" style={s.row}>
        {LANG_OPTIONS.map((o) => {
          const on = lang === o.value;
          return (
            <Pressable key={o.value} accessibilityRole="radio" accessibilityLabel={o.label} accessibilityState={{ checked: on }}
              onPress={() => setLang(o.value)} style={[s.chip, on && s.chipOn]}>
              <Text style={s.label}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text accessibilityRole="header" style={s.heading}>{t('Gösterilen para birimi')}</Text>
      <Text style={s.hint}>{t('Fiyatlar her zaman önce Türk lirası ile gösterilir, yanında yaklaşık tutar yer alır. Ödeme her zaman Türk lirası ile alınır.')}</Text>
      <View accessibilityRole="radiogroup" style={s.row}>
        {DISPLAY_CURRENCIES.map((c) => {
          const on = currency === c;
          return (
            <Pressable key={c} accessibilityRole="radio" accessibilityLabel={c} accessibilityState={{ checked: on }}
              onPress={() => setCurrency(c)} style={[s.chip, on && s.chipOn]}>
              <Text style={s.label}>{CURRENCY_LABEL[c]}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
