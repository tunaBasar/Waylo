import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Extends app.json (the base, passed in as `config`) with build-time env values.
 * GOOGLE_MAPS_ANDROID_KEY is optional: when unset, no key is written and the app
 * still starts; a standalone Android build then shows no in-app map (extra.androidMapsKey = false).
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const mapsKey = process.env.GOOGLE_MAPS_ANDROID_KEY;
  const base = config as ExpoConfig;
  // public yes/no for the JS (src/components/map/mapsAvailable.ts): an APK without a key shows no empty map
  const withFlag: ExpoConfig = { ...base, extra: { ...base.extra, androidMapsKey: Boolean(mapsKey) } };
  if (!mapsKey) return withFlag;
  return {
    ...withFlag,
    android: {
      ...base.android,
      config: {
        ...base.android?.config,
        googleMaps: { apiKey: mapsKey },
      },
    },
  };
};
