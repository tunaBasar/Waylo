'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { useT } from '@/lib/i18n-context';
import { FILE_DROP_ACCEPT, FILE_DROP_MAX_BYTES, dropHint, formatFileSize, isImageFile, validateDropFile } from '@/lib/file-drop';

/**
 * Dropzone tile for one file (PDF, JPG, PNG, at most 10 MB): preview, replace, remove, keyboard reachable, error
 * under the tile. Wraps a hidden native input. The caller keeps the File in its own state and does the upload.
 */
export function FileDrop({ label, value, onChange, disabled = false, maxBytes = FILE_DROP_MAX_BYTES, accept = FILE_DROP_ACCEPT, hint, error, className }: {
  label: string;
  value: File | null;
  onChange: (file: File | null) => void;
  disabled?: boolean;
  maxBytes?: number;
  /** Accepted MIME types, comma separated (default PDF, JPEG, PNG). See the presets in lib/file-drop. */
  accept?: string;
  /** Text under the tile, default derived from accept and maxBytes ("PDF, JPG, PNG, en fazla 10 MB"). */
  hint?: string;
  /** Error from the caller (for example a failed upload); the tile adds its own file errors. */
  error?: string | null;
  className?: string;
}) {
  const { t } = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    // The state update runs in a microtask: the effect only syncs an external resource (the object URL).
    let url: string | null = null;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      if (value && isImageFile(value)) url = URL.createObjectURL(value);
      setPreview(url);
    });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [value]);

  function take(file: File | undefined) {
    if (!file || disabled) return;
    const problem = validateDropFile(file, maxBytes, accept, t);
    setLocalError(problem);
    if (!problem) onChange(file);
  }

  function open() {
    if (!disabled) inputRef.current?.click();
  }

  const shownError = localError ?? error ?? null;

  return (
    <div className={className}>
      <input ref={inputRef} type="file" accept={accept} className="sr-only" tabIndex={-1} aria-hidden="true"
        disabled={disabled} onChange={e => { take(e.target.files?.[0]); e.target.value = ''; }} />
      {value ? (
        <div className="flex items-center gap-3 rounded-xl border border-outline-variant bg-surface-container-low p-3">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="" className="size-12 shrink-0 rounded-lg object-cover" />
          ) : (
            <span className="material-symbols-outlined flex size-12 shrink-0 items-center justify-center rounded-lg bg-surface-container text-2xl text-primary" aria-hidden="true">picture_as_pdf</span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-on-surface">{value.name}</p>
            <p className="num text-xs text-on-surface-variant">{formatFileSize(value.size)}</p>
          </div>
          <button type="button" onClick={open} disabled={disabled}
            className="min-h-11 rounded-lg px-3 text-sm font-semibold text-primary hover:bg-surface-container disabled:opacity-50">{t('Değiştir')}</button>
          <button type="button" onClick={() => { setLocalError(null); onChange(null); }} disabled={disabled}
            aria-label={t('{label} dosyasını kaldır', { label })}
            className="min-h-11 rounded-lg px-3 text-sm font-semibold text-on-surface-variant hover:bg-surface-container disabled:opacity-50">{t('Kaldır')}</button>
        </div>
      ) : (
        // WCAG 2.5.3 (axe label-content-name-mismatch, checked with axe-core): a control's visible text must be its name. The
        // button holds only the visible title (plus the field it is for, sr-only), the hint is outside and tied with
        // aria-describedby; the icon ligature ("upload_file") is text too and stays out. The dashed area opens the picker
        // (the button's click bubbles to it) and takes a dropped file.
        <div onClick={open}
          onDragOver={e => { e.preventDefault(); if (!disabled) setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={e => { e.preventDefault(); setDragging(false); take(e.dataTransfer.files?.[0]); }}
          className={cn(
            'flex min-h-20 cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed px-4 py-3 transition-colors',
            dragging ? 'border-primary bg-primary-container/30' : 'border-outline bg-surface-container-low hover:bg-surface-container',
            disabled && 'pointer-events-none opacity-50',
          )}>
          <span className="material-symbols-outlined text-3xl text-secondary" aria-hidden="true">upload_file</span>
          <div>
            <button type="button" disabled={disabled} aria-describedby={hintId}
              className="rounded text-left text-sm font-semibold text-on-surface outline-none focus-visible:ring-2 focus-visible:ring-primary">
              {t('Dosya seçin ya da buraya sürükleyin')}<span className="sr-only">: {label}</span>
            </button>
            <p id={hintId} className="text-xs text-on-surface-variant">{hint ?? dropHint(accept, maxBytes, t)}</p>
          </div>
        </div>
      )}
      {shownError && <p role="alert" className="mt-1 text-xs text-error">{shownError}</p>}
    </div>
  );
}
