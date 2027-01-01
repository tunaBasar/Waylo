'use client';

import { useId, useState } from 'react';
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
export function SpecialRequestField({ vertical, value, onChange, otherGuests = 0, compact = false }: {
  vertical: SpecialVertical;
  value: SpecialDraft;
  onChange: (next: SpecialDraft) => void;
  /** HOTEL: number of further guest name fields (party minus the lead guest) */
  otherGuests?: number;
  /** cart line: starts closed behind a button */
  compact?: boolean;
}) {
  const { t } = useT();
  const id = useId();
  const [open, setOpen] = useState(!compact || !!value.text || (value.guestNames ?? []).flat().some(Boolean));
  const [hour, setHour] = useState('22:00');
  const problem = specialTextProblem(value.text, SPECIAL_REQUEST_MAX, t);
  const names = value.guestNames?.[0] ?? [];
  const slots = vertical === 'HOTEL' ? otherGuests : 0;

  if (!open) {
    return (
      <button type="button" className={CHIP} onClick={() => setOpen(true)} aria-expanded={false} data-testid="special-request-open">
        <span aria-hidden="true" className="material-symbols-outlined mr-1 text-[16px]">edit_note</span>
        {vertical === 'HOTEL' ? t('Özel istek veya misafir adı ekleyin') : t('Özel istek ekleyin')}
      </button>
    );
  }

  const setName = (k: number, v: string) => {
    const next = Array.from({ length: slots }, (_, i) => (i === k ? v : names[i] ?? ''));
    onChange({ ...value, guestNames: [next] });
  };

  return (
    <div className="space-y-2" data-testid="special-request-field">
      {slots > 0 && (
        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-on-surface-variant">{t(OTHER_GUESTS_LABEL)}</legend>
          {Array.from({ length: slots }, (_, k) => {
            const err = guestNameProblem(names[k] ?? '', t);
            return (
              <div key={k}>
                <input value={names[k] ?? ''} onChange={e => setName(k, e.target.value)} maxLength={100} autoComplete="off"
                  aria-label={t('{n}. misafirin adı ve soyadı', { n: k + 2 })} className={INPUT}
                  {...fieldErrorProps(`${id}-g${k}`, err)} />
                {err && <p id={`${id}-g${k}`} className="mt-1 text-xs text-error">{err}</p>}
              </div>
            );
          })}
          <p className="text-xs text-on-surface-variant">{t(OTHER_GUESTS_HINT)}</p>
        </fieldset>
      )}
      <label htmlFor={`${id}-text`} className="block text-xs font-medium text-on-surface-variant">{t(SPECIAL_REQUEST_LABEL)}</label>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('Hazır istekler')}>
        {QUICK_CHOICES[vertical].map(c => (
          <span key={c.key} className="inline-flex items-center gap-1">
            <button type="button" className={CHIP}
              onClick={() => onChange({ ...value, text: appendSentence(value.text, choiceSentence(c, hour, t)) })}>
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
    </div>
  );
}
