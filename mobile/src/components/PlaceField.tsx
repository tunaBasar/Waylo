import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { useModalInert } from '@/components/useModalInert';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ActivityIndicator, FlatList, Modal, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Pressable } from '@/components/Tap';
import { useT } from '@/i18n/LanguageContext';
import { FieldError } from '@/components/ui';
import type { Suggestion } from '@/features/places/fold';
import { MAX_SUGGESTIONS } from '@/features/places/api';
import type { PlaceKind } from '@/features/recent/places';
import { loadRecentPlaces, saveRecentPlace } from '@/features/recent/storage';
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
  /** Row inside a PlacePair frame: no own border. */
  inFrame?: boolean;
  /** Remembers picked places of this kind and lists them ("Son aramalar") while the query is empty. */
  recentKind?: PlaceKind;
  /** z5: the empty field lists fetchSuggestions('') after the recent places (hotel cities: every place on sale) */
  browse?: boolean;
  /** D103 home: a large rounded search pill (magnifier + placeholder, no label line) floating over the hero photo. */
  variant?: 'field' | 'hero';
};

/**
 * Place picker. The field is a button; tapping it opens a full-screen search page (search box on top, results under
 * it, so the keyboard never covers them). The first tap on a result selects it even with the keyboard open, and the
 * box has no autocorrect (Gboard turned "IST" into "IT'S"). Typing after a selection clears it (parent owns `selected`).
 */
