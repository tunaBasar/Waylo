import { mapsAvailableFor } from '@/components/map/mapsAvailable';

describe('mapsAvailableFor', () => {
  it('draws on iOS and web without a key', () => {
    expect(mapsAvailableFor({ os: 'ios', expoGo: false, androidMapsKey: false })).toBe(true);
    expect(mapsAvailableFor({ os: 'web', expoGo: false, androidMapsKey: false })).toBe(true);
  });

  it('draws in Expo Go on Android (its own Google key)', () => {
    expect(mapsAvailableFor({ os: 'android', expoGo: true, androidMapsKey: false })).toBe(true);
  });

  it('draws in an Android APK only with a Google Maps key', () => {
    expect(mapsAvailableFor({ os: 'android', expoGo: false, androidMapsKey: true })).toBe(true);
    expect(mapsAvailableFor({ os: 'android', expoGo: false, androidMapsKey: false })).toBe(false);
  });
});
