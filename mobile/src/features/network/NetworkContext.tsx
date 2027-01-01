import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Platform, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { space } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeContext';
import NetInfo from '@react-native-community/netinfo';
import { useT } from '@/i18n/LanguageContext';
import { usePathname } from 'expo-router';
import { readTicket } from '@/features/orders/ticketStore';

const Ctx = createContext(true);

/** Online unless NetInfo explicitly reports no connection (unknown/null counts as online). */
export function NetworkProvider({ children }: { children: ReactNode }) {
  const [online, setOnline] = useState(true);
  useEffect(() => NetInfo.addEventListener((s) => setOnline(s.isConnected !== false && s.isInternetReachable !== false)), []);
  // NetInfo's web module listens to navigator.connection 'change' when it exists (Chromium), which does not
  // fire for online/offline transitions, so also follow the window events on web.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const sync = () => setOnline(navigator.onLine);
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => { window.removeEventListener('online', sync); window.removeEventListener('offline', sync); };
  }, []);
  return <Ctx.Provider value={online}>{children}</Ctx.Provider>;
}

export const useOnline = () => useContext(Ctx);

/**
 * y5: on a paid order the old "Ödeme ve sipariş işlemleri..." stood next to "Onaylandı". On an order screen: the calm
 * sentence when this phone really holds the confirmed order's ticket (ticketStore), a neutral one otherwise.
 */
function useOrderTicketSaved(online: boolean): 'saved' | 'order' | 'list' | null {
  const path = usePathname();
  const onList = /^\/orders\/?$/.test(path ?? '');
  const id = /^\/orders\/([^/?#]+)/.exec(path ?? '')?.[1] ?? null;
  const [state, setState] = useState<{ id: string; saved: boolean } | null>(null);
  useEffect(() => {
    if (online || !id) return;
    let alive = true;
    readTicket(id).then((tk) => { if (alive) setState({ id, saved: !!tk && tk.order?.status === 'CONFIRMED' }); }).catch(() => { if (alive) setState({ id, saved: false }); });
    return () => { alive = false; };
  }, [online, id]);
  if (!id) return onList ? 'list' : null;
  return state && state.id === id && state.saved ? 'saved' : 'order';
}

export function OfflineBanner() {
  const online = useOnline();
  const { color, type } = useTheme();
  const { t } = useT();
  const onOrder = useOrderTicketSaved(online);
  if (online) return null;
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="assertive" testID="offline-banner"
      style={{ backgroundColor: color.warningContainer, flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.sm, paddingHorizontal: space.lg }}>
      <MaterialCommunityIcons name="wifi-off" size={18} color={color.onWarningContainer} accessibilityElementsHidden importantForAccessibility="no" />
      <Text style={[type.labelLg, { color: color.onWarningContainer, flex: 1 }]}>
        {onOrder === 'saved' ? t('Çevrimdışısınız, siparişiniz kayıtlı, biletiniz bu telefonda.')
          : onOrder === 'order' ? t('Çevrimdışısınız. Bağlantı gelince sipariş bilgileri yenilenir.')
            // y10-3: on the trips list a person who only wants his ticket reads no sentence about payments
            : onOrder === 'list' ? t('Çevrimdışısınız. Kayıtlı biletlerinizi açabilirsiniz.')
            : t('Çevrimdışısınız. Ödeme ve sipariş işlemleri bağlantı gelince yapılabilir.')}
      </Text>
    </View>
  );
}
