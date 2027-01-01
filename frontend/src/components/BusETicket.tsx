'use client';

/** Bus e-ticket (BUS-COMPLIANCE-CONTRACT.md section 6.2), loaded on demand from the order item's bus booking. */
import { useState } from 'react';
import {
  customerBusApi, busErrorMessage, eTicketPartyLines, formatMoney, formatTripTime, GENDER_LABEL, type BusETicket,
} from '@/lib/bus';
import { busPolicyText, type PlatformPolicy } from '@/lib/cancellation';
import { useT } from '@/lib/i18n-context';
import { TermHelp } from '@/components/TermHelp';

export function BusETicketView({ bookingId, rule }: { bookingId: string; rule?: PlatformPolicy }) {
  const [ticket, setTicket] = useState<BusETicket | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { t, lang } = useT();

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
          className="min-h-11 rounded-lg border border-outline-variant px-3 py-1 text-xs font-medium text-primary disabled:opacity-50">{t('E-bileti göster')}</button>
        {error && <p className="text-xs text-error">{t(error)}</p>}
      </div>
    );
  }
  const cancelled = ticket.booking.status === 'CANCELLED';
  const startInstant = ticket.boardingAt ? `${ticket.boardingAt}+03:00` : null;
  return (
    <div className="rounded-xl border border-outline-variant p-3 text-xs text-on-surface space-y-1" data-testid="bus-eticket">
      {cancelled && (
        <p className="rounded bg-error px-2 py-1 text-center text-sm font-bold tracking-widest text-on-error" data-testid="bus-eticket-cancelled">
          {t('İPTAL EDİLDİ')}
        </p>
      )}
      <p className="font-semibold">{t('Otobüs e-bileti · PNR {pnr}', { pnr: ticket.pnr })}<TermHelp term="PNR" /></p>
      {eTicketPartyLines(ticket, t).map(l => <p key={l}>{l}</p>)}
      <p data-testid="eticket-terms"><TermHelp term="Taşıyıcı" showWord /><TermHelp term="Yetki belgesi" showWord /></p>
      <p>{t('Biniş: {place} {time}', { place: ticket.boardingStop ?? '?', time: formatTripTime(ticket.boardingAt, lang) })}</p>
      <p>{t('İniş: {place} {time}', { place: ticket.alightingStop ?? '?', time: formatTripTime(ticket.arrivalAt, lang) })}</p>
      <ul className="space-y-0.5">
        {ticket.booking.tickets.map(s => (
          <li key={s.id}>
            {s.identityNumber
              ? t('Koltuk {seat}: {name} ({gender}), {identity}', { seat: s.seatNo, name: s.passengerName, gender: t(GENDER_LABEL[s.gender]), identity: s.identityNumber })
              : t('Koltuk {seat}: {name} ({gender})', { seat: s.seatNo, name: s.passengerName, gender: t(GENDER_LABEL[s.gender]) })}
            {' · '}{formatMoney(s.price, ticket.booking.currency, lang)}
            {s.guardianName?.trim() && <span className="block">{t('Veli: {name}', { name: s.guardianName.trim() })}</span>}
            <span className="block text-outline">{t('Bilet no: {number}', { number: s.id })}</span>
          </li>
        ))}
      </ul>
      <p className="font-medium">{t('Toplam: {amount}', { amount: formatMoney(ticket.booking.totalAmount, ticket.booking.currency, lang) })}</p>
      {rule && <p>{t('İptal koşulları: {rule}', { rule: busPolicyText(rule, startInstant, undefined, t) })}</p>}
    </div>
  );
}
