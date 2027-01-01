import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { loadSeen } from '@/features/support/seen';
import { Pressable } from '@/components/Tap';
import { Stack } from 'expo-router';
import { useRouter, type Href } from 'expo-router';
import { useAsync } from '@/features/useAsync';
import { capabilitiesText, caseOrigin, hasNewAnswer, statusLabel, supportApi, type SupportCase } from '@/features/support/api';
import { SUPPORT_HOURS_TEXT } from '@/features/support/hours';
import { AsyncView, Button } from '@/components/ui';
import { AppHeader } from '@/components/AppHeader';
import { StatusPill } from '@/components/StatusPill';
import { Hint, Icon, Section, useAccountStyles } from '@/features/account/AccountUi';
import { space, type Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

const makeStyles = ({ color }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  content: { padding: space.xl, gap: space.md },
  rowLine: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  grow: { flex: 1, gap: space.xs },
});

export default function SupportList() {
  const router = useRouter();
  const { t, locale } = useT();
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const accountStyles = useAccountStyles();
  const caps = useAsync(() => supportApi.capabilities(), []);
  const cases = useAsync(() => supportApi.myList(), []);
  const [refreshing, setRefreshing] = useState(false);
  // A2: "Yeni yanıt" until the case is opened on this device; re-read when the list comes back into view
  const [seen, setSeen] = useState<Record<string, string>>({});
  useFocusEffect(useCallback(() => { void loadSeen().then(setSeen); }, []));
  // A4: "Bana yalnız yazın, aramayın"
  const [writtenOnly, setWrittenOnly] = useState<boolean | null>(null);
  useEffect(() => { supportApi.myContactPreference().then(r => setWrittenOnly(r.writtenOnly)).catch(() => setWrittenOnly(null)); }, []);
  const toggleWrittenOnly = (v: boolean) => {
    setWrittenOnly(v);
    supportApi.setMyContactPreference(v).then(r => setWrittenOnly(r.writtenOnly)).catch(() => setWrittenOnly(!v));
  };
  const reloadCases = cases.reload;
  const reloadCaps = caps.reload;
  function onRefresh() {
    setRefreshing(true);
    reloadCases(); reloadCaps();
    setTimeout(() => setRefreshing(false), 600);
  }
  return (
    <View style={s.root}>
    <Stack.Screen options={{ headerShown: false }} />
    <AppHeader title={t('Destek taleplerim')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/hotels'))} />
    <ScrollView style={s.root} contentContainerStyle={s.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} accessibilityLabel={t('Yenile')} />}>
      <Section>
        <Hint>{t(SUPPORT_HOURS_TEXT)}</Hint>
        <Pressable accessibilityRole="link" accessibilityLabel={t('Yardım ve sık sorulan sorular')} onPress={() => router.push('/yardim' as Href)}>
          <Text style={accountStyles.strong}>{t('Yardım ve sık sorulan sorular')}</Text>
        </Pressable>
      </Section>
      {writtenOnly !== null ? (
        <Section>
          <View style={s.rowLine}>
            <View style={s.grow}>
              <Text style={accountStyles.strong}>{t('Bana yalnız yazın, aramayın.')}</Text>
              <Hint>{t('Destek ekibimiz ve işletmeler bu tercihi talebinizin yanında görür.')}</Hint>
            </View>
            <Switch value={writtenOnly} onValueChange={toggleWrittenOnly} accessibilityRole="switch"
              accessibilityLabel={t('Bana yalnız yazın, aramayın.')} testID="support-written-only" />
          </View>
        </Section>
      ) : null}
      {caps.data ? <Section><Hint>{capabilitiesText(caps.data, t)}</Hint></Section> : null}
      <Button title={t('Yeni talep')} onPress={() => router.push('/support/new' as Href)} />
      <AsyncView<SupportCase[]> state={cases} isEmpty={(d) => d.length === 0} emptyText={t('Henüz destek talebiniz yok. Yeni talep açabilir ya da bir siparişinizin detayından talep oluşturabilirsiniz.')}>
        {(list) => list.map((c) => (
          <Pressable key={c.id} accessibilityRole="button"
            accessibilityLabel={`${c.subject}, ${statusLabel(c.status, t)}${hasNewAnswer(c, seen) ? `, ${t('Yeni yanıt')}` : ''}`}
            onPress={() => router.push(`/support/${c.id}` as Href)}>
            <Section>
              <View style={s.rowLine}>
                <View style={s.grow}>
                  <Text style={accountStyles.strong}>{c.subject}</Text>
                  <Text style={accountStyles.meta}>{caseOrigin(c, t)} · {new Date(c.updatedAt).toLocaleString(locale)}</Text>
                </View>
                <Icon name="chevron-right" tint={color.outline} />
              </View>
              <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
                {hasNewAnswer(c, seen) ? <StatusPill tone="warning" text={t('Yeni yanıt')} /> : null}
                <StatusPill tone={c.status === 'CLOSED' ? 'neutral' : c.status === 'ANSWERED' ? 'success' : 'warning'} text={statusLabel(c.status, t)} />
              </View>
            </Section>
          </Pressable>
        ))}
      </AsyncView>
    </ScrollView>
    </View>
  );
}
