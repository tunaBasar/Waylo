import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { Pressable } from '@/components/Tap';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

type Props<T> = { items: T[]; text: (e: T) => string; label: (e: T) => string; onPick: (e: T) => void; onClear: () => void };

/** "Son aramalar" chips under a search form. Renders nothing when the list is empty. */
export function RecentSearches<T>({ items, text, label, onPick, onClear }: Props<T>) {
  const s = useStyles(makeStyles);
  const { t } = useT();
  if (items.length === 0) return null;
  return (
    <View style={s.wrap}>
      <View style={s.head}>
        <Text {...subHeading} style={s.title}>{t('Son aramalar')}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Son aramaları temizle')} onPress={onClear} style={s.clear}>
          <Text style={s.clearText}>{t('Temizle')}</Text>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={s.chips}>
        {items.map((e, i) => (
          <Pressable key={i} accessibilityRole="button" accessibilityLabel={label(e)} onPress={() => onPick(e)} style={s.chip}>
            <Text numberOfLines={1} style={s.chipText}>{text(e)}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  wrap: { gap: space.xs },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { ...type.labelSm, color: color.onSurfaceVariant },
  clear: { minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, justifyContent: 'center', alignItems: 'flex-end' },
  clearText: { ...type.labelLg, color: color.primary },
  chips: { gap: space.sm },
  chip: { minHeight: MIN_TOUCH, justifyContent: 'center', paddingHorizontal: space.md, borderRadius: radius.full, backgroundColor: color.surfaceContainer },
  chipText: { ...type.bodyMd, color: color.onSurface },
});
