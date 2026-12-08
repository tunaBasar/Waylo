import { googleButtonVisible, googleLoginBody } from '@/features/auth/google';

describe('google sign-in switch', () => {
  it('is hidden without a client id, and on iOS', () => {
    expect(googleButtonVisible('', 'android')).toBe(false);
    expect(googleButtonVisible('   ', 'android')).toBe(false);
    expect(googleButtonVisible('abc.apps.googleusercontent.com', 'ios')).toBe(false);
  });
  it('shows on Android with a client id', () => {
    expect(googleButtonVisible('abc.apps.googleusercontent.com', 'android')).toBe(true);
  });
  it('asks for the remembered refresh family', () => {
    expect(googleLoginBody('tok')).toEqual({ idToken: 'tok', rememberMe: true });
  });
});
