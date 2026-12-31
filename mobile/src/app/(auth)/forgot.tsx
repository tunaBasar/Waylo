import { useState } from 'react';
import { useRouter } from 'expo-router';
import { usePageShown } from '@/features/usePageShown';
import { useAuth } from '@/features/auth/AuthContext';
import { ApiError } from '@/api';
import { CODE_RESEND_TOO_SOON, resetHref } from '@/features/auth/code';
import { Button, ErrorBanner, Field } from '@/components/ui';
import { AuthShell, Hint } from '@/features/account/AccountUi';
import { DONE_KEY, submitOnDone } from '@/features/auth/keyboard';
import { useT } from '@/i18n/LanguageContext';
import { errorText } from '@/i18n/error-text';

export default function Forgot() {
  const { forgotPassword } = useAuth();
  const { t, lang } = useT();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  // Back from the code screen: the form again (perhaps to fix the address).
  usePageShown(() => { setDone(false); setBusy(false); });

  async function submit() {
    setBusy(true); setError(null);
    const to = email.trim();
    try { await forgotPassword(to); }
    catch (e) {
      // A code sent less than 60 s ago is still valid: open the code screen anyway.
      if (!(e instanceof ApiError && e.code === CODE_RESEND_TOO_SOON)) {
        setError(errorText(e, t, lang, 'İstek gönderilemedi')); setBusy(false); return;
      }
    }
    setBusy(false); setDone(true);
    router.push(resetHref(to) as never);
  }
  return (
      <AuthShell title={t('Şifremi unuttum')}>
      <ErrorBanner message={error} />
      {done ? <Hint>{t('Hesap varsa şifre sıfırlama kodu e-postanıza gönderildi.')}</Hint> : (
        <>
          <Field label={t('E-posta')} value={email} onChangeText={setEmail} keyboardType="email-address"
            returnKeyType={DONE_KEY} onSubmitEditing={submitOnDone(!busy && !!email, submit)} />
          <Button title={busy ? t('Gönderiliyor...') : t('Kod gönder')} onPress={submit} disabled={busy || !email} />
        </>
      )}
      </AuthShell>
  );
}
