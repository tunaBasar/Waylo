import { Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { useEffect, useState } from 'react';
import { useRouter, type Href } from 'expo-router';
import { api } from '@/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useLicence } from './useLicence';
import { licenceOrderNote, rentalLicenceText, type RentalLicenceLike } from './wait';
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
  if (!user || pickups.length === 0 || licence.loading || licence.error) return null;
  const notes = [...new Set(pickups)].map(p => licenceOrderNote(licence.data, p, Date.now(), t)).filter(n => n !== null);
  const texts = [...new Set(notes.map(n => n.text))];
  if (texts.length === 0) return null;
  return (
    <View accessibilityRole="summary" style={{ gap: space.xs, padding: space.md, borderRadius: 12, backgroundColor: color.warningContainer }}>
      {texts.map(x => <Text key={x} style={[type.bodyMd, { color: color.onWarningContainer }]}>{x}</Text>)}
      {notes.some(n => n.blocked) ? (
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
