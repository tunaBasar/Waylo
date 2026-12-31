import { StyleSheet, Text, View } from 'react-native';
import type { CartItem } from '@/api';
import { IdentityFields } from '@/features/bus/IdentityFields';
import { duplicateIdentityIndex, type IdentityInput } from '@/features/bus/identity';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { IDENTITY_NOTE, groupKey, identityInputs } from './identity';

/** Per-passenger identity inputs of a bus item restored without identity numbers. Values stay in memory. */
export function CartIdentity({ item, onChange }: { item: CartItem; onChange: (inputs: IdentityInput[]) => void }) {
  const s = useStyles(makeStyles);
  const { t } = useT();
  const inputs = identityInputs(item);
  const flight = item.vertical === 'FLIGHT';
  const key = groupKey(item);
  const group = key ? item.request[key] : null;
  const rawPassengers = Array.isArray(group) ? (group as Record<string, unknown>[])
    : flight ? [item.request as Record<string, unknown>] : [];
  const dup = duplicateIdentityIndex(inputs);
  return (
    <View style={s.wrap}>
      <Text style={s.note}>{t(IDENTITY_NOTE)}</Text>
      {inputs.map((inp, idx) => {
        const raw = rawPassengers[idx];
        const name = flight ? `${String(raw?.firstName ?? raw?.passengerFirstName ?? '')} ${String(raw?.lastName ?? raw?.passengerLastName ?? '')}`.trim()
          : typeof raw?.name === 'string' ? raw.name : '';
        const seat = flight ? undefined : raw?.seatNo;
        return (
          <View key={idx} style={s.passenger}>
            <Text style={s.name}>{`${name || t('{number}. yolcu', { number: idx + 1 })}${seat != null ? ` · ${t('Koltuk {seat}', { seat: String(seat) })}` : ''}`}</Text>
            <IdentityFields a11yPrefix={name || t('{number}. yolcu', { number: idx + 1 })} value={inp} duplicate={dup === idx}
              onChange={(patch) => onChange(inputs.map((x, j) => (j === idx ? { ...x, ...patch } : x)))} />
          </View>
        );
      })}
    </View>
  );
}

const makeStyles = ({ color, type }: Theme) => StyleSheet.create({
  wrap: { gap: space.md, marginTop: space.md },
  note: { ...type.bodyMd, color: color.onSurfaceVariant },
  passenger: { gap: space.sm },
  name: { ...type.titleMd, color: color.onSurface },
});
