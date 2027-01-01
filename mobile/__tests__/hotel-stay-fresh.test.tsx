import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { AsyncView } from '../src/components/ui';
import { useAsync } from '../src/features/useAsync';
import { stayQueryString } from '../src/features/hotels/api';

// y9-supheci-3: the rooms of the hotel screen belong to the dates shown. A changed stay searches again, the old list
// is gone while the new one loads, and an older answer arriving late never replaces the newer one.
type Stay = { checkIn: string; checkOut: string; rooms: number; adults: number; childrenAges: number[] };
const pending = new Map<string, (v: string) => void>();
const fetchRooms = (s: Stay) => new Promise<string>((resolve) => { pending.set(s.checkIn, resolve); });

function Rooms({ stay }: { stay: Stay }) {
  const avail = useAsync(() => fetchRooms(stay), [stayQueryString(stay)]);
  return <AsyncView<string> state={avail} emptyText="Yok">{(d) => <Text testID="rooms">{d}</Text>}</AsyncView>;
}

const base: Stay = { checkIn: '2027-02-10', checkOut: '2027-02-13', rooms: 1, adults: 1, childrenAges: [9] };

test('the stay key holds children, so a changed child searches again', () => {
  expect(stayQueryString(base)).not.toBe(stayQueryString({ ...base, childrenAges: [] }));
  expect(stayQueryString(base)).not.toBe(stayQueryString({ ...base, rooms: 2, adults: 2 }));
});

test('new dates hide the old rooms and the newest answer wins', async () => {
  const view = await render(<Rooms stay={base} />);
  await act(async () => { pending.get('2027-02-10')?.('10-13 Şubat'); });
  expect(screen.getByTestId('rooms').props.children).toBe('10-13 Şubat');

  await view.rerender(<Rooms stay={{ ...base, checkIn: '2027-02-17', checkOut: '2027-02-20' }} />);
  expect(screen.queryByTestId('rooms')).toBeNull();

  await act(async () => { pending.get('2027-02-17')?.('17-20 Şubat'); });
  expect(screen.getByTestId('rooms').props.children).toBe('17-20 Şubat');

  // two changes in a row: the answer for the first change arrives last and is dropped
  await view.rerender(<Rooms stay={{ ...base, checkIn: '2027-02-24', checkOut: '2027-02-27' }} />);
  await view.rerender(<Rooms stay={{ ...base, checkIn: '2027-03-03', checkOut: '2027-03-06' }} />);
  await act(async () => { pending.get('2027-03-03')?.('3-6 Mart'); });
  await act(async () => { pending.get('2027-02-24')?.('24-27 Şubat geç'); });
  expect(screen.getByTestId('rooms').props.children).toBe('3-6 Mart');
});
