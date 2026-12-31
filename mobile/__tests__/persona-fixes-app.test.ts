import { itemOutcomeText } from '@/features/format';
import { groupReasonText, hotelErrorText } from '@/features/hotels/errors';
import { areaEmptyText, areaHeading, areaOf, splitByArea } from '@/features/hotels/area';
import { pickExact } from '@/features/places/fold';
import { hotelCityToSuggestion } from '@/features/places/api';

jest.mock('@/api', () => ({ api: {} }));

describe('PERSONA-FIXES section 9, app twins', () => {
  it('9.4 one refund sentence', () => {
    expect(itemOutcomeText('REFUND', '₺5.800,00')).toBe('₺5.800,00 iade edildi. Tutarın kartınıza yansıması bankanıza göre birkaç iş günü sürebilir.');
  });

  it('9.2 hotel errors are Turkish and the group reason says why', () => {
    expect(hotelErrorText({ code: null, message: 'adults must be between 1 and 20' })).toBe('En fazla 10 oda ve 20 yetişkin seçebilirsiniz.');
    expect(hotelErrorText({ code: 'STAY_RANGE_INVALID', message: 'checkOut must be after checkIn' })).toBe('Çıkış tarihi giriş tarihinden sonra olmalıdır.');
    expect(hotelErrorText({ code: 'X', message: 'Internal English' })).not.toMatch(/English/);
    expect(groupReasonText({ largestRoomGuests: 4, freeRooms: 3 })).toBe('Bu grup için uygun oda tipi yok. En büyük oda 4 kişilik, bu tarihlerde 3 oda boş.');
    expect(groupReasonText({})).toBe('Bu grup için uygun oda tipi yok.');
  });

  it('9.6 "Kaş (Antalya)" searches Antalya, typing Kaş finds it, its hotels come first', () => {
    const s = hotelCityToSuggestion({ city: 'Antalya', hotelCount: 9, label: 'Kaş (Antalya)' });
    expect(s).toMatchObject({ title: 'Kaş (Antalya)', value: 'Antalya', alias: 'Kaş' });
    expect(hotelCityToSuggestion({ city: 'Ankara', hotelCount: 1 })).toMatchObject({ title: 'Ankara', value: 'Ankara' });
    expect(pickExact('kas', [s])).toBe(s);
    expect(areaOf(s)).toBe('Kaş');
    const split = splitByArea([
      { id: '1', name: 'Lara Otel', address: 'Muratpaşa' },
      { id: '2', name: 'Mavi', address: 'Andifli, KAŞ' },
    ], 'Kaş');
    expect(split?.inside.map((h) => h.id)).toEqual(['2']);
    expect(split?.others.map((h) => h.id)).toEqual(['1']);
    expect(areaHeading('Kaş', 1)).toBe('Kaş (1 otel)');
    expect(areaEmptyText('Side', 'Antalya')).toBe('Side bölgesinde aramanıza uygun otel bulunamadı, Antalya içindeki otelleri gösteriyoruz.');
  });
});
