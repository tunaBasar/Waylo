'use client';

/**
 * TOUR-TRUST-CONTRACT 1 (D135): the compulsory package tour insurance as an agency document (1618 sayılı Kanun m.12):
 * insurer, policy number, valid from and until, file. Reviewed by Waylo like the TÜRSAB certificate. Partner text Turkish.
 */
import { useRef, useState } from 'react';
import { DateField } from '@/components/calendar/DateField';
import { FileDrop } from '@/components/FileDrop';
import { Button, Field, StatusPill, inputClass } from '@/components/partner/ui';
import { notifyDocumentsChanged } from '@/lib/documents-changed';
import { REQUIREMENT_STATE_LABEL, REQUIREMENT_STATE_TONE, canUploadFor, type RequirementState } from '@/lib/hotel-documents';
import { firstProblem } from '@/lib/form-gate';

export interface InsuranceUpload { file: File; policyNumber: string; insurer: string; validFrom: string; validUntil: string }

export function InsuranceUploadTile({ state, rejectReason, detail, onUpload }: {
  state: RequirementState; rejectReason?: string | null; detail?: string | null; onUpload: (u: InsuranceUpload) => Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [insurer, setInsurer] = useState('');
  const [policyNumber, setPolicyNumber] = useState('');
  const [validFrom, setValidFrom] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [forceOpen, setForceOpen] = useState(false);
  const inFlight = useRef(false);
  const open = canUploadFor(state) || forceOpen;
  const ready = !!file && insurer.trim().length >= 2 && policyNumber.trim().length > 0 && !!validFrom && !!validUntil;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || !file || inFlight.current) return;
    if (validUntil < validFrom) { setError('Bitiş tarihi başlangıçtan önce olamaz.'); return; }
    inFlight.current = true;
    setSaving(true);
    setError(null);
    try {
      await onUpload({ file, policyNumber: policyNumber.trim(), insurer: insurer.trim(), validFrom, validUntil });
      notifyDocumentsChanged();
      setFile(null); setInsurer(''); setPolicyNumber(''); setValidFrom(''); setValidUntil(''); setForceOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Poliçe yüklenemedi. Tekrar deneyin.');
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const title = 'Zorunlu paket tur sigortası';
  return (
    <li className="rounded-xl border border-outline-variant bg-surface-container-lowest p-4 md:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-on-surface">{title}</h3>
          <p className="mt-0.5 text-xs text-on-surface-variant">
            1618 sayılı Kanun m.12 gereği. Sigorta şirketi, poliçe numarası ve süresi tur sayfasında, sözleşmede ve rezervasyon belgesinde müşteriye gösterilir.
          </p>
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
            <Field label="Sigorta şirketi">
              <input className={inputClass} value={insurer} maxLength={120} disabled={saving} placeholder="Örnek: ABC Sigorta A.Ş."
                aria-label="Sigorta şirketi" onChange={e => setInsurer(e.target.value)} />
            </Field>
            <Field label="Poliçe numarası">
              <input className={inputClass} value={policyNumber} maxLength={100} disabled={saving} aria-label="Poliçe numarası"
                onChange={e => setPolicyNumber(e.target.value)} />
            </Field>
            <Field label="Başlangıç tarihi">
              <DateField kind="filter" ariaLabel="Poliçe başlangıç tarihi" value={validFrom} disabled={saving} onChange={setValidFrom} />
            </Field>
            <Field label="Bitiş tarihi">
              <DateField kind="expiry" ariaLabel="Poliçe bitiş tarihi" value={validUntil} disabled={saving} onChange={setValidUntil} />
            </Field>
          </div>
          {error && <p role="alert" className="text-xs text-error">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" icon="upload" disabled={saving} blocked={firstProblem([[file, 'Poliçe dosyasını seçin.'], [insurer.trim().length >= 2, 'Sigorta şirketinin adını yazın.'], [policyNumber.trim(), 'Poliçe numarasını yazın.'], [validFrom, 'Başlangıç tarihini girin.'], [validUntil, 'Bitiş tarihini girin.']])}>{saving ? 'Yükleniyor' : 'Yükle'}</Button>
            {forceOpen && !canUploadFor(state) && <Button type="button" variant="ghost" onClick={() => setForceOpen(false)}>Vazgeç</Button>}
          </div>
        </form>
      ) : (
        <div className="mt-3">
          <Button type="button" variant="ghost" icon="sync" onClick={() => setForceOpen(true)}>Yeni poliçe yükle</Button>
        </div>
      )}
    </li>
  );
}
