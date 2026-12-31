import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SessionScope, nextSessionKey } from '@/features/auth/SessionScope';
import { CartProvider, useCart } from '@/features/cart/CartContext';
import { FavouritesProvider } from '@/features/favourites/FavouritesContext';
import { PlanProvider, usePlan } from '@/features/plan/PlanContext';
import { TripProvider, useTrip } from '@/features/trip/TripContext';

// PERSONA-FIXES 8.1: guest to user keeps plan, trip and the home form; user to guest and A to B clear everything personal.

const mockUser: { current: { id: string } | null } = { current: null };
jest.mock('@/features/auth/AuthContext', () => ({ useAuth: () => ({ user: mockUser.current }) }));
jest.mock('@/api', () => ({ api: { get: () => Promise.resolve([]), put: () => Promise.resolve(), del: () => Promise.resolve() } }));

let plan: ReturnType<typeof usePlan>;
let trip: ReturnType<typeof useTrip>;
let cart: ReturnType<typeof useCart>;
let setForm: (v: string) => void;
let mounts = 0;

/** Stands in for the home form: local state of a screen under the providers. */
function HomeForm() {
  const [city, setCity] = useState('');
  useEffect(() => { mounts += 1; }, []);
  useEffect(() => { setForm = setCity; }, []);
  return <Text testID="city">{city}</Text>;
}
function Probe() {
  const p = usePlan();
  const t = useTrip();
  const c = useCart();
  useEffect(() => { plan = p; trip = t; cart = c; });
  return null;
}

function Tree() {
  return (
    <SessionScope>
      <CartProvider>
        <FavouritesProvider>
          <TripProvider>
            <PlanProvider>
              <Probe />
              <HomeForm />
            </PlanProvider>
          </TripProvider>
        </FavouritesProvider>
      </CartProvider>
    </SessionScope>
  );
}

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
const city = (r: ReactTestRenderer) => r.root.findByProps({ testID: 'city' }).props.children;

async function mountAs(user: string | null) {
  mockUser.current = user ? { id: user } : null;
  let r!: ReactTestRenderer;
  await act(async () => { r = create(<Tree />); });
  await flush();
  return r;
}
async function switchTo(r: ReactTestRenderer, user: string | null) {
  mockUser.current = user ? { id: user } : null;
  await act(async () => { r.update(<Tree />); });
  await flush();
}
async function fillFamilyPlan() {
  await act(async () => {
    plan.startPlan('Antalya', 2, '2027-01-05', null, { childAges: [14], infantAges: [1] });
    trip.writeTrip({ source: 'HOTEL', city: 'Antalya', start: '2027-01-05', end: '2027-01-07', adults: 2 });
    setForm('Antalya');
  });
}

beforeEach(async () => { mounts = 0; await AsyncStorage.clear(); });

test('nextSessionKey: only leaving an account or switching accounts gives a new key', () => {
  expect(nextSessionKey(null, 'u1', 3)).toBe(3);
  expect(nextSessionKey('u1', 'u1', 3)).toBe(3);
  expect(nextSessionKey('u1', null, 3)).toBe(4);
  expect(nextSessionKey('u1', 'u2', 3)).toBe(4);
});

test('guest to user: plan with the children, trip context and home form stay mounted', async () => {
  const r = await mountAs(null);
  await fillFamilyPlan();
  await switchTo(r, 'u1');
  expect(plan.plan).toMatchObject({ city: 'Antalya', adults: 2, childAges: [14], infantAges: [1] });
  expect(trip.trip).toMatchObject({ city: 'Antalya' });
  expect(city(r)).toBe('Antalya');
  expect(mounts).toBe(1);
});

test('CartProvider and FavouritesProvider alone never remount their children on login', async () => {
  mockUser.current = null;
  let r!: ReactTestRenderer;
  const Bare = () => <CartProvider><FavouritesProvider><HomeForm /></FavouritesProvider></CartProvider>;
  await act(async () => { r = create(<Bare />); });
  await act(async () => { setForm('Antalya'); });
  mockUser.current = { id: 'u1' };
  await act(async () => { r.update(<Bare />); });
  await flush();
  expect(city(r)).toBe('Antalya');
  expect(mounts).toBe(1);
});

test('user to guest (logout or expired session): plan, trip, home form and cart are gone', async () => {
  const r = await mountAs('u1');
  await fillFamilyPlan();
  await act(async () => { cart.add({ vertical: 'CAR', label: 'Araç', amount: 10, currency: 'TRY', request: { k: 1 } }); });
  await switchTo(r, null);
  expect(plan.plan).toBeNull();
  expect(trip.trip).toBeNull();
  expect(city(r)).toBe('');
  expect(cart.items).toEqual([]);
});

test('user A to user B: nothing of A stays, B sees only their own cart', async () => {
  const r = await mountAs('a');
  await fillFamilyPlan();
  await act(async () => { cart.add({ vertical: 'CAR', label: 'A aracı', amount: 10, currency: 'TRY', request: { k: 'a' } }); });
  await flush();
  await switchTo(r, 'b');
  expect(plan.plan).toBeNull();
  expect(trip.trip).toBeNull();
  expect(city(r)).toBe('');
  expect(cart.items).toEqual([]);
  // A's saved cart was not written under B
  expect(await AsyncStorage.getItem('waylo.cart.v1.b')).toBeNull();
});
