// z3 #7 (hog 01.01.2027): a person with a business role (guide, receptionist, conductor, car desk) and no customer
// order yet sees the way to the work page first. The app has no business panel: the banner opens the web panel
// (EXPO_PUBLIC_WEB_URL); without it nothing shows. The customer app stays as it is.
import { useEffect, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { Tap } from '@/components/Tap';
import { api } from '@/api';
import { WEB_URL } from '@/config';
import { useT } from '@/i18n/LanguageContext';
import { useTheme } from '@/theme/ThemeContext';
import { MIN_TOUCH, space } from '@/theme/theme';

/** Pure: a work account (an ACTIVE membership) without customer orders gets the banner. */
export function showsWorkBanner(memberships: { status?: string }[] | null | undefined, orders: unknown[] | null | undefined): boolean {
  return Array.isArray(memberships) && memberships.some((m) => m?.status === 'ACTIVE') && Array.isArray(orders) && orders.length === 0;
}

export function WorkPageBanner({ signedIn }: { signedIn: boolean }) {
  const { t } = useT();
  const { color, type } = useTheme();
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!signedIn || !WEB_URL) return;
    let alive = true;
    Promise.all([api.get<{ status?: string }[]>('/api/me/memberships'), api.get<unknown[]>('/api/orders')])
      .then(([m, o]) => { if (alive) setShow(showsWorkBanner(m, o)); })
      .catch(() => { /* the home works without it */ });
    return () => { alive = false; };
  }, [signedIn]);
  if (!show) return null;
  return (
    <View style={{ borderWidth: 1, borderColor: color.primary, borderRadius: 12, padding: space.md, gap: space.sm }} testID="work-page-banner">
      <Text style={[type.bodyMd, { color: color.onSurface }]}>{t('İşletme hesabınız var. Bugünün işleri, katılımcı listesi ve QR okutma web panelinde.')}</Text>
      <Tap accessibilityRole="link" style={{ minHeight: MIN_TOUCH, justifyContent: 'center' }} onPress={() => { void Linking.openURL(`${WEB_URL.replace(/\/$/, '')}/partner`); }}>
        <Text style={[type.bodyMd, { color: color.primary, fontWeight: '600', textDecorationLine: 'underline' }]}>{t('Bugünün işlerini aç')}</Text>
      </Tap>
    </View>
  );
}
