'use client';

import { useT } from '@/lib/i18n-context';
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type InputHTMLAttributes } from 'react';
import Link from 'next/link';
import { api, ApiError } from '@/lib/api';
import { FormError, useFormError } from '@/lib/form-errors';
import { inputClass } from '@/components/partner/ui';
import {
  PASSENGER_COLUMNS_TEXT, PASSENGER_LIST_NOTE, bytesToBase64, passengerLine, passengerName, roomGroups,
  type PassengerCheck, type PassengerOne, type PassengerView, type TravellerImport,
} from '@/lib/group-request';

/**
 * DECISIONS-3112-CONTRACT 7.4 passenger list of an accepted group request: CSV template, file or pasted rows, a check per
 * row before anything is stored, masked list. Customer and operations share it; only operations get the export.
 */
export function PassengerListPanel({ path, canUpload, templatePath, exportPath, importPath, onSaved, one, printHref }: {
  path: string;
  canUpload: boolean;
  templatePath?: string;
  /** Operations only: full CSV download. */
  exportPath?: string;
  /** Customer only: fill "Yolcularım" from the same list. */
  importPath?: string;
  onSaved?: () => void;
  /** D151 customer only: add one, remove one, change one room. */
  one?: { add: string; at: (position: number) => string; room: (position: number) => string };
  /** D151 the print pages (full names, rooms). */
  printHref?: (kind: 'ROOMS' | 'PASSENGERS') => string;
}) {
  const { t } = useT();
  const [list, setList] = useState<PassengerView[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [file, setFile] = useState<{ name: string; base64: string } | null>(null);
  const [check, setCheck] = useState<PassengerCheck | null>(null);
  const [imported, setImported] = useState<TravellerImport | null>(null);
  // The rows just saved, kept in this page's memory only (the server keeps them encrypted), so "Yolcularıma da ekle" works right after the save.
  const [savedBody, setSavedBody] = useState<{ contentBase64: string } | { text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const { error, attempt, setError } = useFormError();

  const load = useCallback(() => {
    api.get<PassengerView[]>(path).then(r => { setList(r.data ?? []); setListError(null); })
      .catch(e => setListError(e instanceof ApiError ? t(e.message) : t('Yolcu listesi yüklenemedi.')));
  }, [path, t]);
  useEffect(() => { load(); }, [load]);

  const changed = () => { load(); onSaved?.(); };

  const body = (dryRun: boolean) => (file ? { contentBase64: file.base64, dryRun } : { text, dryRun });

  const pick = async (f: File | undefined) => {
    setCheck(null);
    if (!f) { setFile(null); return; }
    if (f.size > 1_000_000) { setError(t('Dosya en fazla 1 MB olabilir.')); return; }
    setFile({ name: f.name, base64: bytesToBase64(new Uint8Array(await f.arrayBuffer())) });
  };

  const send = async (dryRun: boolean) => {
    if (busy) return;
    if (!file && !text.trim()) { setError(t('Bir dosya seçin ya da satırları yapıştırın.')); return; }
    setBusy(true);
    setError(null);
    try {
      const r = (await api.post<PassengerCheck>(path, body(dryRun))).data;
      setCheck(r);
      if (r.saved) { setSavedBody(file ? { contentBase64: file.base64 } : { text }); setImported(null); setText(''); setFile(null); if (fileRef.current) fileRef.current.value = ''; load(); onSaved?.(); }
      else if (r.fileErrors.length > 0 || r.rows.some(x => !x.ok)) setError(t('Listede hatalı satırlar var. Düzeltip yeniden yükleyin, hiçbir yolcu kaydedilmedi.'));
    } catch (e) {
      setError(e instanceof ApiError ? t(e.message) : t('Liste gönderilemedi. Bağlantınızı kontrol edip tekrar deneyin.'));
    } finally {
      setBusy(false);
    }
  };

  const importTravellers = async () => {
    if (!importPath || busy) return;
    const fresh = !!file || !!text.trim();
    if (!fresh && !savedBody) { setError(t('Bir dosya seçin ya da satırları yapıştırın.')); return; }
    setBusy(true);
    setError(null);
    try {
      setImported((await api.post<TravellerImport>(importPath, fresh ? body(false) : { ...savedBody, dryRun: false })).data);
    } catch (e) {
      setError(e instanceof ApiError ? t(e.message) : t('Yolcularım güncellenemedi.'));
    } finally {
      setBusy(false);
    }
  };

  const download = async (p: string, name: string) => {
    try {
      const blob = await api.getBlob(p);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof ApiError ? t(e.message) : t('Dosya indirilemedi.'));
    }
  };

  const wrong = check ? check.rows.filter(r => !r.ok) : [];

  return (
    <section className="space-y-3" aria-labelledby="passenger-list-title" data-testid="passenger-list">
      <h3 id="passenger-list-title" className="text-base font-semibold text-on-surface">{t('Yolcu listesi')}</h3>
      <p className="text-sm text-on-surface-variant">{t(PASSENGER_LIST_NOTE)}</p>
      {listError && <p role="alert" className="text-sm text-error">{listError}</p>}
      {list && list.length > 0 && (
        <ol className="list-decimal space-y-1 rounded-xl bg-surface-container p-3 pl-8 text-sm text-on-surface" data-testid="passenger-rows">
          {list.map(p => (
            <li key={p.position} className="break-words">
              {passengerLine(p, t)}{p.room ? `, ${t('Oda {room}', { room: p.room })}` : ''}
              {one && canUpload && <OneActions p={p} one={one} busy={busy} onDone={changed} onError={setError} />}
            </li>
          ))}
        </ol>
      )}
      {list && list.length > 0 && <RoomOverview list={list} />}
      {printHref && list && list.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <Link href={printHref('ROOMS')} data-testid="print-rooms"
            className="inline-flex min-h-11 items-center rounded-xl border border-outline px-4 text-sm font-semibold text-on-surface hover:bg-surface-container active:bg-surface-container-high">
            {t('Oda listesini yazdır')}
          </Link>
          <Link href={printHref('PASSENGERS')} data-testid="print-passengers"
            className="inline-flex min-h-11 items-center rounded-xl border border-outline px-4 text-sm font-semibold text-on-surface hover:bg-surface-container active:bg-surface-container-high">
            {t('Yolcu listesini yazdır')}
          </Link>
        </div>
      )}
      {one && canUpload && list && list.length > 0 && <AddOne path={one.add} onDone={changed} />}
      {list && list.length === 0 && <p className="text-sm text-on-surface-variant">{t('Henüz yolcu listesi yüklenmedi.')}</p>}
      <div className="flex flex-wrap gap-2">
        {templatePath && (
          <button type="button" onClick={() => void download(templatePath, 'yolcu-listesi-sablonu.csv')}
            className="min-h-11 rounded-xl border border-outline px-4 text-sm font-semibold text-on-surface hover:bg-surface-container active:bg-surface-container-high">
            {t('Şablonu indir')}
          </button>
        )}
        {exportPath && list && list.length > 0 && (
          <button type="button" onClick={() => void download(exportPath, 'grup-yolculari.csv')} data-testid="passenger-export"
            className="min-h-11 rounded-xl border border-outline px-4 text-sm font-semibold text-on-surface hover:bg-surface-container active:bg-surface-container-high">
            {t('Tam listeyi indir (CSV)')}
          </button>
        )}
      </div>
      {canUpload && (
        <form onSubmit={e => { e.preventDefault(); void send(false); }} className="space-y-2 rounded-xl border border-outline-variant/60 p-3">
          <p className="text-xs text-on-surface-variant">{t(PASSENGER_COLUMNS_TEXT)}</p>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-on-surface-variant">{t('CSV dosyası')}</span>
            <input ref={fileRef} type="file" accept=".csv,.txt,text/csv,text/plain" onChange={e => void pick(e.target.files?.[0])}
              className="block min-h-11 w-full text-sm" data-testid="passenger-file" />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-on-surface-variant">{t('ya da satırları yapıştırın (başlık satırıyla)')}</span>
            <textarea value={text} onChange={e => { setText(e.target.value); setCheck(null); }} rows={5} disabled={!!file}
              className={`${inputClass} font-mono`} data-testid="passenger-text" spellCheck={false} />
          </label>
          {check && wrong.length > 0 && (
            <ul className="space-y-1 rounded-lg bg-error-container p-2 text-xs text-on-error-container" data-testid="passenger-row-errors">
              {wrong.map(r => <li key={r.line}>{t('{line}. satır: {errors}', { line: r.line, errors: r.errors.map(x => t(x)).join(' ') })}</li>)}
            </ul>
          )}
          {check && check.fileErrors.length > 0 && (
            <ul className="space-y-1 rounded-lg bg-error-container p-2 text-xs text-on-error-container">
              {check.fileErrors.map(x => <li key={x}>{t(x)}</li>)}
            </ul>
          )}
          {check && !check.saved && wrong.length === 0 && check.fileErrors.length === 0 && (
            <p role="status" className="text-xs text-on-surface-variant">{t('{count} yolcu kontrol edildi, hata yok. Kaydedebilirsiniz.', { count: check.count })}</p>
          )}
          {check?.saved && <p role="status" className="text-xs text-on-surface-variant" data-testid="passenger-saved">{t('{count} yolcu kaydedildi.', { count: check.count })}</p>}
          {imported && (
            <p role="status" className="text-xs text-on-surface-variant">
              {t('Yolcularım: {count} kişi eklendi.', { count: imported.added })}{imported.duplicates ? ` ${t('{count} kişi zaten kayıtlıydı.', { count: imported.duplicates })}` : ''}{imported.overLimit ? ` ${t('{count} kişi 20 kişilik sınır nedeniyle eklenmedi.', { count: imported.overLimit })}` : ''}
            </p>
          )}
          <FormError message={error} attempt={attempt} className="text-xs text-error" />
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void send(true)} data-testid="passenger-check"
              className="min-h-11 rounded-xl border border-outline px-4 text-sm font-semibold text-on-surface hover:bg-surface-container active:bg-surface-container-high disabled:opacity-50">
              {t('Kontrol et')}
            </button>
            <button type="submit" disabled={busy} data-testid="passenger-save"
              className="min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary active:opacity-90 disabled:opacity-50">
              {list && list.length > 0 ? t('Listeyi değiştir') : t('Listeyi kaydet')}
            </button>
            {importPath && (
              <button type="button" disabled={busy} onClick={() => void importTravellers()}
                className="min-h-11 rounded-xl px-3 text-sm font-semibold text-primary hover:bg-surface-container active:bg-surface-container-high disabled:opacity-50">
                {!file && !text.trim() && savedBody ? t('Kaydedilen yolcuları Yolcularıma da ekle') : t('Yolcularıma da ekle')}
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}

/** D151 rooms with how many people are in each (names shortened) and who has no room yet. */
function RoomOverview({ list }: { list: PassengerView[] }) {
  const { t } = useT();
  const { rooms, noRoom } = roomGroups(list);
  if (rooms.length === 0) return null;
  return (
    <div className="space-y-2 rounded-xl border border-outline-variant/40 p-3 text-sm" data-testid="room-overview">
      <h4 className="font-semibold text-on-surface">{t('Odalar ({count})', { count: rooms.length })}</h4>
      <ul className="space-y-1">
        {rooms.map(g => (
          <li key={g.room} className="break-words">
            <span className="font-medium">{t('Oda {room}', { room: g.room })}</span>: {t('{count} kişi', { count: g.people.length })} ({g.people.map(passengerName).join(', ')})
          </li>
        ))}
      </ul>
      {noRoom.length > 0 && (
        <p className="break-words text-on-surface-variant" data-testid="no-room">
          {t('Henüz odası olmayan {count} kişi: {names}', { count: noRoom.length, names: noRoom.map(passengerName).join(', ') })}
        </p>
      )}
    </div>
  );
}

function OneActions({ p, one, busy, onDone, onError }: {
  p: PassengerView; one: { at: (n: number) => string; room: (n: number) => string }; busy: boolean; onDone: () => void;
  onError: (m: string | null) => void;
}) {
  const { t } = useT();
  const [room, setRoom] = useState(p.room ?? '');
  const [confirm, setConfirm] = useState(false);
  const [working, setWorking] = useState(false);
  const run = async (f: () => Promise<unknown>) => {
    if (working || busy) return;
    setWorking(true);
    onError(null);
    try { await f(); onDone(); setConfirm(false); }
    catch (e) { onError(e instanceof ApiError ? t(e.message) : t('Değişiklik kaydedilemedi. Bağlantınızı kontrol edip tekrar deneyin.')); }
    finally { setWorking(false); }
  };
  return (
    <span className="mt-1 flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-1">
        <span className="text-xs text-on-surface-variant">{t('Oda')}</span>
        <input value={room} onChange={e => setRoom(e.target.value)} maxLength={12} className={`${inputClass} w-24`}
          aria-label={t('{name} için oda', { name: passengerName(p) })} />
      </label>
      {(room.trim() || '') !== (p.room ?? '') && (
        <button type="button" disabled={working} onClick={() => void run(() => api.put(one.room(p.position), { room: room.trim() }))}
          className="min-h-11 rounded-xl px-3 text-sm font-semibold text-primary hover:bg-surface-container disabled:opacity-50">{t('Odayı kaydet')}</button>
      )}
      {!confirm && (
        <button type="button" disabled={working} onClick={() => setConfirm(true)}
          className="min-h-11 rounded-xl px-3 text-sm font-semibold text-error hover:bg-error-container disabled:opacity-50">{t('Listeden çıkar')}</button>
      )}
      {confirm && (
        <>
          <span className="text-xs">{t('{name} listeden çıkarılsın mı?', { name: passengerName(p) })}</span>
          <button type="button" disabled={working} onClick={() => void run(() => api.del(one.at(p.position)))}
            className="min-h-11 rounded-xl bg-error px-3 text-sm font-semibold text-on-error disabled:opacity-50">{t('Evet, çıkar')}</button>
          <button type="button" onClick={() => setConfirm(false)}
            className="min-h-11 rounded-xl px-3 text-sm font-semibold text-primary hover:bg-surface-container">{t('Vazgeç')}</button>
        </>
      )}
    </span>
  );
}

const EMPTY_ONE: PassengerOne = { firstName: '', lastName: '', birthDate: '', gender: '', tckn: '', passport: '', nationality: '', room: '' };

/** D151 one person added with the same checks as a CSV row. */
function AddOne({ path, onDone }: { path: string; onDone: () => void }) {
  const { t } = useT();
  const [f, setF] = useState<PassengerOne>(EMPTY_ONE);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const set = (k: keyof PassengerOne) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setF({ ...f, [k]: e.target.value }); setDone(false); };
  const send = async () => {
    if (busy) return;
    setBusy(true);
    setErrors([]);
    try {
      const r = (await api.post<PassengerCheck>(path, f)).data;
      if (r.saved) { setF(EMPTY_ONE); setDone(true); onDone(); }
      else setErrors([...r.fileErrors, ...r.rows.flatMap(x => x.errors)]);
    } catch (e) {
      setErrors([e instanceof ApiError ? e.message : 'Kişi eklenemedi. Bağlantınızı kontrol edip tekrar deneyin.']);
    } finally {
      setBusy(false);
    }
  };
  const field = (k: keyof PassengerOne, label: string, extra?: InputHTMLAttributes<HTMLInputElement>) => (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-on-surface-variant">{t(label)}</span>
      <input value={f[k]} onChange={set(k)} className={inputClass} {...extra} />
    </label>
  );
  return (
    <details className="rounded-xl border border-outline-variant/60 p-3" data-testid="passenger-add-one">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-on-surface">{t('Bir kişi ekle')}</summary>
      <form onSubmit={e => { e.preventDefault(); void send(); }} className="grid grid-cols-1 gap-2 pt-2 sm:grid-cols-2">
        {field('firstName', 'Ad', { autoComplete: 'off' })}
        {field('lastName', 'Soyad', { autoComplete: 'off' })}
        {field('birthDate', 'Doğum tarihi (gg.aa.yyyy)', { inputMode: 'numeric', placeholder: '14.05.2010' })}
        <label className="block space-y-1">
          <span className="text-xs font-medium text-on-surface-variant">{t('Cinsiyet')}</span>
          <select value={f.gender} onChange={set('gender')} className={inputClass}>
            <option value="">{t('Seçin')}</option>
            <option value="K">{t('Kadın')}</option>
            <option value="E">{t('Erkek')}</option>
          </select>
        </label>
        {field('tckn', 'T.C. kimlik no', { inputMode: 'numeric', autoComplete: 'off' })}
        {field('passport', 'ya da Pasaport no', { autoComplete: 'off' })}
        {field('nationality', 'Uyruk (pasaportta iki harf, ör. DE)', { maxLength: 2 })}
        {field('room', 'Oda (isteğe bağlı)', { maxLength: 12 })}
        {errors.length > 0 && (
          <ul role="alert" className="space-y-1 rounded-lg bg-error-container p-2 text-xs text-on-error-container sm:col-span-2">
            {errors.map(x => <li key={x}>{t(x)}</li>)}
          </ul>
        )}
        {done && <p role="status" className="text-xs text-on-surface-variant sm:col-span-2">{t('Kişi listeye eklendi.')}</p>}
        <div className="sm:col-span-2">
          <button type="submit" disabled={busy} data-testid="passenger-add-save"
            className="min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary active:opacity-90 disabled:opacity-50">{t('Kişiyi ekle')}</button>
        </div>
      </form>
    </details>
  );
}
