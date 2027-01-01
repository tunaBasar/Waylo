'use client';

import { dayMonthYearText } from '@/lib/short-date';
import { pageLocale } from '@/lib/page-locale';

import { DateField } from '@/components/calendar/DateField';
import { shiftYears } from '@/components/calendar/calendar-utils';
import { FormError, fieldErrorProps, useFormError } from '@/lib/form-errors';

import { FileDrop } from '@/components/FileDrop';
import { IMAGE_JPG_PNG_ACCEPT } from '@/lib/file-drop';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { carSearchReturnPath } from '@/lib/car-search';
import { BACK_TO_CART_TEXT, cameFromCart } from '@/lib/licence-way-out';
import {
  driverLicenceApi, isLicenceImage, licenceDatesChosen, statusLabel, validateLicenceFiles, licenceFormProblem, LICENCE_PROBLEM_TEXT, LICENCE_DATE_PLACEHOLDER, LICENCE_KVKK_NOTE, LICENCE_PARTNER_NOTE,
  type LicenceField, type LicenceProblem,
  type DriverLicence,
} from '@/lib/licence';
import {
  countryName, deleteLicenceWarning, formatIstanbul, isForeignCountry, licenceClassesFor, licenceClassLabel, pendingOrderText,
  FOREIGN_LICENCE_NOTE, FOREIGN_LICENCE_SOURCE_LABEL, FOREIGN_LICENCE_SOURCE_URL, LICENCE_COUNTRIES, LICENCE_EXTRA_FILE_LABEL,
} from '@/lib/licence-wait';
import { useT } from '@/lib/i18n-context';

