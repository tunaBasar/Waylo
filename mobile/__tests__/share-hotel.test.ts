import { canShareHotel, hotelShareMessage, hotelShareUrl, normalizeWebUrl } from '@/features/share/shareHotel';

describe('share hotel', () => {
  const hotel = { id: 'h1', name: 'Grand Otel', city: 'İstanbul' };

  it('builds the message "{name}, {city}\\n{url}"', () => {
    expect(hotelShareMessage('https://waylo.example.com', hotel)).toBe('Grand Otel, İstanbul\nhttps://waylo.example.com/hotels/h1');
  });

  it('drops trailing slashes and a missing city', () => {
    expect(hotelShareUrl('https://waylo.example.com//', 'h1')).toBe('https://waylo.example.com/hotels/h1');
    expect(hotelShareMessage('https://w.example.com', { id: 'h1', name: 'Otel', city: null })).toBe('Otel\nhttps://w.example.com/hotels/h1');
  });

  it('is not configured when the web url is missing or not http(s)', () => {
    for (const v of [undefined, null, '', '   ', 'waylo.example.com', 'javascript:alert(1)']) {
      expect(normalizeWebUrl(v)).toBeNull();
      expect(canShareHotel(v)).toBe(false);
      expect(hotelShareMessage(v, hotel)).toBeNull();
    }
    expect(canShareHotel('http://localhost:3000')).toBe(true);
  });

  it('encodes the hotel id and needs one', () => {
    expect(hotelShareUrl('https://w.example.com', 'a b')).toBe('https://w.example.com/hotels/a%20b');
    expect(hotelShareUrl('https://w.example.com', '')).toBeNull();
  });
});
