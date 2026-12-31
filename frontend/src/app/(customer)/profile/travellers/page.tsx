'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { FormError, focusFirstInvalid, useFormError } from '@/lib/form-errors';
import { useT } from '@/lib/i18n-context';
import Link from 'next/link';
import { ApiError } from '@/lib/api';
import { NATIONALITIES } from '@/lib/identity';
import { todayIso } from '@/lib/hotel-stay';
import { travellersApi } from '@/lib/travellers-api';
import {
  ADD_TRAVELLER_TEXT, DELETE_CONFIRM_TEXT, EMPTY_TEXT, LIMIT_TEXT, MAX_TRAVELLERS, TRAVELLERS_TITLE, ageLine, fullName, sortTravellers,
  travellerErrorText, travellerFormErrors, type Traveller, type TravellerGender, type TravellerIdentityType, type TravellerInput,
} from '@/lib/travellers';

const COUNTRIES = [{ code: 'TR', name: 'Türkiye' }, ...NATIONALITIES];
const INPUT = 'block w-full min-h-10 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm text-on-surface '
  + 'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary';
const PRIMARY = 'inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-on-primary transition-colors '
  + 'hover:brightness-110 active:scale-[0.98] active:brightness-75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary '
  + 'disabled:cursor-not-allowed disabled:opacity-50';
const SECONDARY = 'inline-flex min-h-10 items-center justify-center rounded-lg border border-outline-variant px-4 text-sm font-medium text-primary '
  + 'transition-colors hover:bg-surface-container-low active:bg-surface-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary '
  + 'disabled:opacity-50';
const DANGER = 'inline-flex min-h-10 items-center justify-center rounded-lg bg-error px-4 text-sm font-semibold text-on-error transition-colors '
  + 'hover:brightness-110 active:brightness-75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-error disabled:opacity-50';

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <p id={id} role="alert" className="mt-1 text-xs text-error">{message}</p> : null;
}