export function PlaceField({ label, placeholder, value, onChangeText, fetchSuggestions, onSelect, selected, error, required, inFrame, recentKind, browse, variant = 'field' }: Props) {
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const empty = !value.trim();
  const hero = variant === 'hero';
  return (
    <View style={s.wrap}>
      <Pressable accessibilityRole="button" accessibilityLabel={empty ? label : `${label}: ${value}`}
        accessibilityHint={required ? t('Zorunlu alan. Arama sayfasını açar.') : t('Arama sayfasını açar.')}
        onPress={() => setOpen(true)} style={[s.field, hero && s.fieldHero, inFrame && s.fieldInFrame, error && !inFrame ? { borderColor: color.error } : null]}>
        <MaterialCommunityIcons name={hero ? 'magnify' : 'map-marker-outline'} size={hero ? 24 : 20} color={hero ? color.primary : color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
        <View style={{ flex: 1 }}>
          {hero ? null : <Text style={s.label}>{label}</Text>}
          <Text numberOfLines={1} style={[s.fieldText, hero && s.fieldTextHero, empty && { color: color.onSurfaceVariant }]}>{empty ? placeholder ?? label : value}</Text>
        </View>
      </Pressable>
      {inFrame && error ? <View style={s.frameError}><FieldError message={error} /></View> : <FieldError message={error} />}
      {open ? (
        <PlaceSearchModal label={label} placeholder={placeholder} value={value} onChangeText={onChangeText} selected={selected}
          fetchSuggestions={fetchSuggestions} onClose={() => setOpen(false)} recentKind={recentKind} browse={browse}
          onPick={(row) => { setOpen(false); onSelect(row); if (recentKind) void saveRecentPlace(recentKind, row); }} />
      ) : null}
    </View>
  );
}

function PlaceSearchModal({ label, placeholder, value, onChangeText, selected, fetchSuggestions, onClose, onPick, recentKind, browse }: {
  label: string; placeholder?: string; value: string; onChangeText: (t: string) => void; selected?: Suggestion | null;
  fetchSuggestions: (q: string) => Promise<Suggestion[]>; onClose: () => void; onPick: (s: Suggestion) => void; recentKind?: PlaceKind; browse?: boolean;
}) {
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const { t } = useT();
  const [rows, setRows] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState(false);
  const seq = useRef(0);
  // Uncontrolled input: a controlled value tied to a heavy parent doubled letters on fast typing (Android, "Anntalya").
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const clear = () => { inputRef.current?.clear(); onChangeText(''); };
  useModalInert(true);
  const fetchRef = useRef(fetchSuggestions);
  useEffect(() => { fetchRef.current = fetchSuggestions; });
  const [recent, setRecent] = useState<Suggestion[]>([]);
  useEffect(() => {
    let live = true;
    if (recentKind) void loadRecentPlaces(recentKind).then((l) => { if (live) setRecent(l); });
    return () => { live = false; };
  }, [recentKind]);
  const [all, setAll] = useState<Suggestion[]>([]);
  useEffect(() => {
    let live = true;
    if (browse) void fetchRef.current('').then((l) => { if (live) setAll(l); }).catch(() => {});
    return () => { live = false; };
  }, [browse]);

  const q = value.trim();
  const active = q.length >= 1 && !(selected && selected.title === value);

  useEffect(() => {
    const id = ++seq.current;
    if (!active) return;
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
  }, [q, active]);

  const pick = (row: Suggestion) => { seq.current++; onPick(row); };
  const browseRows = [...recent, ...all.filter((a) => !recent.some((r) => r.key === a.key || r.title === a.title))];
  const showRecent = !q && browseRows.length > 0;
  const shown = active ? rows : showRecent ? browseRows : [];

  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose} statusBarTranslucent>
      <SafeAreaView style={s.sheet} edges={['top', 'bottom']}>
        <View style={s.header}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Kapat')} onPress={onClose} hitSlop={8} style={s.close}>
            <MaterialCommunityIcons name="arrow-left" size={22} color={color.onSurface} accessibilityElementsHidden importantForAccessibility="no" />
          </Pressable>
          <Text accessibilityRole="header" numberOfLines={1} style={s.headerTitle}>{label}</Text>
        </View>
        <View style={s.searchBox}>
          <MaterialCommunityIcons name="magnify" size={20} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
          <TextInput ref={inputRef} accessibilityLabel={label} placeholder={placeholder} placeholderTextColor={color.outline} defaultValue={value}
            onChangeText={onChangeText} autoFocus autoCorrect={false} spellCheck={false} autoComplete="off" autoCapitalize="words"
            importantForAutofill="no" returnKeyType="search" selectionColor={color.primary} style={s.input}
            // i1 sorun 12: the earlier text is selected on open, so typing replaces it (no "AntalyaAntalya")
            selectTextOnFocus={value.trim().length > 0}
            onSubmitEditing={() => { if (shown[0]) pick(shown[0]); }} />
          {value ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t('Aramayı temizle')} onPress={clear} hitSlop={8} style={s.clear}>
              <MaterialCommunityIcons name="close-circle" size={18} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
            </Pressable>
          ) : null}
        </View>
        {active && loading ? <ActivityIndicator accessibilityLabel={t('Öneriler yükleniyor')} color={color.primary} style={s.spinner} /> : null}
        {active && failed ? <Text accessibilityRole="alert" style={s.muted}>{t('Öneriler alınamadı. Bağlantınızı kontrol edip yeniden yazın.')}</Text> : null}
        {active && !loading && !failed && done && rows.length === 0 ? <Text style={s.muted}>{t('Sonuç yok. Farklı bir yazım deneyin.')}</Text> : null}
        {!active && !q && !showRecent ? <Text style={s.muted}>{t('Aramak için en az bir harf yazın.')}</Text> : null}
        {showRecent ? <Text accessibilityRole="header" style={s.recentHead}>{recent.length ? t('Son aramalar') : t('Otel bulunan yerler')}</Text> : null}
        <FlatList data={shown} keyExtractor={(r) => r.key} keyboardShouldPersistTaps="handled" keyboardDismissMode="none"
          renderItem={({ item: r }) => (
            <Pressable accessibilityRole="button" accessibilityLabel={r.subtitle ? `${r.title}, ${r.subtitle}` : r.title}
              onPress={() => pick(r)} style={s.row}>
              <MaterialCommunityIcons name={showRecent && recent.includes(r) ? 'history' : 'map-marker-outline'} size={20} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={s.title}>{r.title}</Text>
                {r.subtitle ? <Text numberOfLines={1} style={s.sub}>{r.subtitle}</Text> : null}
              </View>
            </Pressable>
          )} />
      </SafeAreaView>
    </Modal>
  );
}

