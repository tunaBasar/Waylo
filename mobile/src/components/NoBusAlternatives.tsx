import { View } from 'react-native';
import { space } from '@/theme/tokens';
import { Button, Muted } from '@/components/ui';
import { useT } from '@/i18n/LanguageContext';

/** Dead end of a bus search: the same screen offers the other modes for the same route (UX-FIXES 9). */
export function NoBusAlternatives({ text, onFlights, onCars }: { text: string; onFlights: () => void; onCars: () => void }) {
  const { t } = useT();
  return (
    <View style={{ gap: space.sm }}>
      <Muted>{text}</Muted>
      <Button kind="secondary" title={t('Uçak seçeneklerine bakın')} onPress={onFlights} />
      <Button kind="secondary" title={t('Araç kiralama seçeneklerine bakın')} onPress={onCars} />
    </View>
  );
}
