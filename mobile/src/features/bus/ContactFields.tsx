/** Booking contact and KVKK consent of a bus booking (BUS-COMPLIANCE-CONTRACT.md section 3). */
import { StyleSheet, Switch, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { Pressable } from '@/components/Tap';
import { useRouter, type Href } from 'expo-router';
import { Field, FieldError } from '@/components/ui';
import { contactErrors, type BusContact } from '@/features/bus/seats';
import { BUS_PASSENGER_NOTICE_TEXT } from '@/features/legal/legalTexts';
import { useT } from '@/i18n/LanguageContext';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

export function ContactFields({ value, onChange }: { value: BusContact; onChange: (d: Partial<BusContact>) => void }) {
  const router = useRouter();
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const { t: tx } = useT();
  const err = contactErrors(value.phone, value.email);
  return (
    <View style={s.wrap}>
      <Text {...subHeading} style={s.title}>{tx('İletişim bilgileri')}</Text>
      <Field label={tx('Telefon')} value={value.phone} keyboardType="phone-pad" autoComplete="tel" maxLength={30}
        onChangeText={(t) => onChange({ phone: t })} />
      <FieldError message={value.phone.trim() && err.phone ? tx(err.phone) : null} />
      <Field label={tx('E-posta')} value={value.email} keyboardType="email-address" autoCapitalize="none" autoComplete="email" maxLength={200}
        onChangeText={(t) => onChange({ email: t })} />
      <FieldError message={value.email.trim() && err.email ? tx(err.email) : null} />
      <View style={s.switchRow}>
        <Text style={s.consent}>{tx(BUS_PASSENGER_NOTICE_TEXT)}</Text>
        <Switch value={value.kvkkConsent} accessibilityLabel={tx('Yolcu aydınlatma metnini okudum')} accessibilityRole="switch"
          trackColor={{ true: color.primary }} onValueChange={(on) => onChange({ kvkkConsent: on })} />
      </View>
      <Pressable accessibilityRole="link" accessibilityLabel={tx('Yolcu aydınlatma metni')} onPress={() => router.push('/bus-privacy' as Href)} style={s.link}>
        <Text style={s.linkText}>{tx('Yolcu aydınlatma metni')}</Text>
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