/** Add / edit form of one saved traveller. The identity is optional: T.C. kimlik numarası, or a passport with country and expiry. */
function TravellerForm({ initial, busy, error, attempt, onSubmit, onCancel }: {
  initial: Traveller | null; busy: boolean; error: string | null; attempt: number; onSubmit: (i: TravellerInput) => void; onCancel: () => void;
}) {
  const id = useId();
  const { t } = useT();
  const [first, setFirst] = useState(initial?.firstName ?? '');
  const [last, setLast] = useState(initial?.lastName ?? '');
  const [gender, setGender] = useState<TravellerGender | ''>(initial?.gender ?? '');
  const [birth, setBirth] = useState(initial?.birthDate ?? '');
  const [idType, setIdType] = useState<TravellerIdentityType | ''>(initial?.identityType ?? '');
  const [idNumber, setIdNumber] = useState(initial?.identityNumber ?? '');
  const [country, setCountry] = useState(initial?.passportCountry ?? '');
  const [expiry, setExpiry] = useState(initial?.passportExpiry ?? '');
  const [tried, setTried] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const hasId = !!idType && !!idNumber.trim();
  const input: TravellerInput = {
    firstName: first.trim(), lastName: last.trim(), gender: gender || null, birthDate: birth || null,
    identityType: hasId ? (idType as TravellerIdentityType) : null,
    identityNumber: hasId ? (idType === 'PASSPORT' ? idNumber.replace(/\s+/g, '').toUpperCase() : idNumber.trim()) : null,
    nationality: hasId && idType === 'PASSPORT' ? (country || 'TR') : (initial?.nationality ?? 'TR'),
    passportCountry: hasId && idType === 'PASSPORT' ? country : null,
    passportExpiry: hasId && idType === 'PASSPORT' ? (expiry || null) : null,
  };
  const errors = travellerFormErrors(input, todayIso(), t);
  const shown = tried ? errors : {};

  function submit(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (Object.keys(errors).length === 0) onSubmit(input);
    // the wrong fields get aria-invalid on the next render: then the focus goes to the first of them
    else requestAnimationFrame(() => focusFirstInvalid(formRef.current));
  }

  const described = (k: keyof TravellerInput) => (shown[k] ? { 'aria-invalid': true, 'aria-describedby': `${id}-${k}-err` } : {});
  return (
    <form ref={formRef} onSubmit={submit} noValidate className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-first`} className="mb-1 block text-xs font-medium text-on-surface-variant">{t('Ad')}</label>
          <input id={`${id}-first`} value={first} onChange={e => setFirst(e.target.value)} maxLength={80} autoComplete="off" className={INPUT} {...described('firstName')} />
          <FieldError id={`${id}-firstName-err`} message={shown.firstName} />
        </div>
        <div>
          <label htmlFor={`${id}-last`} className="mb-1 block text-xs font-medium text-on-surface-variant">{t('Soyad')}</label>
          <input id={`${id}-last`} value={last} onChange={e => setLast(e.target.value)} maxLength={80} autoComplete="off" className={INPUT} {...described('lastName')} />
          <FieldError id={`${id}-lastName-err`} message={shown.lastName} />
        </div>
      </div>
      <p className="text-xs text-on-surface-variant">{t('Ad ve soyadı kimlikte yazdığı gibi girin.')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-gender`} className="mb-1 block text-xs font-medium text-on-surface-variant">{t('Cinsiyet')}</label>
          <select id={`${id}-gender`} value={gender} onChange={e => setGender(e.target.value as TravellerGender | '')} className={INPUT}>
            <option value="">{t('Seçilmedi')}</option>
            <option value="FEMALE">{t('Kadın')}</option>
            <option value="MALE">{t('Erkek')}</option>
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-birth`} className="mb-1 block text-xs font-medium text-on-surface-variant">{t('Doğum tarihi')}</label>
          <input id={`${id}-birth`} type="date" value={birth} max={todayIso()} onChange={e => setBirth(e.target.value)} className={INPUT} {...described('birthDate')} />
          <FieldError id={`${id}-birthDate-err`} message={shown.birthDate} />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-idtype`} className="mb-1 block text-xs font-medium text-on-surface-variant">{t('Kimlik')}</label>
          <select id={`${id}-idtype`} value={idType} className={INPUT}
            onChange={e => { setIdType(e.target.value as TravellerIdentityType | ''); setIdNumber(''); setCountry(''); setExpiry(''); }}>
            <option value="">{t('Seçilmedi')}</option>
            <option value="TCKN">{t('T.C. kimlik numarası')}</option>
            <option value="PASSPORT">{t('Pasaport')}</option>
          </select>
        </div>
        {idType === 'TCKN' && (
          <div>
            <label htmlFor={`${id}-tckn`} className="mb-1 block text-xs font-medium text-on-surface-variant">{t('T.C. Kimlik No')}</label>
            <input id={`${id}-tckn`} value={idNumber} inputMode="numeric" maxLength={11} autoComplete="off" className={INPUT}
              onChange={e => setIdNumber(e.target.value.replace(/\D/g, ''))} {...described('identityNumber')} />
            <FieldError id={`${id}-identityNumber-err`} message={shown.identityNumber} />
          </div>
        )}
        {idType === 'PASSPORT' && (
          <div>
            <label htmlFor={`${id}-pass`} className="mb-1 block text-xs font-medium text-on-surface-variant">{t('Pasaport No')}</label>
            <input id={`${id}-pass`} value={idNumber} maxLength={30} autoComplete="off" className={`${INPUT} uppercase`}
              onChange={e => setIdNumber(e.target.value)} {...described('identityNumber')} />
            <FieldError id={`${id}-identityNumber-err`} message={shown.identityNumber} />
          </div>
        )}
      </div>
      {idType === 'PASSPORT' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={`${id}-country`} className="mb-1 block text-xs font-medium text-on-surface-variant">{t('Pasaportu veren ülke')}</label>
            <select id={`${id}-country`} value={country} onChange={e => setCountry(e.target.value)} className={INPUT} {...described('passportCountry')}>
              <option value="">{t('Seçin')}</option>
              {COUNTRIES.map(c => <option key={c.code} value={c.code}>{t(c.name)}</option>)}
            </select>
            <FieldError id={`${id}-passportCountry-err`} message={shown.passportCountry} />
          </div>
          <div>
            <label htmlFor={`${id}-expiry`} className="mb-1 block text-xs font-medium text-on-surface-variant">{t('Geçerlilik tarihi')}</label>
            <input id={`${id}-expiry`} type="date" value={expiry} onChange={e => setExpiry(e.target.value)} className={INPUT} {...described('passportExpiry')} />
            <FieldError id={`${id}-passportExpiry-err`} message={shown.passportExpiry} />
          </div>
        </div>
      )}
      <FormError message={error} attempt={attempt} className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container" />
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={PRIMARY}>{busy ? t('Kaydediliyor') : t('Kaydet')}</button>
        <button type="button" onClick={onCancel} disabled={busy} className={SECONDARY}>{t('Vazgeç')}</button>
      </div>
    </form>
  );
}

