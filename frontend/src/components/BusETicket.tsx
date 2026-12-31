'use client';

/** Bus e-ticket (BUS-COMPLIANCE-CONTRACT.md section 6.2), loaded on demand from the order item's bus booking. */
import { useState } from 'react';
import {
  customerBusApi, busErrorMessage, eTicketPartyLines, formatMoney, formatTripTime, GENDER_LABEL, type BusETicket,
} from '@/lib/bus';
import { busPolicyText, type PlatformPolicy } from '@/lib/cancellation';
import { guardianLine } from '@/lib/bus-guardian';

export function BusETicketView({ bookingId, rule }: { bookingId: string; rule?: PlatformPolicy }) {
  const [ticket, setTicket] = useState<BusETicket | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    setBusy(true); setError('');
    try {
      setTicket((await customerBusApi.eTicket(bookingId)).data);
    } catch (e) {
      setError(busErrorMessage(e, 'E-bilet yüklenemedi.'));
    } finally { setBusy(false); }
  }

  if (!ticket) {
    return (
      <div className="space-y-1">
        <button type="button" disabled={busy} onClick={() => void load()} data-testid="bus-eticket-button"
          className="rounded-lg border border-outline-variant px-3 py-1 text-xs font-medium text-primary disabled:opacity-50">E-bileti göster</button>
        {error && <p className="text-xs text-error">{error}</p>}
      </div>
    );
  }
  const cancelled = ticket.booking.status === 'CANCELLED';
  const startInstant = ticket.boardingAt ? `${ticket.boardingAt}+03:00` : null;
  return (
    <div className="rounded-xl border border-outline-variant p-3 text-xs text-on-surface space-y-1" data-testid="bus-eticket">
      {cancelled && (
        <p className="rounded bg-error px-2 py-1 text-center text-sm font-bold tracking-widest text-on-error" data-testid="bus-eticket-cancelled">
          İPTAL EDİLDİ
        </p>
      )}
      <p className="font-semibold">Otobüs e-bileti · PNR {ticket.pnr}</p>
      {eTicketPartyLines(ticket).map(l => <p key={l}>{l}</p>)}
      <p>Biniş: {ticket.boardingStop ?? '?'} {formatTripTime(ticket.boardingAt)}</p>
      <p>İniş: {ticket.alightingStop ?? '?'} {formatTripTime(ticket.arrivalAt)}</p>
      <ul className="space-y-0.5">
        {ticket.booking.tickets.map(t => (
          <li key={t.id}>
            Koltuk {t.seatNo}: {t.passengerName} ({GENDER_LABEL[t.gender]}){t.identityNumber ? `, ${t.identityNumber}` : ''}
            {' · '}{formatMoney(t.price, ticket.booking.currency)}
            {guardianLine(t.guardianName) && <span className="block">{guardianLine(t.guardianName)}</span>}
            <span className="block text-outline">Bilet no: {t.id}</span>
          </li>
        ))}
      </ul>
      <p className="font-medium">Toplam: {formatMoney(ticket.booking.totalAmount, ticket.booking.currency)}</p>
      {rule && <p>İptal koşulları: {busPolicyText(rule, startInstant)}</p>}
    </div>
  );
}
