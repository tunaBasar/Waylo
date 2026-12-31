'use client';

import { DateField } from '@/components/calendar/DateField';
import { useT } from '@/lib/i18n-context';
import {
  guardianCandidates, guardianErrors, needsGuardian, GUARDIAN_NOTE, type GuardianFields,
} from '@/lib/bus-guardian';

const INPUT = 'min-w-[160px] min-h-[44px] rounded-lg bg-surface-container px-3 py-2 text-sm';

/**
 * DECISIONS-3112 3.1: birth date of one bus passenger and, for a minor on the departure day, the guardian.
 * An adult of the same purchase can be chosen as the guardian, then only the phone is asked.
 * `showErrors`: field errors appear once the field has a value (or after a failed attempt).
 */
export function BusGuardianFields<T extends GuardianFields & { firstName: string; lastName: string }>({
  p, all, day, onChange, showErrors,
}: {
  p: T; all: T[]; day: string; onChange: (patch: Partial<GuardianFields>) => void; showErrors: boolean;
}) {
  const { t } = useT();
  const errs = guardianErrors(p, all, day);
  const minor = needsGuardian(p.birthDate, day);
  const candidates = guardianCandidates(all, p.seatNo, day);
  const id = `bus-g-${p.seatNo}`;
  const show = (k: keyof typeof errs, has: boolean) => (showErrors || has ? errs[k] : undefined);
  const birthErr = show('birthDate', !!p.birthDate);
  const nameErr = show('guardianName', !!p.guardianName);
  const phoneErr = show('guardianPhone', !!p.guardianPhone);
  const pickErr = errs.guardianSeatNo;
  return (
    <div className="w-full space-y-2 pl-16" data-testid={`bus-guardian-${p.seatNo}`}>
      <div className="max-w-[220px]">
        <DateField kind="birth" max={day || undefined} label={t('Doğum tarihi')} id={`${id}-birth`} value={p.birthDate}
          invalid={!!birthErr} errorId={`${id}-birth-err`} onChange={v => onChange({ birthDate: v })} />
        {birthErr && <p id={`${id}-birth-err`} role="alert" className="text-xs text-error">{t(birthErr)}</p>}
      </div>
      {minor && (
        <fieldset className="space-y-2 rounded-lg border border-outline-variant p-3">
          <legend className="px-1 text-xs font-medium text-on-surface">{t('Veli bilgisi')}</legend>
          <p className="text-xs text-on-surface-variant">{t(GUARDIAN_NOTE)}</p>
          {candidates.length > 0 && (
            <label className="flex flex-col gap-1 text-xs text-on-surface-variant">
              {t('Veli')}
              <select value={p.guardianSeatNo === null ? '' : String(p.guardianSeatNo)} className={INPUT}
                aria-label={t('Koltuk {seat} veli', { seat: p.seatNo })}
                onChange={e => onChange({ guardianSeatNo: e.target.value ? Number(e.target.value) : null })}>
                <option value="">{t('Başka biri (adını yazın)')}</option>
                {candidates.map(c => (
                  <option key={c.seatNo} value={c.seatNo}>
                    {t('{name} (koltuk {seat})', { name: `${c.firstName} ${c.lastName}`.trim() || t('Koltuk {seat}', { seat: c.seatNo }), seat: c.seatNo })}
                  </option>
                ))}
              </select>
            </label>
          )}
          {pickErr && <p role="alert" className="text-xs text-error">{t(pickErr)}</p>}
          <div className="flex flex-wrap gap-2">
            {p.guardianSeatNo === null && (
              <input value={p.guardianName} onChange={e => onChange({ guardianName: e.target.value })} maxLength={150}
                placeholder={t('Velinin adı soyadı')} aria-label={t('Koltuk {seat} velinin adı soyadı', { seat: p.seatNo })} autoComplete="off"
                aria-invalid={!!nameErr} aria-describedby={nameErr ? `${id}-name-err` : undefined} className={`flex-1 ${INPUT}`} />
            )}
            <input value={p.guardianPhone} onChange={e => onChange({ guardianPhone: e.target.value })} maxLength={30}
              type="tel" inputMode="tel" autoComplete="off" placeholder={t('Velinin telefonu')}
              aria-label={t('Koltuk {seat} velinin telefonu', { seat: p.seatNo })} aria-invalid={!!phoneErr}
              aria-describedby={phoneErr ? `${id}-phone-err` : undefined} className={`flex-1 ${INPUT}`} />
          </div>
          {nameErr && <p id={`${id}-name-err`} role="alert" className="text-xs text-error">{t(nameErr)}</p>}
          {phoneErr && <p id={`${id}-phone-err`} role="alert" className="text-xs text-error">{t(phoneErr)}</p>}
        </fieldset>
      )}
    </div>
  );
}
