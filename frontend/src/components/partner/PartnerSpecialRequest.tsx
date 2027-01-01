'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, StatusChip } from '@/components/partner/ui';
import {
  SPECIAL_NOTE_MAX, WAITING_BADGE, roomNamesLine, specialRequestsApi, specialStatusText, specialTextProblem,
  type SpecialRequestView,
} from '@/lib/special-requests';
import { partnerErrorMessage } from '@/lib/partner';
import { usePartner } from '@/lib/partner-context';
import { announceSpecialAnswered } from './OpenGuestRequests';

/** D129 (SPECIAL-REQUESTS-CONTRACT.md 3): the organization's special requests of paid orders, reloaded after an answer. */
export function usePartnerSpecialRequests(organizationId: string | null | undefined) {
  const [rows, setRows] = useState<SpecialRequestView[]>([]);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!organizationId) return;
    let alive = true;
    specialRequestsApi.forPartner(organizationId, false)
      .then(r => { if (alive) setRows(r.data ?? []); })
      .catch(() => { if (alive) setRows([]); });
    return () => { alive = false; };
  }, [organizationId, tick]);
  const reload = useCallback(() => setTick(n => n + 1), []);
  return { rows, reload };
}

/** Lookup by order item id or by the booking id of the hotel, car or bus service (fulfillmentRef). */
export function findSpecialRequest(rows: SpecialRequestView[], id: string | null | undefined): SpecialRequestView | undefined {
  return id ? rows.find(r => r.orderItemId === id || r.fulfillmentRef === id) : undefined;
}

