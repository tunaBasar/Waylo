import { Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { useEffect, useState } from 'react';
import { useRouter, type Href } from 'expo-router';
import { api } from '@/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useLicence } from './useLicence';
import { carQrBlockedText, licenceOrderNote, licenceState, licenceStateLine, rentalLicenceText, type RentalLicenceLike } from './wait';
import type { ReactNode } from 'react';
import { MIN_TOUCH, space } from '@/theme/theme';
import { useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

/**
 * DECISIONS-3112 2.4 (twin of web CarLicenceOrderNote): before the purchase, for each car pickup, the deadline note while
 * the licence is under review, or why the car cannot be ordered yet with a way to the licence screen.
 */
export function CarLicenceOrderNote({ pickups }: { pickups: string[] }) {
  const { t } = useT();
  const { user } = useAuth();
  const licence = useLicence(!!user);
  const router = useRouter();
  const { color, type } = useTheme();
  if (pickups.length === 0 || (user && (licence.loading || licence.error))) return null;
  // y4: one clear line with the state first (guests too), then the order notes
  const state = licenceState(!!user, user ? licence.data : undefined);
  const stateLine = licenceStateLine(state, [...pickups].sort()[0], t);
  const notes = user ? [...new Set(pickups)].map(p => licenceOrderNote(licence.data, p, undefined, t)).filter(n => n !== null) : [];
  const texts = [...new Set([...(stateLine ? [stateLine] : []), ...notes.map(n => n.text)])];
  if (texts.length === 0) return null;
  return (
    <View accessibilityRole="summary" style={{ gap: space.xs, padding: space.md, borderRadius: 12, backgroundColor: color.warningContainer }}>
      {texts.map(x => <Text key={x} style={[type.bodyMd, { color: color.onWarningContainer }]}>{x}</Text>)}
      {state === 'GUEST' || state === 'NONE' || state === 'REJECTED' || notes.some(n => n.blocked) ? (
        <Pressable accessibilityRole="link" onPress={() => router.push('/licence' as Href)} style={{ minHeight: MIN_TOUCH, justifyContent: 'center' }}>
          <Text style={[type.labelLg, { color: color.onWarningContainer, textDecorationLine: 'underline' }]}>{t('Ehliyetimi aç')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** DECISIONS-3112 2.4: "Ehliyet onayı bekleniyor" with the deadline on a car order item, or why Waylo cancelled it. */
export function CarLicenceWaitNote({ rentalId }: { rentalId: string }) {
  const { t } = useT();
  const [rental, setRental] = useState<RentalLicenceLike | null>(null);
  const { color, type } = useTheme();
  useEffect(() => {
    let alive = true;
    api.get<RentalLicenceLike>(`/api/rentals/${encodeURIComponent(rentalId)}`)
      .then(r => { if (alive) setRental(r ?? null); })
      .catch(() => { /* nothing to add */ });
    return () => { alive = false; };
  }, [rentalId]);
  const text = rentalLicenceText(rental, t);
  if (!text) return null;
  return <Text style={[type.bodyMd, { color: color.onSurface }]}>{text}</Text>;
}

/** i6: twin of the web CarQrGate: the car's QR only once the licence is approved, else what is missing and until when. */
export function CarQrGate({ rentalId, children }: { rentalId: string | null | undefined; children: ReactNode }) {
  const { t } = useT();
  const { color, type } = useTheme();
  const [rental, setRental] = useState<{ id: string; r: RentalLicenceLike | null } | null>(null);
  useEffect(() => {
    if (!rentalId) return;
    let alive = true;
    api.get<RentalLicenceLike>(`/api/rentals/${encodeURIComponent(rentalId)}`)
      .then((r) => { if (alive) setRental({ id: rentalId, r: r ?? null }); })
      .catch(() => { if (alive) setRental({ id: rentalId, r: null }); });
    return () => { alive = false; };
  }, [rentalId]);
  if (!rentalId) return <>{children}</>;
  if (!rental || rental.id !== rentalId) return null;
  const blocked = carQrBlockedText(rental.r, t);
  if (!blocked) return <>{children}</>;
  return <Text testID="car-qr-blocked" style={[type.bodyMd, { color: color.onSurface }]}>{blocked}</Text>;
}
