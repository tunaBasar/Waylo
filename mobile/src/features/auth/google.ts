import { Platform } from 'react-native';
import { translate } from '@/i18n/i18n';

/**
 * Google sign-in on Android (GOOGLE-SIGNIN-CONTRACT.md section 3). Prepared but hidden: the button exists only when
 * EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID is set and the platform is Android (iOS later). It needs a development build
 * with the Google provider; Expo Go cannot run it.
 */
export const GOOGLE_FAILED_MESSAGE = translate(null, 'tr', 'Google ile giriş yapılamadı. Lütfen tekrar deneyin.');
export const GOOGLE_UNAVAILABLE_MESSAGE = translate(null, 'tr', 'Google ile giriş bu sürümde kullanılamıyor.');
export const GOOGLE_BUTTON_TEXT = translate(null, 'tr', 'Google ile devam et');

export function googleAndroidClientId(raw: string | undefined | null = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID): string {
  return (raw ?? '').trim();
}

/** Pure switch: the button is shown only on Android with a client id. */
export function googleButtonVisible(clientId: string, os: string = Platform.OS): boolean {
  return clientId.trim() !== '' && os === 'android';
}

/** Body of POST /api/auth/google; mobile always asks for the remembered (30-day) refresh family like the password login. */
export function googleLoginBody(idToken: string) {
  return { idToken, rememberMe: true };
}

/**
 * Asks Google for an ID token through the native provider. The provider package ships with the development build; when
 * it is not part of this build the function answers null and the screen shows GOOGLE_UNAVAILABLE_MESSAGE.
 */
export async function requestGoogleIdToken(): Promise<string | null> {
  try {
    const dynamicRequire = require as (name: string) => unknown;
    const mod = dynamicRequire('@react-native-google-signin/google-signin') as {
      GoogleSignin?: {
        configure: (o: { webClientId?: string }) => void;
        hasPlayServices: () => Promise<boolean>;
        signIn: () => Promise<{ data?: { idToken?: string | null } | null }>;
      };
    };
    if (!mod.GoogleSignin) return null;
    mod.GoogleSignin.configure({ webClientId: googleAndroidClientId() });
    await mod.GoogleSignin.hasPlayServices();
    const res = await mod.GoogleSignin.signIn();
    return res.data?.idToken ?? null;
  } catch {
    return null;
  }
}
