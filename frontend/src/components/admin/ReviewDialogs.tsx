'use client';

/**
 * Admin review dialogs (PERSONA-FIXES-CONTRACT 5.4, 5.5, 5.7): a reason dialog for a rejection, a return or taking an
 * approval back, and a preview that shows a PDF or an image inside the page (no new tab, so no popup blocker).
 */
import { useEffect, useId, useRef, useState } from 'react';
import { Button, Field, focusRing, inputClass } from '@/components/panel';
import { REJECT_REASON_MIN, previewKind, reasonValid } from '@/lib/admin-review';
import { peekPdf, type PdfPeek } from '@/lib/pdf-peek';
import { DocumentCheckList } from '@/components/admin/DocumentCheck';
import { DOCUMENT_CHECK_MISSING_TEXT, firstUntickedRow, type DocumentCheckRow } from '@/lib/document-check';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])';

/**
 * a11y round 2 (F3): the focus moves into the dialog on open, Tab and Shift+Tab stay inside, Escape closes, and the
 * focus goes back to the element that opened it.
 */
function Modal({ title, children, onClose, wide }: { title: string; children: React.ReactNode; onClose: () => void; wide?: boolean }) {
  const id = useId();
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const first = box.current?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
    return () => { if (opener && document.contains(opener)) opener.focus(); };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { onClose(); return; }
      if (e.key !== 'Tab' || !box.current) return;
      const all = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => el.offsetParent !== null || el.tagName === 'IFRAME');
      if (all.length === 0) return;
      const [a, z] = [all[0], all[all.length - 1]];
      if (e.shiftKey && (document.activeElement === a || !box.current.contains(document.activeElement))) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && (document.activeElement === z || !box.current.contains(document.activeElement))) { e.preventDefault(); a.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div ref={box} className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-4" role="dialog" aria-modal="true" aria-labelledby={id}>
      <div className={`flex max-h-[92vh] w-full flex-col gap-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-5 ${wide ? 'max-w-6xl' : 'max-w-md'}`}>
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
export function ReasonDialog({ title, text, confirmLabel, busy, min = REJECT_REASON_MIN, max = 500, onClose, onConfirm, presets }: {
  title: string; text?: string; confirmLabel: string; busy: boolean; min?: number; max?: number;
  /** w1-operasyon-5 (6): ready reasons as buttons, they fill the text, which stays editable. */
  presets?: string[];
  onClose: () => void; onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const ok = reasonValid(reason, min, max);
  return (
    <Modal title={title} onClose={onClose}>
      {text && <p className="text-sm text-on-surface-variant">{text}</p>}
      <form className="space-y-3" onSubmit={e => { e.preventDefault(); if (ok && !busy) onConfirm(reason.trim()); }}>
        {presets && presets.length > 0 && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Hazır gerekçeler" data-testid="reject-presets">
            {presets.map(p => (
              <button key={p} type="button" onClick={() => setReason(p)}
                className={`min-h-11 rounded-full border border-outline-variant px-3 text-left text-sm text-on-surface hover:bg-surface-container-low ${focusRing}`}>{p}</button>
            ))}
          </div>
        )}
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

/** One typed fact of the application shown beside the file, e.g. "Belge no" or "Vergi no". */
export interface PreviewFact { label: string; value: React.ReactNode }

const ZOOMS = [1, 1.5, 2, 3] as const;

/** An image that fits the frame and zooms in steps (click or the buttons); scrolls when larger than the frame. */
function ZoomImage({ src, alt }: { src: string; alt: string }) {
  const [zoom, setZoom] = useState(0);
  const z = ZOOMS[zoom];
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center justify-end gap-1" role="group" aria-label="Yakınlaştırma">
        <button type="button" aria-label="Uzaklaştır" disabled={zoom === 0} onClick={() => setZoom(zoom - 1)}
          className={`flex h-11 w-11 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container-low disabled:opacity-40 ${focusRing}`}>
          <span className="material-symbols-outlined" aria-hidden="true">zoom_out</span>
        </button>
        <span className="num w-12 text-center text-sm text-on-surface-variant" aria-live="polite">%{z * 100}</span>
        <button type="button" aria-label="Yakınlaştır" disabled={zoom === ZOOMS.length - 1} onClick={() => setZoom(zoom + 1)}
          className={`flex h-11 w-11 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container-low disabled:opacity-40 ${focusRing}`}>
          <span className="material-symbols-outlined" aria-hidden="true">zoom_in</span>
        </button>
      </div>
      {/* F4: a zoomed picture scrolls, so the frame takes the focus and the arrow keys move it */}
      <div className="h-[70vh] overflow-auto rounded-lg border border-outline-variant bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" data-testid="preview-image-frame"
        tabIndex={0} role="region" aria-label={`${alt}, %${z * 100}. Ok tuşlarıyla kaydırın.`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- blob URL of a private file, next/image cannot load it */}
        <img src={src} alt={alt} onClick={() => setZoom((zoom + 1) % ZOOMS.length)} data-testid="preview-image"
          style={z === 1 ? undefined : { width: `${z * 100}%`, maxWidth: 'none', maxHeight: 'none' }}
          className={`${z === 1 ? 'mx-auto max-h-full max-w-full object-contain cursor-zoom-in' : 'cursor-zoom-out'} rounded-lg`} />
      </div>
    </div>
  );
}

/**
 * Loads the file with the admin token and shows it inside the dialog (hog 01.01.2027): PDF in the browser viewer, images
 * with zoom, next to the typed data of the application and the decision buttons, so the employee decides without
 * leaving the page. A browser without a PDF viewer gets the text and the scanned image read from the file, and a PDF
 * without any page says so instead of an empty frame. The object URLs are released when the dialog closes.
 * The PDF frame is not sandboxed: Chrome and Firefox do not run their PDF viewer in a sandboxed frame. The URL is a
 * blob of our own origin with the PDF type, so nothing from the file runs in the page.
 */
export function DocumentPreviewDialog({ title, fileName, load, onClose, facts, actions, checks }: {
  title: string; fileName?: string | null; load: () => Promise<Blob>; onClose: () => void;
  facts?: PreviewFact[];
  /** A function gets `ready()`: true when every check row is ticked, else it names and focuses the first one. */
  actions?: React.ReactNode | ((ready: () => boolean) => React.ReactNode);
  /** w1-operasyon-5 (6): what the application says, ticked by the employee before the approval. */
  checks?: DocumentCheckRow[];
}) {
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [checkMsg, setCheckMsg] = useState<string | null>(null);
  const checkId = useId().replace(/:/g, '');
  const ready = () => {
    const miss = checks ? firstUntickedRow(checks, ticked) : null;
    if (!miss) { setCheckMsg(null); return true; }
    setCheckMsg(DOCUMENT_CHECK_MISSING_TEXT.replace('{label}', miss.label));
    document.getElementById(`${checkId}-${miss.key}`)?.focus();
    return false;
  };
  const shownActions = typeof actions === 'function' ? actions(ready) : actions;
  const [url, setUrl] = useState<string | null>(null);
  const [type, setType] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [peek, setPeek] = useState<PdfPeek | null>(null);
  const [scanUrl, setScanUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const created: string[] = [];
    load()
      .then(async blob => {
        if (cancelled) return;
        // the frame shows a PDF only with the PDF type on the blob (a file named .pdf from a generic download type)
        const pdf = previewKind(blob.type, fileName) === 'pdf';
        const shown = pdf && blob.type !== 'application/pdf' ? new Blob([blob], { type: 'application/pdf' }) : blob;
        if (pdf) {
          const p = await peekPdf(new Uint8Array(await shown.arrayBuffer())).catch(() => null);
          if (cancelled) return;
          setPeek(p);
          if (p?.jpeg) {
            const u = URL.createObjectURL(new Blob([p.jpeg as BlobPart], { type: 'image/jpeg' }));
            created.push(u);
            setScanUrl(u);
          }
        }
        const u = URL.createObjectURL(shown);
        created.push(u);
        setType(shown.type);
        setUrl(u);
      })
      .catch(e => { if (!cancelled) setError(e instanceof Error && e.message ? e.message : 'Belge açılamadı.'); });
    return () => {
      cancelled = true;
      created.forEach(u => URL.revokeObjectURL(u));
    };
  }, [load, fileName]);

  const kind = previewKind(type, fileName);
  // a browser without a PDF viewer (headless test browsers, some phones) leaves the frame empty: show what we can read
  const noPdfViewer = typeof navigator !== 'undefined' && (navigator as Navigator & { pdfViewerEnabled?: boolean }).pdfViewerEnabled === false;
  const emptyPdf = kind === 'pdf' && peek?.pages === 0;
  const side = (facts && facts.length > 0) || shownActions || (checks && checks.length > 0);
  const file = (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
      {error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
      {!error && !url && <p className="py-12 text-center text-sm text-on-surface-variant">Belge yükleniyor...</p>}
      {url && emptyPdf && (
        <p role="alert" data-testid="pdf-empty" className="rounded-lg bg-warning-container px-3 py-2 text-sm text-on-warning-container">
          Bu PDF dosyasında hiç sayfa yok, yani dosya boş yüklenmiş. Belgeyi bu hâliyle onaylamayın, başvuru sahibinden yeniden yüklemesini isteyin.
        </p>
      )}
      {url && kind === 'pdf' && !emptyPdf && !noPdfViewer && (
        <iframe title={title} src={url} className="h-[70vh] w-full rounded-lg border border-outline-variant bg-surface" data-testid="pdf-frame" />
      )}
      {url && kind === 'pdf' && !emptyPdf && noPdfViewer && (
        <div className="space-y-3" data-testid="pdf-read">
          <p className="text-sm text-on-surface-variant">Bu tarayıcı PDF dosyalarını gösteremiyor. Aşağıda dosyadan okunan içerik var.</p>
          {scanUrl && <ZoomImage src={scanUrl} alt={`${title}, taranmış sayfa`} />}
          {peek && peek.text.length > 0 && (
            <div className="max-h-[50vh] overflow-auto rounded-lg border border-outline-variant bg-surface p-3 text-sm text-on-surface" data-testid="pdf-text">
              {peek.text.map((l, i) => <p key={i}>{l}</p>)}
            </div>
          )}
          {!scanUrl && !(peek && peek.text.length > 0) && (
            <p className="text-sm text-on-surface-variant">Dosyadan metin okunamadı. Belgeyi indirip açın.</p>
          )}
        </div>
      )}
      {url && kind === 'image' && <ZoomImage src={url} alt={title} />}
      {url && kind === 'other' && (
        <p className="text-sm text-on-surface-variant">Bu dosya türü sayfada gösterilemiyor.</p>
      )}
      {url && (
        <div className="flex justify-end">
          <a href={url} download={fileName || (kind === 'pdf' ? 'belge.pdf' : 'belge')}
            className={`inline-flex min-h-11 items-center gap-1 rounded-full px-4 text-sm font-semibold text-primary hover:bg-surface-container-low ${focusRing}`}>
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">download</span>İndir
          </a>
        </div>
      )}
    </div>
  );
  return (
    <Modal title={title} onClose={onClose} wide>
      {side ? (
        <div className="flex min-h-0 flex-col gap-4 overflow-auto md:flex-row">
          {file}
          <aside className="space-y-3 md:w-72 md:shrink-0" aria-label="Başvuru bilgileri" data-testid="preview-facts">
            {facts && facts.length > 0 && (
              <dl className="space-y-2 rounded-lg border border-outline-variant p-3 text-sm">
                {facts.map(f => (
                  <div key={f.label}>
                    <dt className="text-on-surface-variant">{f.label}</dt>
                    <dd className="break-words font-medium text-on-surface">{f.value || '-'}</dd>
                  </div>
                ))}
              </dl>
            )}
            {checks && checks.length > 0 && (
              <DocumentCheckList rows={checks} ticked={ticked} idPrefix={checkId} message={checkMsg}
                onTick={(k, on) => setTicked(o => { const n = new Set(o); if (on) n.add(k); else n.delete(k); return n; })} />
            )}
            {shownActions && <div className="flex flex-col gap-2">{shownActions}</div>}
          </aside>
        </div>
      ) : file}
    </Modal>
  );
}
