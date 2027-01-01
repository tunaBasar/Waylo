'use client';

import { useT } from '@/lib/i18n-context';
import { GROUP_STEP_LABEL, formatDay, type GroupRequest, type GroupStepKey } from '@/lib/group-request';

/**
 * D152 (3): the steps after acceptance with their days, for the customer and operations. Operations pass onTick and tick
 * the manual steps by hand; the passenger list step follows the real list. No money moves here.
 */
export function GroupSteps({ request, onTick, busy = false }: { request: GroupRequest; onTick?: (key: GroupStepKey, done: boolean) => void; busy?: boolean }) {
  const { t, lang } = useT();
  const steps = request.steps ?? [];
  if (!steps.length) return null;
  return (
    <section className="break-inside-avoid space-y-2" aria-label={t('Sonraki adımlar')} data-testid="group-steps">
      <h4 className="font-semibold">{t('Sonraki adımlar')}</h4>
      <ol className="space-y-1">
        {steps.map(s => {
          const label = t(GROUP_STEP_LABEL[s.key]);
          const when = s.done
            ? (s.at ? formatDay(s.at, lang) : s.key === 'PASSENGERS_COMPLETE' ? t('{count} kişi', { count: request.passengerCount }) : '')
            : s.key === 'PASSENGERS_COMPLETE' ? t('{done} / {people} kişi', { done: request.passengerCount, people: request.people ?? 0 }) : t('Bekliyor');
          return (
            <li key={s.key} className="flex flex-wrap items-center gap-2" data-testid={`group-step-${s.key}`}>
              {onTick && s.manual ? (
                <label className="flex min-h-11 items-center gap-2">
                  <input type="checkbox" checked={s.done} disabled={busy} onChange={e => onTick(s.key, e.target.checked)} />
                  <span>{label}</span>
                </label>
              ) : (
                <span><span aria-hidden="true">{s.done ? '✓' : '○'}</span> {label}</span>
              )}
              <span className="text-neutral-600">{when}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
