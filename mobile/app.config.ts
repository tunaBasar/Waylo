import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Extends app.json (the base, passed in as `config`) with build-time env values.
 * GOOGLE_MAPS_ANDROID_KEY is optional: when unset, no key is written and the app
 * still starts (maps simply render blank on a standalone Android build).
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const mapsKey = process.env.GOOGLE_MAPS_ANDROID_KEY;
  const base = config as ExpoConfig;
  if (!mapsKey) return base;
  return {
    ...base,
    android: {
      ...base.android,
      config: {
        ...base.android?.config,
        googleMaps: { apiKey: mapsKey },
      },
    },
  };
};
