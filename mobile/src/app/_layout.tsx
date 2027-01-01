import { useEffect, useState } from 'react';
import '@/components/iconA11y';
import { ActivityIndicator, Platform, View } from 'react-native';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from '@expo-google-fonts/crimson-pro/useFonts';
import { THEME_FONTS } from '@/theme/fonts';
import { StatusBar } from 'expo-status-bar';
import { ThemeProvider, useTheme } from '@/theme/ThemeContext';
import * as Linking from 'expo-linking';
import { AuthProvider, useAuth } from '@/features/auth/AuthContext';
import { CartProvider } from '@/features/cart/CartContext';
import { FavouritesProvider } from '@/features/favourites/FavouritesContext';
import { SessionNotice, SessionScope } from '@/features/auth/SessionScope';
import { PlanProvider } from '@/features/plan/PlanContext';
import { TripProvider } from '@/features/trip/TripContext';
import { ToastProvider } from '@/components/Toast';
import { NetworkProvider, OfflineBanner } from '@/features/network/NetworkContext';
import { rememberOrderLink } from '@/features/deeplinks';
import { LanguageProvider, useT } from '@/i18n/LanguageContext';
import { useRouteFocus } from '@/a11y/focus';

SplashScreen.preventAutoHideAsync().catch(() => {});

/** An order deep link opened while signed out is remembered; the tabs layout opens it after login. */
function usePendingOrderLink(signedIn: boolean) {
  const url = Linking.useLinkingURL();
  // On web the guard rewrites the address bar before the async initial URL resolves, so read it synchronously once.
  const [initialWebUrl] = useState(() => (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href : null));
  useEffect(() => { if (!signedIn) { rememberOrderLink(initialWebUrl); rememberOrderLink(url); } }, [url, initialWebUrl, signedIn]);
}

function Routes() {
  const { color, type } = useTheme();
  const { user, loading } = useAuth();
  const { t } = useT();
  usePendingOrderLink(!!user);
  useRouteFocus(); // i5: focus the new screen's title after a change of screen (web build)
  // The stored session is restored first: deciding earlier would send a signed-in visitor to login.
  if (loading) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator accessibilityLabel={t('Yükleniyor')} /></View>;
  return (
    <Stack screenOptions={{
      headerShown: true,
      headerStyle: { backgroundColor: color.surface },
      headerShadowVisible: false,
      headerTintColor: color.onSurface,
      headerTitleStyle: { fontFamily: type.headlineMd.fontFamily, fontSize: type.headlineMd.fontSize },
      contentStyle: { backgroundColor: color.surface },
    }}>
      {/* open to guests: the catalog is served anonymously */}
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="hotel/[id]" options={{ title: t('Otel') }} />
      <Stack.Screen name="flight/[id]" options={{ title: t('Uçuş teklifi') }} />
      <Stack.Screen name="plan/hotel/[id]" options={{ title: t('Otel') }} />
      <Stack.Screen name="plan/transport" options={{ title: t('Ulaşım') }} />
      <Stack.Screen name="plan/car" options={{ title: t('Araç kiralama') }} />
      <Stack.Screen name="yardim" options={{ title: t('Yardım') }} />
      <Stack.Screen name="bus-privacy" options={{ title: t('Yolcu aydınlatma metni') }} />
      <Stack.Screen name="ucus-privacy" options={{ title: t('Yolcu aydınlatma metni') }} />
      <Stack.Screen name="yasal/index" options={{ title: t('Yasal metinler') }} />
      <Stack.Screen name="yasal/[slug]" options={{ title: t('Yasal metin') }} />
      <Stack.Protected guard={!!user}>
        <Stack.Screen name="quote/[id]" options={{ title: t('Teklif') }} />
        <Stack.Screen name="order/[id]" options={{ title: t('Sipariş') }} />
        <Stack.Screen name="sozlesme/[id]" options={{ title: t('Sözleşme') }} />
        <Stack.Screen name="bus-eticket/[id]" options={{ title: t('Otobüs e-bileti') }} />
        <Stack.Screen name="reviews" options={{ title: t('Yorumlar') }} />
        <Stack.Screen name="friends" options={{ title: t('Arkadaşlarım') }} />
        <Stack.Screen name="split-invitations" options={{ title: t('Bölüşme davetleri') }} />
        <Stack.Screen name="licence" options={{ title: t('Ehliyetim') }} />
        <Stack.Screen name="notifications" options={{ title: t('Bildirimler') }} />
        <Stack.Screen name="settings" options={{ title: t('Ayarlar') }} />
        <Stack.Screen name="support/index" options={{ title: t('Destek taleplerim') }} />
        <Stack.Screen name="support/new" options={{ title: t('Destek talebi') }} />
        <Stack.Screen name="support/[id]" options={{ title: t('Destek talebi') }} />
      </Stack.Protected>
      <Stack.Protected guard={!user}>
        <Stack.Screen name="(auth)/login" options={{ title: t('Giriş') }} />
        <Stack.Screen name="(auth)/register" options={{ title: t('Kayıt ol') }} />
        <Stack.Screen name="(auth)/forgot" options={{ title: t('Şifremi unuttum') }} />
      </Stack.Protected>
      {/* Email links work signed in or out. */}
      <Stack.Screen name="verify" options={{ title: t('E-posta doğrulama') }} />
      <Stack.Screen name="reset-password" options={{ title: t('Şifre sıfırlama') }} />
    </Stack>
  );
}

/** On a wide web window the app is a centered phone-width column. */
function WebFrame({ children }: { children: React.ReactNode }) {
  const { color, name } = useTheme();
  if (Platform.OS !== 'web') return <>{children}</>;
  return (
    <View style={{ flex: 1, minHeight: '100%' as unknown as number, flexDirection: 'row', justifyContent: 'center', backgroundColor: color.backdrop }}>
      <View style={{
        flex: 1, width: '100%', maxWidth: 480, backgroundColor: color.surface,
        borderLeftWidth: name === 'light' ? 1 : 0, borderRightWidth: name === 'light' ? 1 : 0, borderColor: color.outlineVariant,
      }}>{children}</View>
    </View>
  );
}

function Shell() {
  const { color, name } = useTheme();
  return (
    <WebFrame>
      <StatusBar style={name === 'dark' ? 'light' : 'dark'} />
      <NetworkProvider>
        <AuthProvider>
          <SessionScope>
          <CartProvider>
            <FavouritesProvider>
            <View style={{ flex: 1, backgroundColor: color.surface }}>
              <OfflineBanner />
              <ToastProvider>
              <SessionNotice />
              <TripProvider>
              <PlanProvider>
                <Routes />
              </PlanProvider>
              </TripProvider>
              </ToastProvider>
            </View>
            </FavouritesProvider>
          </CartProvider>
          </SessionScope>
        </AuthProvider>
      </NetworkProvider>
    </WebFrame>
  );
}

// A crashed screen: Turkish (or English) words, Tekrar dene and a way back, never the English expo-router default.
export { ErrorScreen as ErrorBoundary } from '@/features/ErrorScreen';

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(THEME_FONTS);
  const fontsReady = fontsLoaded || !!fontError; // on error continue with system fonts
  useEffect(() => { if (fontsReady) SplashScreen.hideAsync().catch(() => {}); }, [fontsReady]);
  if (!fontsReady) return null;
  return (
    <ThemeProvider>
      <LanguageProvider>
      <Shell />
      </LanguageProvider>
    </ThemeProvider>
  );
}
