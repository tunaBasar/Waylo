'use client';

import { useT } from '@/lib/i18n-context';
import { calendarIcs } from '@/lib/calendar-ics';
import { api } from '@/lib/api';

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
      const h = (await api.get<{ name?: string; address?: string; city?: string }>(`/api/hotels/${encodeURIComponent(i.hotelId)}`)).data;
      return [h?.name, h?.address, h?.city].filter(Boolean).join(', ') || null;
    }
    if (i.vertical === 'CAR' && i.pickupBranchId) {
      const b = (await api.get<{ name?: string; address?: string; city?: string }>(`/api/car-branches/${encodeURIComponent(i.pickupBranchId)}`)).data;
      return [b?.name, b?.address, b?.city].filter(Boolean).join(', ') || null;
    }
  } catch { /* no address then */ }
  return null;
}

/** The start and end of an item as the order knows them: hotel days, flight instants, car/bus/tour wall clock. */
export function itemTimes(i: Item): { start: string; end: string | null } | null {
  if (i.vertical === 'HOTEL' && i.checkIn) return { start: i.checkIn, end: i.checkOut ?? null };
  if (i.vertical === 'FLIGHT' && i.flight?.departureAt) return { start: i.flight.departureAt, end: i.flight.arrivalAt ?? null };
  if (i.pickupAt) return { start: i.pickupAt, end: i.returnAt ?? null };
  return null;
}

/** i6-2 "Takvime ekle": an .ics file made on the device for one paid item (no price, no names). */
export function AddToCalendar({ item, orderCode }: { item: Item; orderCode: string }) {
  const { t } = useT();
  const times = itemTimes(item);
  if (!times) return null;
  const download = async () => {
    const place = await placeOf(item);
    const ics = calendarIcs({ id: item.id, title: item.description, start: times.start, end: times.end, place, orderCode }, new Date().toISOString());
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = `waylo-${orderCode}-${item.vertical.toLowerCase()}.ics`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <button type="button" onClick={() => { void download(); }} data-testid="add-to-calendar"
      className="inline-flex min-h-11 items-center gap-1 rounded-lg px-3 text-sm font-medium text-primary hover:bg-primary/10">
      {t('Takvime ekle')}
    </button>
  );
}
