'use client';

/**
 * D118 panel dialogs: a confirm (archive) and a reason dialog (admin reject / take down, 5..500 chars).
 * Same modal frame as the admin payouts page: scrim, hairline card, labelled title, Escape and a close button.
 */
import { useEffect, useId, useState } from 'react';
import { Button, Field, focusRing, inputClass } from '@/components/panel';
import { reasonValid } from './package-form';

function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  const id = useId();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-4" role="dialog" aria-modal="true" aria-labelledby={id}>
      <div className="w-full max-w-md space-y-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-5">
        <div className="flex items-center justify-between gap-3">
          <h3 id={id} className="font-semibold text-on-surface">{title}</h3>
          <button type="button" aria-label="Kapat" onClick={onClose}
            className={`flex h-11 w-11 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface-container-low active:bg-surface-container ${focusRing}`}>
            <span className="material-symbols-outlined" aria-hidden="true">close</span>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ConfirmDialog({ title, text, confirmLabel, busy, onClose, onConfirm }: {
  title: string; text: string; confirmLabel: string; busy: boolean; onClose: () => void; onConfirm: () => void;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="text-sm text-on-surface-variant">{text}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>Vazgeç</Button>
        <Button type="button" variant="danger" disabled={busy} onClick={onConfirm}>{confirmLabel}</Button>
      </div>
    </Modal>
  );
}

export function ReasonDialog({ title, confirmLabel, busy, onClose, onConfirm }: {
  title: string; confirmLabel: string; busy: boolean; onClose: () => void; onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  return (
    <Modal title={title} onClose={onClose}>
      <Field label="Gerekçe" hint="5 ile 500 karakter. Gerekçe işletmeye gösterilir.">
        <textarea className={inputClass} rows={4} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} />
      </Field>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>Vazgeç</Button>
        <Button type="button" variant="danger" disabled={busy || !reasonValid(reason)} onClick={() => onConfirm(reason.trim())}>{confirmLabel}</Button>
      </div>
    </Modal>
  );
}

export function ErrorNotice({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <div role="alert" className="flex items-start gap-2 rounded-xl bg-error-container px-4 py-3 text-sm text-on-error-container">
      <span aria-hidden="true" className="material-symbols-outlined text-[20px]">error</span>
      <span>{text}</span>
    </div>
  );
}
