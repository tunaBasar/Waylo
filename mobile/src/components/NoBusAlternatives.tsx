import { View } from 'react-native';
import { space } from '@/theme/tokens';
import { Button, Muted } from '@/components/ui';

/** Dead end of a bus search: the same screen offers the other modes for the same route (UX-FIXES 9). */
export function NoBusAlternatives({ text, onFlights, onCars }: { text: string; onFlights: () => void; onCars: () => void }) {
  return (
    <View style={{ gap: space.sm }}>
      <Muted>{text}</Muted>
      <Button kind="secondary" title="Uçak seçeneklerine bakın" onPress={onFlights} />
      <Button kind="secondary" title="Araç kiralama seçeneklerine bakın" onPress={onCars} />
    </View>
  );
}