const makeStyles = ({ color, type, radius, shadow }: Theme) => StyleSheet.create({
  wrap: { gap: space.xs },
  label: { ...type.labelSm, color: color.onSurfaceVariant },
  field: {
    minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: color.surfaceLowest, paddingVertical: space.sm,
    borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, paddingHorizontal: space.md,
  },
  fieldText: { ...type.titleMd, color: color.onSurface },
  fieldHero: { minHeight: 60, borderRadius: radius.lg, borderWidth: 0, paddingHorizontal: space.lg, ...shadow },
  fieldTextHero: { ...type.bodyLg },
  sheet: { flex: 1, backgroundColor: color.surface },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm },
  close: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: MIN_TOUCH / 2, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { ...type.headlineMd, flex: 1, color: color.onSurface },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: space.xl, marginBottom: space.sm, minHeight: 48,
    paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: color.primary, backgroundColor: color.surfaceLowest,
  },
  input: { ...type.bodyLg, flex: 1, color: color.onSurface, paddingVertical: space.sm },
  clear: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', marginRight: -space.sm },
  row: {
    minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.xl, paddingVertical: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.outlineVariant,
  },
  title: { ...type.bodyLg, color: color.onSurface },
  sub: { ...type.bodyMd, color: color.onSurfaceVariant },
  muted: { ...type.bodyMd, color: color.onSurfaceVariant, paddingHorizontal: space.xl, paddingVertical: space.md },
  recentHead: { ...type.labelSm, color: color.onSurfaceVariant, paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.xs },
  spinner: { padding: space.md },
  swapRow: { alignItems: 'center' },
  fieldInFrame: { borderWidth: 0, borderRadius: 0, backgroundColor: 'transparent', paddingRight: MIN_TOUCH + space.lg },
  frameError: { paddingHorizontal: space.md, paddingBottom: space.xs },
  frame: { borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest },
  frameErrorBorder: { borderColor: color.error },
  frameLine: { height: StyleSheet.hairlineWidth, backgroundColor: color.outlineVariant, marginLeft: space.md + 20 + space.md },
  frameSwap: { position: 'absolute', right: space.md, top: '50%', marginTop: -MIN_TOUCH / 2 },
  swapOn: { backgroundColor: color.surfaceLowest },
  swap: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: MIN_TOUCH / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: color.surfaceContainer, borderWidth: 1, borderColor: color.outlineVariant },
});

/**
 * Nereden/Nereye in one frame: two rows with a hairline between, the round swap button on the right over the line
 * (obilet/Ucuzabilet pattern). Children are two PlaceFields with `inFrame`.
 */
export function PlacePair({ first, second, onSwap, error }: { first: React.ReactNode; second: React.ReactNode; onSwap: () => void; error?: boolean }) {
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const { t } = useT();
  return (
    <View style={[s.frame, error && s.frameErrorBorder]}>
      {first}
      <View style={s.frameLine} />
      {second}
      <View style={s.frameSwap}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Yerleri değiştir')} onPress={onSwap} style={[s.swap, s.swapOn]}>
          <MaterialCommunityIcons name="swap-vertical" size={22} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
        </Pressable>
      </View>
    </View>
  );
}

/** Round 44 pt button between two place fields. */
export function SwapButton({ onPress }: { onPress: () => void }) {
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const { t } = useT();
  return (
    <View style={s.swapRow}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Yerleri değiştir')} onPress={onPress} style={s.swap}>
        <MaterialCommunityIcons name="swap-vertical" size={22} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
      </Pressable>
    </View>
  );
}
