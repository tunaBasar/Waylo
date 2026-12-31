'use client';

import { DateField } from '@/components/calendar/DateField';
import { shiftYears } from '@/components/calendar/calendar-utils';
import { FormError, fieldErrorProps, useFormError } from '@/lib/form-errors';

import { FileDrop } from '@/components/FileDrop';
import { IMAGE_JPG_PNG_ACCEPT } from '@/lib/file-drop';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { carSearchReturnPath } from '@/lib/car-search';
import {
  driverLicenceApi, licenceDatesChosen, statusLabel, validateLicenceFiles, validateLicenceForm, LICENCE_DATE_PLACEHOLDER, LICENCE_DATES_MISSING, LICENCE_KVKK_NOTE,
  type DriverLicence,
} from '@/lib/licence';

const INPUT = 'w-full px-3 py-2 rounded-xl bg-surface-container-low text-on-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/30';
/** The oldest birth day that is still 18 or older today. */
const adultMax = () => shiftYears(new Date().toLocaleDateString('sv-SE'), -18);
const EMPTY = { fullName: '', licenceClass: 'B', birthDate: '', issueDate: '', expiryDate: '' };

function fmt(iso: string) {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}.${m}.${y}` : iso;
}

export function LicenceSection() {
  const [licence, setLicence] = useState<DriverLicence | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState(EMPTY);
  const [front, setFront] = useState<File | null>(null);
  const [back, setBack] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const { error, attempt, setError } = useFormError();
  const [msg, setMsg] = useState('');
  const dateBad = (re: RegExp) => re.test(error);

  const load = useCallback(async () => {
    try {
      setLicence(await driverLicenceApi.get());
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

  async function submit() {
    setMsg('');
    const err = validateLicenceForm(form) ?? validateLicenceFiles(front, back);
    if (err) { setError(err); return; }
    if (!front || !back) return;
    setBusy(true);
    setError('');
    try {
      await driverLicenceApi.upload(form, front, back);
      setFront(null);
      setBack(null);
      setMsg('Ehliyetiniz yüklendi ve incelemeye alındı.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ehliyet yüklenemedi');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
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
      <h4 className="text-sm font-semibold text-on-surface">Ehliyet</h4>
      {carSearch && <Link href={carSearch} data-testid="licence-back-to-search" className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline">Araç aramanıza dönün</Link>}
      {!loaded && <p className="text-xs text-on-surface-variant">Yükleniyor...</p>}
      {loadError && <p className="text-xs text-error">{loadError}</p>}
      {licence && (
        <div className="space-y-1">
          <span className={`inline-block text-[10px] font-bold uppercase px-3 py-1 rounded-full ${tone}`}>{statusLabel(licence.status)}</span>
          <p className="text-sm text-on-surface">{licence.fullName} · {licence.licenceClass} sınıfı</p>
          <p className="text-xs text-on-surface-variant">Geçerlilik: {fmt(licence.expiryDate)}</p>
          {licence.status === 'REJECTED' && licence.rejectReason && <p className="text-xs text-error">Ehliyetiniz onaylanmadı: {licence.rejectReason}</p>}
          {licence.status === 'PENDING' && <p className="text-xs text-on-surface-variant">Ehliyetiniz inceleniyor. Onaydan sonra araç kiralayabilirsiniz.</p>}
        </div>
      )}
      {loaded && !licence && !loadError && <p className="text-xs text-on-surface-variant">Araç kiralamak için onaylı ehliyet gerekir. Ehliyetinizi yükleyin.</p>}

      <div className="space-y-3">
        <p className="text-xs font-medium text-on-surface">{licence ? 'Yeniden yükle' : 'Ehliyet bilgileri'}</p>
        <div className="space-y-1">
          <label htmlFor="lic-name" className="text-xs text-on-surface-variant">Ad soyad (ehliyetteki gibi)</label>
          <input id="lic-name" value={form.fullName} onChange={set('fullName')} maxLength={200} className={INPUT}
            {...fieldErrorProps('lic-error', /^Ad soyad/.test(error) ? error : null)} />
        </div>
        <div className="space-y-1">
          <label htmlFor="lic-class" className="text-xs text-on-surface-variant">Sınıf</label>
          <select id="lic-class" value={form.licenceClass} onChange={set('licenceClass')} className={INPUT}>
            <option value="B">B</option>
            <option value="BE">BE</option>
          </select>
        </div>
        <div className="space-y-1">
          <DateField kind="birth" max={adultMax()} label="Doğum tarihi" id="lic-birth" placeholder={LICENCE_DATE_PLACEHOLDER} invalid={dateBad(/18|tarihler/) || (error === LICENCE_DATES_MISSING && !form.birthDate)} errorId="lic-error" value={form.birthDate} onChange={v => set('birthDate')({ target: { value: v } })} />
        </div>
        <div className="space-y-1">
          <DateField kind="past" label="Veriliş tarihi" id="lic-issue" placeholder={LICENCE_DATE_PLACEHOLDER} invalid={dateBad(/^Veriliş|tarihler/) || (error === LICENCE_DATES_MISSING && !form.issueDate)} errorId="lic-error" value={form.issueDate} onChange={v => set('issueDate')({ target: { value: v } })} />
        </div>
        <div className="space-y-1">
          <DateField kind="expiry" label="Geçerlilik tarihi" id="lic-expiry" placeholder={LICENCE_DATE_PLACEHOLDER} invalid={dateBad(/^Geçerlilik|tarihler/) || (error === LICENCE_DATES_MISSING && !form.expiryDate)} errorId="lic-error" value={form.expiryDate} onChange={v => set('expiryDate')({ target: { value: v } })} />
        </div>
        <div className="space-y-1">
          <span className="text-xs text-on-surface-variant">Ön yüz</span>
          <FileDrop label="Ön yüz" value={front} onChange={setFront} disabled={busy} accept={IMAGE_JPG_PNG_ACCEPT} />
        </div>
        <div className="space-y-1">
          <span className="text-xs text-on-surface-variant">Arka yüz</span>
          <FileDrop label="Arka yüz" value={back} onChange={setBack} disabled={busy} accept={IMAGE_JPG_PNG_ACCEPT} />
        </div>
        <p className="text-sm text-on-surface-variant">{LICENCE_KVKK_NOTE}</p>
        <FormError id="lic-error" message={error} attempt={attempt} className="text-xs text-error" />
        {msg && <p className="text-xs text-success">{msg}</p>}
        <button onClick={submit} disabled={busy || !licenceDatesChosen(form)}
          className="w-full min-h-11 py-2 rounded-xl bg-primary text-on-primary text-sm font-medium shadow-sm active:scale-[0.98] transition-all disabled:opacity-50">
          {busy ? 'Yükleniyor...' : licence ? 'Yeniden yükle' : 'Ehliyeti yükle'}
        </button>
        {licence && (
          <button onClick={remove} disabled={busy}
            className="w-full py-2 rounded-xl bg-error-container text-on-error-container text-sm font-medium disabled:opacity-50">
            Ehliyet bilgilerimi sil
          </button>
        )}
      </div>
    </div>
  );
}