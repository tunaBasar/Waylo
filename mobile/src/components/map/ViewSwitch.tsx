import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable } from '@/components/Tap';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

export type ResultsView = 'list' | 'map';

const OPTIONS: { value: ResultsView; label: string; icon: 'format-list-bulleted' | 'map-outline' }[] = [
  { value: 'list', label: 'Liste', icon: 'format-list-bulleted' },
  { value: 'map', label: 'Harita', icon: 'map-outline' },
];

/** Segmented "Liste | Harita" switch above the hotel results (HOTEL-MAP-CONTRACT 4). */
export function ViewSwitch({ value, onChange }: { value: ResultsView; onChange: (v: ResultsView) => void }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  return (
    <View accessibilityRole="tablist" style={s.track} testID="results-view-switch">
      {OPTIONS.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="tab" accessibilityLabel={o.label} accessibilityState={{ selected: on }}
            tone={on ? 'onColor' : 'surface'} onPress={() => onChange(o.value)} style={[s.seg, on && s.segOn]} testID={`results-view-${o.value}`}>
            <MaterialCommunityIcons name={o.icon} size={18} color={on ? color.onPrimary : color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
            <Text style={[type.labelLg, { color: on ? color.onPrimary : color.onSurface }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = ({ color, radius }: Theme) => StyleSheet.create({
  track: { flexDirection: 'row', backgroundColor: color.surfaceContainer, borderRadius: radius.full, padding: 2, gap: 2 },
  seg: { flex: 1, minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs, borderRadius: radius.full },
  segOn: { backgroundColor: color.primary },
});
