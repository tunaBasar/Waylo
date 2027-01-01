'use client';

/**
 * Conductor's boarding list (BUS-BOARDING-CONTRACT.md, D126): one big "Bindi" button per passenger, "12 yolcunun 9'u
 * bindi" on top, "Hepsi bindi" for one booking after a scan (?booking=). A tick stays on the row until the server
 * confirms it; a failed save says so with a retry button. Information only, no effect on money.
 */
import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { usePartner } from '@/lib/partner-context';
import { busErrorMessage, formatTripTime } from '@/lib/bus';
import { boardingApi } from '@/lib/bus-boarding';
import {
  BOARDING_CLOSED_TEXT, INFO_ONLY_TEXT, NOT_SAVED_TEXT, applySaved, boardedText, closedSeatsText, countWithPending, markFailed, rowState,
  type BoardingList, type BoardingRow, type BoardingState, type BoardingTrip, type BusScan, type Pending,
} from '@/lib/bus-boarding-rules';
import { Button, EmptyState, LoadingRows, PageHeader } from '@/components/partner/ui';
import { PartnerSpecialRequestNote } from '@/components/partner/PartnerSpecialRequest';
import { BusScanResult } from '@/components/partner/BusScanResult';
import { ApiError } from '@/lib/api';
import { isRedeemCode, redeemCode } from '@/lib/voucher-redeem';
import { redeemErrorMessage } from '@/lib/voucher';
import { filterByName } from '@/lib/participants';
import { firstProblem } from '@/lib/form-gate';

