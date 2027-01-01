import { useMemo, useState } from 'react';
import { CAR_DEPOSIT_HELP_TITLE } from '@/features/cars/depositHelp';
import { useRouter } from 'expo-router';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { faqGroups, filterFaq } from '@/features/help/faq';
import { SUPPORT_HOURS_TEXT } from '@/features/support/hours';
import { Hint, Icon, Section, StackScreen } from '@/features/account/AccountUi';
import { MIN_TOUCH, space, type Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

const makeStyles = ({ color, radius }: Theme) => StyleSheet.create({
  search: { minHeight: MIN_TOUCH, borderRadius: radius.lg, backgroundColor: color.surfaceContainer, paddingHorizontal: space.md },
  q: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: MIN_TOUCH },
});

function Question({ q, a, open }: { q: string; a: string; open: boolean }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const [manual, setManual] = useState(false);
  const expanded = open || manual;
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={q} onPress={() => setManual(!manual)}>
        <View style={s.q}>
          <Text style={[type.bodyLg, { flex: 1, color: color.onSurface }]}>{q}</Text>
          <Icon name={expanded ? 'chevron-up' : 'chevron-down'} tint={color.outline} />
        </View>
      </Pressable>
      {expanded ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{a}</Text> : null}
    </View>
  );
}

/** Help and frequently asked questions (SUPPORT-HOURS-CONTRACT.md section 2). */
export default function Help() {
  const { color, type } = useTheme();
  const router = useRouter();
  const s = useStyles(makeStyles);
  const { t } = useT();
  const [query, setQuery] = useState('');
  const groups = useMemo(() => filterFaq(faqGroups(t), query), [query, t]);
  const searching = query.trim().length > 0;
  return (
    <StackScreen title={t('Yardım ve sık sorulan sorular')} subtitle={t(SUPPORT_HOURS_TEXT)}>
      <TextInput accessibilityLabel={t('Sorularda ara')} placeholder={t('Örneğin: iptal, otobüs, check-in')} placeholderTextColor={color.outline}
        value={query} onChangeText={setQuery} autoCorrect={false} style={[s.search, type.bodyLg, { color: color.onSurface }]} />
      <Pressable accessibilityRole="link" onPress={() => router.push('/arac-hasar-depozito' as never)} style={{ minHeight: 44, justifyContent: 'center' }} testID="help-car-deposit"><Text style={{ color: color.primary, textDecorationLine: 'underline' }}>{t(CAR_DEPOSIT_HELP_TITLE)}</Text></Pressable>
      {groups.length === 0 ? <Hint>{t('Aramanızla eşleşen soru yok. Başka bir sözcük deneyin.')}</Hint> : null}
      {groups.map((g) => (
        <Section key={g.id} title={g.title}>
          {g.items.map((i) => <Question key={i.q} q={i.q} a={i.a} open={searching} />)}
        </Section>
      ))}
    </StackScreen>
  );
}
