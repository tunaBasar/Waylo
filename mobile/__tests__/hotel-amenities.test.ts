import {
  accessibilityBlock, amenityParam, amenityRequest, parseAmenityParam, toggleAmenity, ACCESSIBILITY_MISSING_TEXT,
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
