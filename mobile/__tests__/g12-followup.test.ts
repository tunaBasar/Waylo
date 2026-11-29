import { busReturnSignature, carsReturnSignature } from '@/features/returnState';
import { pendingOrderAction } from '@/features/deeplinks';
import { DEFAULT_SEARCH_ROUTE, initialLastSearch, isSearchRoute, searchTarget } from '@/components/bottomBarMap';

const now = new Date(2026, 10, 27, 12, 0);

describe('return signature', () => {
  test('null without a valid bus return state', () => {
    expect(busReturnSignature({}, now)).toBeNull();
    expect(busReturnSignature({ from: 'A', to: '', date: '2026-12-01' }, now)).toBeNull();
    expect(busReturnSignature({ from: 'A', to: 'B', date: '2026-11-01' }, now)).toBeNull();
  });
  test('stable for the same params, different for a new return push', () => {
    const a = busReturnSignature({ from: 'Istanbul', to: 'Ankara', date: '2026-12-04' }, now);
    expect(a).not.toBeNull();
    expect(busReturnSignature({ from: 'Istanbul', to: 'Ankara', date: '2026-12-04' }, now)).toBe(a);
    expect(busReturnSignature({ from: 'Istanbul', to: 'Ankara', date: '2026-12-04', trip: 't1-1-3' }, now)).not.toBe(a);
    expect(busReturnSignature({ from: 'Istanbul', to: 'Ankara', date: '2026-12-05' }, now)).not.toBe(a);
  });
  test('cars', () => {
    expect(carsReturnSignature({}, now)).toBeNull();
    const a = carsReturnSignature({ pickup: 'b1', pickupAt: '2026-12-01T10:00', returnAt: '2026-12-03T10:00', age: '30' }, now);
    expect(a).not.toBeNull();
    expect(carsReturnSignature({ pickup: 'b1', pickupAt: '2026-12-01T10:00', returnAt: '2026-12-03T10:00', age: '30' }, now)).toBe(a);
    expect(carsReturnSignature({ pickup: 'b2', pickupAt: '2026-12-01T10:00', returnAt: '2026-12-03T10:00', age: '30' }, now)).not.toBe(a);
  });
});

describe('pendingOrderAction', () => {
  const link = '/order/abc';
  test('waits while auth loads or without a link', () => {
    expect(pendingOrderAction({ user: false, loading: true, pending: link, alreadyPrompted: null })).toBe('none');
    expect(pendingOrderAction({ user: false, loading: false, pending: null, alreadyPrompted: null })).toBe('none');
  });
  test('guest is prompted once per link', () => {
    expect(pendingOrderAction({ user: false, loading: false, pending: link, alreadyPrompted: null })).toBe('login');
    expect(pendingOrderAction({ user: false, loading: false, pending: link, alreadyPrompted: link })).toBe('none');
    expect(pendingOrderAction({ user: false, loading: false, pending: '/order/other', alreadyPrompted: link })).toBe('login');
  });
  test('signed in opens the order', () => {
    expect(pendingOrderAction({ user: true, loading: false, pending: link, alreadyPrompted: link })).toBe('open');
  });
});

test('Arama defaults to the planner', () => {
  expect(DEFAULT_SEARCH_ROUTE).toBe('plan');
  expect(isSearchRoute(DEFAULT_SEARCH_ROUTE)).toBe(true);
});

describe('bottom bar search target', () => {
  test('initial search route is kept when the bar mounts on a search tab', () => {
    expect(initialLastSearch('hotels')).toBe('hotels');
    expect(searchTarget('plan', initialLastSearch('hotels'))).toBe('plan');
    expect(searchTarget('orders', initialLastSearch('hotels'))).toBe('hotels');
  });

  test('default planner when the app opened on a non-search tab', () => {
    expect(initialLastSearch('orders')).toBe(DEFAULT_SEARCH_ROUTE);
    expect(searchTarget('profile', initialLastSearch('orders'))).toBe('plan');
  });

  test('current search route wins over the remembered one', () => {
    expect(searchTarget('flights', 'hotels')).toBe('flights');
    expect(searchTarget('orders', 'hotels')).toBe('hotels');
  });
});