/** Request, further guests, status chip and (while OPEN) the answer form. Plain text, nothing becomes a link. */
export function PartnerSpecialRequest({ organizationId, row, onAnswered, answer = true }: {
  organizationId: string; row: SpecialRequestView | undefined; onAnswered?: () => void; answer?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!row) return null;
  const names = roomNamesLine(null, row.guestNames);
  const status = specialStatusText(row.status);

  async function send(decision: 'ACCEPTED' | 'DECLINED') {
    const problem = specialTextProblem(note, SPECIAL_NOTE_MAX);
    if (problem) { setError(problem); return; }
    setBusy(true); setError(null);
    try {
      await specialRequestsApi.answer(organizationId, row!.orderItemId, decision, note);
      setOpen(false);
      onAnswered?.();
      announceSpecialAnswered();
    } catch (e) {
      setError(partnerErrorMessage(e, 'Yanıt kaydedilemedi'));
    } finally { setBusy(false); }
  }

  return (
    <div className="mt-1 space-y-1 text-sm font-normal" data-testid="partner-special-request">
      {row.assistance && <p className="text-on-surface">{row.assistance}</p>}
      {names && <p className="text-on-surface-variant">Diğer misafirler: {names}</p>}
      {row.namesChangedAt && <StatusChip tone="info" icon="badge">{`Misafir adı değişti (${new Date(row.namesChangedAt).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' })})`}</StatusChip>}
      {row.text && <p className="whitespace-pre-line break-words text-on-surface"><span className="font-semibold">Özel istek:</span> {row.text}</p>}
      {row.status === 'OPEN' ? <StatusChip tone="warning" icon="pending">{WAITING_BADGE}</StatusChip>
        : status && <StatusChip tone={row.status === 'ACCEPTED' ? 'success' : 'neutral'}>{status}{row.answerNote ? ` · ${row.answerNote}` : ''}</StatusChip>}
      {answer && row.status === 'OPEN' && !open && <div><Button variant="secondary" onClick={() => setOpen(true)}>Yanıtla</Button></div>}
      {answer && row.status === 'OPEN' && open && (
        <div className="space-y-2 rounded-lg border border-outline-variant p-2">
          <label className="block text-xs text-on-surface-variant">Kısa not (isteğe bağlı, müşteriye gider)
            <input value={note} onChange={e => setNote(e.target.value)} maxLength={SPECIAL_NOTE_MAX}
              className="mt-1 w-full min-h-11 rounded-lg border border-outline-variant bg-surface px-3 py-2 text-sm text-on-surface" />
          </label>
          {error && <p role="alert" className="text-xs text-error">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => void send('ACCEPTED')}>Kabul edildi</Button>
            <Button variant="secondary" disabled={busy} onClick={() => void send('DECLINED')}>Karşılayamıyoruz</Button>
            <Button variant="secondary" disabled={busy} onClick={() => setOpen(false)}>Vazgeç</Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** One fetch per organization for the read-only notes of many rows (boarding list, rentals, calendar). */
const shared = new Map<string, { at: number; p: Promise<SpecialRequestView[]> }>();
function sharedRows(organizationId: string): Promise<SpecialRequestView[]> {
  const hit = shared.get(organizationId);
  if (hit && Date.now() - hit.at < 60_000) return hit.p;
  const p = specialRequestsApi.forPartner(organizationId, false).then(r => r.data ?? []).catch(() => []);
  shared.set(organizationId, { at: Date.now(), p });
  return p;
}

/**
 * Read-only note by the booking id of the hotel, car or bus service (= the order item's fulfillmentRef), for the operational
 * lists; answering happens on the orders page. Renders nothing when the booking has no request.
 */
/**
 * z1 01.01.2027: `plain` for the conductor's boarding row: "Yolcu yardım istiyor: …" only, without the answer state
 * (whether the office answered does not change what the conductor does at the door).
 */
/** accessHref: s3-otobus-firmasi-3 (5), a link to where the company states its accessibility (bus: wheelchair place, ramp). */
export function PartnerSpecialRequestNote({ refId, plain = false, accessHref }: { refId: string | null | undefined; plain?: boolean; accessHref?: string }) {
  const { organizationId } = usePartner();
  const [rows, setRows] = useState<SpecialRequestView[]>([]);
  useEffect(() => {
    if (!organizationId || !refId) return;
    let alive = true;
    void sharedRows(organizationId).then(r => { if (alive) setRows(r); });
    return () => { alive = false; };
  }, [organizationId, refId]);
  if (!organizationId) return null;
  const row = findSpecialRequest(rows, refId);
  if (plain) {
    return row?.text ? (
      <p className="mt-1 whitespace-pre-line break-words text-sm font-semibold text-on-surface" data-testid="boarding-help">
        <span className="mr-1 rounded-full bg-warning-container px-2 py-0.5 text-xs text-on-warning-container">Özel istek</span>
        Yolcu yardım istiyor: <span className="font-normal">{row.text}</span>
        {accessHref && <> <a href={accessHref} className="font-normal text-primary underline">Otobüsün erişim bilgisi</a></>}
      </p>
    ) : null;
  }
  return <PartnerSpecialRequest organizationId={organizationId} row={row} answer={false} />;
}

/** Top of the orders page: the open requests, so none waits unseen behind a page of the list. */
export function PartnerOpenRequests({ organizationId, rows, onAnswered }: {
  organizationId: string; rows: SpecialRequestView[]; onAnswered: () => void;
}) {
  const open = rows.filter(r => r.status === 'OPEN');
  if (open.length === 0) return null;
  return (
    <section className="rounded-xl border border-warning bg-warning-container/40 p-4" aria-labelledby="open-special-requests">
      <h2 id="open-special-requests" className="font-semibold text-on-surface">Yanıt bekleyenler ({open.length})</h2>
      <p className="text-xs text-on-surface-variant">Müşteri isteğin garanti olmadığını bilir. Ücretli bir istekse müşteriye önceden söyleyin.</p>
      <ul className="mt-2 divide-y divide-outline-variant">
        {open.map(r => (
          <li key={r.orderItemId} className="py-2">
            <p className="text-sm font-semibold text-on-surface">{r.description}{r.startsAt ? ` · ${r.startsAt.slice(0, 10)}` : ''}</p>
            <PartnerSpecialRequest organizationId={organizationId} row={r} onAnswered={onAnswered} />
          </li>
        ))}
      </ul>
    </section>
  );
}
