'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import CodeInput from '@/components/CodeInput';
import { GoogleLinkSection } from '@/components/GoogleLinkSection';
import { applyThemePreference, readThemePreference, type ThemePreference } from '@/lib/theme';
import { useT } from '@/lib/i18n-context';
import { LanguageSettings } from '@/components/i18n/LanguageChoice';
import { ClosingOverview } from '@/components/account/ClosingOverview';
import { CLOSING_PATH, closingWarnings, isOpenBusiness, PERSONAL_DATA_BEFORE_CLOSING, PERSONAL_DATA_PATH_WEB, PERSONAL_DATA_TEXT, PERSONAL_DATA_TITLE, WARNINGS_READ_TEXT, WHAT_IS_DELETED_TEXT, WHAT_STAYS_TEXT, type OpenBusiness } from '@/lib/account-closing';
import { supportApi } from '@/lib/support';
import { isDispute } from '@/lib/support-dispute';

const THEME_OPTIONS: { value: ThemePreference; label: string; hint: string }[] = [
  { value: 'light', label: 'Açık', hint: 'Varsayılan' },
  { value: 'dark', label: 'Koyu', hint: 'Gece için' },
  { value: 'system', label: 'Sistem', hint: 'Cihazınızı izler' },
];

/** WEB-D101 1.3: Açık (default), Koyu or Sistem; applied at once and kept on this device. */
function AppearanceSection() {
  const [theme, setTheme] = useState<ThemePreference>('light');
  const { t } = useT();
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
          {t('Görünüm')}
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
              <span className="text-sm font-semibold">{t(option.label)}</span>
              <span className="text-xs opacity-80">{t(option.hint)}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

export default function SettingsPage() {
  const { logout } = useAuth();
  const { t } = useT();
  const [codeFailed, setCodeFailed] = useState(0);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // D144 1: what is still open (server), loaded when "Hesabı Sil" is pressed; the password only when nothing blocks
  const [open, setOpen] = useState<OpenBusiness | null>(null);
  const [points, setPoints] = useState(0);
  const [checking, setChecking] = useState(false);
  // D144 (hog): refunds on their way and open disputes warn, with a tick before the password
  const [disputes, setDisputes] = useState(0);
  const [warningsRead, setWarningsRead] = useState(false);
  const startClosing = async () => {
    setDeleteError(null);
    setChecking(true);
    try {
      const [b, l, cases] = await Promise.all([api.get<OpenBusiness>(CLOSING_PATH), api.get<{ points: number }>('/api/customers/me/loyalty?size=1').catch(() => null),
        supportApi.myList().catch(() => null)]);
      setOpen(b.data);
      setDisputes((cases?.data ?? []).filter(c => c.status !== 'CLOSED' && isDispute(c)).length);
      setWarningsRead(false);
      setPoints(l?.data?.points ?? 0);
      setConfirmingDelete(true);
    } catch (error) {
      setDeleteError(error instanceof ApiError ? t(error.message) : t('Açık siparişleriniz şu an kontrol edilemiyor. Lütfen biraz sonra tekrar deneyin.'));
    } finally {
      setChecking(false);
    }
  };
  const warnings = closingWarnings(open, disputes, t);
  // z6: what is open shows at once in the Tehlikeli Bölge, before "Hesabı Sil" is pressed
  const [ahead, setAhead] = useState<OpenBusiness | null>(null);
  useEffect(() => {
    let alive = true;
    api.get<OpenBusiness>(CLOSING_PATH).then(r => { if (alive) setAhead(r.data); }).catch(() => { /* the button still checks */ });
    return () => { alive = false; };
  }, []);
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
      // D144 5: the sign-in page opens with the NEW address, not the one the browser remembers
      logout(`/login?message=${encodeURIComponent(t('E-posta adresiniz güncellendi. Lütfen yeni adresinizle giriş yapın.'))}${pendingEmail ? `&email=${encodeURIComponent(pendingEmail)}` : ''}`);
    } catch (error) {
      setEmailError(error instanceof Error ? t(error.message) : t('Kod doğrulanamadı'));
      setCodeFailed(n => n + 1); // D144 5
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
        setEmailError(t('Bu e-posta adresi zaten kullanılıyor'));
      } else if (error instanceof ApiError) {
        setEmailError(t(error.message));
      } else {
        setEmailError(t('E-posta adresiniz değiştirilemedi. Lütfen tekrar deneyin.'));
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
      // z6: not a silent login page: the closed page says what was erased and kept (a full load, the session is gone)
      logout();
      window.location.replace('/hesap-kapatildi');
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 409 && isOpenBusiness(error.body?.data)) {
          setOpen(error.body.data as OpenBusiness);
          setPassword('');
        } else if (error.status === 400) {
          setDeleteError(t('Şifre hatalı'));
        } else if (error.status === 422 && error.message.startsWith('SOLE_OWNER')) {
          setDeleteError(t('Hesabınızı silmeden önce organizasyonunuzun sahipliğini devretmeli veya organizasyonunuza başka bir sahip eklemelisiniz.'));
        } else {
          setDeleteError(t(error.message));
        }
      } else {
        setDeleteError(t('Hesap silinirken bir hata oluştu'));
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-space-md max-w-lg mx-auto">
      <h1 className="text-xl font-semibold text-on-surface tracking-tight">{t('Ayarlar')}</h1>

      <LanguageSettings />

      <div className="rounded-2xl bg-surface-container-lowest p-5 shadow-sm" data-testid="personal-data">
        <h4 className="text-sm font-semibold text-on-surface">{t(PERSONAL_DATA_TITLE)}</h4>
        <p className="mt-1 text-xs text-on-surface-variant">{t(PERSONAL_DATA_TEXT)}</p>
        <Link href={PERSONAL_DATA_PATH_WEB} className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-primary px-4 text-xs font-medium text-on-primary">{t(PERSONAL_DATA_TITLE)}</Link>
      </div>

      <AppearanceSection />

      <GoogleLinkSection />

      <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-5">
        <div className="flex items-center gap-2 mb-3">
          <span aria-hidden="true" className="material-symbols-outlined text-primary text-lg">person</span>
          <h4 className="text-sm font-semibold text-on-surface">{t('Profil')}</h4>
        </div>
        <p className="text-xs text-on-surface-variant mb-4">{t('Adınızı ve şifrenizi profil sayfasından değiştirebilirsiniz.')}</p>
        <Link href="/profile" className="inline-flex min-h-11 items-center gap-1 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-medium">
          {t('Profile git')} <span aria-hidden="true" className="material-symbols-outlined text-[16px]">arrow_forward</span>
        </Link>
      </div>

      <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-5">
        <div className="flex items-center gap-2 mb-3">
          <span aria-hidden="true" className="material-symbols-outlined text-primary text-lg">mail</span>
          <h4 className="text-sm font-semibold text-on-surface">{t('E-posta adresinizi değiştirin')}</h4>
        </div>
        {pendingEmail ? (
          <div className="space-y-3" role="status">
            <p className="text-sm text-on-surface">{t('Yeni gelen kutunuzu kontrol edin.')}</p>
            <p className="text-xs text-on-surface-variant">
              {t('{email} adresine 6 haneli bir kod gönderdik (15 dakika geçerli). Kodu girene kadar mevcut adresinizle giriş yapmaya devam edebilirsiniz. Onaydan sonra tüm oturumlarınız kapanır ve yeni adresinizle giriş yapmanız gerekir.', { email: pendingEmail })}
            </p>
            <CodeInput value={codeBoxes} onChange={setCodeBoxes} disabled={confirming} label={t('E-posta değişikliği kodu')} clearOn={codeFailed} />
            {emailError && <p role="alert" className="text-xs text-error">{emailError}</p>}
            <button onClick={confirmEmailChange} disabled={confirming || codeBoxes.join('').length !== 6} className="min-h-11 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-medium disabled:opacity-50">
              {confirming ? t('Doğrulanıyor...') : t('Kodu onayla')}
            </button>
            <button onClick={() => { setPendingEmail(null); setEmailError(null); }} className="ml-2 px-4 py-2 rounded-xl bg-surface-container text-on-surface text-xs font-medium">
              {t('Başka bir adres gir')}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <label className="block text-xs font-medium text-on-surface" htmlFor="new-email">{t('Yeni e-posta')}</label>
            <input id="new-email" type="email" value={newEmail} onChange={event => setNewEmail(event.target.value)} className="w-full px-3 py-2 rounded-xl bg-surface-container text-sm text-on-surface outline-none" autoComplete="email" />
            <label className="block text-xs font-medium text-on-surface" htmlFor="email-password">{t('Mevcut şifreniz')}</label>
            <input id="email-password" type="password" value={emailPassword} onChange={event => setEmailPassword(event.target.value)} className="w-full px-3 py-2 rounded-xl bg-surface-container text-sm text-on-surface outline-none" autoComplete="current-password" />
            {emailError && <p role="alert" className="text-xs text-error">{emailError}</p>}
            <button onClick={requestEmailChange} disabled={changingEmail || !newEmail.trim() || !emailPassword} className="min-h-11 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-medium disabled:opacity-50">
              {changingEmail ? t('Gönderiliyor...') : t('Doğrulama kodu gönder')}
            </button>
          </div>
        )}
      </div>

      <div className="bg-error-container/30 rounded-2xl p-5">
        <div className="flex items-center gap-2 mb-3">
          <span aria-hidden="true" className="material-symbols-outlined text-error text-lg">warning</span>
          <h4 className="text-sm font-semibold text-error">{t('Tehlikeli Bölge')}</h4>
        </div>
        <p className="text-xs text-on-surface-variant mb-1" data-testid="closing-deleted">{t(WHAT_IS_DELETED_TEXT)}</p>
        <p className="text-xs text-on-surface-variant mb-3" data-testid="closing-stays">{t(WHAT_STAYS_TEXT)}</p>
        {!confirmingDelete ? (
          <>
            {ahead && <div className="mb-3"><ClosingOverview business={ahead} points={0} /></div>}
            <p className="mb-3 text-xs text-on-surface-variant" data-testid="closing-data-request">
              {t(PERSONAL_DATA_BEFORE_CLOSING)} <Link href={PERSONAL_DATA_PATH_WEB} className="font-medium text-primary underline">{t(PERSONAL_DATA_TITLE)}</Link>
            </p>
            <button onClick={() => void startClosing()} disabled={checking} className="min-h-11 px-4 py-2 rounded-xl bg-error text-on-error text-xs font-medium shadow-sm active:scale-95 transition-all disabled:opacity-50">
              {checking ? t('Kontrol ediliyor...') : t('Hesabı Sil')}
            </button>
            {deleteError && <p role="alert" className="mt-2 text-xs text-error">{deleteError}</p>}
          </>
        ) : open?.blocking ? (
          <ClosingOverview business={open} points={points} onLater={() => { setConfirmingDelete(false); setOpen(null); }} />
        ) : (
          <div className="space-y-3">
            {open && <ClosingOverview business={open} points={points} onLater={() => { setConfirmingDelete(false); setOpen(null); }} />}
            {warnings.length > 0 && (
              <div className="rounded-xl bg-warning-container/60 p-3 space-y-1" data-testid="closing-warnings">
                {warnings.map(w => <p key={w} className="text-xs text-on-surface">{w}</p>)}
                <label className="flex min-h-11 items-center gap-2 text-xs font-medium text-on-surface">
                  <input type="checkbox" checked={warningsRead} onChange={e => setWarningsRead(e.target.checked)} /> {t(WARNINGS_READ_TEXT)}
                </label>
              </div>
            )}
            <label className="block text-xs font-medium text-on-surface" htmlFor="delete-password">{t('Mevcut şifreniz')}</label>
            <input id="delete-password" type="password" autoFocus aria-invalid={!!deleteError} aria-describedby={deleteError ? 'delete-password-err' : undefined} value={password} onChange={event => setPassword(event.target.value)} className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest text-sm text-on-surface outline-none" autoComplete="current-password" />
            {deleteError && <p id="delete-password-err" role="alert" className="text-xs text-error">{deleteError}</p>}
            <div className="flex gap-2">
              <button type="button" onClick={deleteAccount} disabled={deleting || !password || (warnings.length > 0 && !warningsRead)} className="min-h-11 px-4 py-2 rounded-xl bg-error text-on-error text-xs font-medium disabled:opacity-50">
                {deleting ? t('Siliniyor...') : t('Silmeyi onayla')}
              </button>
              <button onClick={() => { setConfirmingDelete(false); setPassword(''); setDeleteError(null); }} disabled={deleting} className="min-h-11 px-4 py-2 rounded-xl bg-surface-container text-on-surface text-xs font-medium">
                {t('Vazgeç')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}