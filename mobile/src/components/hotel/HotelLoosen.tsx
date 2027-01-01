/** i3 (01.01.2027): twin of the web HotelLoosen. Under "Otel bulunamadı": what to loosen, one button each with the true count. */
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Button } from '@/components/ui';
import { useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { amenityLabel } from '@/features/hotels/amenities';
import { amenityLoosenSteps, loosenButtonText, type LoosenFilters, type LoosenStep } from '@/features/hotels/empty';

export function LoosenButtons<F extends LoosenFilters>({ steps, onPick }: { steps: LoosenStep<F>[]; onPick: (s: LoosenStep<F>) => void }) {
  const { t } = useT();
  const { color, type } = useTheme();
  if (steps.length === 0) return null;
  return (
    <View style={{ gap: 8 }} testID="hotel-loosen">
      <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t('Şunlardan birini deneyin:')}</Text>
      {steps.map((s) => <Button key={s.key} kind="secondary" title={loosenButtonText(s.label, s.count, t)} onPress={() => onPick(s)} />)}
    </View>
  );
}

export function AmenityLoosen({ codes, countWithout, onDrop }: { codes: string[]; countWithout: (codes: string[]) => Promise<number>; onDrop: (code: string) => void }) {
  const { t } = useT();
  const [counts, setCounts] = useState<Record<string, number | null>>({});
  const key = codes.join(',');
  useEffect(() => {
    if (codes.length < 2 || codes.length > 4) { setCounts({}); return; }
    let live = true;
    codes.forEach((c) => countWithout(codes.filter((x) => x !== c)).then((n) => { if (live) setCounts((o) => ({ ...o, [c]: n })); }, () => undefined));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const steps = amenityLoosenSteps(codes, counts, (c) => amenityLabel(c, t), t);
  if (steps.length === 0) return null;
  return <View style={{ gap: 8 }} testID="amenity-loosen">{steps.map((s) => <Button key={s.code} kind="secondary" title={s.text} onPress={() => onDrop(s.code)} />)}</View>;
}
