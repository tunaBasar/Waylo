import { useEffect, useRef, useState } from 'react';
import { announce } from '@/a11y/focus';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator } from 'react-native';
import { api } from '@/api';
import { Button, ErrorBanner } from '@/components/ui';
import { AuthShell, Hint, Section, SuccessNote } from '@/features/account/AccountUi';
import { useAuth } from '@/features/auth/AuthContext';
import { loginExit } from '@/features/auth/gate';
import { isCompleteCode } from '@/features/auth/code';
import { submitOnDone } from '@/features/auth/keyboard';
import { CodeField, ResendCodeButton } from '@/features/auth/CodeUi';
import { useT } from '@/i18n/LanguageContext';
import { errorText } from '@/i18n/error-text';

/**
 * D72: after sign-up or an unverified login the app opens /verify?email=... and the 6-digit code signs the user in.
 * Links sent before the switch (waylo://verify?token=..., valid 24 h) still work through the token branch.
 */
export default function Verify() {
  const { token, email } = useLocalSearchParams<{ token?: string; email?: string }>();
  if (email && !token) return <CodeVerify email={email} />;
  return <LegacyLinkVerify token={token} />;
}

function CodeVerify({ email }: { email: string }) {
  const { verifyEmailCode, resendVerification } = useAuth();
  const router = useRouter();
  const { t, lang } = useT();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [codeFailed, setCodeFailed] = useState(0);
  const [info, setInfo] = useState<string | null>(null);
  // i5: the sixth digit sends the code by itself (once per code)
  const tried = useRef('');
  useEffect(() => {
    if (isCompleteCode(code) && !busy && tried.current !== code) {
      tried.current = code;
      announce(t('Kod tamam, doğrulanıyor.'));
      void submit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  async function submit() {
    setBusy(true); setError(null); setInfo(null);
    const leave = () => {
      const exit = loginExit(router.canGoBack());
      if (exit.kind === 'dismissAll') router.dismissAll();
      else router.replace(exit.href);
    };
    try { await verifyEmailCode(email, code, leave); }
    catch (e) { setError(errorText(e, t, lang, 'Doğrulama başarısız')); setCodeFailed(n => n + 1); }
    finally { setBusy(false); }
  }

  return (
    <AuthShell title={t('E-postanızı doğrulayın')}>
      <Hint>{t('{email} adresine 6 haneli bir kod gönderdik. Kod 15 dakika geçerli.', { email })}</Hint>
      <ErrorBanner message={error} />
      {info ? <Hint>{info}</Hint> : null}
      <Hint>{t('Altıncı hane girilince kod kendiliğinden gönderilir.')}</Hint>
      <CodeField value={code} onChange={setCode} clearOn={codeFailed} onSubmit={submitOnDone(!busy && isCompleteCode(code), submit)} />
      <Button title={busy ? t('Doğrulanıyor...') : t('Doğrula ve giriş yap')} onPress={submit} disabled={busy || !isCompleteCode(code)} />
      <ResendCodeButton send={() => resendVerification(email)} onError={setError} onSent={() => { setError(null); setInfo(null); }} />
    </AuthShell>
  );
}

function LegacyLinkVerify({ token }: { token?: string }) {
  const router = useRouter();
  const { t, lang } = useT();
  const [state, setState] = useState<{ status: 'loading' | 'success' | 'error'; message: string }>({ status: 'loading', message: '' });

  useEffect(() => {
    if (!token) return;
    let alive = true;
    api.publicGet<unknown>(`/api/auth/verify?token=${encodeURIComponent(token)}`)
      .then(() => { if (alive) setState({ status: 'success', message: t('E-posta adresiniz doğrulandı. Giriş yapabilirsiniz.') }); })
      .catch((e: unknown) => { if (alive) setState({ status: 'error', message: errorText(e, t, lang, 'Doğrulama sırasında bir hata oluştu') }); });
    return () => { alive = false; };
  }, [token, t]);

  const s = token ? state : { status: 'error' as const, message: t('Doğrulama için e-posta adresi bulunamadı. Lütfen giriş yapın.') };
  return (
      <AuthShell title={t('E-posta doğrulama')}>
      {s.status === 'loading' ? (
        <Section><ActivityIndicator accessibilityLabel={t('Doğrulanıyor')} /><Hint>{t('E-posta doğrulanıyor...')}</Hint></Section>
      ) : s.status === 'success' ? (
        <SuccessNote text={s.message} />
      ) : <ErrorBanner message={s.message} />}
      {s.status !== 'loading' ? <Button kind="secondary" title={t('Uygulamaya dön')} onPress={() => router.replace('/')} /> : null}
      </AuthShell>
  );
}
