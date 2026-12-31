import { useRef, useState } from 'react';
import { DONE_KEY, NEXT_KEY, submitOnDone } from '@/features/auth/keyboard';
import { useRouter } from 'expo-router';
import { useAuth } from '@/features/auth/AuthContext';
import { verifyHref } from '@/features/auth/code';
import { Button, ErrorBanner, Field, type FieldRef } from '@/components/ui';
import { AuthShell } from '@/features/account/AccountUi';
import { LegalNotice } from '@/features/legal/LegalUi';

export default function Register() {
  const { register } = useAuth();
  const router = useRouter();
  const [f, setF] = useState({ firstName: '', lastName: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastNameRef = useRef<FieldRef>(null);
  const emailRef = useRef<FieldRef>(null);
  const passwordRef = useRef<FieldRef>(null);
  const canSubmit = !busy && !!f.firstName && !!f.lastName && !!f.email && !!f.password;
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  async function submit() {
    setBusy(true); setError(null);
    // D72: the code screen follows sign-up; the right code signs the user in.
    try { const r = await register({ ...f, email: f.email.trim() }); router.replace(verifyHref(r.email) as never); }
    catch (e) { setError(e instanceof Error ? e.message : 'Kayıt başarısız'); }
    finally { setBusy(false); }
  }
  return (
      <AuthShell title="Kayıt ol">
      <ErrorBanner message={error} />
      <Field label="Ad" value={f.firstName} onChangeText={set('firstName')} autoCapitalize="words"
        returnKeyType={NEXT_KEY} submitBehavior="submit" onSubmitEditing={() => lastNameRef.current?.focus()} />
      <Field ref={lastNameRef} label="Soyad" value={f.lastName} onChangeText={set('lastName')} autoCapitalize="words"
        returnKeyType={NEXT_KEY} submitBehavior="submit" onSubmitEditing={() => emailRef.current?.focus()} />
      <Field ref={emailRef} label="E-posta" value={f.email} onChangeText={set('email')} keyboardType="email-address"
        returnKeyType={NEXT_KEY} submitBehavior="submit" onSubmitEditing={() => passwordRef.current?.focus()} />
      <Field ref={passwordRef} label="Şifre" value={f.password} onChangeText={set('password')} secureTextEntry
        returnKeyType={DONE_KEY} onSubmitEditing={submitOnDone(canSubmit, submit)} />
      <LegalNotice kind="register" />
      <Button title={busy ? 'Kaydediliyor...' : 'Kayıt ol'} onPress={submit} disabled={!canSubmit} />
      </AuthShell>
  );
}
