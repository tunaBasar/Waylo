import {
  isCompleteCode, loginBody, normalizeCode, resendLabel, resetHref, resetPasswordBody, verifyEmailBody, verifyHref,
} from '@/features/auth/code';

describe('D73 remember me on mobile', () => {
  it('login always asks for the 30-day family', () => {
    expect(loginBody('a@b.com', 'pw')).toEqual({ email: 'a@b.com', password: 'pw', rememberMe: true });
  });

  it('verifying the e-mail also signs in remembered', () => {
    expect(verifyEmailBody('a@b.com', '123 456')).toEqual({ email: 'a@b.com', code: '123456', rememberMe: true });
  });
});

describe('D72 e-mail codes on mobile', () => {
  it('keeps only 6 digits of what was typed or pasted', () => {
    expect(normalizeCode('12a3-45 678')).toBe('123456');
    expect(isCompleteCode('12345')).toBe(false);
    expect(isCompleteCode('123456')).toBe(true);
  });

  it('reset sends e-mail, code and new password (no link token)', () => {
    expect(resetPasswordBody('a@b.com', ' 654321 ', 'Yeni-sifre-1')).toEqual({ email: 'a@b.com', code: '654321', newPassword: 'Yeni-sifre-1' });
  });

  it('code screens are reached with the e-mail', () => {
    expect(verifyHref('a+b@x.com')).toBe('/verify?email=a%2Bb%40x.com');
    expect(resetHref('a@x.com')).toBe('/reset-password?email=a%40x.com');
  });

  it('resend label counts down', () => {
    expect(resendLabel(42)).toBe('Kodu tekrar gönder (42 sn)');
    expect(resendLabel(0)).toBe('Kodu tekrar gönder');
  });
});
