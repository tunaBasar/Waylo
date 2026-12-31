import { useState } from 'react';
import { effectiveRooms } from '@/features/hotels/roomsParty';

/**
 * PERSONA-FIXES 13.5: the planner's "Oda" field. It follows the party (people / 4, never more than the adults) until the
 * traveller changes it; a changed value stays, kept between 1 and min(10, adults).
 */
export function usePlanRooms(adults: number, people: number): { rooms: number; touched: boolean; picked: number | null; setRooms: (n: number) => void; reset: () => void } {
  const [picked, setPicked] = useState<number | null>(null);
  return { rooms: effectiveRooms(picked, adults, people), touched: picked !== null, picked, setRooms: setPicked, reset: () => setPicked(null) };
}
