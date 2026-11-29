import { useEffect, useRef, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Field } from '@/components/ui';
import type { Suggestion } from '@/features/places/fold';
import { MAX_SUGGESTIONS } from '@/features/places/api';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

export const SUGGEST_DEBOUNCE_MS = 250;

type Props = {
  label: string;
  placeholder?: string;
  value: string;
  onChangeText: (text: string) => void;
  fetchSuggestions: (q: string) => Promise<Suggestion[]>;
  onSelect: (s: Suggestion) => void;
  selected?: Suggestion | null;
  error?: string;
  required?: boolean;
};

/** Typeahead: type, pick a row from the list under the field. Typing after a selection clears it (parent owns `selected`). */
export function PlaceField({ label, placeholder, value, onChangeText, fetchSuggestions, onSelect, selected, error, required }: Props) {
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const [focused, setFocused] = useState(false);
  const [rows, setRows] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState(false);
  const seq = useRef(0);
  const fetchRef = useRef(fetchSuggestions);
  useEffect(() => { fetchRef.current = fetchSuggestions; });

  const q = value.trim();
  const open = focused && q.length >= 1 && !(selected && selected.title === value);

  useEffect(() => {
    const id = ++seq.current;
    if (!open) { return; }
    const timer = setTimeout(() => {
      setLoading(true); setFailed(false); setDone(false);
      fetchRef.current(q).then((list) => {
        if (id !== seq.current) return;
        setRows(list.slice(0, MAX_SUGGESTIONS)); setLoading(false); setDone(true);
      }).catch(() => {
        if (id !== seq.current) return;
        setRows([]); setLoading(false); setFailed(true); setDone(true);
      });
    }, SUGGEST_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [q, open]);

  const pick = (row: Suggestion) => { seq.current++; setRows([]); setFocused(false); onSelect(row); };

  return (
    <View style={s.wrap}>
      <Field label={label} accessibilityHint={required ? 'Zorunlu alan' : undefined} placeholder={placeholder} value={value} autoCapitalize="words" autoCorrect={false}
        onChangeText={onChangeText} onFocus={() => setFocused(true)} onBlur={() => setTimeout(() => setFocused(false), 150)}
        style={error ? { borderColor: color.error } : undefined} />
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
      {open ? (
        <View style={s.list}>
          {loading ? <ActivityIndicator accessibilityLabel="Öneriler yükleniyor" color={color.primary} style={s.spinner} /> : null}
          {failed ? <Text style={s.muted}>Öneriler alınamadı.</Text> : null}
          {!loading && !failed && done && rows.length === 0 ? <Text style={s.muted}>Sonuç yok</Text> : null}
          {rows.map((r) => (
            <Pressable key={r.key} accessibilityRole="button" accessibilityLabel={r.subtitle ? `${r.title}, ${r.subtitle}` : r.title}
              onPress={() => pick(r)} style={s.row}>
              <Text numberOfLines={1} style={s.title}>{r.title}</Text>
              {r.subtitle ? <Text numberOfLines={1} style={s.sub}>{r.subtitle}</Text> : null}
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  wrap: { gap: space.xs },
  list: { backgroundColor: color.surfaceLowest, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, overflow: 'hidden' },
  row: { minHeight: MIN_TOUCH, justifyContent: 'center', paddingHorizontal: space.md, paddingVertical: space.sm },
  title: { ...type.bodyLg, color: color.onSurface },
  sub: { ...type.bodyMd, color: color.onSurfaceVariant },
  muted: { ...type.bodyMd, color: color.onSurfaceVariant, padding: space.md },
  spinner: { padding: space.sm },
  error: { ...type.bodyMd, color: color.error },
  swapRow: { alignItems: 'center' },
  swap: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: MIN_TOUCH / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: color.surfaceContainer, borderWidth: 1, borderColor: color.outlineVariant },
});

/** Round 44 pt button between two place fields. */
export function SwapButton({ onPress }: { onPress: () => void }) {
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  return (
    <View style={s.swapRow}>
      <Pressable accessibilityRole="button" accessibilityLabel="Yerleri değiştir" onPress={onPress} style={s.swap}>
        <MaterialCommunityIcons name="swap-vertical" size={22} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
      </Pressable>
    </View>
  );
}
