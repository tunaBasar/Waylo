'use client';

/**
 * Admin review dialogs (PERSONA-FIXES-CONTRACT 5.4, 5.5, 5.7): a reason dialog for a rejection, a return or taking an
 * approval back, and a preview that shows a PDF or an image inside the page (no new tab, so no popup blocker).
 */
import { useEffect, useId, useState } from 'react';
import { Button, Field, focusRing, inputClass } from '@/components/panel';
import { REJECT_REASON_MIN, previewKind, reasonValid } from '@/lib/admin-review';

function Modal({ title, children, onClose, wide }: { title: string; children: React.ReactNode; onClose: () => void; wide?: boolean }) {
  const id = useId();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-4" role="dialog" aria-modal="true" aria-labelledby={id}>
      <div className={`flex max-h-[92vh] w-full flex-col gap-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-5 ${wide ? 'max-w-5xl' : 'max-w-md'}`}>
        <div className="flex items-center justify-between gap-3">
          <h3 id={id} className="font-semibold text-on-surface">{title}</h3>
          <button type="button" aria-label="Kapat" onClick={onClose}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface-container-low active:bg-surface-container ${focusRing}`}>
            <span className="material-symbols-outlined" aria-hidden="true">close</span>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Asks for the reason before anything is sent. The reason is shown to the applicant. */
export function ReasonDialog({ title, text, confirmLabel, busy, min = REJECT_REASON_MIN, max = 500, onClose, onConfirm }: {
  title: string; text?: string; confirmLabel: string; busy: boolean; min?: number; max?: number;
  onClose: () => void; onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const ok = reasonValid(reason, min, max);
  return (
    <Modal title={title} onClose={onClose}>
      {text && <p className="text-sm text-on-surface-variant">{text}</p>}
      <form className="space-y-3" onSubmit={e => { e.preventDefault(); if (ok && !busy) onConfirm(reason.trim()); }}>
        <Field label="Gerekçe" hint={`${min} ile ${max} karakter. Gerekçe başvuru sahibine gösterilir.`}>
          <textarea className={inputClass} rows={4} maxLength={max} value={reason} autoFocus onChange={e => setReason(e.target.value)} />
        </Field>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Vazgeç</Button>
          <Button type="submit" variant="danger" disabled={busy || !ok}>{busy ? 'Gönderiliyor...' : confirmLabel}</Button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * Loads the file with the admin token and shows it inside the dialog: PDF in an iframe, images large. Other types
 * get a download link. The object URL is released when the dialog closes.
 */
export function DocumentPreviewDialog({ title, fileName, load, onClose }: {
  title: string; fileName?: string | null; load: () => Promise<Blob>; onClose: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [type, setType] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let created: string | null = null;
    load()
      .then(blob => {
        if (cancelled) return;
        // the frame shows a PDF only with the PDF type on the blob (a file named .pdf from a generic download type)
        const pdf = previewKind(blob.type, fileName) === 'pdf' && blob.type !== 'application/pdf';
        const shown = pdf ? new Blob([blob], { type: 'application/pdf' }) : blob;
        created = URL.createObjectURL(shown);
        setType(shown.type);
        setUrl(created);
      })
      .catch(e => { if (!cancelled) setError(e instanceof Error && e.message ? e.message : 'Belge açılamadı.'); });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [load, fileName]);

  const kind = previewKind(type, fileName);
  // a browser without a PDF viewer (headless test browsers, some phones) leaves the frame empty: say so instead
  const noPdfViewer = typeof navigator !== 'undefined' && (navigator as Navigator & { pdfViewerEnabled?: boolean }).pdfViewerEnabled === false;
  return (
    <Modal title={title} onClose={onClose} wide>
      {error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
      {!error && !url && <p className="py-12 text-center text-sm text-on-surface-variant">Belge yükleniyor...</p>}
      {url && kind === 'pdf' && !noPdfViewer && (
        <iframe title={title} src={url} className="h-[75vh] w-full rounded-lg border border-outline-variant bg-surface" />
      )}
      {url && kind === 'pdf' && (
        <p className="text-sm text-on-surface-variant" data-testid="pdf-fallback">
          {noPdfViewer ? 'Bu tarayıcı PDF dosyalarını sayfada gösteremiyor. ' : 'Belge yukarıda görünmüyorsa '}
          <a href={url} download={fileName || 'belge.pdf'} className="font-semibold text-primary underline hover:no-underline">belgeyi indirip açın</a>.
        </p>
      )}
      {url && kind === 'image' && (
        <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto">
          {/* eslint-disable-next-line @next/next/no-img-element -- blob URL of a private file, next/image cannot load it */}
          <img src={url} alt={title} className="max-h-[75vh] w-auto max-w-full rounded-lg object-contain" />
        </div>
      )}
      {url && kind === 'other' && (
        <p className="text-sm text-on-surface-variant">Bu dosya türü sayfada gösterilemiyor.</p>
      )}
      {url && (
        <div className="flex justify-end">
          <a href={url} download={fileName || 'belge'}
            className={`inline-flex min-h-11 items-center gap-1 rounded-full px-4 text-sm font-semibold text-primary hover:bg-surface-container-low ${focusRing}`}>
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">download</span>İndir
          </a>
        </div>
      )}
    </Modal>
  );
}
