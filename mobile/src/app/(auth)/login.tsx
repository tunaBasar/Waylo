import { useState } from 'react';
import { Link, useRouter } from 'expo-router';
import { useAuth } from '@/features/auth/AuthContext';
import { loginExit } from '@/features/auth/gate';
import { Button, ErrorBanner, Field } from '@/components/ui';
import { AuthShell, Hint, LinkText } from '@/features/account/AccountUi';

export default function Login() {
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true); setError(null);
    // Leave the auth screens while they are still allowed; the guard flip afterwards then evicts nothing.
    const leave = () => {
      const exit = loginExit(router.canGoBack());
      if (exit.kind === 'dismissAll') router.dismissAll();
      else router.replace(exit.href);
    };
    try { await login(email.trim(), password, leave); }
    catch (e) { setError(e instanceof Error ? e.message : 'Giriş başarısız'); }
    finally { setBusy(false); }
  }
  return (
      <AuthShell title="Waylo'ya giriş">
      <Hint>Otel, uçuş ve araç kiralama tek yerde</Hint>
      <ErrorBanner message={error} />
      <Field label="E-posta" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" />
      <Field label="Şifre" value={password} onChangeText={setPassword} secureTextEntry />
      <Button title={busy ? 'Giriş yapılıyor...' : 'Giriş yap'} onPress={submit} disabled={busy || !email || !password} />
      <Link href="/(auth)/register" accessibilityRole="link" accessibilityLabel="Hesabın yok mu? Kayıt ol"><LinkText>Hesabın yok mu? Kayıt ol</LinkText></Link>
      <Link href="/(auth)/forgot" accessibilityRole="link" accessibilityLabel="Şifremi unuttum"><LinkText>Şifremi unuttum</LinkText></Link>
      </AuthShell>
  );
}
