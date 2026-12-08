'use client';

import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { useState, useEffect, useId } from 'react';
import { LicenceSection } from './LicenceSection';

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

interface MyLoyalty {
  loyaltyEnabled: boolean;
  loyaltyPoints: number | null;
  tier: string | null;
}

const PASSWORD_HINT = 'Şifre 10-128 karakter olmalı, en az bir harf ve bir rakam içermeli ve e-posta ile aynı olmamalı';
const isStrongPassword = (p: string, email?: string) =>
  p.length >= 10 && p.length <= 128 && /\p{L}/u.test(p) && /\p{N}/u.test(p) && (!email || p.toLowerCase() !== email.trim().toLowerCase());

export default function ProfilePage() {
  const uid = useId();
  const { updateUser, applyAuthResponse } = useAuth();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loyalty, setLoyalty] = useState<MyLoyalty | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [form, setForm] = useState({ firstName: '', lastName: '' });
  const [formError, setFormError] = useState<string | null>(null);

  // Password change state
  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);
  const [pwdError, setPwdError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchProfile() {
      try {
        const res = await api.get<ProfileData>('/api/me');
        if (res.success && res.data) {
          setProfile(res.data);
        } else {
          setError(res.message || 'Profil yüklenemedi');
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Profil yüklenemedi';
        setError(msg);
      } finally {
        setLoading(false);
      }
    }
    fetchProfile();
    // Loyalty is optional: hidden unless crm-service reports the feature as enabled.
    api.get<MyLoyalty>('/api/customers/me')
      .then(r => { if (r.success && r.data?.loyaltyEnabled) setLoyalty(r.data); })
      // Safe to stay silent: loyalty is off by default (CRM_LOYALTY_POINTS_PER_TRY=0) and the card is only shown when
      // crm-service reports it enabled; a failure must not mention a feature the customer never sees.
      .catch(() => {});
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setFormError(null);
    setSaveMsg(null);
    try {
      const firstName = form.firstName.trim();
      const lastName = form.lastName.trim();
      if (!firstName || !lastName) {
        setFormError('Ad ve soyad alanları zorunludur.');
        return;
      }
      if (firstName.length > 100 || lastName.length > 100) {
        setFormError('Ad ve soyad en fazla 100 karakter olabilir.');
        return;
      }
      const res = await api.patch<ProfileData>('/api/me', { firstName, lastName });
      if (res.success && res.data) {
        updateUser({ firstName, lastName });
        setProfile(res.data);
        setEditing(false);
        setSaveMsg('Profil güncellendi.');
      } else {
        setFormError(res.message || 'Güncellenemedi');
      }
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Güncellenemedi');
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
        setPwdError('Tüm alanlar zorunludur.');
        return;
      }
      if (!isStrongPassword(newPassword)) {
        setPwdError(PASSWORD_HINT);
        return;
      }
      if (newPassword !== confirm) {
        setPwdError('Yeni şifre ve tekrarı eşleşmiyor.');
        return;
      }
      if (newPassword === currentPassword) {
        setPwdError('Yeni şifre mevcut şifre ile aynı olamaz.');
        return;
      }
      const res = await api.post<AuthData>('/api/me/password', { currentPassword, newPassword });
      if (res.success && res.data) {
        // Server revoked every session; keep this one alive with the fresh pair.
        applyAuthResponse(res.data);
        setPwdForm({ currentPassword: '', newPassword: '', confirm: '' });
        setPwdMsg('Şifre güncellendi. Diğer oturumlar kapatıldı.');
      } else {
        setPwdError(res.message || 'Şifre güncellenemedi');
      }
    } catch (err: unknown) {
      setPwdError(err instanceof Error ? err.message : 'Şifre güncellenemedi');
    } finally {
      setPwdSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-space-md max-w-lg mx-auto">
        <h2 className="text-xl font-semibold text-on-surface tracking-tight">Profil</h2>
        <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-6 flex items-center justify-center min-h-[200px]">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-space-md max-w-lg mx-auto">
        <h2 className="text-xl font-semibold text-on-surface tracking-tight">Profil</h2>
        <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-6 text-center">
          <span className="material-symbols-outlined text-[48px] text-error">error</span>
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
    ? new Date(profile.createdAt).toLocaleDateString('tr-TR', { year: 'numeric', month: 'long' })
    : '-';

  return (
    <div className="space-y-space-md max-w-lg mx-auto">
      <h2 className="text-xl font-semibold text-on-surface tracking-tight">Profil</h2>

      {/* Avatar card */}
      <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-6 flex flex-col items-center">
        <div className="w-20 h-20 rounded-full bg-primary flex items-center justify-center mb-3">
          <span className="text-on-primary text-2xl font-bold">{initials}</span>
        </div>
        <h3 className="text-lg font-bold text-on-surface">{fullName}</h3>
        <p className="text-sm text-on-surface-variant">{profile.email}</p>
        <div className="mt-2 flex items-center gap-2">
          <span className="text-[10px] font-bold uppercase px-3 py-1 rounded-full bg-primary-fixed text-primary">{profile.role || '-'}</span>
          <span className={`text-[10px] font-bold uppercase px-3 py-1 rounded-full ${profile.emailVerified ? 'bg-success text-on-success' : 'bg-error text-on-error'}`}>
            {profile.emailVerified ? 'Doğrulandı' : 'Doğrulanmadı'}
          </span>
        </div>
      </div>

      <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-5 flex items-center justify-between">
        <h4 className="text-sm font-semibold text-on-surface">Arkadaşlarım</h4>
        <span className="flex gap-3 text-xs font-medium text-primary">
          <Link href="/friends">Arkadaşlar</Link>
          <Link href="/split-invitations">Bölüşme davetleri</Link>
        </span>
      </div>

      <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-5 flex items-center justify-between">
        <h4 className="text-sm font-semibold text-on-surface">Yardım</h4>
        <span className="flex gap-3 text-xs font-medium text-primary">
          <Link href="/yardim">Sık sorulan sorular</Link>
          <Link href="/support">Destek taleplerim</Link>
        </span>
      </div>

      <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-5 flex items-center justify-between">
        <h4 className="text-sm font-semibold text-on-surface">Favori otellerim</h4>
        <Link href="/favourites" className="text-xs font-medium text-primary">Favorilerim</Link>
      </div>

      <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-5 flex items-center justify-between">
        <h4 className="text-sm font-semibold text-on-surface">Fiyat alarmlarım</h4>
        <Link href="/price-alerts" className="text-xs font-medium text-primary">Alarmlarım</Link>
      </div>

      {loyalty && loyalty.loyaltyPoints != null && (
        <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-5 flex items-center justify-between">
          <h4 className="text-sm font-semibold text-on-surface">Sadakat Puanı</h4>
          <span className="text-sm text-on-surface">{loyalty.loyaltyPoints.toLocaleString('tr-TR')} puan{loyalty.tier ? ` · ${loyalty.tier}` : ''}</span>
        </div>
      )}

      {/* Info card */}
      <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-5">
        <div className="flex items-center justify-between mb-4">
          <h4 className="text-sm font-semibold text-on-surface">Hesap Bilgileri</h4>
          <button onClick={() => {
            if (!editing) setForm({ firstName: profile.firstName, lastName: profile.lastName });
            setEditing(!editing); setSaveMsg(null); setFormError(null);
          }}
            className="text-xs text-primary font-medium flex items-center gap-1">
            <span className="material-symbols-outlined text-[16px]">{editing ? 'close' : 'edit'}</span>
            {editing ? 'İptal' : 'Düzenle'}
          </button>
        </div>

        {editing ? (
          <div className="space-y-3">
            <div className="space-y-1">
              <label htmlFor={`${uid}-fn`} className="text-xs text-on-surface-variant">Ad</label>
              <input id={`${uid}-fn`} value={form.firstName} onChange={e => setForm(f => ({...f, firstName: e.target.value}))}
                maxLength={100}
                className="w-full px-3 py-2 rounded-xl bg-surface-container-low text-on-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
            </div>
            <div className="space-y-1">
              <label htmlFor={`${uid}-ln`} className="text-xs text-on-surface-variant">Soyad</label>
              <input id={`${uid}-ln`} value={form.lastName} onChange={e => setForm(f => ({...f, lastName: e.target.value}))}
                maxLength={100}
                className="w-full px-3 py-2 rounded-xl bg-surface-container-low text-on-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
            </div>
            <div className="space-y-1">
              <label htmlFor={`${uid}-em`} className="text-xs text-on-surface-variant">E-posta</label>
              <input id={`${uid}-em`} value={profile.email} readOnly
                className="w-full px-3 py-2 rounded-xl bg-surface-container-low text-on-surface-variant text-sm cursor-not-allowed" />
            </div>
            {formError && <p className="text-xs text-error">{formError}</p>}
            {saveMsg && <p className="text-xs text-success">{saveMsg}</p>}
            <button onClick={handleSave} disabled={saving}
              className="w-full min-h-11 py-2 rounded-xl bg-primary text-on-primary text-sm font-medium shadow-sm active:scale-[0.98] transition-all disabled:opacity-50">
              {saving ? 'Kaydediliyor...' : 'Kaydet'}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {[
              { icon: 'person', label: 'Ad Soyad', value: fullName },
              { icon: 'mail', label: 'E-posta', value: profile.email },
              { icon: 'shield', label: 'Rol', value: profile.role || '-' },
              { icon: 'calendar_today', label: 'Katılım', value: joinDate },
            ].map(item => (
              <div key={item.label} className="flex items-center gap-3 py-2">
                <div className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center">
                  <span className="material-symbols-outlined text-on-surface-variant text-[16px]">{item.icon}</span>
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
        <h4 className="text-sm font-semibold text-on-surface mb-4">Şifre Değiştir</h4>
        <div className="space-y-3">
          <div className="space-y-1">
            <label htmlFor={`${uid}-cp`} className="text-xs text-on-surface-variant">Mevcut Şifre</label>
            <input id={`${uid}-cp`} type="password" autoComplete="current-password" value={pwdForm.currentPassword}
              onChange={e => setPwdForm(f => ({...f, currentPassword: e.target.value}))}
              className="w-full px-3 py-2 rounded-xl bg-surface-container-low text-on-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
          </div>
          <div className="space-y-1">
            <label htmlFor={`${uid}-np`} className="text-xs text-on-surface-variant">Yeni Şifre</label>
            <input id={`${uid}-np`} type="password" autoComplete="new-password" value={pwdForm.newPassword}
              onChange={e => setPwdForm(f => ({...f, newPassword: e.target.value}))}
              className="w-full px-3 py-2 rounded-xl bg-surface-container-low text-on-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
            <p className="text-xs text-on-surface-variant">{PASSWORD_HINT}</p>
          </div>
          <div className="space-y-1">
            <label htmlFor={`${uid}-nc`} className="text-xs text-on-surface-variant">Yeni Şifre (Tekrar)</label>
            <input id={`${uid}-nc`} type="password" autoComplete="new-password" value={pwdForm.confirm}
              onChange={e => setPwdForm(f => ({...f, confirm: e.target.value}))}
              className="w-full px-3 py-2 rounded-xl bg-surface-container-low text-on-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
          </div>
          {pwdError && <p className="text-xs text-error">{pwdError}</p>}
          {pwdMsg && <p className="text-xs text-success">{pwdMsg}</p>}
          <button onClick={handlePasswordChange} disabled={pwdSaving}
            className="w-full min-h-11 py-2 rounded-xl bg-primary text-on-primary text-sm font-medium shadow-sm active:scale-[0.98] transition-all disabled:opacity-50">
            {pwdSaving ? 'Güncelleniyor...' : 'Şifre Güncelle'}
          </button>
        </div>
      </div>
    </div>
  );
}