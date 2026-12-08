import { useState } from 'react';
import { useRouter } from 'expo-router';
import { useAuth } from '@/features/auth/AuthContext';
import { verifyHref } from '@/features/auth/code';
import { Button, ErrorBanner, Field } from '@/components/ui';
import { AuthShell } from '@/features/account/AccountUi';

export default function Register() {
  const { register } = useAuth();
  const router = useRouter();
  const [f, setF] = useState({ firstName: '', lastName: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
      <Field label="Ad" value={f.firstName} onChangeText={set('firstName')} autoCapitalize="words" />
      <Field label="Soyad" value={f.lastName} onChangeText={set('lastName')} autoCapitalize="words" />
      <Field label="E-posta" value={f.email} onChangeText={set('email')} keyboardType="email-address" />
      <Field label="Şifre" value={f.password} onChangeText={set('password')} secureTextEntry />
      <Button title={busy ? 'Kaydediliyor...' : 'Kayıt ol'} onPress={submit} disabled={busy || !f.firstName || !f.lastName || !f.email || !f.password} />
      </AuthShell>
  );
}
