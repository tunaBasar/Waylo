import { Modal, StyleSheet, Text, View } from 'react-native';
import { useModalInert } from '@/components/useModalInert';
import { Pressable } from '@/components/Tap';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

/** Bottom sheet with one row per choice, the selected one checked. */
export function OptionSheet<K extends string>({ title, options, value, onPick, onClose }: {
  title: string; options: { key: K; label: string }[]; value: K; onPick: (k: K) => void; onClose: () => void;
}) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { t } = useT();
  useModalInert(true);
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Kapat')} onPress={onClose} style={s.backdrop} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + space.lg }]} accessibilityViewIsModal>
        <Text accessibilityRole="header" style={[type.headlineMd, { color: color.onSurface, marginBottom: space.sm }]}>{title}</Text>
        {options.map((o) => {
          const on = o.key === value;
          return (
            <Pressable key={o.key} accessibilityRole="radio" accessibilityLabel={o.label} accessibilityState={{ selected: on, checked: on }} onPress={() => { onPick(o.key); onClose(); }} style={s.row}>
              <Text style={[type.titleMd, { flex: 1, color: on ? color.primary : color.onSurface }]}>{o.label}</Text>
              {on ? <MaterialCommunityIcons name="check" size={22} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" /> : null}
            </Pressable>
          );
        })}
      </View>
    </Modal>
  );
}

const makeStyles = ({ color, radius }: Theme) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { backgroundColor: color.surfaceLowest, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: space.xl },
  row: { minHeight: MIN_TOUCH + 4, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.outlineVariant },
});
