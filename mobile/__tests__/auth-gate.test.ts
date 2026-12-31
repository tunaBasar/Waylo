import { gateDecision, leaveForPlanner, loginExit, logoutExit, needsLogin, peekReturnTo, returnStep, setReturnTo, takeReturnTo } from '@/features/auth/gate';

describe('auth gate', () => {
  it('guests browse the catalog, account pages need login', () => {
    for (const p of ['/', '/hotels', '/flights', '/cars', '/bus', '/hotel/h1?checkIn=2026-12-01', '/flight/o1', '/yardim', '/bus-privacy']) expect(needsLogin(p)).toBe(false);
    for (const p of ['/orders', '/profile', '/cart', '/order/o1', '/quote/q1', '/settings', '/support/new', '/reviews', '/notifications']) expect(needsLogin(p)).toBe(true);
  });

  it('waits while the stored session is restored, so a cold-start deep link never lands on login', () => {
    expect(gateDecision({ loading: true, signedIn: false }, '/order/o1')).toBe('wait');
    expect(gateDecision({ loading: true, signedIn: false }, '/flights')).toBe('wait');
    // session restored: the deep link is allowed
    expect(gateDecision({ loading: false, signedIn: true }, '/order/o1')).toBe('allow');
    expect(gateDecision({ loading: false, signedIn: true }, '/flights')).toBe('allow');
  });

  it('guests: open paths allowed, account paths go to login', () => {
    expect(gateDecision({ loading: false, signedIn: false }, '/hotels')).toBe('allow');
    expect(gateDecision({ loading: false, signedIn: false }, '/orders')).toBe('login');
  });

  it('remembers where to return after login, only local paths', () => {
    setReturnTo('/hotel/h1?x=1');
    expect(peekReturnTo()).toBe('/hotel/h1?x=1');
    expect(takeReturnTo()).toBe('/hotel/h1?x=1');
    expect(peekReturnTo()).toBeNull();
    setReturnTo('https://evil.example');
    expect(peekReturnTo()).toBeNull();
    setReturnTo('//evil.example');
    expect(peekReturnTo()).toBeNull();
  });
});

describe('loginExit', () => {
  it('login pushed over the catalog pops back to the existing tabs entry', () => {
    expect(loginExit(true)).toEqual({ kind: 'dismissAll' });
  });
  it('cold-opened login (nothing below) is replaced by the catalog', () => {
    expect(loginExit(false)).toEqual({ kind: 'replace', href: '/hotels' });
  });
});

describe('returnStep', () => {
  it('skips when there is no target', () => {
    expect(returnStep(null, '/hotels')).toBe('skip');
  });
  it('skips when the user already moved on to a stacked screen', () => {
    expect(returnStep('/hotels', '/hotel/h1')).toBe('skip');
    expect(returnStep('/cars', '/quote/q1')).toBe('skip');
  });
  it('skips when already on the target tab without a query', () => {
    expect(returnStep('/hotels', '/hotels')).toBe('skip');
  });
  it('pushes a different tab target while on a tab', () => {
    expect(returnStep('/orders', '/hotels')).toBe('push');
    expect(returnStep('/cars', '/cart')).toBe('push');
    expect(returnStep('/hotels', '/')).toBe('push');
  });
  it('pushes the bus query target while on /bus', () => {
    expect(returnStep('/bus?from=Ankara&to=Izmir', '/bus')).toBe('push');
  });
});

describe('logoutExit', () => {
  it('leaves protected screens for home, stays on guest screens', () => {
    expect(logoutExit('/profile')).toBe('home');
    expect(logoutExit('/orders')).toBe('home');
    expect(logoutExit('/bus')).toBe('stay');
    expect(logoutExit('/')).toBe('stay');
    expect(logoutExit(null)).toBe('stay');
  });
});

describe('leaveForPlanner', () => {
  const mk = (canDismiss: boolean) => ({ canDismiss: jest.fn(() => canDismiss), dismissAll: jest.fn(), navigate: jest.fn() });
  it('dismisses stacked screens first, then switches to the planner tab', () => {
    const r = mk(true);
    leaveForPlanner(r);
    expect(r.dismissAll).toHaveBeenCalledTimes(1);
    expect(r.navigate).toHaveBeenCalledWith('/(tabs)/plan');
    expect(r.dismissAll.mock.invocationCallOrder[0]).toBeLessThan(r.navigate.mock.invocationCallOrder[0]);
  });
  it('only switches tab when nothing is stacked, never to "/"', () => {
    const r = mk(false);
    leaveForPlanner(r);
    expect(r.dismissAll).not.toHaveBeenCalled();
    expect(r.navigate).toHaveBeenCalledTimes(1);
    expect(r.navigate).not.toHaveBeenCalledWith('/');
  });
});

describe('group request (DECISIONS-3112 7.2)', () => {
  it('lets a guest open and fill /kurumsal, own requests need an account', () => {
    expect(needsLogin('/kurumsal')).toBe(false);
    expect(needsLogin('/kurumsal/abc')).toBe(true);
  });
});
