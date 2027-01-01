import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable } from '@/components/Tap';
import { initials } from '@/components/explore/initials';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];


/** D103 account header card (PHOTO-LED-DESIGN-CONTRACT 7.3): avatar, name, e-mail, verified chip. */
export function AccountHeaderCard({ firstName, lastName, email, verified }: { firstName: string; lastName: string; email: string; verified: boolean }) {
  const { color, type } = useTheme();
  const { t } = useT();
  const s = useStyles(makeStyles);
  return (
    <View style={s.card}>
      <View style={s.avatar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text style={[type.headlineMd, { color: color.onPrimaryContainer }]}>{initials(firstName, lastName)}</Text>
      </View>
      <View style={{ flex: 1, gap: space.xs }}>
        <Text {...subHeading} numberOfLines={2} style={[type.headlineMd, { color: color.onSurface }]}>{`${firstName} ${lastName}`}</Text>
        <Text numberOfLines={1} style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{email}</Text>
        <View style={[s.chip, { backgroundColor: verified ? color.primaryContainer : color.surfaceContainer }]}>
          <MaterialCommunityIcons name={verified ? 'check-decagram' : 'alert-circle-outline'} size={16} color={verified ? color.onPrimaryContainer : color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
          <Text style={[type.labelSm, { color: verified ? color.onPrimaryContainer : color.onSurfaceVariant }]}>{verified ? t('E-posta adresiniz doğrulandı') : t('E-posta adresiniz henüz doğrulanmadı')}</Text>
        </View>
      </View>
    </View>
  );
}

/** Collapsible account section, closed by default. */
export function Collapsible({ title, icon, children }: { title: string; icon: IconName; children: ReactNode }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const [open, setOpen] = useState(false);
  return (
    <View style={s.section}>
      <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded: open }} onPress={() => setOpen((v) => !v)} style={s.head}>
        <MaterialCommunityIcons name={icon} size={22} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
        <Text style={[type.titleMd, { color: color.onSurface, flex: 1 }]}>{title}</Text>
        <MaterialCommunityIcons name={open ? 'chevron-up' : 'chevron-down'} size={22} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
      </Pressable>
      {open ? <View style={s.body}>{children}</View> : null}
    </View>
  );
}

const makeStyles = ({ color, radius, card, shadow }: Theme) => StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: space.lg, backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg, padding: space.lg, ...shadow },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: color.primaryContainer, alignItems: 'center', justifyContent: 'center' },
  chip: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: space.xs, borderRadius: radius.full, paddingHorizontal: space.sm, paddingVertical: space.xs },
  section: { backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg, overflow: 'hidden', ...shadow },
  head: { minHeight: MIN_TOUCH + space.sm, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg },
  body: { paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md },
});
