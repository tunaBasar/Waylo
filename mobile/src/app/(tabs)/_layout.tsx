import { Redirect, Tabs, usePathname, useRouter, type Href } from 'expo-router';
import { useEffect, useRef } from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { needsLogin, peekReturnTo, returnStep, setReturnTo, takeReturnTo } from '@/features/auth/gate';
import { useCart } from '@/features/cart/CartContext';
import { peekPendingOrderLink, pendingOrderAction } from '@/features/deeplinks';
import { BottomBar } from '@/components/BottomBar';
import { useTheme } from '@/theme/ThemeContext';

/** The pending order link the guest was already sent to login for (module level: survives tab re-creation). */
let promptedOrderLink: string | null = null;

export default function TabsLayout() {
  const router = useRouter();
  const { color, type } = useTheme();
  const { user, loading } = useAuth();
  const { items } = useCart();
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
  const openCart = () => (user ? router.navigate('/cart') : goLogin('/cart'));
  const guestTab = (back: string) => ({ tabPress: (e: { preventDefault: () => void }) => { if (!user) { e.preventDefault(); goLogin(back); } } });
  // Opening an account tab directly (deep link) as a guest: go to login first.
  if (!loading && !user && needsLogin(pathname)) { setReturnTo(pathname); return <Redirect href="/(auth)/login" />; }
  return (
    <Tabs
      tabBar={(p) => <BottomBar {...p} cartCount={items.length} onCart={openCart} />}
      screenOptions={{
        headerStyle: { backgroundColor: color.surface },
        headerTintColor: color.onSurface,
        headerTitleStyle: { fontFamily: type.headlineMd.fontFamily, fontSize: type.headlineMd.fontSize },
      }}>
      <Tabs.Screen name="plan" options={{ title: 'Tatil planı' }} />
      <Tabs.Screen name="hotels" options={{ title: 'Oteller' }} />
      <Tabs.Screen name="flights" options={{ title: 'Uçuşlar' }} />
      <Tabs.Screen name="cars" options={{ title: 'Araç' }} />
      <Tabs.Screen name="bus" options={{ title: 'Otobüs' }} />
      <Tabs.Screen name="cart" options={{ title: 'Sepet' }} />
      <Tabs.Screen name="orders" options={{ title: 'Siparişler', headerShown: false }} listeners={guestTab('/orders')} />
      <Tabs.Screen name="profile" options={{ title: 'Profil' }} listeners={guestTab('/profile')} />
    </Tabs>
  );
}
