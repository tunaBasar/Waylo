'use client';

// The amenities chosen on the results, carried into the hotel page (DECISIONS-3112-CONTRACT 5.4): a hint with the
// choice and "Olanak filtresini kaldır" on top, room types with every chosen room amenity first with that label, the
// others under their own heading and still bookable. The label comes from each offer's own room type.
import type { ReactNode } from 'react';
import {
  accessibleRoomFacts, amenityHintText, roomCodesOf, splitRoomsByAmenities, type HotelAmenitiesData,
} from '@/lib/hotel-amenities';
import { useT } from '@/lib/i18n-context';

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

/** The choice and the button that removes it, on top of the rooms. Nothing without a choice. */
export function AmenityHint({ amenities, onClear }: { amenities: string[]; onClear: () => void }) {
  const { t } = useT();
  if (amenities.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/40 bg-surface-container-low px-4 py-3" data-testid="amenity-hint">
        <p className="text-sm text-on-surface">{amenityHintText(amenities, t)}</p>
        <button type="button" onClick={onClear} data-testid="amenity-hint-clear"
          className={`min-h-11 rounded-lg px-2 text-sm font-semibold text-primary underline-offset-2 hover:underline active:text-primary-pressed ${focus}`}>
          {t('Olanak filtresini kaldır')}
        </button>
      </div>
  );
}

export function AmenityRooms<T>({ groups, amenities, data, roomTypeIdOf, render }: {
  groups: T[];
  amenities: string[];
  data: HotelAmenitiesData | null;
  roomTypeIdOf: (g: T) => string;
  render: (g: T) => ReactNode;
}) {
  const { t } = useT();
  // 1c (persona y2): a room type the hotel marked as "Engelli odası" says so on its row, with its facts, filter or not
  const codes = data ? roomCodesOf(data) : {};
  const withFacts = (g: T): ReactNode => {
    const facts = accessibleRoomFacts(codes[roomTypeIdOf(g)], t);
    if (!facts) return render(g);
    return (
      <div key={roomTypeIdOf(g)} className="space-y-1" data-testid="accessible-room">
        <p className="inline-flex flex-wrap items-center gap-1 rounded-full bg-secondary-container px-3 py-1 text-xs font-semibold text-on-secondary-container">
          <span aria-hidden="true" className="material-symbols-outlined text-[14px]">accessible</span>{facts.join(' · ')}
        </p>
        {render(g)}
      </div>
    );
  };
  if (amenities.length === 0) return <>{groups.map(withFacts)}</>;
  // Until the room types' amenities are known nothing is split (no room is called matching by guess).
  const split = data ? splitRoomsByAmenities(groups, amenities, roomCodesOf(data), roomTypeIdOf, t) : null;
  return (
    <div className="space-y-3">
      {!split ? groups.map(withFacts) : (
        <>
          {split.roomLevel.length > 0 && split.matching.length === 0 && split.others.length > 0 && (
            <p role="status" className="rounded-lg bg-warning-container px-3 py-2 text-sm text-on-warning-container" data-testid="amenity-no-matching-room">
              {t('Bu tarihlerde seçtiğiniz olanakları sunan boş oda yok. Diğer odalar aşağıda.')}
            </p>
          )}
          {split.matching.map(g => (
            <div key={roomTypeIdOf(g)} className="space-y-1" data-testid="amenity-matching-room">
              {split.label && (
                <p className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-on-primary">
                  <span aria-hidden="true" className="material-symbols-outlined text-[14px]">check</span>{split.label}
                </p>
              )}
              {render(g)}
            </div>
          ))}
          {split.others.length > 0 && split.roomLevel.length > 0 && (
            <section aria-labelledby="amenity-other-rooms" className="space-y-3 pt-2">
              <h3 id="amenity-other-rooms" className="text-base font-semibold text-on-surface">{t('Seçtiğiniz olanakları sunmayan odalar')}</h3>
              {split.others.map(withFacts)}
            </section>
          )}
        </>
      )}
    </div>
  );
}
