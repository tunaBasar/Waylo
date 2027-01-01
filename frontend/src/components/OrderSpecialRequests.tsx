'use client';

import { displayItemText } from '@/lib/order-text';
import { useCallback, useEffect, useRef, useState } from 'react';
import { mentionsPet, noAnswerText, petFeeNote } from '@/lib/pet-rules';
import { useT } from '@/lib/i18n-context';
import { ApiError } from '@/lib/api';
import { SpecialRequestField } from '@/components/SpecialRequestField';
import {
  FLIGHT_NEED_TEXT, flightNeedFacts, canChangeGuestNames, draftProblem, guestNameProblem, roomNamesLine, roomSlots, specialRequestsApi,
  specialStatusText, type SpecialDraft, type SpecialRequestView, type SpecialVertical,
} from '@/lib/special-requests';

interface ItemLike {
  id: string; vertical: string; description: string; adults?: number | null; childrenCount?: number | null;
  checkIn?: string | null; cancelOutcome?: string | null; guestFirstName?: string | null; guestLastName?: string | null;
  roomGuests?: unknown;
  /** z7: end of free cancellation, for the "no answer" line */
  freeCancellationUntil?: string | null;
  flight?: { airline?: string | null; flightNumber?: string | null; pnr?: string | null } | null;
}
type Rooms = { adults: number; children?: number | null; childrenAges?: number[] | null }[];
const isSpecial = (v: string): v is SpecialVertical => v === 'HOTEL' || v === 'CAR' || v === 'BUS' || v === 'TOUR';
const BTN = 'inline-flex min-h-11 items-center rounded-lg border border-outline px-4 text-sm font-bold text-on-surface hover:bg-surface-container active:scale-[0.98] active:bg-surface-container-high focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50';
const INPUT = 'mt-1 w-full min-h-11 rounded-lg border border-outline-variant bg-surface px-3 py-2 text-sm text-on-surface';
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

/**
 * D129 on the customer's order (SPECIAL-REQUESTS-CONTRACT.md 2 and 4): each HOTEL/CAR/BUS item's request, the guests per
 * room and the company's answer. Unpaid: the owner can still write or change it. Paid hotel: "Misafir adını değiştir"
 * until the check-in day (names only, free, the hotel is told). Flights get the airline note.
 */
/** i3-3: guests of a hotel item that have no name yet (the party minus the lead guest and the names typed). */
function unnamedGuests(item: { adults?: number | null; childrenCount?: number | null }, names: string[][] | null | undefined): number {
  const typed = (names ?? []).flat().filter(n => n && n.trim()).length;
  return Math.max(0, (item.adults ?? 0) + (item.childrenCount ?? 0) - 1 - typed);
}

