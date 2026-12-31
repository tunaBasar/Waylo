'use client';

import { DateField } from '@/components/calendar/DateField';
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
        <DateField kind="birth" max={day || undefined} label="Doğum tarihi" id={`${id}-birth`} value={p.birthDate}
          invalid={!!birthErr} errorId={`${id}-birth-err`} onChange={v => onChange({ birthDate: v })} />
        {birthErr && <p id={`${id}-birth-err`} role="alert" className="text-xs text-error">{birthErr}</p>}
      </div>
      {minor && (
        <fieldset className="space-y-2 rounded-lg border border-outline-variant p-3">
          <legend className="px-1 text-xs font-medium text-on-surface">Veli bilgisi</legend>
          <p className="text-xs text-on-surface-variant">{GUARDIAN_NOTE}</p>
          {candidates.length > 0 && (
            <label className="flex flex-col gap-1 text-xs text-on-surface-variant">
              Veli
              <select value={p.guardianSeatNo === null ? '' : String(p.guardianSeatNo)} className={INPUT}
                aria-label={`Koltuk ${p.seatNo} veli`}
                onChange={e => onChange({ guardianSeatNo: e.target.value ? Number(e.target.value) : null })}>
                <option value="">Başka biri (adını yazın)</option>
                {candidates.map(c => (
                  <option key={c.seatNo} value={c.seatNo}>
                    {`${c.firstName} ${c.lastName}`.trim() || `Koltuk ${c.seatNo}`} (koltuk {c.seatNo})
                  </option>
                ))}
              </select>
            </label>
          )}
          {pickErr && <p role="alert" className="text-xs text-error">{pickErr}</p>}
          <div className="flex flex-wrap gap-2">
            {p.guardianSeatNo === null && (
              <input value={p.guardianName} onChange={e => onChange({ guardianName: e.target.value })} maxLength={150}
                placeholder="Velinin adı soyadı" aria-label={`Koltuk ${p.seatNo} velinin adı soyadı`} autoComplete="off"
                aria-invalid={!!nameErr} aria-describedby={nameErr ? `${id}-name-err` : undefined} className={`flex-1 ${INPUT}`} />
            )}
            <input value={p.guardianPhone} onChange={e => onChange({ guardianPhone: e.target.value })} maxLength={30}
              type="tel" inputMode="tel" autoComplete="off" placeholder="Velinin telefonu"
              aria-label={`Koltuk ${p.seatNo} velinin telefonu`} aria-invalid={!!phoneErr}
              aria-describedby={phoneErr ? `${id}-phone-err` : undefined} className={`flex-1 ${INPUT}`} />
          </div>
          {nameErr && <p id={`${id}-name-err`} role="alert" className="text-xs text-error">{nameErr}</p>}
          {phoneErr && <p id={`${id}-phone-err`} role="alert" className="text-xs text-error">{phoneErr}</p>}
        </fieldset>
      )}
    </div>
  );
}
