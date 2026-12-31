import { ScrollView, StyleSheet, View } from 'react-native';
import { Stack, useRouter, type Href } from 'expo-router';
import { AppHeader } from '@/components/AppHeader';
import { AsyncView } from '@/components/ui';
import { HotelPhotoCardSkeleton } from '@/components/explore/HotelPhotoCard';
import { PackageCard } from '@/components/packages/PackageCard';
import { useAsync } from '@/features/useAsync';
import { packagesApi } from '@/features/packages/api';
import type { CuratedPackagePage } from '@/features/packages/curatedPackages';
import { PACKAGE_EMPTY_TEXT, PACKAGE_LIST_TITLE } from '@/features/packages/packagePlan';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

/** "Tüm paketler": every published package, newest first (D118 section 7). */
export default function PackagesScreen() {
  const router = useRouter();
  const s = useStyles(makeStyles);
  const { t } = useT();
  const state = useAsync(() => packagesApi.list({ size: 50 }), []);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/hotels' as Href));
  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title={t(PACKAGE_LIST_TITLE)} onBack={back} />
      <ScrollView style={s.root} contentContainerStyle={s.content}>
        <AsyncView<CuratedPackagePage> state={state} isEmpty={(d) => d.items.length === 0} emptyText={t(PACKAGE_EMPTY_TEXT)}
          loadingView={(
            <View accessible accessibilityLabel={t('Paketler yükleniyor')} style={s.content}>
              <HotelPhotoCardSkeleton />
              <HotelPhotoCardSkeleton />
            </View>
          )}>
          {(page) => page.items.map((p) => <PackageCard key={p.id} pkg={p} onPress={() => router.push(`/package/${p.id}` as Href)} />)}
        </AsyncView>
      </ScrollView>
    </View>
  );
}

const makeStyles = ({ color }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  content: { padding: space.xl, gap: space.lg },
});
