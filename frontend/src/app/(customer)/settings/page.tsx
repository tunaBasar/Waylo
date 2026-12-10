'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import CodeInput from '@/components/CodeInput';
import { GoogleLinkSection } from '@/components/GoogleLinkSection';
import { applyThemePreference, readThemePreference, type ThemePreference } from '@/lib/theme';

const THEME_OPTIONS: { value: ThemePreference; label: string; hint: string }[] = [
  { value: 'light', label: 'Açık', hint: 'Varsayılan' },
  { value: 'dark', label: 'Koyu', hint: 'Gece için' },
  { value: 'system', label: 'Sistem', hint: 'Cihazınızı izler' },
];

/** WEB-D101 1.3: Açık (default), Koyu or Sistem; applied at once and kept on this device. */
function AppearanceSection() {
  const [theme, setTheme] = useState<ThemePreference>('light');
  // Storage is only readable after hydration; the server renders the default (light).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setTheme(readThemePreference()); }, []);

  const choose = (value: ThemePreference) => {
    setTheme(value);
    applyThemePreference(value);
  };

  return (
    <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-5">
      <fieldset>
        <legend className="flex items-center gap-2 mb-3 text-sm font-semibold text-on-surface">
          <span aria-hidden="true" className="material-symbols-outlined text-primary text-lg">contrast</span>
          Görünüm
        </legend>
        <div className="grid grid-cols-3 gap-2">
          {THEME_OPTIONS.map(option => (
            <label
              key={option.value}
              className={`flex min-h-11 cursor-pointer flex-col items-center justify-center rounded-xl border px-2 py-2 text-center has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary ${theme === option.value ? 'border-primary bg-primary-container text-on-primary-container' : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container'}`}
            >
              <input
                type="radio"
                name="theme"
                value={option.value}
                checked={theme === option.value}
                onChange={() => choose(option.value)}
                className="sr-only"
              />
              <span className="text-sm font-semibold">{option.label}</span>
              <span className="text-xs opacity-80">{option.hint}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

export default function SettingsPage() {
  const { logout } = useAuth();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [password, setPassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [changingEmail, setChangingEmail] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [codeBoxes, setCodeBoxes] = useState<string[]>(['', '', '', '', '', '']);
  const [confirming, setConfirming] = useState(false);

  /** D72: the code sent to the new address confirms the change; all sessions end, so sign in again. */
  const confirmEmailChange = async () => {
    setEmailError(null);
    setConfirming(true);
    try {
      await api.post('/api/me/email/confirm', { code: codeBoxes.join('') });
      logout(`/login?message=${encodeURIComponent('E-posta adresiniz güncellendi. Lütfen yeni adresinizle giriş yapın.')}`);
    } catch (error) {
      setEmailError(error instanceof Error ? error.message : 'Kod doğrulanamadı');
    } finally {
      setConfirming(false);
    }
  };

  const requestEmailChange = async () => {
    setEmailError(null);
    setChangingEmail(true);
    try {
      await api.post('/api/me/email', { newEmail: newEmail.trim(), currentPassword: emailPassword });
      setPendingEmail(newEmail.trim().toLowerCase());
      setCodeBoxes(['', '', '', '', '', '']);
      setNewEmail('');
      setEmailPassword('');
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setEmailError('Bu e-posta adresi zaten kullanılıyor');
      } else if (error instanceof ApiError) {
        setEmailError(error.message);
      } else {
        setEmailError('E-posta değiştirilirken bir hata oluştu');
      }
    } finally {
      setChangingEmail(false);
    }
  };

  const deleteAccount = async () => {
    setDeleteError(null);
    setDeleting(true);
    try {
      await api.del('/api/me', { password });
      logout('/login?message=Hesabiniz%20silindi');
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 400) {
          setDeleteError('Şifre hatalı');
        } else if (error.status === 422 && error.message.startsWith('SOLE_OWNER')) {
          setDeleteError('Hesabınızı silmeden önce organizasyonunuzun sahipliğini devretmeli veya organizasyonunuza başka bir sahip eklemelisiniz.');
        } else {
          setDeleteError(error.message);
        }
      } else {
        setDeleteError('Hesap silinirken bir hata oluştu');
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-space-md max-w-lg mx-auto">
      <h2 className="text-xl font-semibold text-on-surface tracking-tight">Ayarlar</h2>

      <AppearanceSection />

      <GoogleLinkSection />

      <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-5">
        <div className="flex items-center gap-2 mb-3">
          <span aria-hidden="true" className="material-symbols-outlined text-primary text-lg">person</span>
          <h4 className="text-sm font-semibold text-on-surface">Profil</h4>
        </div>
        <p className="text-xs text-on-surface-variant mb-4">Adınızı ve şifrenizi profil sayfasından değiştirebilirsiniz.</p>
        <Link href="/profile" className="inline-flex min-h-11 items-center gap-1 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-medium">
          Profile git <span aria-hidden="true" className="material-symbols-outlined text-[16px]">arrow_forward</span>
        </Link>
      </div>

      <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-5">
        <div className="flex items-center gap-2 mb-3">
          <span aria-hidden="true" className="material-symbols-outlined text-primary text-lg">mail</span>
          <h4 className="text-sm font-semibold text-on-surface">E-posta adresinizi değiştirin</h4>
        </div>
        {pendingEmail ? (
          <div className="space-y-3" role="status">
            <p className="text-sm text-on-surface">Yeni gelen kutunuzu kontrol edin.</p>
            <p className="text-xs text-on-surface-variant">
              <span className="font-medium">{pendingEmail}</span> adresine 6 haneli bir kod gönderdik (15 dakika geçerli). Kodu girene kadar mevcut adresinizle giriş yapmaya devam edebilirsiniz. Onaydan sonra tüm oturumlarınız kapanır ve yeni adresinizle giriş yapmanız gerekir.
            </p>
            <CodeInput value={codeBoxes} onChange={setCodeBoxes} disabled={confirming} label="E-posta değişikliği kodu" />
            {emailError && <p className="text-xs text-error">{emailError}</p>}
            <button onClick={confirmEmailChange} disabled={confirming || codeBoxes.join('').length !== 6} className="min-h-11 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-medium disabled:opacity-50">
              {confirming ? 'Doğrulanıyor...' : 'Kodu onayla'}
            </button>
            <button onClick={() => { setPendingEmail(null); setEmailError(null); }} className="ml-2 px-4 py-2 rounded-xl bg-surface-container text-on-surface text-xs font-medium">
              Başka bir adres gir
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <label className="block text-xs font-medium text-on-surface" htmlFor="new-email">Yeni e-posta</label>
            <input id="new-email" type="email" value={newEmail} onChange={event => setNewEmail(event.target.value)} className="w-full px-3 py-2 rounded-xl bg-surface-container text-sm text-on-surface outline-none" autoComplete="email" />
            <label className="block text-xs font-medium text-on-surface" htmlFor="email-password">Mevcut şifreniz</label>
            <input id="email-password" type="password" value={emailPassword} onChange={event => setEmailPassword(event.target.value)} className="w-full px-3 py-2 rounded-xl bg-surface-container text-sm text-on-surface outline-none" autoComplete="current-password" />
            {emailError && <p className="text-xs text-error">{emailError}</p>}
            <button onClick={requestEmailChange} disabled={changingEmail || !newEmail.trim() || !emailPassword} className="min-h-11 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-medium disabled:opacity-50">
              {changingEmail ? 'Gönderiliyor...' : 'Doğrulama kodu gönder'}
            </button>
          </div>
        )}
      </div>

      <div className="bg-error-container/30 rounded-2xl p-5">
        <div className="flex items-center gap-2 mb-3">
          <span aria-hidden="true" className="material-symbols-outlined text-error text-lg">warning</span>
          <h4 className="text-sm font-semibold text-error">Tehlikeli Bölge</h4>
        </div>
        <p className="text-xs text-on-surface-variant mb-3">Hesabınızı silmek geri alınamaz bir işlemdir.</p>
        {!confirmingDelete ? (
          <button onClick={() => setConfirmingDelete(true)} className="px-4 py-2 rounded-xl bg-error text-on-error text-xs font-medium shadow-sm active:scale-95 transition-all">
            Hesabı Sil
          </button>
        ) : (
          <div className="space-y-3">
            <label className="block text-xs font-medium text-on-surface" htmlFor="delete-password">Mevcut şifreniz</label>
            <input id="delete-password" type="password" value={password} onChange={event => setPassword(event.target.value)} className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest text-sm text-on-surface outline-none" autoComplete="current-password" />
            {deleteError && <p className="text-xs text-error">{deleteError}</p>}
            <div className="flex gap-2">
              <button onClick={deleteAccount} disabled={deleting || !password} className="px-4 py-2 rounded-xl bg-error text-on-error text-xs font-medium disabled:opacity-50">
                {deleting ? 'Siliniyor...' : 'Silmeyi onayla'}
              </button>
              <button onClick={() => { setConfirmingDelete(false); setPassword(''); setDeleteError(null); }} disabled={deleting} className="px-4 py-2 rounded-xl bg-surface-container text-on-surface text-xs font-medium">
                Vazgeç
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}