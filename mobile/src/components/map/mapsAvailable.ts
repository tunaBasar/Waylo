import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';

export type MapsEnv = { os: string; expoGo: boolean; androidMapsKey: boolean };

/**
 * Whether an in-app map can draw. iOS uses Apple Maps and Expo Go brings its own Google key; a standalone Android build
 * (the D113 APK) draws Google maps only when GOOGLE_MAPS_ANDROID_KEY was set at build time (mobile/app.config.ts puts a
 * public yes/no in extra.androidMapsKey, the key itself never reaches the JS). Without a map the hotel page keeps the
 * address and "Haritada açın" and the results stay a list, instead of an empty grey map.
 */
export function mapsAvailableFor(env: MapsEnv): boolean {
  if (env.os !== 'android') return true;
  return env.expoGo || env.androidMapsKey;
}

export function inAppMapsAvailable(): boolean {
  const extra = (Constants.expoConfig?.extra ?? {}) as { androidMapsKey?: unknown };
  return mapsAvailableFor({
    os: Platform.OS,
    expoGo: Constants.executionEnvironment === ExecutionEnvironment.StoreClient,
    androidMapsKey: extra.androidMapsKey === true,
  });
}
