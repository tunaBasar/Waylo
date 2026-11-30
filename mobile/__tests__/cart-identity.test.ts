import AsyncStorage from '@react-native-async-storage/async-storage';
import { cartKey, loadCart, saveCart } from '@/features/cart/storage';
import { identitiesReady, markPendingIdentities, needsIdentity, stripIdentities, withIdentities } from '@/features/cart/identity';
import type { CartItem } from '@/api';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const bus: CartItem = {
  id: 'b1', vertical: 'BUS', label: 'A - B', amount: 100, currency: 'TRY',
  request: { tripId: 't', fromSeq: 1, toSeq: 2, passengers: [
    { seatNo: 1, name: 'Ali Veli', gender: 'MALE', identityType: 'TCKN', identityNumber: '10000000146' },
    { seatNo: 2, name: 'Ayşe Veli', gender: 'FEMALE', identityType: 'PASSPORT', identityNumber: 'U1234567', nationality: 'DE' },
  ] },
};
const car: CartItem = { id: 'c1', vertical: 'CAR', label: 'x', amount: 1, currency: 'TRY', request: { identityNumber: 'keep' } };

beforeEach(() => AsyncStorage.clear());

test('strip removes identityNumber from bus passengers only, without mutating', () => {
  const out = stripIdentities([bus, car]);
  const ps = out[0].request.passengers as Record<string, unknown>[];
  expect(ps.every((p) => !('identityNumber' in p))).toBe(true);
  expect(ps[1].nationality).toBe('DE');
  expect(out[1]).toBe(car);
  expect((bus.request.passengers as Record<string, unknown>[])[0].identityNumber).toBe('10000000146');
});

test('persisted JSON never contains the identity numbers', async () => {
  await saveCart('u1', [bus]);
  const raw = (await AsyncStorage.getItem(cartKey('u1'))) ?? '';
  expect(raw).not.toContain('10000000146');
  expect(raw).not.toContain('U1234567');
});

test('restored bus item is marked as needing identities', async () => {
  await saveCart('u1', [bus, car]);
  const [b, c] = await loadCart('u1');
  expect(needsIdentity(b)).toBe(true);
  expect(b.identityPending).toBe(true);
  expect(c.identityPending).toBeUndefined();
  expect(identitiesReady([b])).toBe(false);
});

test('old stored data with numbers is stripped on load', async () => {
  await AsyncStorage.setItem(cartKey('u1'), JSON.stringify([bus]));
  const [b] = await loadCart('u1');
  expect(JSON.stringify(b)).not.toContain('10000000146');
});

test('in-memory bus item with identities needs nothing', () => {
  expect(needsIdentity(bus)).toBe(false);
  expect(identitiesReady([bus, car])).toBe(true);
});

test('re-entering valid identities makes the cart ready, invalid or duplicate stays blocked', () => {
  const [b] = markPendingIdentities(stripIdentities([bus]));
  const ok = withIdentities(b, [
    { identityType: 'TCKN', identityNumber: '10000000146', nationality: '' },
    { identityType: 'PASSPORT', identityNumber: 'U1234567', nationality: 'DE' },
  ]);
  expect(identitiesReady([ok])).toBe(true);
  const bad = withIdentities(b, [
    { identityType: 'TCKN', identityNumber: '123', nationality: '' },
    { identityType: 'PASSPORT', identityNumber: 'U1234567', nationality: 'DE' },
  ]);
  expect(identitiesReady([bad])).toBe(false);
  const dup = withIdentities(b, [
    { identityType: 'PASSPORT', identityNumber: 'U1234567', nationality: 'DE' },
    { identityType: 'PASSPORT', identityNumber: 'U1234567', nationality: 'DE' },
  ]);
  expect(identitiesReady([dup])).toBe(false);
});

const flight: CartItem = {
  id: 'f1', vertical: 'FLIGHT', label: 'TK1 Ali Veli', amount: 100, currency: 'TRY',
  request: { offerId: 'o1', passengerFirstName: 'Ali', passengerLastName: 'Veli', identityType: 'TCKN', identityNumber: '10000000146' },
};

test('flight item: strip drops identityNumber, keeps type, never persisted, restored as pending', async () => {
  const out = stripIdentities([flight])[0];
  expect('identityNumber' in out.request).toBe(false);
  expect(out.request.identityType).toBe('TCKN');
  expect(flight.request.identityNumber).toBe('10000000146');
  await saveCart('u1', [flight]);
  expect((await AsyncStorage.getItem(cartKey('u1'))) ?? '').not.toContain('10000000146');
  const [f] = await loadCart('u1');
  expect(needsIdentity(f)).toBe(true);
  expect(f.identityPending).toBe(true);
});

