'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useT } from '@/lib/i18n-context';
import { fieldErrorProps } from '@/lib/form-errors';
import {
  LATE_HOURS, OTHER_GUESTS_HINT, OTHER_GUESTS_LABEL, QUICK_CHOICES, SPECIAL_REQUEST_HEALTH_HINT, SPECIAL_REQUEST_LABEL,
  SPECIAL_REQUEST_MAX, SPECIAL_REQUEST_NOTICE, appendSentence, choiceSentence, guestNameProblem, specialTextProblem,
  type SpecialDraft, type SpecialVertical,
} from '@/lib/special-requests';

const CHIP = 'inline-flex min-h-11 items-center rounded-full border border-outline-variant bg-surface px-3 text-xs font-medium text-on-surface transition-colors hover:bg-surface-container active:scale-[0.98] active:bg-surface-container-high focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50';
const INPUT = 'mt-1 w-full min-h-11 rounded-lg border border-outline-variant bg-surface px-3 py-2 text-sm text-on-surface';

/**
 * D129 "Özel istek" of one HOTEL, CAR or BUS booking line (SPECIAL-REQUESTS-CONTRACT.md 2 and 4): a text with quick
 * choices that write neutral sentences, the notice and the health hint; HOTEL also takes further guest names.
 * Never changes a price. Errors stay under the field.
 */
export function SpecialRequestField({ vertical, value, onChange, roomSlots = [], compact = false, namesOnly = false }: {
  vertical: SpecialVertical;
  value: SpecialDraft;
  onChange: (next: SpecialDraft) => void;
  /** HOTEL: further name fields per room (room 1 without the lead guest, see roomSlots) */
  roomSlots?: number[];
  /** cart line: starts closed behind a button */
  compact?: boolean;
  /** contract 4.1: after payment only the names can change, the request text is not shown */
  namesOnly?: boolean;
}) {
  const { t } = useT();
  const id = useId();
  const slots = vertical === 'HOTEL' ? roomSlots : [];
  const several = slots.length >= 2;
  // contract 4: with two or more rooms the names are asked right away, not behind the button
  const [open, setOpen] = useState(!compact || several || !!value.text || (value.guestNames ?? []).flat().some(Boolean));
  const [hour, setHour] = useState('22:00');
  // a11y round 2 (F6): opening moves the focus to the first field (the chip is gone), a quick choice says what it added
  const box = useRef<HTMLDivElement | null>(null);
  const wantFocus = useRef(false);
  const [added, setAdded] = useState('');
  useEffect(() => {
    if (open && wantFocus.current) { wantFocus.current = false; box.current?.querySelector<HTMLElement>('input, textarea')?.focus(); }
  }, [open]);
  const problem = specialTextProblem(value.text, SPECIAL_REQUEST_MAX, t);

  if (!open) {
    return (
      <button type="button" className={CHIP} onClick={() => { wantFocus.current = true; setOpen(true); }} data-testid="special-request-open">
        <span aria-hidden="true" className="material-symbols-outlined mr-1 text-[16px]">edit_note</span>
        {vertical === 'HOTEL' ? t('Özel istek veya misafir adı ekleyin') : t('Özel istek ekleyin')}
      </button>
    );
  }

  const setName = (room: number, k: number, v: string) => {
    const next = slots.map((n, r) => Array.from({ length: n }, (_, i) => (r === room && i === k ? v : value.guestNames?.[r]?.[i] ?? '')));
    onChange({ ...value, guestNames: next });
  };

  return (
    <div ref={box} className="space-y-2" data-testid="special-request-field">
      <span className="sr-only" role="status">{added}</span>
      {slots.some(n => n > 0) && (
        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-on-surface-variant">{several ? t('Odalardaki misafirler') : t(OTHER_GUESTS_LABEL)}</legend>
          {slots.map((n, room) => n > 0 && (
            <div key={room} className="space-y-1" data-testid="special-request-room">
              {several && <p className="text-xs font-bold text-on-surface">{t('{n}. oda', { n: room + 1 })}</p>}
              {Array.from({ length: n }, (_, k) => {
                const v = value.guestNames?.[room]?.[k] ?? '';
                const err = guestNameProblem(v, t);
                const label = several && room > 0 && k === 0 ? t('{n}. oda, misafir adı ve soyadı', { n: room + 1 })
                  : several ? t('{n}. oda, diğer misafir (isteğe bağlı)', { n: room + 1 }) : t('{n}. misafirin adı ve soyadı', { n: k + 2 });
                return (
                  <div key={k}>
                    <input value={v} onChange={e => setName(room, k, e.target.value)} maxLength={100} autoComplete="off"
                      aria-label={label} placeholder={several ? label : undefined} className={INPUT}
                      {...fieldErrorProps(`${id}-g${room}-${k}`, err)} />
                    {err && <p id={`${id}-g${room}-${k}`} className="mt-1 text-xs text-error">{err}</p>}
                  </div>
                );
              })}
            </div>
          ))}
          <p className="text-xs text-on-surface-variant">{t(OTHER_GUESTS_HINT)}</p>
        </fieldset>
      )}
      {!namesOnly && <>
      <label htmlFor={`${id}-text`} className="block text-xs font-medium text-on-surface-variant">{t(SPECIAL_REQUEST_LABEL)}</label>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('Hazır istekler')}>
        {QUICK_CHOICES[vertical].map(c => (
          <span key={c.key} className="inline-flex items-center gap-1">
            <button type="button" className={CHIP}
              onClick={() => { onChange({ ...value, text: appendSentence(value.text, choiceSentence(c, hour, t)) }); setAdded(t('Eklendi: {text}', { text: choiceSentence(c, hour, t) })); }}>
              <span aria-hidden="true" className="material-symbols-outlined mr-1 text-[14px]">add</span>{t(c.label)}
            </button>
            {vertical === 'HOTEL' && c.key === 'late' && (
              <select value={hour} onChange={e => setHour(e.target.value)} aria-label={t('Tahmini giriş saati')}
                className="min-h-11 rounded-lg border border-outline-variant bg-surface px-2 text-xs text-on-surface">
                {LATE_HOURS.map(h => <option key={h} value={h}>{h}</option>)}
              </select>
            )}
          </span>
        ))}
      </div>
      <textarea id={`${id}-text`} value={value.text} maxLength={SPECIAL_REQUEST_MAX} rows={3}
        onChange={e => onChange({ ...value, text: e.target.value })}
        className={`${INPUT} min-h-20`} {...fieldErrorProps(`${id}-err`, problem)}
        aria-describedby={problem ? `${id}-err ${id}-hint` : `${id}-hint`} />
      <div className="flex justify-between gap-2 text-xs text-on-surface-variant">
        <p id={`${id}-hint`}>{t(SPECIAL_REQUEST_NOTICE)} {t(SPECIAL_REQUEST_HEALTH_HINT)}</p>
        <span className="num shrink-0">{value.text.length}/{SPECIAL_REQUEST_MAX}</span>
      </div>
      {problem && <p id={`${id}-err`} className="text-xs text-error">{problem}</p>}
      </>}
    </div>
  );
}
