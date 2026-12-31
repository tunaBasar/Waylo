'use client';

import { useT } from '@/lib/i18n-context';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { FormError, useFormError } from '@/lib/form-errors';
import { inputClass } from '@/components/partner/ui';
import {
  PASSENGER_COLUMNS_TEXT, PASSENGER_LIST_NOTE, bytesToBase64, passengerLine,
  type PassengerCheck, type PassengerView, type TravellerImport,
} from '@/lib/group-request';

/**
 * DECISIONS-3112-CONTRACT 7.4 passenger list of an accepted group request: CSV template, file or pasted rows, a check per
 * row before anything is stored, masked list. Customer and operations share it; only operations get the export.
 */
export function PassengerListPanel({ path, canUpload, templatePath, exportPath, importPath, onSaved }: {
  path: string;
  canUpload: boolean;
  templatePath?: string;
  /** Operations only: full CSV download. */
  exportPath?: string;
  /** Customer only: fill "Yolcularım" from the same list. */
  importPath?: string;
  onSaved?: () => void;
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
          {list.map(p => <li key={p.position}>{passengerLine(p, t)}</li>)}
        </ol>
      )}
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
