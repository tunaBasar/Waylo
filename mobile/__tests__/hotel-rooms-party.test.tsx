import { fireEvent, render } from '@testing-library/react-native';
import { Text } from 'react-native';
import { Stepper } from '../src/components/Stepper';
import { usePlanRooms } from '../src/features/plan/usePlanRooms';
import { MAX_ROOMS, maxAdultsFor } from '../src/features/hotels/guests';
import { hotelsNoRoomsText, clampRooms, effectiveRooms, nextRooms, nightlyLabel, parseRoomsParam, plannerNoRoomsText, roomSplitText, roomsForParty, roomsNeededText, roomsSubtitle, searchWithRoomsText, showWithRoomsText } from '../src/features/hotels/roomsParty';
import { groupReasonText, hotelErrorText } from '../src/features/hotels/errors';
import { calendarQueryString, discoverQueryString } from '../src/features/hotels/api';
import { planHotelQuery, planRooms } from '../src/features/plan/planParty';

describe('roomsForParty (PERSONA-FIXES 13.5)', () => {
  it('people / 4 rounded up, never more than the adults, at most 10', () => {
    expect(roomsForParty(2, 0)).toBe(1);
    expect(roomsForParty(4, 0)).toBe(1);
    expect(roomsForParty(5, 0)).toBe(2);
    expect(roomsForParty(2, 3)).toBe(2);
    expect(roomsForParty(1, 5)).toBe(1);
    expect(roomsForParty(10, 10)).toBe(5);
    expect(roomsForParty(20, 20)).toBe(10);
  });
  it('a changed value is kept between 1 and min(10, adults)', () => {
    expect(clampRooms(5, 3)).toBe(3);
    expect(clampRooms(0, 3)).toBe(1);
    expect(clampRooms(12, 20)).toBe(10);
    expect(effectiveRooms(null, 6, 0)).toBe(2);
    expect(effectiveRooms(3, 6, 0)).toBe(3);
    expect(effectiveRooms(4, 2, 0)).toBe(2);
  });
  it('parses the address value', () => {
    expect(parseRoomsParam('3')).toBe(3);
    expect(parseRoomsParam('0')).toBeNull();
    expect(parseRoomsParam('11')).toBeNull();
    expect(parseRoomsParam(undefined)).toBeNull();
  });
});

describe('texts (13.3, 13.5, 13.6)', () => {
  it('who sleeps where', () => {
    expect(roomSplitText(null)).toBeNull();
    expect(roomSplitText([{ adults: 2, children: 0 }])).toBeNull();
    expect(roomSplitText([{ adults: 2, children: 0 }, { adults: 2, children: 0 }])).toBe('Her odada 2 yetişkin');
    expect(roomSplitText([{ adults: 3, children: 0 }, { adults: 2, children: 0 }])).toBe('1. oda: 3 yetişkin, 2. oda: 2 yetişkin');
    expect(roomSplitText([{ adults: 2, children: 1 }, { adults: 2, children: 0 }])).toBe('1. oda: 2 yetişkin, 1 çocuk, 2. oda: 2 yetişkin');
    expect(roomSplitText([{ adults: 2, children: 1 }, { adults: 2, children: 1 }])).toBe('Her odada 2 yetişkin, 1 çocuk');
  });
  it('empty text and button', () => {
    expect(roomsNeededText(3)).toBe('Bu otelde bu kişi sayısı için en az 3 oda gerekir.');
    expect(showWithRoomsText(3)).toBe('3 odayla göster');
    expect(plannerNoRoomsText(2)).toBe('Bu dönemde bu kişi sayısı için 2 odada yer bulunamadı.');
    expect(searchWithRoomsText(3)).toBe('3 odayla ara');
    expect(nextRooms(2, 6, 0)).toBe(3);
    expect(nextRooms(1, 2, 0)).toBeNull();
    expect(nextRooms(1, 2, 1)).toBe(2);
    expect(nextRooms(1, 1, 2)).toBeNull();
    expect(nextRooms(3, 3, 0)).toBeNull();
    expect(nextRooms(10, 20, 0)).toBeNull();
    expect(hotelsNoRoomsText(2)).toBe('Bu tarihlerde bu kişi sayısı için 2 odada yer bulunamadı.');
    expect(maxAdultsFor(1)).toBe(4);
    expect(maxAdultsFor(10)).toBe(20);
    expect(MAX_ROOMS).toBe(10);
    expect(roomsSubtitle(1)).toBe('');
    expect(roomsSubtitle(2)).toBe(' · 2 oda');
    expect(nightlyLabel(2)).toBe('2 oda, gecelik');
    expect(nightlyLabel(1)).toBe('Gecelik');
  });
  it('server answers: roomsNeeded text, null keeps the old text, ROOMS_EXCEED_ADULTS', () => {
    expect(groupReasonText({ roomsNeeded: 3, largestRoomGuests: 4 })).toBe('Bu otelde bu kişi sayısı için en az 3 oda gerekir.');
    expect(groupReasonText({ roomsNeeded: null, largestRoomGuests: 4, freeRooms: 3 })).toBe('Bu grup için uygun oda tipi yok. En büyük oda 4 kişilik, bu tarihlerde 3 oda boş.');
    expect(hotelErrorText({ code: 'ROOMS_EXCEED_ADULTS', message: 'x' })).toBe('Her odada en az bir yetişkin olmalı.');
  });
});

