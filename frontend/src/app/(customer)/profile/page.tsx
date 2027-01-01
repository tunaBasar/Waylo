'use client';

import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { useState, useEffect, useId } from 'react';
import { LicenceSection } from './LicenceSection';
import { LoyaltyCard } from '@/components/LoyaltyCard';
import { FormError, useFormError } from '@/lib/form-errors';
import { AccountLinks } from '@/components/shell/AccountLinks';
import { useT } from '@/lib/i18n-context';
import { errorText } from '@/lib/error-text';

type AuthData = Parameters<ReturnType<typeof useAuth>['applyAuthResponse']>[0];

interface ProfileData {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  emailVerified: boolean;
  createdAt: string;
}

const PASSWORD_HINT = 'Şifre 10-128 karakter olmalı, en az bir harf ve bir rakam içermeli ve e-posta ile aynı olmamalı';
const isStrongPassword = (p: string, email?: string) =>
  p.length >= 10 && p.length <= 128 && /\p{L}/u.test(p) && /\p{N}/u.test(p) && (!email || p.toLowerCase() !== email.trim().toLowerCase());

export default function ProfilePage() {
  const uid = useId();
  const { t, lang, locale } = useT();
  // the server's own sentence is Turkish: shown as it is in Turkish, our text in English
  const serverText = (message: string | null | undefined, fallback: string) => (lang === 'tr' && message ? message : t(fallback));
  const { updateUser, applyAuthResponse } = useAuth();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [form, setForm] = useState({ firstName: '', lastName: '' });
  const { error: formError, attempt: formAttempt, setError: setFormError } = useFormError();

  // Password change state
  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);
  const { error: pwdError, attempt: pwdAttempt, setError: setPwdError } = useFormError();

  useEffect(() => {
    async function fetchProfile() {
      try {
        const res = await api.get<ProfileData>('/api/me');
        if (res.success && res.data) {
          setProfile(res.data);
        } else {
          setError(serverText(res.message, 'Profil yüklenemedi'));
        }
      } catch (err: unknown) {
        setError(errorText(err, t, lang, t('Profil yüklenemedi')));
      } finally {
        setLoading(false);
      }
    }
    fetchProfile();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setFormError(null);
    setSaveMsg(null);
    try {
      const firstName = form.firstName.trim();
      const lastName = form.lastName.trim();
      if (!firstName || !lastName) {
        setFormError(t('Ad ve soyad alanları zorunludur.'));
        return;
      }
      if (firstName.length > 100 || lastName.length > 100) {
        setFormError(t('Ad ve soyad en fazla 100 karakter olabilir.'));
        return;
      }
      const res = await api.patch<ProfileData>('/api/me', { firstName, lastName });
      if (res.success && res.data) {
        updateUser({ firstName, lastName });
        setProfile(res.data);
        setEditing(false);
        setSaveMsg(t('Profil güncellendi.'));
      } else {
        setFormError(serverText(res.message, 'Güncellenemedi'));
      }
    } catch (err: unknown) {
      setFormError(errorText(err, t, lang, t('Güncellenemedi')));
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async () => {
    setPwdSaving(true);
    setPwdError(null);
    setPwdMsg(null);
    try {
      const { currentPassword, newPassword, confirm } = pwdForm;
      if (!currentPassword || !newPassword || !confirm) {
        setPwdError(t('Tüm alanlar zorunludur.'));
        return;
      }
      if (!isStrongPassword(newPassword)) {
        setPwdError(t(PASSWORD_HINT));
        return;
      }
      if (newPassword !== confirm) {
        setPwdError(t('Yeni şifre ve tekrarı eşleşmiyor.'));
        return;
      }
      if (newPassword === currentPassword) {
        setPwdError(t('Yeni şifre mevcut şifre ile aynı olamaz.'));
        return;
      }
      const res = await api.post<AuthData>('/api/me/password', { currentPassword, newPassword });
      if (res.success && res.data) {
        // Server revoked every session; keep this one alive with the fresh pair.
        applyAuthResponse(res.data);
        setPwdForm({ currentPassword: '', newPassword: '', confirm: '' });
        setPwdMsg(t('Şifre güncellendi. Diğer oturumlar kapatıldı.'));
      } else {
        setPwdError(serverText(res.message, 'Şifre güncellenemedi'));
      }
    } catch (err: unknown) {
      setPwdError(errorText(err, t, lang, t('Şifre güncellenemedi')));
    } finally {
      setPwdSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-space-md max-w-lg mx-auto">
        <h2 className="text-xl font-semibold text-on-surface tracking-tight">{t('Profil')}</h2>
        <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-6 flex items-center justify-center min-h-[200px]">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-space-md max-w-lg mx-auto">
        <h2 className="text-xl font-semibold text-on-surface tracking-tight">{t('Profil')}</h2>
        <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-6 text-center">
          <span aria-hidden="true" className="material-symbols-outlined text-[48px] text-error">error</span>
          <p className="text-sm text-on-surface-variant mt-2">{error}</p>
        </div>
      </div>
    );
  }

  if (!profile) {
    return null;
  }

  const initials = `${profile.firstName?.[0] || ''}${profile.lastName?.[0] || ''}`.toUpperCase() || 'U';
  const fullName = `${profile.firstName} ${profile.lastName}`.trim();
  const joinDate = profile.createdAt
    ? new Date(profile.createdAt).toLocaleDateString(locale, { timeZone: 'Europe/Istanbul', year: 'numeric', month: 'long' })
    : '-';

  return (
    <div className="space-y-space-md max-w-lg mx-auto">
      <h2 className="text-xl font-semibold text-on-surface tracking-tight">{t('Profil')}</h2>

      {/* Avatar card */}
      <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-6 flex flex-col items-center">
        <div className="w-20 h-20 rounded-full bg-primary flex items-center justify-center mb-3">
          <span className="text-on-primary text-2xl font-bold">{initials}</span>
        </div>
        <h3 className="text-lg font-bold text-on-surface">{fullName}</h3>
        <p className="text-sm text-on-surface-variant">{profile.email}</p>
        {/* i3: plain words, no role names ("USER DOĞRULANDI" read as half English) */}
        <p className={`mt-2 rounded-full px-3 py-1 text-sm font-semibold ${profile.emailVerified ? 'bg-success text-on-success' : 'bg-error text-on-error'}`} data-testid="email-verified">
          {profile.emailVerified ? t('E-posta adresiniz doğrulandı') : t('E-posta adresiniz henüz doğrulanmadı')}
        </p>
      </div>

      {/* Account hub like the app's Hesap tab (PHOTO-LED-DESIGN-CONTRACT 6.1) */}
      <AccountLinks />

      {/* LOYALTY-CONTRACT.md 5: balance, "Nasıl çalışır?" and history from the ledger */}
      <LoyaltyCard />

      {/* Info card */}
      <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-5">
        <div className="flex items-center justify-between mb-4">
          <h4 className="text-sm font-semibold text-on-surface">{t('Hesap Bilgileri')}</h4>
          <button onClick={() => {
            if (!editing) setForm({ firstName: profile.firstName, lastName: profile.lastName });
            setEditing(!editing); setSaveMsg(null); setFormError(null);
          }}
            className="text-xs text-primary font-medium flex min-h-11 items-center gap-1">
            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">{editing ? 'close' : 'edit'}</span>
            {editing ? t('İptal') : t('Düzenle')}
          </button>
        </div>

        {editing ? (
          <div className="space-y-3">
            <div className="space-y-1">
              <label htmlFor={`${uid}-fn`} className="text-xs text-on-surface-variant">{t('Ad')}</label>
              <input id={`${uid}-fn`} value={form.firstName} onChange={e => setForm(f => ({...f, firstName: e.target.value}))}
                maxLength={100}
                className="w-full px-3 py-2 rounded-xl bg-surface-container-low text-on-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
            </div>
            <div className="space-y-1">
              <label htmlFor={`${uid}-ln`} className="text-xs text-on-surface-variant">{t('Soyad')}</label>
              <input id={`${uid}-ln`} value={form.lastName} onChange={e => setForm(f => ({...f, lastName: e.target.value}))}
                maxLength={100}
                className="w-full px-3 py-2 rounded-xl bg-surface-container-low text-on-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
            </div>
            <div className="space-y-1">
              <label htmlFor={`${uid}-em`} className="text-xs text-on-surface-variant">{t('E-posta')}</label>
              <input id={`${uid}-em`} value={profile.email} readOnly
                className="w-full px-3 py-2 rounded-xl bg-surface-container-low text-on-surface-variant text-sm cursor-not-allowed" />
            </div>
            <FormError message={formError} attempt={formAttempt} className="text-xs text-error" />
            {saveMsg && <p className="text-xs text-success">{saveMsg}</p>}
            <button onClick={handleSave} disabled={saving}
              className="w-full min-h-11 py-2 rounded-xl bg-primary text-on-primary text-sm font-medium shadow-sm active:scale-[0.98] transition-all disabled:opacity-50">
              {saving ? t('Kaydediliyor...') : t('Kaydet')}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {[
              { icon: 'person', label: t('Ad Soyad'), value: fullName },
              { icon: 'mail', label: t('E-posta'), value: profile.email },
              // D144 5: "Rol USER" meant nothing to a customer; only a platform admin sees the line
              ...(profile.role === 'ADMIN' ? [{ icon: 'shield', label: t('Rol'), value: t('Yönetici') }] : []),
              { icon: 'calendar_today', label: t('Katılım'), value: joinDate },
            ].map(item => (
              <div key={item.label} className="flex items-center gap-3 py-2">
                <div className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center">
                  <span aria-hidden="true" className="material-symbols-outlined text-on-surface-variant text-[16px]">{item.icon}</span>
                </div>
                <div>
                  <p className="text-[10px] text-on-surface-variant">{item.label}</p>
                  <p className="text-sm text-on-surface font-medium">{item.value}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <LicenceSection />

      {/* Password change card */}
      <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-5">
        <h4 className="text-sm font-semibold text-on-surface mb-4">{t('Şifre Değiştir')}</h4>
        <div className="space-y-3">
          <div className="space-y-1">
            <label htmlFor={`${uid}-cp`} className="text-xs text-on-surface-variant">{t('Mevcut Şifre')}</label>
            <input id={`${uid}-cp`} type="password" autoComplete="current-password" value={pwdForm.currentPassword}
              onChange={e => setPwdForm(f => ({...f, currentPassword: e.target.value}))}
              className="w-full px-3 py-2 rounded-xl bg-surface-container-low text-on-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
          </div>
          <div className="space-y-1">
            <label htmlFor={`${uid}-np`} className="text-xs text-on-surface-variant">{t('Yeni Şifre')}</label>
            <input id={`${uid}-np`} type="password" autoComplete="new-password" value={pwdForm.newPassword}
              onChange={e => setPwdForm(f => ({...f, newPassword: e.target.value}))}
              className="w-full px-3 py-2 rounded-xl bg-surface-container-low text-on-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
            <p className="text-xs text-on-surface-variant">{t(PASSWORD_HINT)}</p>
          </div>
          <div className="space-y-1">
            <label htmlFor={`${uid}-nc`} className="text-xs text-on-surface-variant">{t('Yeni Şifre (Tekrar)')}</label>
            <input id={`${uid}-nc`} type="password" autoComplete="new-password" value={pwdForm.confirm}
              onChange={e => setPwdForm(f => ({...f, confirm: e.target.value}))}
              className="w-full px-3 py-2 rounded-xl bg-surface-container-low text-on-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
          </div>
          <FormError message={pwdError} attempt={pwdAttempt} className="text-xs text-error" />
          {pwdMsg && <p className="text-xs text-success">{pwdMsg}</p>}
          <button onClick={handlePasswordChange} disabled={pwdSaving}
            className="w-full min-h-11 py-2 rounded-xl bg-primary text-on-primary text-sm font-medium shadow-sm active:scale-[0.98] transition-all disabled:opacity-50">
            {pwdSaving ? t('Güncelleniyor...') : t('Şifre Güncelle')}
          </button>
        </div>
      </div>
    </div>
  );
}