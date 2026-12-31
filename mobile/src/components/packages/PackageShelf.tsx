import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { useRouter, type Href } from 'expo-router';
import { Pressable } from '@/components/Tap';
import { PackageCard } from '@/components/packages/PackageCard';
import { useAsync } from '@/features/useAsync';
import { packagesApi } from '@/features/packages/api';
import { PACKAGE_ALL_TEXT, PACKAGE_SHELF_TITLE } from '@/features/packages/curatedPackages';
import { PACKAGE_SHELF_SIZE } from '@/features/packages/packagePlan';
import { MIN_TOUCH, space } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

/** Keşfet "Hazır paketler" shelf (D118 section 7): max 6, renders nothing while loading, on error or when empty. */
export function PackageShelf() {
  const router = useRouter();
  const { color, type } = useTheme();
  const { t } = useT();
  const s = useStyles(makeStyles);
  const state = useAsync(() => packagesApi.list({ size: PACKAGE_SHELF_SIZE }), []);
  const items = (state.data?.items ?? []).slice(0, PACKAGE_SHELF_SIZE);
  if (state.loading || state.error || items.length === 0) return null;
  return (
    <View style={s.root}>
      <View style={s.head}>
        <Text {...subHeading} style={[type.headlineMd, { color: color.onSurface, flex: 1 }]}>{t(PACKAGE_SHELF_TITLE)}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t(PACKAGE_ALL_TEXT)} onPress={() => router.push('/packages' as Href)} style={s.all}>
          <Text style={[type.labelLg, { color: color.primary }]}>{t(PACKAGE_ALL_TEXT)}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Turlar')} onPress={() => router.push('/turlar' as Href)} style={s.all}>
          <Text style={[type.labelLg, { color: color.primary }]}>{t('Turlar')}</Text>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row}>
        {items.map((p) => <PackageCard key={p.id} pkg={p} width={260} onPress={() => router.push(`/package/${p.id}` as Href)} />)}
      </ScrollView>
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  root: { gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  all: { minHeight: MIN_TOUCH, justifyContent: 'center', paddingHorizontal: space.xs },
  row: { gap: space.md },
});