test('flight item: withIdentities sets request fields and identitiesReady validates', () => {
  const stripped = stripIdentities([flight])[0];
  expect(identitiesReady([stripped])).toBe(false);
  const ok = withIdentities(stripped, [{ identityType: 'TCKN', identityNumber: '10000000146', nationality: '' }]);
  expect(ok.request.identityNumber).toBe('10000000146');
  expect(identitiesReady([ok])).toBe(true);
  const pass = withIdentities(ok, [{ identityType: 'PASSPORT', identityNumber: 'U1234567', nationality: 'DE' }]);
  expect(pass.request.nationality).toBe('DE');
  expect(identitiesReady([pass])).toBe(true);
  const bad = withIdentities(ok, [{ identityType: 'PASSPORT', identityNumber: 'U1234567', nationality: '' }]);
  expect(identitiesReady([bad])).toBe(false);
});

const group: CartItem = {
  id: 'g1', vertical: 'FLIGHT', label: 'WD5335 IST → AYT, 2 yolcu', amount: 3300, currency: 'TRY',
  trip: { flightNumber: 'WD5335', departureDate: '2026-12-05', passengers: 2 },
  request: { offerId: 'o1', flightPassengers: [
    { firstName: 'Ali', lastName: 'Veli', identityType: 'TCKN', identityNumber: '10000000146' },
    { firstName: 'Ayşe', lastName: 'Veli', identityType: 'PASSPORT', identityNumber: 'U1234567', nationality: 'DE' },
  ] },
};

test('flight group: strip drops every identityNumber, keeps names, type and nationality, input untouched', async () => {
  const out = stripIdentities([group])[0];
  const ps = out.request.flightPassengers as Record<string, unknown>[];
  expect(ps.every((p) => !('identityNumber' in p))).toBe(true);
  expect(ps.map((p) => p.firstName)).toEqual(['Ali', 'Ayşe']);
  expect(ps[1]).toMatchObject({ identityType: 'PASSPORT', nationality: 'DE' });
  expect(out.request.offerId).toBe('o1');
  expect(out.trip).toEqual(group.trip);
  expect((group.request.flightPassengers as Record<string, unknown>[])[0].identityNumber).toBe('10000000146');
  await saveCart('u1', [group]);
  const raw = (await AsyncStorage.getItem(cartKey('u1'))) ?? '';
  expect(raw).not.toContain('10000000146');
  expect(raw).not.toContain('U1234567');
});

test('flight group: in memory it needs nothing, restored from storage it is pending until every passenger is re-entered', async () => {
  expect(needsIdentity(group)).toBe(false);
  expect(identitiesReady([group])).toBe(true);
  await saveCart('u1', [group]);
  const [g] = await loadCart('u1');
  expect(needsIdentity(g)).toBe(true);
  expect(g.identityPending).toBe(true);
  expect(identitiesReady([g])).toBe(false);
  const first = withIdentities(g, [
    { identityType: 'TCKN', identityNumber: '10000000146', nationality: '' },
    { identityType: 'PASSPORT', identityNumber: '', nationality: '' },
  ]);
  expect(identitiesReady([first])).toBe(false);
  const ok = withIdentities(g, [
    { identityType: 'TCKN', identityNumber: '10000000146', nationality: '' },
    { identityType: 'PASSPORT', identityNumber: 'U1234567', nationality: 'DE' },
  ]);
  expect(identitiesReady([ok])).toBe(true);
  const ps = ok.request.flightPassengers as Record<string, unknown>[];
  expect(ps[0]).toMatchObject({ firstName: 'Ali', identityNumber: '10000000146' });
  expect('nationality' in ps[0]).toBe(false);
  expect(ps[1]).toMatchObject({ lastName: 'Veli', nationality: 'DE' });
  expect('passengerFirstName' in ok.request).toBe(false);
  const dup = withIdentities(g, [
    { identityType: 'TCKN', identityNumber: '10000000146', nationality: '' },
    { identityType: 'TCKN', identityNumber: '10000000146', nationality: '' },
  ]);
  expect(identitiesReady([dup])).toBe(false);
});

test('legacy flat flight item next to a group: both keep working', async () => {
  await saveCart('u1', [flight, group]);
  const [f, g] = await loadCart('u1');
  expect(f.request.passengerFirstName).toBe('Ali');
  expect('flightPassengers' in f.request).toBe(false);
  expect(needsIdentity(f)).toBe(true);
  expect(needsIdentity(g)).toBe(true);
  expect(identitiesReady([withIdentities(f, [{ identityType: 'TCKN', identityNumber: '10000000146', nationality: '' }]), group])).toBe(true);
});