/** SHORT-CODE-CONTRACT 3: the passenger says his code; the same redeem finds and ticks him (or opens his booking). */
function CodeBoarding({ orgId, onDone }: { orgId: string; onDone: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bus, setBus] = useState<BusScan | null>(null);
  async function submit() {
    if (!isRedeemCode(code)) { setError(redeemErrorMessage('INVALID_VOUCHER', undefined, null, 'BUS')); return; }
    setBusy(true); setError(null); setBus(null);
    try {
      const r = await redeemCode<{ bus?: BusScan | null }>(orgId, code);
      setBus(r.data?.bus ?? null);
      setCode('');
      onDone(); // z1-2: the row and the counter follow the tick at once
    } catch (e) {
      setError(e instanceof ApiError ? redeemErrorMessage(e.code, e.message, e.body, 'BUS') : redeemErrorMessage(null));
    } finally { setBusy(false); }
  }
  return (
    <form className="space-y-2" onSubmit={e => { e.preventDefault(); void submit(); }}>
      <label className="block text-sm font-medium text-on-surface">Kısa kodu yazın
        <span className="mt-1 flex gap-2">
          <input value={code} onChange={e => setCode(e.target.value)} placeholder="ABCD-EFGH" autoCapitalize="characters"
            autoComplete="off" spellCheck={false} data-testid="boarding-code"
            className="num min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-base text-on-surface" />
          <Button type="submit" disabled={busy} blocked={firstProblem([[code.trim(), 'Bilet kodunu yazın.']])}>{busy ? 'Kontrol ediliyor' : 'Bul'}</Button>
        </span>
      </label>
      {error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
      {bus && <BusScanResult bus={bus} />}
    </form>
  );
}

function TripPicker({ orgId }: { orgId: string }) {
  const [trips, setTrips] = useState<BoardingTrip[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    boardingApi.trips(orgId).then(r => { if (alive) setTrips(r.data ?? []); })
      .catch(e => { if (alive) { setTrips([]); setError(busErrorMessage(e, 'Seferler yüklenemedi')); } });
    return () => { alive = false; };
  }, [orgId]);
  if (trips === null) return <LoadingRows />;
  return (
    <div className="space-y-3">
      {error && <p role="alert" className="rounded-xl bg-error-container p-3 text-sm text-on-error-container">{error}</p>}
      {trips.length === 0 ? <EmptyState icon="directions_bus" title="Bugün ve yarın sefer yok." /> : (
        <ul className="space-y-2">
          {trips.map(t => (
            <li key={t.tripId}>
              <Link href={`/partner/bus/boarding?trip=${encodeURIComponent(t.tripId)}`}
                className="flex min-h-16 items-center justify-between gap-3 rounded-xl border border-outline-variant bg-surface-container-lowest px-4 py-3 active:bg-surface-container">
                <span className="min-w-0">
                  <span className="block font-semibold text-on-surface">{formatTripTime(t.departureAt)} · {t.code}</span>
                  <span className="block text-sm text-on-surface-variant">{t.route}</span>
                </span>
                <span className="shrink-0 text-sm tabular-nums text-on-surface-variant">{boardedText(t.boarded, t.passengers)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Row({ row, pending, onSet }: { row: BoardingRow; pending: Pending; onSet: (state: BoardingState) => void }) {
  const s = rowState(row, pending);
  return (
    <li className={`rounded-xl border p-3 ${s.boarded ? 'border-primary bg-primary-container/40' : 'border-outline-variant bg-surface-container-lowest'}`}
      data-testid="boarding-row">
      <div className="flex items-center gap-3">
        <span className="num w-10 shrink-0 text-center text-xl font-semibold text-on-surface" aria-label={`Koltuk ${row.seatNo}`}>{row.seatNo}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-on-surface">{row.passengerName || 'Adsız yolcu'}
            {row.companySale && <span className="ml-2 rounded-full bg-surface-container px-2 py-0.5 text-xs font-medium text-on-surface-variant">Firma satışı</span>}
          </span>
          <span className="block text-xs text-on-surface-variant">{[row.boardingStop, row.alightingStop].filter(Boolean).join(' > ')}</span>
          {row.bookingId && <PartnerSpecialRequestNote refId={row.bookingId} plain accessHref="/partner/bus/buses#erisim" />}
        </span>
        {s.canTap ? (
          <span className="flex shrink-0 flex-col gap-2 sm:flex-row">
            <button type="button" disabled={s.saving} aria-pressed={s.boarded} onClick={() => onSet(s.boarded ? 'NONE' : 'BOARDED')}
              aria-label={`${s.boarded ? 'Bindi ✓' : 'Bindi'}: ${row.passengerName || 'Adsız yolcu'}, koltuk ${row.seatNo}`}
              className={`min-h-14 min-w-28 rounded-full px-4 text-base font-semibold active:scale-95 disabled:opacity-60 ${s.boarded ? 'bg-primary text-on-primary' : 'border-2 border-primary text-primary'}`}>
              {s.saving && s.boarded ? 'Kaydediliyor' : s.boarded ? 'Bindi ✓' : 'Bindi'}
            </button>
            <button type="button" disabled={s.saving} aria-pressed={s.noShow} onClick={() => onSet(s.noShow ? 'NONE' : 'NO_SHOW')}
              aria-label={`${s.noShow ? 'Gelmedi ✓' : 'Gelmedi'}: ${row.passengerName || 'Adsız yolcu'}, koltuk ${row.seatNo}`}
              className={`min-h-11 min-w-28 rounded-full px-4 text-sm font-semibold active:scale-95 disabled:opacity-60 ${s.noShow ? 'bg-error text-on-error' : 'border border-outline text-on-surface-variant'}`}>
              {s.saving && s.noShow ? 'Kaydediliyor' : s.noShow ? 'Gelmedi ✓' : 'Gelmedi'}
            </button>
          </span>
        ) : (
          <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-semibold ${s.boarded ? 'bg-primary-container text-on-primary-container' : 'bg-surface-container text-on-surface-variant'}`}>{s.label}</span>
        )}
      </div>
      {!s.canTap && <p className="mt-1 text-xs text-on-surface-variant" data-testid="boarding-closed-reason">{BOARDING_CLOSED_TEXT}</p>}
      {s.failed && (
        <p role="alert" className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">
          <span>{NOT_SAVED_TEXT}</span>
          <button type="button" className="min-h-11 rounded-full px-3 font-semibold underline" onClick={() => onSet(s.boarded ? 'BOARDED' : s.noShow ? 'NO_SHOW' : 'NONE')}>Yeniden dene</button>
        </p>
      )}
    </li>
  );
}

function TripBoarding({ orgId, tripId, bookingId }: { orgId: string; tripId: string; bookingId: string | null }) {
  const [list, setList] = useState<BoardingList | null>(null);
  const [pending, setPending] = useState<Pending>({});
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let alive = true;
    boardingApi.list(orgId, tripId).then(r => { if (alive) { setList(r.data); setError(null); } })
      .catch(e => { if (alive) setError(busErrorMessage(e, 'Biniş listesi yüklenemedi')); });
    return () => { alive = false; };
  }, [orgId, tripId]);

  const save = useCallback(async (ids: string[], boarded: boolean, call: () => Promise<BoardingRow[]>, noShow = false) => {
    setPending(p => { const n = { ...p }; for (const id of ids) n[id] = { boarded, failed: false, noShow }; return n; });
    try {
      const saved = await call();
      setList(l => (l ? applySaved(l, saved, {}).list : l));
      setPending(p => { const n = { ...p }; for (const r of saved) delete n[r.ticketId]; return n; });
    } catch {
      setPending(p => markFailed(p, ids, boarded, noShow));
    }
  }, []);

  if (error && !list) return <p role="alert" className="rounded-xl bg-error-container p-3 text-sm text-on-error-container">{error}</p>;
  if (!list) return <LoadingRows />;
  const all = bookingId ? list.rows.filter(r => r.bookingId === bookingId) : list.rows;
  // z1-2: 48 passengers, find one by name (Turkish letters folded, like the tour list)
  const rows = query.trim() ? filterByName(all.map(r => ({ ...r, name: r.passengerName })), query) : all;
  const count = countWithPending(list, pending, bookingId);
  const anyOpen = rows.some(r => r.open);
  return (
    <div className="space-y-3">
      <p className="text-sm text-on-surface-variant">{formatTripTime(list.departureAt)} · {list.code}</p>
      <p className="text-2xl font-semibold tabular-nums text-on-surface" role="status" aria-live="polite">{boardedText(count.boarded, count.passengers)}</p>
      <p className="text-xs text-on-surface-variant">{INFO_ONLY_TEXT}</p>
      {!bookingId && closedSeatsText(list.closedSeats) && <p className="text-sm text-on-surface-variant" data-testid="boarding-closed-seats">{closedSeatsText(list.closedSeats)}</p>}
      {!bookingId && list.rows.length > 8 && (
        <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Ada göre ara" aria-label="Yolcuyu ada göre ara"
          data-testid="boarding-search" className="min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-base text-on-surface" />
      )}
      {bookingId && rows.length > 1 && anyOpen && (
        <Button className="min-h-14 w-full text-base"
          onClick={() => void save(rows.map(r => r.ticketId), true, async () => (await boardingApi.booking(orgId, bookingId, true)).data ?? [])}>
          Hepsi bindi
        </Button>
      )}
      {rows.length === 0 ? <EmptyState icon="airline_seat_recline_normal" title={query.trim() ? "Bu adla yolcu yok." : "Bu seferde yolcu yok."} /> : (
        <ul className="space-y-2">
          {rows.map(r => (
            <Row key={r.ticketId} row={r} pending={pending}
              onSet={st => void save([r.ticketId], st === 'BOARDED', async () => [(await boardingApi.state(orgId, r, st)).data], st === 'NO_SHOW')} />
          ))}
        </ul>
      )}
      {bookingId && (
        <Link href={`/partner/bus/boarding?trip=${encodeURIComponent(tripId)}`} className="inline-flex min-h-11 items-center font-semibold text-primary underline">
          Tüm yolcular
        </Link>
      )}
    </div>
  );
}

function BoardingContent() {
  const params = useSearchParams();
  const tripId = params.get('trip');
  const bookingId = params.get('booking');
  const { organizationId } = usePartner();
  const [tick, setTick] = useState(0);
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <PageHeader title="Biniş" back={tripId ? { href: '/partner/bus/boarding', label: 'Seferler' } : undefined} />
      {organizationId && <CodeBoarding orgId={organizationId} onDone={() => setTick(n => n + 1)} />}
      {!organizationId ? <LoadingRows /> : tripId
        ? <TripBoarding key={tick} orgId={organizationId} tripId={tripId} bookingId={bookingId} />
        : <TripPicker key={tick} orgId={organizationId} />}
    </div>
  );
}

export default function BoardingPage() {
  return <Suspense fallback={<LoadingRows />}><BoardingContent /></Suspense>;
}
