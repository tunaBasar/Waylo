/**
 * Amenity filter sheet of the app (DECISIONS-3112-CONTRACT 5.4), twin of the web AmenityFilter: a button with the count
 * opens a bottom sheet of checklists by group; "Uygula" hands the codes to the screen, which asks the server again.
 */
import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable } from '@/components/Tap';
import { Button } from '@/components/ui';
import {
  AMENITY_APPLY_TEXT, AMENITY_CLEAR_TEXT, AMENITY_EMPTY_TEXT, AMENITY_GROUPS, AMENITY_SHEET_HINT, AMENITY_SHEET_TITLE,
  amenitiesOfGroup, amenityButtonText, toggleAmenity,
} from '@/features/hotels/amenities';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

export function AmenityFilterButton({ value, onChange }: { value: string[]; onChange: (codes: string[]) => void }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>(value);
  const on = value.length > 0;
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={amenityButtonText(value)} testID="amenity-filter-open"
        onPress={() => { setDraft(value); setOpen(true); }} style={[s.chip, on ? { backgroundColor: color.primary, borderColor: color.primary } : null]}>
        <MaterialCommunityIcons name="tune-variant" size={18} color={on ? color.onPrimary : color.onSurface} accessibilityElementsHidden importantForAccessibility="no" />
        <Text style={[type.labelLg, { color: on ? color.onPrimary : color.onSurface }]}>{amenityButtonText(value)}</Text>
      </Pressable>
      {open ? (
        <Modal transparent animationType="slide" onRequestClose={() => setOpen(false)}>
          <Pressable accessibilityRole="button" accessibilityLabel="Kapat" onPress={() => setOpen(false)} style={s.backdrop} />
          <View style={[s.sheet, { paddingBottom: insets.bottom + space.lg }]} accessibilityViewIsModal>
            <Text accessibilityRole="header" style={[type.headlineMd, { color: color.onSurface }]}>{AMENITY_SHEET_TITLE}</Text>
            <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{AMENITY_SHEET_HINT}</Text>
            <ScrollView style={s.list} contentContainerStyle={{ gap: space.md }}>
              {AMENITY_GROUPS.map((g) => (
                <View key={g.key}>
                  <Text accessibilityRole="header" style={[type.titleMd, { color: color.onSurface }]}>{g.label}</Text>
                  {amenitiesOfGroup(g.key).map((a) => {
                    const checked = draft.includes(a.code);
                    return (
                      <Pressable key={a.code} accessibilityRole="checkbox" accessibilityLabel={a.label} accessibilityState={{ checked }}
                        testID={`amenity-${a.code}`} onPress={() => setDraft((d) => toggleAmenity(d, a.code))} style={s.row}>
                        <MaterialCommunityIcons name={checked ? 'checkbox-marked' : 'checkbox-blank-outline'} size={24} color={checked ? color.primary : color.onSurfaceVariant}
                          accessibilityElementsHidden importantForAccessibility="no" />
                        <Text style={[type.bodyLg, { flex: 1, color: color.onSurface }]}>{a.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </ScrollView>
            <View style={s.actions}>
              <View style={s.half}><Button title="Temizle" kind="secondary" disabled={draft.length === 0} onPress={() => setDraft([])} /></View>
              <View style={s.half}><Button title={AMENITY_APPLY_TEXT} onPress={() => { onChange(draft); setOpen(false); }} /></View>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

/** Empty state when the amenity filter hides every hotel, with the button that removes it. */
export function AmenityEmpty({ onClear }: { onClear: () => void }) {
  const { color, type } = useTheme();
  return (
    <View style={{ gap: space.md }} testID="amenity-empty">
      <Text accessibilityLiveRegion="polite" style={[type.bodyLg, { color: color.onSurfaceVariant, textAlign: 'center' }]}>{AMENITY_EMPTY_TEXT}</Text>
      <Button title={AMENITY_CLEAR_TEXT} onPress={onClear} />
    </View>
  );
}

const makeStyles = ({ color, radius }: Theme) => StyleSheet.create({
  chip: {
    minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.xs, alignSelf: 'flex-start',
    paddingHorizontal: space.lg, borderRadius: 999, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest,
  },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { maxHeight: '85%', backgroundColor: color.surfaceLowest, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: space.xl, gap: space.sm },
  list: { flexGrow: 0 },
  row: { minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.md },
  actions: { flexDirection: 'row', gap: space.md, paddingTop: space.sm },
  half: { flex: 1 },
});
