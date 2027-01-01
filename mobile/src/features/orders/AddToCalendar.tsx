import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Button } from '@/components/ui';
import { useT } from '@/i18n/LanguageContext';
import { calendarIcs } from '@/features/orders/calendarIcs';
import { api } from '@/api';

type Item = {
  id: string; vertical: string; description: string; pickupAt?: string | null; returnAt?: string | null;
  checkIn?: string | null; checkOut?: string | null; flight?: { departureAt?: string | null; arrivalAt?: string | null } | null;
  hotelId?: string | null; pickupBranchId?: string | null; tourMeetingPoint?: string | null;
};

/** The address the order already knows: the tour's meeting point, the hotel's or the pick-up branch's address. */
async function placeOf(i: Item): Promise<string | null> {
  try {
    if (i.vertical === 'TOUR') return i.tourMeetingPoint?.trim() || null;
    if (i.vertical === 'HOTEL' && i.hotelId) {
      const h = await api.get<{ name?: string; address?: string; city?: string }>(`/api/hotels/${encodeURIComponent(i.hotelId)}`);
      return [h?.name, h?.address, h?.city].filter(Boolean).join(', ') || null;
    }
    if (i.vertical === 'CAR' && i.pickupBranchId) {
      const b = await api.get<{ name?: string; address?: string; city?: string }>(`/api/car-branches/${encodeURIComponent(i.pickupBranchId)}`);
      return [b?.name, b?.address, b?.city].filter(Boolean).join(', ') || null;
    }
  } catch { /* no address then */ }
  return null;
}

/** The start and end of an item as the order knows them (app twin of the web itemTimes). */
export function itemTimes(i: Item): { start: string; end: string | null } | null {
  if (i.vertical === 'HOTEL' && i.checkIn) return { start: i.checkIn, end: i.checkOut ?? null };
  if (i.vertical === 'FLIGHT' && i.flight?.departureAt) return { start: i.flight.departureAt, end: i.flight.arrivalAt ?? null };
  if (i.pickupAt) return { start: i.pickupAt, end: i.returnAt ?? null };
  return null;
}

/** i6-2 "Takvime ekle": a real .ics file in the cache, handed to the share sheet as text/calendar (no price, no names). */
export function AddToCalendar({ item, orderCode }: { item: Item; orderCode: string }) {
  const { t } = useT();
  const times = itemTimes(item);
  if (!times) return null;
  const share = async () => {
    const place = await placeOf(item);
    const ics = calendarIcs({ id: item.id, title: item.description, start: times.start, end: times.end, place, orderCode }, new Date().toISOString());
    const name = `waylo-${orderCode}-${item.vertical.toLowerCase()}.ics`;
    if (Platform.OS === 'web') {
      // browser build: the same download as the website
      const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
      const a = document.createElement('a'); a.href = url; a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }
    try {
      const file = new File(Paths.cache, name);
      file.create({ overwrite: true });
      file.write(ics);
      await Sharing.shareAsync(file.uri, { mimeType: 'text/calendar', UTI: 'public.calendar-event', dialogTitle: t('Takvime ekle') });
    } catch { /* the share sheet was closed or the file could not be written: nothing to undo */ }
  };
  return <Button kind="secondary" title={t('Takvime ekle')} onPress={() => { void share(); }} />;
}
