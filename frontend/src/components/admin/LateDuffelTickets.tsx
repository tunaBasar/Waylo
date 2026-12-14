'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { cancelLateDuffelTicket, getLateDuffelTickets } from '@/lib/flight';
import {
  CANCEL_CONFIRM_TEXT, cancelErrorMessage, cancelOutcome, EMPTY_TEXT, flightText, formatIstanbul, statusText,
} from '@/lib/duffel-tickets';
import type { LateTicket } from '@/lib/duffel-tickets';
import { Button, DataTable, EmptyState, LoadingRows, Section, StatusChip } from '@/components/panel';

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
    <Section id="late-duffel" title="Geciken Duffel biletleri" bodyClassName="space-y-3"
      description="Ödemesi alınmış ama e-bileti gelmeyen Duffel siparişleri, en eskisi başta.">
      {loadError && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{loadError}</p>}
      {notice && (
        <p role="status" className={`rounded-lg px-3 py-2 text-sm ${notice.kind === 'success' ? 'bg-success-container text-on-success-container' : 'bg-error-container text-on-error-container'}`}>
          <span aria-hidden="true" className="material-symbols-outlined mr-1 align-middle text-base">{notice.kind === 'success' ? 'check_circle' : 'warning'}</span>
          {notice.text}
        </p>
      )}
      {rows === null && !loadError && <LoadingRows rows={2} />}
      {rows && (
        <DataTable<LateTicket>
          caption="Geciken Duffel biletleri"
          rows={rows}
          rowKey={r => r.holdId}
          empty={<EmptyState bare icon="airplane_ticket" title={EMPTY_TEXT} />}
          columns={[
            { key: 'order', header: 'Sipariş no', primary: true, cell: r => <span className="num break-all">{r.orderId ?? '-'}</span> },
            { key: 'flight', header: 'Uçuş', cell: r => <span>{flightText(r)}{r.pnr ? <span className="block text-xs text-on-surface-variant">PNR: {r.pnr}</span> : null}</span> },
            { key: 'dep', header: 'Kalkış', cell: r => formatIstanbul(r.departureTime) },
            { key: 'status', header: 'Durum', cell: r => <StatusChip tone={r.status === 'TICKETING_REVIEW' ? 'error' : 'warning'}>{statusText(r.status, r.label)}</StatusChip> },
            { key: 'first', header: 'İlk deneme', cell: r => formatIstanbul(r.ticketingStartedAt) },
            { key: 'last', header: 'Son kontrol', cell: r => formatIstanbul(r.lastCheckedAt) },
          ]}
          actionsHeader="İşlem"
          actions={r => (
            <Button variant="danger" onClick={e => open(r, e.currentTarget)}>
              Duffel&apos;de iptal et
            </Button>
          )}
        />
      )}
      {target && <ConfirmDialog busy={busy} error={dialogError} onCancel={close} onConfirm={() => { void confirm(); }} />}
    </Section>
  );
}

function ConfirmDialog({ busy, error, onCancel, onConfirm }: { busy: boolean; error: string; onCancel: () => void; onConfirm: () => void }) {
  const box = useRef<HTMLDivElement>(null);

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
          <Button autoFocus type="button" variant="secondary" onClick={onCancel} disabled={busy}>Vazgeç</Button>
          <Button type="button" variant="danger" onClick={onConfirm} disabled={busy}>
            {busy ? 'İptal ediliyor...' : "Duffel'de iptal et"}
          </Button>
        </div>
      </div>
    </div>
  );
}