describe('addresses and plan without rooms', () => {
  it('rooms travel in discover and calendar queries, one room stays out of discover', () => {
    expect(discoverQueryString({ city: 'Antalya', adults: 4, page: 0, size: 10, sort: 'price', rooms: 2 })).toContain('rooms=2');
    expect(discoverQueryString({ city: 'Antalya', adults: 4, page: 0, size: 10, sort: 'price', rooms: 1 })).not.toContain('rooms');
    expect(calendarQueryString({ from: '2027-01-20', days: 60, adults: 4, rooms: 2 })).toContain('rooms=2');
    expect(calendarQueryString({ from: '2027-01-20', days: 60, adults: 2 })).toContain('rooms=1');
  });
  it('the plan address leaves the default out', () => {
    expect(planHotelQuery(6, {}, {}, 2)).toBe('adults=6');
    expect(planHotelQuery(6, {}, {}, 3)).toBe('adults=6&rooms=3');
    expect(planHotelQuery(2, {})).toBe('adults=2');
  });
  it('a plan or link without rooms uses the default of the party', () => {
    expect(planRooms({ adults: 6 }, { adults: 6 })).toBe(2);
    expect(planRooms({ adults: 6, rooms: 4 }, { adults: 6 })).toBe(4);
    expect(planRooms(null, { adults: 4, rooms: 3 })).toBe(3);
    expect(planRooms(null, { adults: 5 })).toBe(2);
  });
});

function Harness({ adults, people }: { adults: number; people: number }) {
  const { rooms, setRooms } = usePlanRooms(adults, people);
  return (
    <>
      <Stepper label="Oda" value={rooms} min={1} max={Math.min(10, adults)} onChange={setRooms} />
      <Text testID="rooms">{rooms}</Text>
    </>
  );
}

describe('the "Oda" stepper', () => {
  it('follows the party until it is touched, then the changed value stays', async () => {
    const view = await render(<Harness adults={2} people={0} />);
    const val = () => view.getByTestId('rooms').props.children;
    expect(val()).toBe(1);
    await view.rerender(<Harness adults={6} people={0} />);
    expect(val()).toBe(2);
    await view.rerender(<Harness adults={6} people={3} />);
    expect(val()).toBe(3);
    await fireEvent.press(view.getByLabelText('Oda artır'));
    expect(val()).toBe(4);
    await view.rerender(<Harness adults={8} people={8} />);
    expect(val()).toBe(4);
    await view.rerender(<Harness adults={3} people={0} />);
    expect(val()).toBe(3);
    await fireEvent.press(view.getByLabelText('Oda azalt'));
    expect(val()).toBe(2);
  });
});
