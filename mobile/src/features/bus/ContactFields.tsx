/** Booking contact and KVKK consent of a bus booking (BUS-COMPLIANCE-CONTRACT.md section 3). */
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Field } from '@/components/ui';
import { contactErrors, KVKK_CONSENT_TEXT, type BusContact } from '@/features/bus/seats';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

export function ContactFields({ value, onChange }: { value: BusContact; onChange: (d: Partial<BusContact>) => void }) {
  const router = useRouter();
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const err = contactErrors(value.phone, value.email);
  return (
    <View style={s.wrap}>
      <Text accessibilityRole="header" style={s.title}>İletişim bilgileri</Text>
      <Field label="Telefon" value={value.phone} keyboardType="phone-pad" autoComplete="tel" maxLength={30}
        onChangeText={(t) => onChange({ phone: t })} />
      {value.phone.trim() && err.phone ? <Text accessibilityRole="alert" style={s.error}>{err.phone}</Text> : null}
      <Field label="E-posta" value={value.email} keyboardType="email-address" autoCapitalize="none" autoComplete="email" maxLength={200}
        onChangeText={(t) => onChange({ email: t })} />
      {value.email.trim() && err.email ? <Text accessibilityRole="alert" style={s.error}>{err.email}</Text> : null}
      <View style={s.switchRow}>
        <Text style={s.consent}>{KVKK_CONSENT_TEXT}</Text>
        <Switch value={value.kvkkConsent} accessibilityLabel="Yolcu bilgileri aydınlatma metnini onaylıyorum" accessibilityRole="switch"
          trackColor={{ true: color.primary }} onValueChange={(on) => onChange({ kvkkConsent: on })} />
      </View>
      <Pressable accessibilityRole="link" onPress={() => router.push('/bus-privacy' as Href)} style={s.link}>
        <Text style={s.linkText}>Yolcu aydınlatma metni</Text>
      </Pressable>
    </View>
  );
}

const makeStyles = ({ color, type }: Theme) => StyleSheet.create({
  wrap: { gap: space.sm },
  title: { ...type.titleMd, color: color.onSurface },
  switchRow: { minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  consent: { ...type.bodyMd, color: color.onSurfaceVariant, flex: 1 },
  error: { ...type.labelSm, color: color.error },
  link: { minHeight: MIN_TOUCH, justifyContent: 'center' },
  linkText: { ...type.bodyMd, color: color.primary, textDecorationLine: 'underline' },
});
