// D143: the pet rule of a hotel (hotel screen, offer, order) and of a bus or car company (before buying).
// Twin of the web's components/PetRule.tsx.
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Tap } from '@/components/Tap';
import { SourceLanguageNote } from '@/components/SourceLanguageNote';
import { useT } from '@/i18n/LanguageContext';
import { useTheme } from '@/theme/ThemeContext';
import { MIN_TOUCH, space } from '@/theme/theme';
import { ASK_HOTEL, ASK_HOTEL_HINT, companyPetLine, hotelPetLines, petFeeNote, petRuleIncomplete, type HotelPetRule } from './petRules';
import { petRulesApi } from './api';

export function useHotelPetRule(hotelId: string | null | undefined): HotelPetRule | null | undefined {
  const [state, setState] = useState<{ id: string; rule: HotelPetRule | null } | null>(null);
  useEffect(() => {
    if (!hotelId) return;
    let cancelled = false;
    petRulesApi.hotel(hotelId).then((rule) => { if (!cancelled) setState({ id: hotelId, rule: rule ?? null }); })
      .catch(() => { if (!cancelled) setState({ id: hotelId, rule: null }); });
    return () => { cancelled = true; };
  }, [hotelId]);
  return state && state.id === hotelId ? state.rule : undefined;
}

export function HotelPetRuleBlock({ hotelId, petsAllowed, onAsk, totalText = null, askLabel }: { hotelId: string | null | undefined; petsAllowed?: boolean; onAsk?: () => void; totalText?: string | null; askLabel?: string }) {
  const { t } = useT();
  const { color, type } = useTheme();
  const rule = useHotelPetRule(hotelId);
  if (rule === undefined) return null;
  const lines = hotelPetLines(rule, t);
  if (!lines.length && !petsAllowed) return null;
  return (
    <View style={{ gap: space.xs }} testID="pet-rule">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
        <MaterialCommunityIcons name="paw" size={18} color={color.primary} />
        <Text style={[type.titleMd, { color: color.onSurface }]}>{t('Evcil hayvan')}</Text>
      </View>
      {lines.map((l) => <Text key={l} style={[type.bodyMd, { color: color.onSurface }]}>{l}</Text>)}
      {petRuleIncomplete(rule) ? (onAsk
        ? <Tap onPress={onAsk} accessibilityRole="button" style={{ minHeight: MIN_TOUCH, justifyContent: 'center' }}>
            <Text style={[type.bodyMd, { color: color.primary, textDecorationLine: 'underline' }]}>{askLabel ?? t(ASK_HOTEL)}</Text>
          </Tap>
        : <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t(ASK_HOTEL_HINT)}</Text>) : null}
      {petFeeNote(rule, totalText, t) ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]} testID="pet-fee-note">{petFeeNote(rule, totalText, t)}</Text> : null}
    </View>
  );
}

const cache = new Map<string, Promise<string | null>>();
const companyRule = (kind: 'bus' | 'car', org: string) => {
  const k = `${kind}|${org}`;
  if (!cache.has(k)) cache.set(k, (kind === 'bus' ? petRulesApi.bus(org) : petRulesApi.car(org)).catch((e) => { cache.delete(k); throw e; }));
  return cache.get(k)!;
};

/** Stated rule, or "Evcil hayvan: Firma belirtmedi, özel istekle sorun." (z7); `onAsk` adds "Firmaya sor". */
export function CompanyPetRule({ kind, organizationId, onAsk }: { kind: 'bus' | 'car'; organizationId: string | null | undefined; onAsk?: () => void }) {
  const { t } = useT();
  const { color, type } = useTheme();
  const [rule, setRule] = useState<{ id: string; text: string | null } | null>(null);
  useEffect(() => {
    if (!organizationId) return;
    let cancelled = false;
    companyRule(kind, organizationId).then((text) => { if (!cancelled) setRule({ id: organizationId, text }); }).catch(() => { /* nothing shown */ });
    return () => { cancelled = true; };
  }, [kind, organizationId]);
  if (!rule || rule.id !== organizationId) return null;
  const stated = !!rule.text?.trim();
  return (
    <View style={{ gap: space.xs }} testID="company-pet-rule">
      <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{companyPetLine(rule.text, t)}</Text>
      {stated ? <SourceLanguageNote by="company" /> : null}
      {!stated && onAsk ? (
        <Tap onPress={onAsk} accessibilityRole="button" style={{ minHeight: MIN_TOUCH, justifyContent: 'center' }}>
          <Text style={[type.bodyMd, { color: color.primary, textDecorationLine: 'underline' }]}>{t('Firmaya sor')}</Text>
        </Tap>
      ) : null}
    </View>
  );
}
