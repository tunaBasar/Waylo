/** i3 (01.01.2027): twin of the web HotelLoosen. Under "Otel bulunamadı": what to loosen, one button each with the true count. */
import { useEffect, useEffectEvent, useState } from 'react';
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
  const key = codes.join(',');
  // answers belong to one amenity set: a newer set shows nothing until its own answers come, an older answer is dropped
  const [answers, setAnswers] = useState<{ key: string; counts: Record<string, number | null> }>({ key: '', counts: {} });
  const counts = answers.key === key ? answers.counts : {};
  const ask = useEffectEvent((set: string[], k: string, isLive: () => boolean) => {
    set.forEach((c) => countWithout(set.filter((x) => x !== c)).then((n) => {
      if (isLive()) setAnswers((o) => ({ key: k, counts: { ...(o.key === k ? o.counts : {}), [c]: n } }));
    }, () => undefined));
  });
  useEffect(() => {
    const set = key ? key.split(',') : [];
    if (set.length < 2 || set.length > 4) return;
    let live = true;
    ask(set, key, () => live);
    return () => { live = false; };
  }, [key]);
  const steps = amenityLoosenSteps(codes, counts, (c) => amenityLabel(c, t), t);
  if (steps.length === 0) return null;
  return <View style={{ gap: 8 }} testID="amenity-loosen">{steps.map((s) => <Button key={s.code} kind="secondary" title={s.text} onPress={() => onDrop(s.code)} />)}</View>;
}