const INPUT = 'min-h-11 w-full px-3 py-2 rounded-xl bg-surface-container-low text-on-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/30';
/** The oldest birth day that is still 18 or older today. */
const adultMax = () => shiftYears(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' }), -18);
const EMPTY = { fullName: '', licenceClass: 'B', birthDate: '', issueDate: '', expiryDate: '', country: 'TR' };

function fmt(iso: string) {
  return /^\d{4}-\d{2}-\d{2}/.test(iso) ? dayMonthYearText(iso, pageLocale()) : iso;
}

export function LicenceSection() {
  const [licence, setLicence] = useState<DriverLicence | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState(EMPTY);
  const [front, setFront] = useState<File | null>(null);
  const [back, setBack] = useState<File | null>(null);
  const [extra, setExtra] = useState<File | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const { error, attempt, setError } = useFormError();
  const [msg, setMsg] = useState('');
  // error and msg hold the Turkish text (the field checks below read it), the screen shows it translated
  const { t } = useT();
  // the form problem (code and fields) decides which field is marked, never the sentence
  const [problem, setProblem] = useState<LicenceProblem | null>(null);
  const bad = (field: LicenceField) => !!problem && problem.fields.includes(field);

  const load = useCallback(async () => {
    try {
      const l = await driverLicenceApi.get();
      setLicence(l);
      // live run 31.12: a re-upload after a rejection starts from the stored data, only the photos are picked again
      if (l) setForm(f => (f.fullName ? f : { fullName: l.fullName, licenceClass: l.licenceClass, birthDate: l.birthDate, issueDate: l.issueDate, expiryDate: l.expiryDate, country: l.country ?? 'TR' }));
      setLoadError('');
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Ehliyet bilgisi yüklenemedi');
    } finally {
      setLoaded(true);
    }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  const [carSearch, setCarSearch] = useState<string | null>(null);
  // 12.20: opened from a car search (?from=/vehicles?...): offer the way back, same-site /vehicles paths only.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setCarSearch(carSearchReturnPath(new URLSearchParams(window.location.search).get('from'))); }, []);
  const [fromCart, setFromCart] = useState(false); // opened from the cart's licence refusal: lead back to it
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setFromCart(cameFromCart(new URLSearchParams(window.location.search).get('sonra'))); }, []);

  async function submit() {
    setMsg('');
    const found = licenceFormProblem(form);
    setProblem(found);
    const err = (found ? LICENCE_PROBLEM_TEXT[found.code] : null) ?? validateLicenceFiles(front, back)
      ?? (extra && !isLicenceImage(extra) ? 'Yalnızca JPEG veya PNG yükleyebilirsiniz.' : null);
    if (err) { setError(err); return; }
    if (!front || !back) return;
    setBusy(true);
    setError('');
    try {
      await driverLicenceApi.upload(form, front, back, isForeignCountry(form.country) ? extra : null);
      setFront(null);
      setBack(null);
      setExtra(null);
      setMsg('Ehliyetiniz yüklendi ve incelemeye alındı.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ehliyet yüklenemedi');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    // DECISIONS-3112 2.2: a rental waiting for this licence runs into its deadline; say so before deleting
    if (deleteLicenceWarning(licence) && !confirmDelete) { setConfirmDelete(true); return; }
    setConfirmDelete(false);
    setBusy(true);
    setProblem(null);
    setError('');
    setMsg('');
    try {
      await driverLicenceApi.remove();
      setLicence(null);
      setMsg('Ehliyet bilgileriniz silindi.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Silinemedi');
    } finally {
      setBusy(false);
    }
  }

  const tone = licence?.status === 'APPROVED' ? 'bg-success text-on-success' : licence?.status === 'REJECTED' ? 'bg-error text-on-error' : 'bg-warning-container text-on-warning-container';
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setForm(f => ({ ...f, [k]: e.target.value }));

  return (
    <div id="ehliyet" className="bg-surface-container-lowest rounded-2xl shadow-sm p-5 space-y-3">
      <h4 className="text-sm font-semibold text-on-surface">{t('Ehliyet')}</h4>
      {fromCart && <Link href="/cart" data-testid="licence-back-to-cart" className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline">{t(BACK_TO_CART_TEXT)}</Link>}
      {carSearch && <Link href={carSearch} data-testid="licence-back-to-search" className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline">{t('Araç aramanıza dönün')}</Link>}
      {!loaded && <p className="text-xs text-on-surface-variant">{t('Yükleniyor...')}</p>}
      {loadError && <p className="text-xs text-error">{t(loadError)}</p>}
      {licence && (
        <div className="space-y-1">
          <span className={`inline-block text-[10px] font-bold uppercase px-3 py-1 rounded-full ${tone}`}>{statusLabel(licence.status, t)}</span>
          <p className="text-sm text-on-surface">{t('{name} · {class} sınıfı · {country}', { name: licence.fullName, class: licenceClassLabel(licence.licenceClass, t), country: countryName(licence.country, t) })}</p>
          <p className="text-xs text-on-surface-variant">{t('Geçerlilik: {date}', { date: fmt(licence.expiryDate) })}</p>
          {licence.status === 'REJECTED' && licence.rejectReason && <p className="text-xs text-error">{t('Ehliyetiniz onaylanmadı: {reason}', { reason: licence.rejectReason })}</p>}
          {licence.status === 'PENDING' && <p className="text-xs text-on-surface-variant">{licence.nearestDeadline
            ? pendingOrderText(formatIstanbul(Date.parse(licence.nearestDeadline), t), t)
            : t('Ehliyetiniz inceleniyor. Alışına 24 saatten fazla kalan araçları şimdi kiralayabilirsiniz.')}</p>}
        </div>
      )}
      {loaded && !licence && !loadError && <p className="text-xs text-on-surface-variant">{t('Araç kiralamak için onaylı ehliyet gerekir. Ehliyetinizi yükleyin.')}</p>}

      <div className="space-y-3">
        <p className="text-xs font-medium text-on-surface">{licence ? t('Yeniden yükle') : t('Ehliyet bilgileri')}</p>
        <div className="space-y-1">
          <label htmlFor="lic-name" className="text-xs text-on-surface-variant">{t('Ad soyad (ehliyetteki gibi)')}</label>
          <input id="lic-name" value={form.fullName} onChange={set('fullName')} maxLength={200} className={INPUT}
            {...fieldErrorProps('lic-error', bad('fullName') && error ? t(error) : null)} />
        </div>
        <div className="space-y-1">
          <label htmlFor="lic-country" className="text-xs text-on-surface-variant">{t('Ehliyeti veren ülke')}</label>
          <select id="lic-country" value={form.country} className={INPUT}
            onChange={e => { const country = e.target.value; setForm(f => ({ ...f, country, licenceClass: licenceClassesFor(country).includes(f.licenceClass) ? f.licenceClass : 'B' })); }}>
            {LICENCE_COUNTRIES.map(c => <option key={c.code} value={c.code}>{t(c.name)}</option>)}
          </select>
        </div>
        {isForeignCountry(form.country) && (
          <p className="text-xs text-on-surface-variant" data-testid="licence-foreign-note">
            {t(FOREIGN_LICENCE_NOTE)}{' '}
            <a href={FOREIGN_LICENCE_SOURCE_URL} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline">{t(FOREIGN_LICENCE_SOURCE_LABEL)}</a>
          </p>
        )}
        <div className="space-y-1">
          <label htmlFor="lic-class" className="text-xs text-on-surface-variant">{t('Sınıf')}</label>
          <select id="lic-class" value={form.licenceClass} onChange={set('licenceClass')} className={INPUT}>
            {licenceClassesFor(form.country).map(c => <option key={c} value={c}>{licenceClassLabel(c, t)}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <DateField kind="birth" max={adultMax()} label={t('Doğum tarihi')} id="lic-birth" placeholder={t(LICENCE_DATE_PLACEHOLDER)} invalid={bad('birthDate')} errorId="lic-error" value={form.birthDate} onChange={v => set('birthDate')({ target: { value: v } })} />
        </div>
        <div className="space-y-1">
          <DateField kind="past" label={t('Veriliş tarihi')} id="lic-issue" placeholder={t(LICENCE_DATE_PLACEHOLDER)} invalid={bad('issueDate')} errorId="lic-error" value={form.issueDate} onChange={v => set('issueDate')({ target: { value: v } })} />
        </div>
        <div className="space-y-1">
          <DateField kind="expiry" label={t('Geçerlilik tarihi')} id="lic-expiry" placeholder={t(LICENCE_DATE_PLACEHOLDER)} invalid={bad('expiryDate')} errorId="lic-error" value={form.expiryDate} onChange={v => set('expiryDate')({ target: { value: v } })} />
        </div>
        <div className="space-y-1">
          <span className="text-xs text-on-surface-variant">{t('Ön yüz')}</span>
          <FileDrop label={t('Ön yüz')} value={front} onChange={setFront} disabled={busy} accept={IMAGE_JPG_PNG_ACCEPT} />
        </div>
        <div className="space-y-1">
          <span className="text-xs text-on-surface-variant">{t('Arka yüz')}</span>
          <FileDrop label={t('Arka yüz')} value={back} onChange={setBack} disabled={busy} accept={IMAGE_JPG_PNG_ACCEPT} />
        </div>
        {isForeignCountry(form.country) && (
          <div className="space-y-1">
            <span className="text-xs text-on-surface-variant">{t(LICENCE_EXTRA_FILE_LABEL)}</span>
            <FileDrop label={t(LICENCE_EXTRA_FILE_LABEL)} value={extra} onChange={setExtra} disabled={busy} accept={IMAGE_JPG_PNG_ACCEPT} />
          </div>
        )}
        <p className="text-sm text-on-surface-variant">{t(LICENCE_KVKK_NOTE)} {t(LICENCE_PARTNER_NOTE)} <Link href="/yasal/gizlilik" target="_blank" className="font-semibold text-primary underline">{t('Aydınlatma metni')}</Link></p>
        <FormError id="lic-error" message={error ? t(error) : error} attempt={attempt} className="text-xs text-error" />
        {msg && <p className="text-xs text-success">{t(msg)}</p>}
        <button onClick={submit} disabled={busy || !licenceDatesChosen(form)}
          className="w-full min-h-11 py-2 rounded-xl bg-primary text-on-primary text-sm font-medium shadow-sm active:scale-[0.98] transition-all disabled:opacity-50">
          {busy ? t('Yükleniyor...') : licence ? t('Yeniden yükle') : t('Ehliyeti yükle')}
        </button>
        {licence && confirmDelete && (
          <p role="alert" className="rounded-lg bg-warning-container px-3 py-2 text-xs text-on-warning-container" data-testid="licence-delete-warning">
            {deleteLicenceWarning(licence, t)}
          </p>
        )}
        {licence && (
          <button onClick={remove} disabled={busy}
            className="w-full min-h-11 py-2 rounded-xl bg-error-container text-on-error-container text-sm font-medium active:scale-[0.98] disabled:opacity-50">
            {confirmDelete ? t('Yine de sil') : t('Ehliyet bilgilerimi sil')}
          </button>
        )}
        {licence && confirmDelete && (
          <button type="button" onClick={() => setConfirmDelete(false)} className="w-full min-h-11 text-sm font-medium underline">{t('Vazgeç')}</button>
        )}
      </div>
    </div>
  );
}