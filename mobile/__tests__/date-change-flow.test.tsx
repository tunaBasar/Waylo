import { act, render, screen } from '@testing-library/react-native';
import { clearDateChange, dateChangeLabel, orderToLink, readDateChange, rebookHref, saveDateChange } from '../src/features/orders/dateChangeFlow';
import { DateChangeBar } from '../src/features/orders/DateChangeFlow';

// D138 one path, twin of frontend/test/date-change-flow.test.mjs: the app keeps the change in its state.
const hotel = { id: 'h', vertical: 'HOTEL', description: 'Mavi Konak Kaş · Standart · 22.01.2027-25.01.2027, 3 gece, 1 oda', checkIn: '2027-01-22', checkOut: '2027-01-25', hotelId: 'hid', adults: 2 };
const bus = { id: 'b', vertical: 'BUS', description: 'Ankara - İzmir, 20.01.2027 21:30, biniş AŞTİ, koltuk 11, 12', pickupAt: '2027-01-20T21:30:00', returnAt: '2027-01-21T06:30:00' };

test('label, hotel route and the D139 bus search', () => {
  expect(dateChangeLabel(hotel)).toBe('Mavi Konak Kaş, 22-25 Ocak');
  expect(rebookHref(hotel)).toBe('/hotel/hid?adults=2');
  expect(rebookHref(hotel, { checkIn: '2027-02-19', checkOut: '2027-02-21' })).toBe('/hotel/hid?checkIn=2027-02-19&checkOut=2027-02-21&adults=2');
  expect(rebookHref(bus)).toEqual(expect.objectContaining({ vertical: 'BUS', params: { from: 'Ankara', to: 'İzmir', date: '2027-01-20', adults: '2' } }));
});

test('automatic link only for a new order of the same kind', () => {
  const active = { oldOrderId: 'old', oldItemId: 'h', vertical: 'HOTEL', label: 'x', currency: 'TRY' };
  expect(orderToLink(active, { id: 'new', items: [{ vertical: 'HOTEL' }] })).toBe('new');
  expect(orderToLink(active, { id: 'new', items: [{ vertical: 'BUS' }] })).toBeNull();
  expect(orderToLink({ ...active, newOrderId: 'new' }, { id: 'n2', items: [{ vertical: 'HOTEL' }] })).toBeNull();
});

test('the line shows the remembered booking and "Vazgeç" ends it', async () => {
  await render(<DateChangeBar />);
  expect(screen.queryByTestId('date-change-bar')).toBeNull();
  await act(async () => { saveDateChange({ oldOrderId: 'old', oldItemId: 'h', vertical: 'HOTEL', label: 'Mavi Konak Kaş, 22-25 Ocak', currency: 'TRY' }); });
  expect(screen.getByText('Tarih değiştiriyorsunuz: Mavi Konak Kaş, 22-25 Ocak')).toBeTruthy();
  await act(async () => { clearDateChange(); });
  expect(readDateChange()).toBeNull();
  expect(screen.queryByTestId('date-change-bar')).toBeNull();
});
