import { testBadgeText } from '@/features/flights/duffel';

describe('test mode badge', () => {
  it('replaces the test airline badge, never both', () => {
    expect(testBadgeText({ testMode: true })).toBe('Test modu: gerçek bilet kesilmez');
    expect(testBadgeText({ testMode: true, testAirline: true })).toBe('Test modu: gerçek bilet kesilmez');
    expect(testBadgeText({ testMode: false, testAirline: true })).toBe('Test havayolu');
    expect(testBadgeText({ testAirline: true })).toBe('Test havayolu');
    expect(testBadgeText({ testMode: null, testAirline: null })).toBeNull();
    expect(testBadgeText({})).toBeNull();
  });
});
