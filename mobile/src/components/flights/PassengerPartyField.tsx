import { useState } from 'react';
import { useModalInert } from '@/components/useModalInert';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Tap } from '@/components/Tap';
import { Stepper } from '@/components/Stepper';
import { Button } from '@/components/ui';
import {
  ADULT_STEPPER_LABEL, CHILD_AGE_OPTIONS, CHILD_STEPPER_LABEL, INFANT_AGE_OPTIONS, INFANT_STEPPER_LABEL, MAX_PASSENGERS_TEXT, MAX_SEATED, partyLimits, partyText,
  seatedCount, setPartyAge, setPartyCount, type Party,
} from '@/features/flights/party';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { GroupLimitLink } from '@/features/group/GroupLimitLink';
import { CHILD_FARE_HINT, showChildFareHint } from '@/features/flights/childFare';

/**
 * "Yolcular" field of the flight search (FLIGHT-CHILDREN-CONTRACT 5): the summary "2 yetişkin, 1 çocuk, 1 bebek" on the
 * field, a bottom sheet with the three steppers and one age picker per child and per infant.
 */
export function PassengerPartyField({ value, onChange }: { value: Party; onChange: (p: Party) => void }) {
  const { color, type } = useTheme();
  const { t } = useT();
  const s = useStyles(makeStyles);
  const [open, setOpen] = useState(false);
  const summary = partyText(value, t);
  return (
    <View>
      <Tap accessibilityRole="button" accessibilityLabel={t('Yolcular: {party}', { party: summary })} accessibilityHint={t('Yolcu sayısını ve yaşlarını seçin')} onPress={() => setOpen(true)} style={s.field}>
        <MaterialCommunityIcons name="account-multiple-outline" size={20} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={s.fieldLabel}>{t('Yolcular')}</Text>
          <Text numberOfLines={1} style={[type.titleMd, { color: color.onSurface }]}>{summary}</Text>
        </View>
        <MaterialCommunityIcons name="chevron-down" size={20} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
      </Tap>
      {open ? <PartySheet value={value} onChange={onChange} onClose={() => setOpen(false)} /> : null}
    </View>
  );
}

function PartySheet({ value, onChange, onClose }: { value: Party; onChange: (p: Party) => void; onClose: () => void }) {
  const { color, type } = useTheme();
  const { t } = useT();
  const s = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const lim = partyLimits(value);
  useModalInert(true);
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <Tap accessibilityRole="button" accessibilityLabel={t('Kapat')} tone="none" onPress={onClose} style={s.backdrop} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + space.lg }]} accessibilityViewIsModal>
        <Text accessibilityRole="header" style={[type.headlineMd, { color: color.onSurface }]}>{t('Yolcular')}</Text>
        <ScrollView contentContainerStyle={{ gap: space.md, paddingVertical: space.sm }}>
          <Stepper label={t(ADULT_STEPPER_LABEL)} value={value.adults} min={lim.adults[0]} max={lim.adults[1]} onChange={(n) => onChange(setPartyCount(value, 'ADULT', n))} />
          <Stepper label={t(CHILD_STEPPER_LABEL)} value={value.childAges.length} min={lim.children[0]} max={lim.children[1]} onChange={(n) => onChange(setPartyCount(value, 'CHILD', n))} />
          {value.childAges.map((age, i) => (
            <AgePicker key={`c${i}`} label={t('{number}. çocuğun yaşı', { number: i + 1 })} options={CHILD_AGE_OPTIONS} value={age} onPick={(a) => onChange(setPartyAge(value, 'CHILD', i, a))} />
          ))}
          <Stepper label={t(INFANT_STEPPER_LABEL)} value={value.infantAges.length} min={lim.infants[0]} max={lim.infants[1]} onChange={(n) => onChange(setPartyCount(value, 'INFANT', n))} />
          {value.infantAges.map((age, i) => (
            <AgePicker key={`i${i}`} label={t('{number}. bebeğin yaşı', { number: i + 1 })} options={INFANT_AGE_OPTIONS} value={age} onPick={(a) => onChange(setPartyAge(value, 'INFANT', i, a))} />
          ))}
          {showChildFareHint(value.childAges.length, value.infantAges.length) ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]} testID="child-fare-hint">{t(CHILD_FARE_HINT)}</Text> : null}
          {seatedCount(value) >= MAX_SEATED ? <><Text accessibilityLiveRegion="polite" style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t(MAX_PASSENGERS_TEXT)}</Text><GroupLimitLink /></> : null}
        </ScrollView>
        <Button title={t('Tamam')} onPress={onClose} />
      </View>
    </Modal>
  );
}

/** One radio chip per age; nothing is selected until the customer picks. */
function AgePicker({ label, options, value, onPick }: { label: string; options: number[]; value: number | null; onPick: (a: number) => void }) {
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  return (
    <View style={{ gap: space.xs }}>
      <Text style={s.fieldLabel}>{label}</Text>
      <View style={s.chips} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((a) => {
          const on = value === a;
          return (
            <Tap key={a} accessibilityRole="radio" accessibilityLabel={`${label}: ${a}`} accessibilityState={{ selected: on, checked: on }}
              onPress={() => onPick(a)} style={[s.chip, on && s.chipOn]}>
              <Text style={[s.chipText, on && { color: color.onPrimary }]}>{String(a)}</Text>
            </Tap>
          );
        })}
      </View>
    </View>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  field: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: color.surfaceLowest, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, paddingHorizontal: space.md, paddingVertical: space.sm },
  fieldLabel: { ...type.labelSm, color: color.onSurfaceVariant },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { maxHeight: '85%', gap: space.md, backgroundColor: color.surfaceLowest, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: space.xl },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceContainer },
  chipOn: { backgroundColor: color.primary, borderColor: color.primary },
  chipText: { ...type.labelLg, color: color.onSurface },
});
