import { useRef, useState } from 'react';
import { announceLegalMissing } from '@/features/legal/payGate';
import { DONE_KEY, NEXT_KEY } from '@/features/auth/keyboard';
import { useRouter } from 'expo-router';
import { useAuth } from '@/features/auth/AuthContext';
import { verifyHref } from '@/features/auth/code';
import { Button, ErrorBanner, Field, type FieldRef } from '@/components/ui';
import { AuthShell } from '@/features/account/AccountUi';
import { LegalNotice } from '@/features/legal/LegalUi';
import { useT } from '@/i18n/LanguageContext';
import { errorText } from '@/i18n/error-text';

export default function Register() {
  const { t, lang } = useT();
  const { register } = useAuth();
  const router = useRouter();
  const [f, setF] = useState({ firstName: '', lastName: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const firstNameRef = useRef<FieldRef>(null);
  const lastNameRef = useRef<FieldRef>(null);
  const emailRef = useRef<FieldRef>(null);
  const passwordRef = useRef<FieldRef>(null);
  const canSubmit = !busy && !!f.firstName && !!f.lastName && !!f.email && !!f.password;
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  async function submit() {
    if (busy) return;
    // dead buttons: pressable; names the first empty field, focuses it and announces it
    const gap = !f.firstName ? [t('Adınızı yazın.'), firstNameRef] as const : !f.lastName ? [t('Soyadınızı yazın.'), lastNameRef] as const
      : !f.email ? [t('E-posta adresinizi yazın.'), emailRef] as const : !f.password ? [t('Şifrenizi yazın.'), passwordRef] as const : null;
    if (gap) { setError(gap[0]); announceLegalMissing(gap[0]); gap[1].current?.focus(); return; }
    setBusy(true); setError(null);
    // D72: the code screen follows sign-up; the right code signs the user in.
    try { const r = await register({ ...f, email: f.email.trim() }); router.replace(verifyHref(r.email) as never); }
    catch (e) { setError(errorText(e, t, lang, t('Kayıt başarısız'))); }
    finally { setBusy(false); }
  }
  return (
      <AuthShell title={t('Kayıt ol')}>
      <ErrorBanner message={error} />
      <Field ref={firstNameRef} label={t('Ad')} value={f.firstName} onChangeText={set('firstName')} autoCapitalize="words"
        returnKeyType={NEXT_KEY} submitBehavior="submit" onSubmitEditing={() => lastNameRef.current?.focus()} />
      <Field ref={lastNameRef} label={t('Soyad')} value={f.lastName} onChangeText={set('lastName')} autoCapitalize="words"
        returnKeyType={NEXT_KEY} submitBehavior="submit" onSubmitEditing={() => emailRef.current?.focus()} />
      <Field ref={emailRef} label={t('E-posta')} value={f.email} onChangeText={set('email')} keyboardType="email-address"
        returnKeyType={NEXT_KEY} submitBehavior="submit" onSubmitEditing={() => passwordRef.current?.focus()} />
      <Field ref={passwordRef} label={t('Şifre')} value={f.password} onChangeText={set('password')} secureTextEntry
        returnKeyType={DONE_KEY} onSubmitEditing={() => { if (canSubmit) void submit(); }} />
      <LegalNotice kind="register" />
      <Button title={busy ? t('Kaydediliyor...') : t('Kayıt ol')} onPress={submit} disabled={busy} />
      </AuthShell>
  );
}