/** "Yolcularım" (SAVED-TRAVELLERS-CONTRACT.md 3): list, add, edit, delete saved travellers. */
export default function TravellersPage() {
  const { t, lang } = useT();
  const [list, setList] = useState<Traveller[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Traveller | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const { error: formError, attempt: formAttempt, setError: setFormError } = useFormError();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; text: string } | null>(null);
  const today = todayIso();

  useEffect(() => {
    let alive = true;
    travellersApi.list()
      .then(r => { if (alive) setList(r); })
      .catch(() => { if (alive) setLoadError(t('Yolcular yüklenemedi. Sayfayı yenileyip tekrar deneyin.')); });
    return () => { alive = false; };
  }, [t]);

  async function save(input: TravellerInput) {
    setBusy(true); setFormError(null);
    try {
      if (editing && editing !== 'new') {
        const updated = await travellersApi.update(editing.id, input);
        setList(l => (l ?? []).map(tv => (tv.id === updated.id ? updated : tv)));
      } else {
        const created = await travellersApi.create(input);
        setList(l => [...(l ?? []), created]);
      }
      setEditing(null);
    } catch (e) {
      setFormError(travellerErrorText(e instanceof ApiError ? e : null, t, lang));
    } finally { setBusy(false); }
  }

  async function remove(id: string) {
    setBusyId(id); setRowError(null);
    try {
      await travellersApi.remove(id);
      setList(l => (l ?? []).filter(tv => tv.id !== id));
      setConfirmId(null);
    } catch {
      setRowError({ id, text: t('Yolcu silinemedi. Tekrar deneyin.') });
    } finally { setBusyId(null); }
  }

  const rows = list ? sortTravellers(list) : null;
  const full = (rows?.length ?? 0) >= MAX_TRAVELLERS;
  return (
    <div className="space-y-space-md">
      <nav aria-label={t('Konum')} className="text-xs text-on-surface-variant">
        <Link href="/profile" className="inline-flex min-h-10 items-center text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-primary">{t('Hesabım')}</Link>
      </nav>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight text-on-surface">{t(TRAVELLERS_TITLE)}</h2>
        {!editing && rows && (
          <button type="button" disabled={full} onClick={() => { setFormError(null); setEditing('new'); }} className={PRIMARY}>{t(ADD_TRAVELLER_TEXT)}</button>
        )}
      </div>
      {full && !editing && <p className="text-sm text-on-surface-variant">{t(LIMIT_TEXT)}</p>}
      {loadError && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{loadError}</p>}
      {!loadError && !rows && <p className="py-12 text-center text-sm text-on-surface-variant">{t('Yolcular yükleniyor...')}</p>}
      {editing && (
        <section aria-label={editing === 'new' ? t(ADD_TRAVELLER_TEXT) : t('Yolcuyu düzenle')} className="rounded-xl border border-outline-variant bg-surface-container-lowest p-4">
          <h3 className="mb-3 text-base font-semibold text-on-surface">{editing === 'new' ? t(ADD_TRAVELLER_TEXT) : t('Yolcuyu düzenle')}</h3>
          <TravellerForm key={editing === 'new' ? 'new' : editing.id} initial={editing === 'new' ? null : editing} busy={busy} error={formError} attempt={formAttempt}
            onSubmit={i => { void save(i); }} onCancel={() => { setEditing(null); setFormError(null); }} />
        </section>
      )}
      {rows && rows.length === 0 && !editing && (
        <div className="py-12 text-center">
          <span className="material-symbols-outlined mb-3 block text-5xl text-outline" aria-hidden="true">groups</span>
          <p className="mx-auto max-w-md text-sm text-on-surface-variant">{t(EMPTY_TEXT)}</p>
        </div>
      )}
      {rows && rows.length > 0 && (
        <ul className="space-y-space-sm">
          {rows.map(tv => {
            const name = fullName(tv);
            const age = ageLine(tv, today, t);
            return (
              <li key={tv.id} data-testid="traveller-row" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-4">
                <div className="space-y-1">
                  <p className="text-base font-semibold text-on-surface">{name}</p>
                  {age && <p className="text-sm text-on-surface-variant">{age}</p>}
                  {tv.maskedIdentity && <p className="num text-sm text-on-surface-variant">{tv.maskedIdentity}</p>}
                  {rowError?.id === tv.id && <p role="alert" className="text-sm text-error">{rowError.text}</p>}
                </div>
                {confirmId === tv.id ? (
                  <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t(DELETE_CONFIRM_TEXT)}>
                    <span className="text-sm font-medium text-on-surface">{t(DELETE_CONFIRM_TEXT)}</span>
                    <button type="button" onClick={() => setConfirmId(null)} className={SECONDARY}>{t('Vazgeç')}</button>
                    <button type="button" disabled={busyId === tv.id} onClick={() => void remove(tv.id)} aria-label={t('Sil: {name}', { name })} className={DANGER}>{t('Sil')}</button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => { setFormError(null); setEditing(tv); }} aria-label={t('Düzenle: {name}', { name })} className={SECONDARY}>{t('Düzenle')}</button>
                    <button type="button" onClick={() => setConfirmId(tv.id)} aria-label={t('Sil: {name}', { name })}
                      className="inline-flex min-h-10 items-center rounded-lg px-4 text-sm font-medium text-error transition-colors hover:bg-error-container active:bg-error-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-error">{t('Sil')}</button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
