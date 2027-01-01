'use client';

import { BANK_REVIEW_NOTE } from '@/lib/waiting-on-you';
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import { usePartner } from '@/lib/partner-context';
import { useSingleFlight } from '@/lib/use-single-flight';
import {
  DRAFT_PROFILE_NOTE, LEGAL_FORM_LABEL, profileNote, canEditProfile, canSubmitProfile, initialProfileForm, payoutProfileErrorMessage, profileApi, profileBadge, validateProfile,
  type LegalForm, type PayoutProfile, type ProfileErrors, type ProfileForm,
} from '@/lib/payout-profile';
import { Button, Card, Field, inputClass, StatusPill } from './ui';
import { hotelDocumentsApi } from '@/lib/hotel-documents';
import { numbersFromTaxDocument } from '@/lib/tax-number-hint';

const FORMS: LegalForm[] = ['PERSONAL', 'PRIVATE_COMPANY', 'LIMITED_OR_JOINT_STOCK_COMPANY'];

/** "Ödeme alma bilgileri" (IYZICO-CONTRACT 2.3): the owner writes, the owner and manager read. */
export function PayoutProfileSection({ orgId, owner }: { orgId: string; owner: boolean }) {
  const { membership } = usePartner();
  const [profile, setProfile] = useState<PayoutProfile | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<ProfileForm>(() => initialProfileForm(null, membership));
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [notice, setNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const flight = useSingleFlight();

  const load = useCallback(async () => {
    try {
      const p = (await profileApi.get(orgId)).data;
      setProfile(p);
      setLoadError(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setProfile(null);
      else setLoadError(e instanceof ApiError ? e.message : 'Ödeme alma bilgileri yüklenemedi');
    } finally { setLoaded(true); }
  }, [orgId]);

  useEffect(() => {
    let alive = true;
    void Promise.resolve().then(() => { if (alive) return load(); });
    return () => { alive = false; };
  }, [load]);

  // y8: the vergi levhası number of the application fills the empty number fields (asked once)
  const isOrgOwner = !!membership?.roles.some(r => r.role === 'ORGANIZATION_OWNER');
  const isHotelOrg = membership?.organizationBusinessType === 'HOTEL';
  useEffect(() => {
    if (!loaded || profile || !owner || !isOrgOwner || !isHotelOrg) return;
    let alive = true;
    hotelDocumentsApi.list(orgId).then(r => {
      const doc = (r.data ?? []).find(d => d.type === 'TAX_CERTIFICATE' && d.status !== 'REJECTED');
      const nums = numbersFromTaxDocument(doc?.documentNumber);
      if (alive) setForm(f => ({ ...f, identityNumber: f.identityNumber || nums.identityNumber || '', taxNumber: f.taxNumber || nums.taxNumber || '' }));
    }, () => undefined);
    return () => { alive = false; };
  }, [loaded, profile, owner, isOrgOwner, isHotelOrg, orgId]);

  const startEdit = () => { setForm(initialProfileForm(profile, membership)); setErrors({}); setNotice(null); setEditing(true); };
  const formOpen = editing || (loaded && !profile && !loadError && owner);

  const save = async () => {
    const { input, errors: errs } = validateProfile(form, { identity: !!profile?.identityLast4, tax: !!profile?.taxNumberLast4 });
    setErrors(errs);
    if (!input) return;
    await flight(`profile-save:${orgId}`, async () => {
      setBusy(true);
      try {
        const saved = (await profileApi.save(orgId, input)).data;
        setProfile(saved);
        setEditing(false);
        setNotice({ tone: 'ok', text: 'Bilgileriniz kaydedildi.' });
      } catch (e) {
        setNotice({ tone: 'err', text: e instanceof ApiError ? payoutProfileErrorMessage(e.code, e.message) : 'Bilgiler kaydedilemedi' });
      } finally { setBusy(false); }
    });
  };

  const submit = async () => {
    await flight(`profile-submit:${orgId}`, async () => {
      setBusy(true);
      try {
        setProfile((await profileApi.submit(orgId)).data);
        setNotice({ tone: 'ok', text: 'Bilgileriniz incelemeye gönderildi.' });
      } catch (e) {
        setNotice({ tone: 'err', text: e instanceof ApiError ? e.message : 'İncelemeye gönderilemedi' });
      } finally { setBusy(false); }
    });
  };

  const set = (k: keyof ProfileForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm(f => ({ ...f, [k]: e.target.value }));
  const badge = profile ? profileBadge(profile) : null;

  return (
    <Card className="p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2" data-testid="payout-profile">
        <h3 className="font-semibold text-on-surface">Ödeme alma bilgileri</h3>
        {badge && <span data-testid="payout-profile-status"><StatusPill tone={badge.tone}>{badge.label}</StatusPill></span>}
        {profile?.status === 'DRAFT' && <p className="text-xs text-on-surface-variant" data-testid="profile-draft-note">{DRAFT_PROFILE_NOTE}</p>}
        {profile?.status === 'SUBMITTED' && <p className="text-xs text-on-surface-variant" data-testid="profile-review-note">{BANK_REVIEW_NOTE}</p>}
      </div>
      <p className="mb-3 text-xs text-on-surface-variant">{profileNote(formOpen ? form.legalForm : profile?.legalForm ?? form.legalForm)}</p>

      {notice && <p className={`mb-3 rounded-lg px-3 py-2 text-sm ${notice.tone === 'ok' ? 'bg-success-container text-on-success-container' : 'bg-error-container text-on-error-container'}`}>{notice.text}</p>}
      {loadError && <p className="text-sm text-error">{loadError}</p>}
      {!loaded && !loadError && <p className="text-sm text-on-surface-variant">Yükleniyor…</p>}

      {loaded && !profile && !owner && !loadError && (
        <p className="text-sm text-on-surface-variant">Ödeme alma bilgileri henüz girilmedi. Bilgileri yalnızca işletme sahibi girebilir.</p>
      )}

      {profile && !formOpen && (
        <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2" data-testid="payout-profile-summary">
          <Row k="Şirket türü" v={LEGAL_FORM_LABEL[profile.legalForm]} />
          <Row k={profile.legalForm === 'PERSONAL' ? 'Ad soyad' : 'Yasal unvan'} v={profile.legalTitle} />
          <Row k="Yetkili" v={`${profile.contactFirstName} ${profile.contactLastName}`} />
          <Row k="T.C. kimlik no" v={profile.identityLast4 ? `*******${profile.identityLast4}` : null} />
          {profile.taxOffice && <Row k="Vergi dairesi" v={profile.taxOffice} />}
          {profile.taxNumberLast4 && <Row k="Vergi no" v={`******${profile.taxNumberLast4}`} />}
          <Row k="Adres" v={`${profile.address}, ${profile.city}`} />
          <Row k="E-posta" v={profile.email} />
          <Row k="Cep telefonu" v={profile.gsmNumber} />
          {profile.bankAccount && <Row k="Banka hesabı" v={`${profile.bankAccount.ibanMasked} (${profile.bankAccount.accountHolderName})`} />}
        </dl>
      )}

      {formOpen && owner && (
        <form onSubmit={e => { e.preventDefault(); void save(); }} className="space-y-3" data-testid="payout-profile-form">
          <Field label="Şirket türü">
            <select className={inputClass} value={form.legalForm} onChange={set('legalForm')} data-testid="profile-legal-form">
              {FORMS.map(f => <option key={f} value={f}>{LEGAL_FORM_LABEL[f]}</option>)}
            </select>
          </Field>
          <Field label={form.legalForm === 'PERSONAL' ? 'Ad soyad' : 'Yasal unvan'} error={errors.legalTitle}>
            <input className={inputClass} value={form.legalTitle} onChange={set('legalTitle')} data-testid="profile-legal-title" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Yetkili adı" error={errors.contactFirstName}><input className={inputClass} value={form.contactFirstName} onChange={set('contactFirstName')} /></Field>
            <Field label="Yetkili soyadı" error={errors.contactLastName}><input className={inputClass} value={form.contactLastName} onChange={set('contactLastName')} /></Field>
          </div>
          <Field label="T.C. kimlik numarası" error={errors.identityNumber}
            hint={profile?.identityLast4 ? `Kayıtlı: *******${profile.identityLast4}. Değiştirmek istemiyorsanız boş bırakın.` : 'İşletme sahibinin veya yetkilinin numarası'}>
            <input className={inputClass} inputMode="numeric" maxLength={11} autoComplete="off" value={form.identityNumber} onChange={set('identityNumber')} data-testid="profile-identity" />
          </Field>
          {form.legalForm !== 'PERSONAL' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Vergi dairesi" error={errors.taxOffice}><input className={inputClass} value={form.taxOffice} onChange={set('taxOffice')} /></Field>
              <Field label="Vergi numarası" error={errors.taxNumber}
                hint={profile?.taxNumberLast4 ? `Kayıtlı: ******${profile.taxNumberLast4}. Değiştirmek istemiyorsanız boş bırakın.` : form.legalForm === 'PRIVATE_COMPANY' ? 'İsteğe bağlı' : undefined}>
                <input className={inputClass} inputMode="numeric" maxLength={10} autoComplete="off" value={form.taxNumber} onChange={set('taxNumber')} data-testid="profile-tax-number" />
              </Field>
            </div>
          )}
          <Field label="Adres" error={errors.address}><input className={inputClass} value={form.address} onChange={set('address')} data-testid="profile-address" /></Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="İl" error={errors.city}><input className={inputClass} value={form.city} onChange={set('city')} data-testid="profile-city" /></Field>
            <Field label="E-posta" error={errors.email}><input className={inputClass} type="email" value={form.email} onChange={set('email')} data-testid="profile-email" /></Field>
            <Field label="Cep telefonu" error={errors.gsmNumber} hint="Örnek: 5xx xxx xx xx"><input className={inputClass} inputMode="tel" value={form.gsmNumber} onChange={set('gsmNumber')} data-testid="profile-gsm" /></Field>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy} data-testid="profile-save">Kaydet</Button>
            {profile && <Button variant="ghost" type="button" onClick={() => setEditing(false)}>Vazgeç</Button>}
          </div>
        </form>
      )}

      {profile && !formOpen && owner && (
        <div className="mt-3 flex flex-wrap gap-2">
          {canEditProfile(owner, profile) && <Button variant="secondary" onClick={startEdit}>Düzenle</Button>}
          {canSubmitProfile(owner, profile) && <Button disabled={busy} onClick={submit} data-testid="profile-submit">İncelemeye gönder</Button>}
        </div>
      )}
    </Card>
  );
}

function Row({ k, v }: { k: string; v: string | null }) {
  if (!v) return null;
  return <div className="flex justify-between gap-3 sm:block"><dt className="text-xs text-on-surface-variant">{k}</dt><dd className="text-on-surface">{v}</dd></div>;
}
