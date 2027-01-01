import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable } from '@/components/Tap';
import { useAuth } from '@/features/auth/AuthContext';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { travellersApi } from './api';
import { CHIPS_TITLE, fullName, SAVE_TRAVELLER_TEXT, UPDATE_TRAVELLER_TEXT, type Traveller } from './helpers';

/**
 * Saved travellers of the signed-in customer for passenger forms. Guests (and a failed load) get null: no chips and
 * no save checkbox. Loaded once per form; identity numbers stay in memory.
 */
export function useSavedTravellers(): Traveller[] | null {
  const { user } = useAuth();
  const uid = user?.id ?? null;
  // Keyed by the account, so another account never sees the previous list (no synchronous setState in the effect).
  const [loaded, setLoaded] = useState<{ uid: string; list: Traveller[] | null } | null>(null);
  useEffect(() => {
    if (!uid) return undefined;
    let alive = true;
    travellersApi.list().then((r) => { if (alive) setLoaded({ uid, list: r }); }).catch(() => { if (alive) setLoaded({ uid, list: null }); });
    return () => { alive = false; };
  }, [uid]);
  return uid && loaded?.uid === uid ? loaded.list : null;
}

/**
 * "Kayıtlı yolcular" chip row above one passenger card. A chip fills the card (the caller applies `fillCard`);
 * `disabledIds`: travellers already used on another card of the same order; pass only the travellers that fit the
 * card (`fitsType` for child and infant cards). Renders nothing when there is nothing to offer.
 */
export function TravellerChips({ travellers, selectedId, disabledIds, onPick, a11yPrefix }: {
  travellers: Traveller[] | null; selectedId: string | null; disabledIds?: Set<string>;
  onPick: (t: Traveller) => void;
  /** Screen reader prefix to tell several cards apart, e.g. "Koltuk 12" or "2. yolcu". */
  a11yPrefix?: string;
}) {
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const { t: tx } = useT();
  if (!travellers || travellers.length === 0) return null;
  return (
    <View style={s.wrap}>
      <Text style={s.title} {...subHeading}>{tx(CHIPS_TITLE)}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row} keyboardShouldPersistTaps="handled">
        {travellers.map((t) => {
          const selected = t.id === selectedId;
          const off = !selected && !!disabledIds?.has(t.id);
          const name = fullName(t);
          return (
            <Pressable key={t.id} disabled={off} onPress={() => onPick(t)} accessibilityRole="button"
              accessibilityLabel={`${a11yPrefix ? `${a11yPrefix} ` : ''}${off ? tx('{title}: {name}, başka bir yolcuda kullanıldı', { title: tx(CHIPS_TITLE), name }) : tx('{title}: {name}', { title: tx(CHIPS_TITLE), name })}`}
              accessibilityState={{ selected, disabled: off }}
              style={[s.chip, selected && s.chipSelected, off && s.chipOff]}>
              {selected ? <MaterialCommunityIcons name="check" size={18} color={color.onPrimaryContainer} accessibilityElementsHidden importantForAccessibility="no" /> : null}
              <Text style={[s.chipText, selected && s.chipTextSelected]} numberOfLines={1}>{name}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {/* y1: a saved traveller without a T.C. number leaves that field empty; say it next to the field */}
      {(() => { const sel = travellers.find((x) => x.id === selectedId); return sel && sel.identityType !== 'PASSPORT' && !sel.identityNumber
        ? <Text accessibilityLiveRegion="polite" testID="traveller-no-tckn" style={{ color: color.onSurface }}>{tx('{name} için kayıtlı T.C. kimlik numarası yok. Numarayı aşağıdaki alana yazın.', { name: fullName(sel) })}</Text> : null; })()}
    </View>
  );
}

/**
 * Checkbox under a passenger card: "Yolcularıma kaydet" (card not filled from a chip, off by default) or
 * "Kayıtlı yolcuyu güncelle" (chip-filled card whose fields were changed). Hidden for guests by the caller.
 */
export function SaveTravellerCheck({ mode, checked, onChange, a11yPrefix }: {
  mode: 'save' | 'update'; checked: boolean; onChange: (on: boolean) => void; a11yPrefix?: string;
}) {
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const { t: tx } = useT();
  const label = tx(mode === 'save' ? SAVE_TRAVELLER_TEXT : UPDATE_TRAVELLER_TEXT);
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} accessibilityLabel={a11yPrefix ? `${a11yPrefix} ${label}` : label}
      onPress={() => onChange(!checked)} style={s.check}>
      <MaterialCommunityIcons name={checked ? 'checkbox-marked' : 'checkbox-blank-outline'} size={24}
        color={checked ? color.primary : color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
      <Text style={s.checkText}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  wrap: { gap: space.xs },
  title: { ...type.labelLg, color: color.onSurfaceVariant },
  row: { gap: space.sm, paddingVertical: space.xs },
  chip: {
    minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.lg,
    borderRadius: radius.full, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest,
  },
  chipSelected: { backgroundColor: color.primaryContainer, borderColor: color.primary },
  chipOff: { opacity: 0.45 },
  chipText: { ...type.labelLg, color: color.onSurface, maxWidth: 220 },
  chipTextSelected: { color: color.onPrimaryContainer },
  check: { minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.sm, borderRadius: radius.md },
  checkText: { ...type.bodyMd, color: color.onSurface, flex: 1 },
});
