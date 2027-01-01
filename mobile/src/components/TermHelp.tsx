import { useState } from 'react';
import { Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { TERM_TEXT, type TermKey } from '@/features/terms/terms';

/**
 * i3 (01.01.2027): a "?" button after a word that opens a short explanation under it. Twin of the web TermHelp:
 * the screen reader hears "Bu ne demek: PNR" and whether it is open.
 */
export function TermHelp({ term, showWord = false }: { term: TermKey; showWord?: boolean }) {
  const { t } = useT();
  const { color, type } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }}
        accessibilityLabel={t('Bu ne demek: {term}', { term: t(term) })} hitSlop={10} testID="term-help"
        style={{ alignSelf: 'flex-start', minWidth: 28, paddingHorizontal: showWord ? 10 : 0, height: 28, borderRadius: 14, borderWidth: 1, borderColor: color.outlineVariant, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={[type.labelLg, { color: color.primary }]}>{showWord ? `${t(term)} ?` : '?'}</Text>
      </Pressable>
      {open ? <Text style={[type.bodyMd, { color: color.onSurface, marginTop: 4 }]}>{t(TERM_TEXT[term])}</Text> : null}
    </View>
  );
}
