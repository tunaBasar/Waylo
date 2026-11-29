'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  driverLicenceApi, statusLabel, validateLicenceFiles, validateLicenceForm, LICENCE_KVKK_NOTE,
  type DriverLicence,
} from '@/lib/licence';

const INPUT = 'w-full px-3 py-2 rounded-xl bg-surface-container-low text-on-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/30';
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
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    try {
      setLicence(await driverLicenceApi.get());
      setLoadError('');
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Ehliyet bilgisi yuklenemedi');
    } finally {
      setLoaded(true);
    }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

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
      setMsg('Ehliyetiniz yuklendi ve incelemeye alindi.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ehliyet yuklenemedi');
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

  const tone = licence?.status === 'APPROVED' ? 'bg-success text-on-success' : licence?.status === 'REJECTED' ? 'bg-error text-on-error' : 'bg-tertiary-container text-on-tertiary-container';
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setForm(f => ({ ...f, [k]: e.target.value }));

  return (
    <div id="ehliyet" className="bg-surface-container-lowest rounded-2xl shadow-sm p-5 space-y-3">
      <h4 className="text-sm font-semibold text-on-surface">Ehliyet</h4>
      {!loaded && <p className="text-xs text-on-surface-variant">Yukleniyor...</p>}
      {loadError && <p className="text-xs text-error">{loadError}</p>}
      {licence && (
        <div className="space-y-1">
          <span className={`inline-block text-[10px] font-bold uppercase px-3 py-1 rounded-full ${tone}`}>{statusLabel(licence.status)}</span>
          <p className="text-sm text-on-surface">{licence.fullName} · {licence.licenceClass} sinifi</p>
          <p className="text-xs text-on-surface-variant">Gecerlilik: {fmt(licence.expiryDate)}</p>
          {licence.status === 'REJECTED' && licence.rejectReason && <p className="text-xs text-error">Ehliyetiniz onaylanmadi: {licence.rejectReason}</p>}
          {licence.status === 'PENDING' && <p className="text-xs text-on-surface-variant">Ehliyetiniz inceleniyor. Onaydan sonra arac kiralayabilirsiniz.</p>}
        </div>
      )}
      {loaded && !licence && !loadError && <p className="text-xs text-on-surface-variant">Arac kiralamak icin onayli ehliyet gerekir. Ehliyetinizi yukleyin.</p>}

      <div className="space-y-3">
        <p className="text-xs font-medium text-on-surface">{licence ? 'Yeniden yukle' : 'Ehliyet bilgileri'}</p>
        <div className="space-y-1">
          <label htmlFor="lic-name" className="text-xs text-on-surface-variant">Ad soyad (ehliyetteki gibi)</label>
          <input id="lic-name" value={form.fullName} onChange={set('fullName')} maxLength={200} className={INPUT} />
        </div>
        <div className="space-y-1">
          <label htmlFor="lic-class" className="text-xs text-on-surface-variant">Sinif</label>
          <select id="lic-class" value={form.licenceClass} onChange={set('licenceClass')} className={INPUT}>
            <option value="B">B</option>
            <option value="BE">BE</option>
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="lic-birth" className="text-xs text-on-surface-variant">Dogum tarihi</label>
          <input id="lic-birth" type="date" value={form.birthDate} onChange={set('birthDate')} className={INPUT} />
        </div>
        <div className="space-y-1">
          <label htmlFor="lic-issue" className="text-xs text-on-surface-variant">Verilis tarihi</label>
          <input id="lic-issue" type="date" value={form.issueDate} onChange={set('issueDate')} className={INPUT} />
        </div>
        <div className="space-y-1">
          <label htmlFor="lic-expiry" className="text-xs text-on-surface-variant">Gecerlilik tarihi</label>
          <input id="lic-expiry" type="date" value={form.expiryDate} onChange={set('expiryDate')} className={INPUT} />
        </div>
        <div className="space-y-1">
          <label htmlFor="lic-front" className="text-xs text-on-surface-variant">On yuz fotografi (JPEG veya PNG)</label>
          <input id="lic-front" type="file" accept="image/jpeg,image/png" onChange={e => setFront(e.target.files?.[0] ?? null)} className="block w-full text-xs text-on-surface-variant" />
        </div>
        <div className="space-y-1">
          <label htmlFor="lic-back" className="text-xs text-on-surface-variant">Arka yuz fotografi (JPEG veya PNG)</label>
          <input id="lic-back" type="file" accept="image/jpeg,image/png" onChange={e => setBack(e.target.files?.[0] ?? null)} className="block w-full text-xs text-on-surface-variant" />
        </div>
        <p className="text-xs text-on-surface-variant">{LICENCE_KVKK_NOTE}</p>
        {error && <p className="text-xs text-error" role="alert">{error}</p>}
        {msg && <p className="text-xs text-success">{msg}</p>}
        <button onClick={submit} disabled={busy}
          className="w-full py-2 rounded-xl bg-primary text-on-primary text-sm font-medium shadow-sm active:scale-[0.98] transition-all disabled:opacity-50">
          {busy ? 'Yukleniyor...' : licence ? 'Yeniden yukle' : 'Ehliyeti yukle'}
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