export function OrderSpecialRequests({ order, onChanged }: { order: { id: string; status: string; items?: ItemLike[] | null }; /** z5: reload the order after a name change */ onChanged?: () => void }) {
  // z5: the saved lead name shows at once, before the order is reloaded
  const [savedLead, setSavedLead] = useState<Record<string, string>>({});
  const { t } = useT();
  const [rows, setRows] = useState<SpecialRequestView[] | null>(null);
  // i5-3: the edit block takes the focus on open (first field), Vazgeç gives it back to the button that opened it
  const editBox = useRef<HTMLDivElement | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<SpecialDraft>({ text: '' });
  const [lead, setLead] = useState({ first: '', last: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const items = (order.items ?? []).filter(i => isSpecial(i.vertical));
  const hasFlight = (order.items ?? []).some(i => i.vertical === 'FLIGHT');
  const pending = order.status === 'PENDING';

  const load = useCallback(() => {
    specialRequestsApi.forOrder(order.id).then(r => setRows(r.data ?? [])).catch(() => setRows([]));
  }, [order.id]);
  useEffect(() => { if (items.length > 0) load(); }, [load, items.length]);

  if (items.length === 0 && !hasFlight) return null;

  async function save(item: ItemLike, namesMode: boolean) {
    const problem = draftProblem(draft, t) ?? (namesMode ? guestNameProblem(lead.first, t) ?? guestNameProblem(lead.last, t) : null);
    if (problem) { setError(problem); return; }
    setSaving(true); setError('');
    try {
      await specialRequestsApi.put(order.id, item.id, namesMode
        ? { text: draft.text, guestNames: draft.guestNames, ...(lead.first.trim() ? { leadFirstName: lead.first } : {}), ...(lead.last.trim() ? { leadLastName: lead.last } : {}) }
        : draft);
      setEditing(null);
      if (namesMode && (lead.first.trim() || lead.last.trim())) setSavedLead(m => ({ ...m, [item.id]: `${lead.first.trim()} ${lead.last.trim()}`.trim() }));
      load();
      onChanged?.();
    } catch (e) {
      const code = e instanceof ApiError ? e.code : null;
      setError(code === 'SPECIAL_REQUEST_INVALID' ? t('İsteğinizde bağlantı, < > işaretleri veya fazla uzun metin var.')
        : code === 'SPECIAL_REQUEST_LIMIT' ? t('Bu isteği çok kez değiştirdiniz.')
          : code === 'GUEST_NAMES_CLOSED' ? t('Misafir adları giriş gününden sonra değiştirilemez.')
            : t('İstek kaydedilemedi, tekrar deneyin.'));
    } finally { setSaving(false); }
  }

  return (
    <div className="mt-3 space-y-2 text-sm" data-testid="order-special-requests">
      {items.map(item => {
        const row = rows?.find(r => r.orderItemId === item.id);
        const leadName = savedLead[item.id] ?? [item.guestFirstName, item.guestLastName].filter(Boolean).join(' ');
        const names = roomNamesLine(leadName, row?.guestNames, t);
        const status = specialStatusText(row?.status ?? null, t);
        const slots = item.vertical === 'HOTEL' ? roomSlots(item.roomGuests as Rooms | null, item.adults ?? 0, item.childrenCount ?? 0) : [];
        const namesMode = canChangeGuestNames(order, item, today());
        if (!row && !pending && !namesMode) return null;
        return (
          <div key={item.id} className="rounded-lg bg-surface-container-low p-3">
            {items.length > 1 && <p className="text-xs font-bold text-on-surface">{displayItemText(item.description, t)}</p>}
            {row?.assistance && <p className="text-xs text-on-surface" data-testid="order-bus-assistance">{row.assistance}</p>}
            {names && (row?.guestNames || slots.length > 1) && <p className="text-xs text-on-surface-variant">{t('Misafirler')}: {names}</p>}
            {/* i3-3: the guests without a name are said, the button below adds them (free name change) */}
            {item.vertical === 'HOTEL' && leadName && unnamedGuests(item, row?.guestNames) > 0 && (
              <p className="text-xs text-on-surface" data-testid="guests-unnamed">{t('{count} kişi daha (adı girilmedi)', { count: unnamedGuests(item, row?.guestNames) })}</p>
            )}
            {row?.namesChangedAt && <p className="text-xs text-on-surface-variant">{t('Misafir adları değiştirildi, otele bildirildi.')}</p>}
            {row?.text && <p className="whitespace-pre-line break-words text-xs text-on-surface"><span className="font-bold">{t('Özel istek')}:</span> {row.text}</p>}
            {item.vertical === 'HOTEL' && mentionsPet(row?.text) && <p className="text-xs text-on-surface-variant" data-testid="order-pet-fee">{petFeeNote(null, null, t)}</p>}
            {status && (
              <p className="mt-1 text-xs font-semibold text-on-surface" data-testid="special-request-status">
                {status}{row?.answerNote ? ` · ${row.answerNote}` : ''}
              </p>
            )}
            {row?.status === 'OPEN' && <p className="text-xs text-on-surface-variant" data-testid="special-no-answer">{noAnswerText(item.freeCancellationUntil, t)}</p>}
            {(pending || (namesMode && slots.length > 0)) && editing !== item.id && (
              <button type="button" className={`${BTN} mt-2`} data-testid={namesMode ? 'guest-names-change' : undefined} data-special-open={item.id} onClick={() => {
                setDraft({ text: row?.text ?? '', guestNames: row?.guestNames ?? undefined });
                setLead({ first: item.guestFirstName ?? '', last: item.guestLastName ?? '' });
                opener.current = document.activeElement as HTMLElement | null;
                setEditing(item.id); setError('');
                setTimeout(() => editBox.current?.querySelector<HTMLElement>('input, textarea, button')?.focus(), 0);
              }}>{namesMode ? t('Misafir adını değiştir') : row ? t('İsteği değiştir') : t('Özel istek ekleyin')}</button>
            )}
            {editing === item.id && (
              <div ref={editBox} className="mt-2 space-y-2">
                {namesMode && (
                  <>
                    <p className="text-xs text-on-surface-variant">{t('Ücretsizdir. Giriş gününe kadar değiştirebilirsiniz, otele eski ve yeni ad bildirilir.')}</p>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="text-xs font-medium text-on-surface-variant">{slots.length > 1 ? t('1. oda, misafir adı') : t('Misafir adı')}
                        <input value={lead.first} onChange={e => setLead(l => ({ ...l, first: e.target.value }))} maxLength={80} className={INPUT} />
                      </label>
                      <label className="text-xs font-medium text-on-surface-variant">{t('Misafir soyadı')}
                        <input value={lead.last} onChange={e => setLead(l => ({ ...l, last: e.target.value }))} maxLength={80} className={INPUT} />
                      </label>
                    </div>
                  </>
                )}
                <SpecialRequestField vertical={item.vertical as SpecialVertical} value={draft} onChange={setDraft} roomSlots={slots} namesOnly={namesMode} />
                {error && <p className="text-xs text-error" role="alert">{error}</p>}
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={BTN} disabled={saving} aria-busy={saving} onClick={() => void save(item, namesMode)}>{t('Kaydet')}</button>
                  <button type="button" className={BTN} onClick={() => { setEditing(null); setTimeout(() => (opener.current?.isConnected ? opener.current : document.querySelector<HTMLElement>(`[data-special-open="${item.id}"]`))?.focus(), 0); }}>{t('Vazgeç')}</button>
                </div>
              </div>
            )}
          </div>
        );
      })}
      {hasFlight && <p className="rounded-lg bg-surface-container-low p-3 text-xs text-on-surface-variant" data-testid="flight-need-note">{t(FLIGHT_NEED_TEXT)}
        {flightNeedFacts(order.items ?? [], t).map(line => <span key={line} className="mt-1 block font-semibold text-on-surface" data-testid="flight-need-facts">{line}</span>)}</p>}
    </div>
  );
}
