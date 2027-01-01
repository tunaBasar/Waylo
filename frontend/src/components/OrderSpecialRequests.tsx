'use client';

import { useCallback, useEffect, useState } from 'react';
import { useT } from '@/lib/i18n-context';
import { ApiError } from '@/lib/api';
import { SpecialRequestField } from '@/components/SpecialRequestField';
import {
  FLIGHT_NEED_TEXT, OTHER_GUESTS_LABEL, draftProblem, guestNamesLine, otherGuestSlots, specialRequestsApi, specialStatusText,
  type SpecialDraft, type SpecialRequestView, type SpecialVertical,
} from '@/lib/special-requests';

interface ItemLike { id: string; vertical: string; description: string; adults?: number | null; childrenCount?: number | null }
const isSpecial = (v: string): v is SpecialVertical => v === 'HOTEL' || v === 'CAR' || v === 'BUS';
const BTN = 'inline-flex min-h-11 items-center rounded-lg border border-outline px-4 text-sm font-bold text-on-surface hover:bg-surface-container active:scale-[0.98] active:bg-surface-container-high focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50';

/**
 * D129 on the customer's order (SPECIAL-REQUESTS-CONTRACT.md 2): each HOTEL/CAR/BUS item's request, further guests and the
 * company's answer; while the order waits for payment the owner can still write or change it. Flights get the airline note.
 */
export function OrderSpecialRequests({ order }: { order: { id: string; status: string; items?: ItemLike[] | null } }) {
  const { t } = useT();
  const [rows, setRows] = useState<SpecialRequestView[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<SpecialDraft>({ text: '' });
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

  async function save(itemId: string) {
    const problem = draftProblem(draft, t);
    if (problem) { setError(problem); return; }
    setSaving(true); setError('');
    try {
      await specialRequestsApi.put(order.id, itemId, draft);
      setEditing(null);
      load();
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'SPECIAL_REQUEST_INVALID' ? t('İsteğinizde bağlantı, < > işaretleri veya fazla uzun metin var.')
        : e instanceof ApiError && e.code === 'SPECIAL_REQUEST_LIMIT' ? t('Bu isteği çok kez değiştirdiniz.')
          : t('İstek kaydedilemedi, tekrar deneyin.'));
    } finally { setSaving(false); }
  }

  return (
    <div className="mt-3 space-y-2 text-sm" data-testid="order-special-requests">
      {items.map(item => {
        const row = rows?.find(r => r.orderItemId === item.id);
        const names = guestNamesLine(row?.guestNames);
        const status = specialStatusText(row?.status ?? null, t);
        const slots = item.vertical === 'HOTEL' ? otherGuestSlots(item.adults ?? 0, item.childrenCount ?? 0) : 0;
        if (!row && !pending) return null;
        return (
          <div key={item.id} className="rounded-lg bg-surface-container-low p-3">
            {items.length > 1 && <p className="text-xs font-bold text-on-surface">{item.description}</p>}
            {names && <p className="text-xs text-on-surface-variant">{t(OTHER_GUESTS_LABEL)}: {names}</p>}
            {row?.text && <p className="whitespace-pre-line break-words text-xs text-on-surface"><span className="font-bold">{t('Özel istek')}:</span> {row.text}</p>}
            {status && (
              <p className="mt-1 text-xs font-semibold text-on-surface" data-testid="special-request-status">
                {status}{row?.answerNote ? ` · ${row.answerNote}` : ''}
              </p>
            )}
            {pending && editing !== item.id && (
              <button type="button" className={`${BTN} mt-2`} onClick={() => {
                setDraft({ text: row?.text ?? '', guestNames: row?.guestNames ?? undefined }); setEditing(item.id); setError('');
              }}>{row ? t('İsteği değiştir') : t('Özel istek ekleyin')}</button>
            )}
            {pending && editing === item.id && (
              <div className="mt-2 space-y-2">
                <SpecialRequestField vertical={item.vertical as SpecialVertical} value={draft} onChange={setDraft} otherGuests={slots} />
                {error && <p className="text-xs text-error" role="alert">{error}</p>}
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={BTN} disabled={saving} aria-busy={saving} onClick={() => void save(item.id)}>{t('Kaydet')}</button>
                  <button type="button" className={BTN} onClick={() => setEditing(null)}>{t('Vazgeç')}</button>
                </div>
              </div>
            )}
          </div>
        );
      })}
      {hasFlight && <p className="rounded-lg bg-surface-container-low p-3 text-xs text-on-surface-variant" data-testid="flight-need-note">{t(FLIGHT_NEED_TEXT)}</p>}
    </div>
  );
}
