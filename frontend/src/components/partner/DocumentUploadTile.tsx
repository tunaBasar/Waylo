'use client';

import { taxNumberHint } from '@/lib/tax-number-hint';
import { TOURISM_NUMBER_HELP, tourismNumberProblem } from '@/lib/hotel-documents';
import { notifyDocumentsChanged } from '@/lib/documents-changed';
import { useRef, useState } from 'react';
import { DateField } from '@/components/calendar/DateField';
import { FileDrop } from '@/components/FileDrop';
import { Button, Field, StatusPill, inputClass } from '@/components/partner/ui';
import { REQUIREMENT_STATE_LABEL, REQUIREMENT_STATE_TONE, canUploadFor, type RequirementState } from '@/lib/hotel-documents';
import { firstProblem } from '@/lib/form-gate';

export interface TileUpload { file: File; documentNumber: string; validUntil: string | null }

/**
 * One required document: title, state, rejection reason and an upload form (file tile, document number and, where the
 * type needs it, the end date). Shared by the application wizard and the partner documents page. The caller does the
 * upload and reloads; an error it throws is shown under the form.
 */
export function DocumentUploadTile({ title, hint, state, rejectReason, detail, needsDate = false, dateOptional = false, onUpload, docType }: {
  /** Document type; TAX_CERTIFICATE gets the 11-digit hint at the number field. */
  docType?: string;
  title: string;
  hint?: string;
  state: RequirementState;
  rejectReason?: string | null;
  /** Small line under the title, for example the file name of the current document. */
  detail?: string | null;
  needsDate?: boolean;
  /** Shows the end date field without requiring it (hotel documents). */
  dateOptional?: boolean;
  onUpload: (upload: TileUpload) => Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [documentNumber, setDocumentNumber] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [forceOpen, setForceOpen] = useState(false);
  const inFlight = useRef(false);
  const open = canUploadFor(state) || forceOpen;
  const ready = !!file && documentNumber.trim().length > 0 && (!needsDate || validUntil.length > 0)
    && !(docType === 'TOURISM_CERTIFICATE' && tourismNumberProblem(documentNumber));
  // y8: "Yükle" is never silently inactive; this line says what is still missing
  const missing = [
    !file ? 'dosya' : null,
    !documentNumber.trim() ? 'numara' : docType === 'TOURISM_CERTIFICATE' && tourismNumberProblem(documentNumber) ? 'numaranın biçimi (yukarıda yazıyor)' : null,
    needsDate && !validUntil ? 'geçerlilik bitişi' : null,
  ].filter(Boolean).join(', ');
  const numberLabel = docType === 'TAX_CERTIFICATE' ? 'Vergi numarası (şahıs firmasında T.C. kimlik numarası)' : docType === 'TOURISM_CERTIFICATE' ? 'Belge numarası (yıl, numara, sınıf)' : 'Belge numarası';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || !file || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError(null);
    try {
      await onUpload({ file, documentNumber: documentNumber.trim(), validUntil: validUntil || null });
      notifyDocumentsChanged();
      setFile(null);
      setDocumentNumber('');
      setValidUntil('');
      setForceOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Belge yüklenemedi. Tekrar deneyin.');
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <li className="rounded-xl border border-outline-variant bg-surface-container-lowest p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-on-surface">{title}</h3>
          {hint && <p className="mt-0.5 text-xs text-on-surface-variant">{hint}</p>}
          {detail && <p className="mt-0.5 truncate num text-xs text-on-surface-variant">{detail}</p>}
        </div>
        <StatusPill tone={REQUIREMENT_STATE_TONE[state]}>{REQUIREMENT_STATE_LABEL[state]}</StatusPill>
      </div>
      {state === 'REJECTED' && rejectReason && (
        <p className="mt-2 rounded-lg bg-error-container px-3 py-2 text-xs text-on-error-container">Red sebebi: {rejectReason}</p>
      )}
      {open ? (
        <form onSubmit={submit} className="mt-3 space-y-3">
          <FileDrop label={title} value={file} onChange={setFile} disabled={saving} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={numberLabel}
              error={docType === 'TOURISM_CERTIFICATE' ? tourismNumberProblem(documentNumber) ?? undefined : undefined}
              hint={taxNumberHint(docType ?? '', documentNumber) ?? (docType === 'TOURISM_CERTIFICATE' ? TOURISM_NUMBER_HELP : docType === 'TAX_CERTIFICATE' ? 'Bu numara bir kez sorulur, ödeme bilgilerinde yeniden yazmanız gerekmez.' : undefined)}>
              <input className={inputClass} value={documentNumber} maxLength={100} disabled={saving} aria-label={`${numberLabel}: ${title}`}
                onChange={e => setDocumentNumber(e.target.value)} />
            </Field>
            {(needsDate || dateOptional) && (
              <Field label={needsDate ? 'Geçerlilik bitişi (zorunlu)' : 'Geçerlilik bitişi (isteğe bağlı)'}>
                <DateField kind="expiry" ariaLabel={needsDate ? 'Geçerlilik bitişi (zorunlu)' : 'Geçerlilik bitişi (isteğe bağlı)'} value={validUntil} disabled={saving} onChange={setValidUntil} />              </Field>
            )}
          </div>
          {error && <p role="alert" className="text-xs text-error">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" icon="upload" disabled={saving} blocked={firstProblem([[file, 'Belge dosyasını seçin.'], [documentNumber.trim(), 'Belge numarasını yazın.'], [!needsDate || validUntil, 'Geçerlilik bitiş tarihini girin.'], [!(docType === 'TOURISM_CERTIFICATE' && tourismNumberProblem(documentNumber)), tourismNumberProblem(documentNumber) || 'Belge numarası geçerli değil.']])}>{saving ? 'Yükleniyor' : 'Yükle'}</Button>
            {!saving && missing && <p role="status" className="self-center text-xs text-on-surface-variant">Yüklemek için eksik: {missing}</p>}
            {forceOpen && !canUploadFor(state) && (
              <Button type="button" variant="ghost" onClick={() => setForceOpen(false)}>Vazgeç</Button>
            )}
          </div>
        </form>
      ) : (
        <div className="mt-3">
          <Button type="button" variant="ghost" icon="sync" onClick={() => setForceOpen(true)}>Yeni belge yükle</Button>
        </div>
      )}
    </li>
  );
}
