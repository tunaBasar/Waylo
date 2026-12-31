import { Redirect, Tabs, usePathname, useRouter, type Href } from 'expo-router';
import { useEffect, useRef } from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { needsLogin, peekReturnTo, returnStep, setReturnTo, takeReturnTo } from '@/features/auth/gate';
import { peekPendingOrderLink, pendingOrderAction } from '@/features/deeplinks';
import { BottomBar } from '@/components/BottomBar';
import { useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

/** The pending order link the guest was already sent to login for (module level: survives tab re-creation). */
let promptedOrderLink: string | null = null;

export default function TabsLayout() {
  const router = useRouter();
  const { color, type } = useTheme();
  const { user, loading } = useAuth();
  const { t: tr } = useT();
  // After login the protected stack lands here: open an order deep link that arrived while signed out.
  const pathname = usePathname();
  useEffect(() => {
    const p = peekPendingOrderLink();
    const act = pendingOrderAction({ user: !!user, loading, pending: p, alreadyPrompted: promptedOrderLink });
    // Signed out: ask for login once per link (a guest who backs out stays on the catalog), then this effect opens it.
    if (act === 'login') { promptedOrderLink = p; router.navigate('/(auth)/login'); return; }
    // Only once signed in: pushing the protected order route as a guest would bounce back here (redirect loop).
    if (act !== 'open' || !p) return;
    // Login has already popped itself (see loginExit); the short delay lets that pop settle before the push.
    const t = setTimeout(() => router.push(p.replace(/^\/order\//, '/orders/') as Href), 300);
    return () => clearTimeout(t);
  }, [router, pathname, user, loading]);
  // Latest pathname for the return timer (written in an effect, read only when the timer fires).
  const pathRef = useRef(pathname);
  useEffect(() => { pathRef.current = pathname; }, [pathname]);
  // A guest sent to login by an action returns to that screen once signed in.
  useEffect(() => {
    if (!user || !peekReturnTo()) return;
    const t = setTimeout(() => {
      // Always consume the target; push only while a tab is still focused (a stacked screen would get a second tabs navigator).
      const back = takeReturnTo();
      if (back && returnStep(back, pathRef.current) === 'push') router.push(back as never);
    }, 300);
    return () => clearTimeout(t);
  }, [user, router]);

  const goLogin = (back: string) => { setReturnTo(back); router.navigate('/(auth)/login'); };
  const guestTab = (back: string) => ({ tabPress: (e: { preventDefault: () => void }) => { if (!user) { e.preventDefault(); goLogin(back); } } });
  // Opening an account tab directly (deep link) as a guest: go to login first.
  if (!loading && !user && needsLogin(pathname)) { setReturnTo(pathname); return <Redirect href="/(auth)/login" />; }
  return (
    <Tabs
      tabBar={(p) => <BottomBar {...p} />}
      screenOptions={{
        headerStyle: { backgroundColor: color.surface },
        headerTintColor: color.onSurface,
        headerTitleStyle: { fontFamily: type.headlineMd.fontFamily, fontSize: type.headlineMd.fontSize },
      }}>
      {/* D103 bar: Ana Sayfa (plan), Keşfet (hotels), Seyahatlerim (orders), Favoriler (favourites), Hesap (profile).
          Flights, cars, bus and cart stay tab routes (deep links, cart inside the tabs) but are off the bar: the custom
          BottomBar draws only the five items. No `href: null` here: since expo-router 58 a hidden (href null) tab
          redirects to the first tab, so router.navigate('/cart') or '/flights' landed on Ana Sayfa (11.12 emulator). */}
      <Tabs.Screen name="plan" options={{ title: tr('Ana Sayfa') }} />
      <Tabs.Screen name="hotels" options={{ title: tr('Keşfet') }} />
      <Tabs.Screen name="flights" options={{ title: tr('Uçuşlar') }} />
      <Tabs.Screen name="cars" options={{ title: tr('Araç') }} />
      <Tabs.Screen name="bus" options={{ title: tr('Otobüs') }} />
      <Tabs.Screen name="cart" options={{ title: tr('Sepet') }} />
      <Tabs.Screen name="orders" options={{ title: tr('Seyahatlerim'), headerShown: false }} listeners={guestTab('/orders')} />
      <Tabs.Screen name="favourites" options={{ title: tr('Favoriler') }} />
      <Tabs.Screen name="profile" options={{ title: tr('Hesap') }} listeners={guestTab('/profile')} />
    </Tabs>
  );
}
