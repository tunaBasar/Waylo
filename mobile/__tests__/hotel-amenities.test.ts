import {
  accessibilityBlock, amenityParam, amenityRequest, parseAmenityParam, splitRoomsByAmenities, toggleAmenity, ACCESSIBILITY_MISSING_TEXT,
} from '@/features/hotels/amenities';
import { discoverQueryString } from '@/features/hotels/api';

const none = { accessibleRooms: null, narrowestDoorCm: null, entranceSteps: null };

describe('hotel amenities (D123 section 5)', () => {
  it('drops unknown codes of the address and keeps catalogue order', () => {
    expect(parseAmenityParam('sea_view,bogus,free_wifi')).toEqual(['free_wifi', 'sea_view']);
    expect(amenityParam(['ramp', 'free_wifi'])).toBe('free_wifi,ramp');
    expect(toggleAmenity(['spa'], 'spa')).toEqual([]);
  });

  it('never derives accessibility from other amenities', () => {
    expect(accessibilityBlock({ hotelCodes: ['elevator'], roomTypes: [], access: none, accessibilityEntered: false })).toBeNull();
    expect(ACCESSIBILITY_MISSING_TEXT).toBe('Bu otel erişilebilirlik bilgisi girmedi.');
  });

  it('keeps hotel and room levels apart in the partner request', () => {
    const r = amenityRequest({ hotelCodes: ['spa', 'balcony'], roomCodes: { r1: ['balcony', 'spa'] }, accessibleRooms: '', narrowestDoorCm: '90', entranceSteps: '0' });
    expect(r).toEqual({ hotelCodes: ['spa'], roomTypes: [{ roomTypeId: 'r1', codes: ['balcony'] }], accessibleRooms: null, narrowestDoorCm: 90, entranceSteps: 0 });
  });

  it('sends the amenities to discover only when chosen', () => {
    const base = { adults: 2, page: 0, size: 10, sort: 'price' as const };
    expect(discoverQueryString(base)).not.toContain('amenities');
    expect(discoverQueryString({ ...base, amenities: ['free_wifi', 'spa'] })).toContain('amenities=free_wifi%2Cspa');
  });
});

describe('room split on the hotel screen (twin of the web test)', () => {
  const groups = [[{ roomTypeId: 'std' }], [{ roomTypeId: 'acc' }], [{ roomTypeId: 'fam' }]];
  const codes = { std: ['air_conditioning'], acc: ['accessible_room', 'grab_bar_bathroom'], fam: ['family_room', 'accessible_room'] };
  const id = (g: { roomTypeId: string }[]) => g[0].roomTypeId;
  it('none, some and all matching', () => {
    expect(splitRoomsByAmenities(groups, ['sea_view'], codes, id).matching).toEqual([]);
    const some = splitRoomsByAmenities(groups, ['accessible_room'], codes, id);
    expect([some.matching.map(id), some.others.map(id), some.label]).toEqual([['acc', 'fam'], ['std'], 'Engelli odası']);
    expect(splitRoomsByAmenities(groups.slice(1), ['accessible_room'], codes, id).others).toEqual([]);
  });
  it('hotel amenities alone do not split', () => {
    expect(splitRoomsByAmenities(groups, ['free_wifi'], codes, id).others).toEqual([]);
  });
});
