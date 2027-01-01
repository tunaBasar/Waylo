import { Share } from 'react-native';
import { Button } from '@/components/ui';
import { useT } from '@/i18n/LanguageContext';
import { calendarIcs } from '@/features/orders/calendarIcs';

type Item = {
  id: string; vertical: string; description: string; pickupAt?: string | null; returnAt?: string | null;
  checkIn?: string | null; checkOut?: string | null; flight?: { departureAt?: string | null; arrivalAt?: string | null } | null;
};

/** The start and end of an item as the order knows them (app twin of the web itemTimes). */
export function itemTimes(i: Item): { start: string; end: string | null } | null {
  if (i.vertical === 'HOTEL' && i.checkIn) return { start: i.checkIn, end: i.checkOut ?? null };
  if (i.vertical === 'FLIGHT' && i.flight?.departureAt) return { start: i.flight.departureAt, end: i.flight.arrivalAt ?? null };
  if (i.pickupAt) return { start: i.pickupAt, end: i.returnAt ?? null };
  return null;
}

/** i6-2 "Takvime ekle": the .ics text of one paid item through the share sheet (no price, no names). */
export function AddToCalendar({ item, orderCode }: { item: Item; orderCode: string }) {
  const { t } = useT();
  const times = itemTimes(item);
  if (!times) return null;
  const share = () => {
    const ics = calendarIcs({ id: item.id, title: item.description, start: times.start, end: times.end, orderCode }, new Date().toISOString());
    void Share.share({ title: t('Takvime ekle'), message: ics }).catch(() => undefined);
  };
  return <Button kind="secondary" title={t('Takvime ekle')} onPress={share} />;
}
