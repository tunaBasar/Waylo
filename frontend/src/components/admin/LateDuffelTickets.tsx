'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { cancelLateDuffelTicket, getLateDuffelTickets } from '@/lib/flight';
import {
  CANCEL_CONFIRM_TEXT, cancelErrorMessage, cancelOutcome, EMPTY_TEXT, flightText, formatIstanbul, statusText,
} from '@/lib/duffel-tickets';
import type { LateTicket } from '@/lib/duffel-tickets';

type Notice = { kind: 'success' | 'warning' | 'error'; text: string };

/** Admin list of paid Duffel tickets that never got e-tickets (D98), with "Duffel'de iptal et". */
export function LateDuffelTickets() {
  const [rows, setRows] = useState<LateTicket[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [target, setTarget] = useState<LateTicket | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const opener = useRef<HTMLElement | null>(null);

  const load = useCallback(async () => {
    try {
      setRows((await getLateDuffelTickets()).data);
      setLoadError('');
    } catch {
      setLoadError('Geciken biletler yüklenemedi.');
    }
  }, []);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  function open(row: LateTicket, el: HTMLElement) {
    opener.current = el;
    setDialogError('');
    setTarget(row);
  }

  function close() {
    if (busy) return;
    setTarget(null);
    opener.current?.focus();
  }

  async function confirm() {
    if (!target) return;
    setBusy(true);
    setDialogError('');
    try {
      const res = await cancelLateDuffelTicket(target.holdId);
      const outcome = cancelOutcome(res.data.status);
      if (outcome.kind === 'removed') {
        setRows(prev => (prev ?? []).filter(r => r.holdId !== target.holdId));
        setNotice({ kind: 'success', text: outcome.message });
      } else {
        setRows(prev => (prev ?? []).map(r => (r.holdId === target.holdId ? { ...r, status: 'TICKETING_REVIEW' } : r)));
        setNotice({ kind: 'warning', text: outcome.message });
      }
      setTarget(null);
    } catch (cause) {
      const e = cause as ApiError;
      setDialogError(cancelErrorMessage(e.status, e.code));
      if (e.status === 409) void load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="late-duffel-title" className="space-y-3 rounded-xl bg-surface-container-lowest p-4 shadow-sm">
      <h3 id="late-duffel-title" className="text-sm font-semibold text-on-surface">Geciken Duffel biletleri</h3>
      <p className="text-xs text-on-surface-variant">Ödemesi alınmış ama e-bileti gelmeyen Duffel siparişleri, en eskisi başta.</p>
      {loadError && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{loadError}</p>}
      {notice && (
        <p role="status" className={`rounded-lg px-3 py-2 text-sm ${notice.kind === 'success' ? 'bg-success-container text-on-success-container' : 'bg-error-container text-on-error-container'}`}>
          <span aria-hidden="true" className="material-symbols-outlined mr-1 align-middle text-base">{notice.kind === 'success' ? 'check_circle' : 'warning'}</span>
          {notice.text}
        </p>
      )}
      {rows === null && !loadError && <p className="text-xs text-on-surface-variant">Yükleniyor...</p>}
      {rows && rows.length === 0 && <p className="text-xs text-on-surface-variant">{EMPTY_TEXT}</p>}
      {rows && rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <caption className="sr-only">Geciken Duffel biletleri</caption>
            <thead>
              <tr className="text-left text-on-surface-variant">
                <th scope="col" className="py-1 pr-2">Sipariş no</th><th scope="col" className="pr-2">Uçuş</th><th scope="col" className="pr-2">Kalkış</th>
                <th scope="col" className="pr-2">Durum</th><th scope="col" className="pr-2">İlk deneme</th><th scope="col" className="pr-2">Son kontrol</th><th scope="col"><span className="sr-only">İşlem</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.holdId} className="border-t border-outline-variant align-top">
                  <td className="py-2 pr-2 font-mono">{r.orderId ?? '-'}</td>
                  <td className="pr-2">{flightText(r)}{r.pnr ? <span className="block text-on-surface-variant">PNR: {r.pnr}</span> : null}</td>
                  <td className="pr-2">{formatIstanbul(r.departureTime)}</td>
                  <td className="pr-2">{statusText(r.status, r.label)}</td>
                  <td className="pr-2">{formatIstanbul(r.ticketingStartedAt)}</td>
                  <td className="pr-2">{formatIstanbul(r.lastCheckedAt)}</td>
                  <td>
                    <button type="button" onClick={e => open(r, e.currentTarget)}
                      className="min-h-11 rounded-lg bg-primary px-3 py-2 text-xs font-medium text-on-primary">
                      Duffel&apos;de iptal et
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {target && <ConfirmDialog busy={busy} error={dialogError} onCancel={close} onConfirm={() => { void confirm(); }} />}
    </section>
  );
}

function ConfirmDialog({ busy, error, onCancel, onConfirm }: { busy: boolean; error: string; onCancel: () => void; onConfirm: () => void }) {
  const first = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { first.current?.focus(); }, []);

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') { e.stopPropagation(); onCancel(); return; }
    if (e.key !== 'Tab' || !box.current) return;
    const items = Array.from(box.current.querySelectorAll<HTMLElement>('button:not([disabled])'));
    if (items.length === 0) return;
    const firstEl = items[0], lastEl = items[items.length - 1];
    if (e.shiftKey && document.activeElement === firstEl) { e.preventDefault(); lastEl.focus(); }
    else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); firstEl.focus(); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-4" onKeyDown={onKeyDown}>
      <div ref={box} role="alertdialog" aria-modal="true" aria-labelledby="late-duffel-dialog-title" aria-describedby="late-duffel-dialog-text"
        className="w-full max-w-md space-y-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-5">
        <h4 id="late-duffel-dialog-title" className="font-semibold text-on-surface">Duffel&apos;de iptal edilsin mi?</h4>
        <p id="late-duffel-dialog-text" className="text-sm text-on-surface-variant">{CANCEL_CONFIRM_TEXT}</p>
        {error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
        <div className="flex justify-end gap-2">
          <button ref={first} type="button" onClick={onCancel} disabled={busy} className="min-h-11 rounded-lg bg-surface-container px-4 py-2 text-sm font-medium text-on-surface disabled:opacity-60">Vazgeç</button>
          <button type="button" onClick={onConfirm} disabled={busy} className="min-h-11 rounded-lg bg-error px-4 py-2 text-sm font-medium text-on-error disabled:opacity-60">
            {busy ? 'İptal ediliyor...' : "Duffel'de iptal et"}
          </button>
        </div>
      </div>
    </div>
  );
}
