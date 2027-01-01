'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import { useT } from '@/lib/i18n-context';
import { amenityLabel } from '@/lib/hotel-amenities';
import { amenityLoosenSteps, loosenButtonText, type LoosenStep, type LoosenFilters } from '@/lib/hotel-empty';

const btn = 'min-h-11 rounded-xl border border-outline-variant px-4 py-2 text-sm font-semibold text-primary hover:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';

/** i3: client filter steps under "Otel bulunamadı", one button each with the true count. */
export function LoosenButtons<F extends LoosenFilters>({ steps, onPick }: { steps: LoosenStep<F>[]; onPick: (s: LoosenStep<F>) => void }) {
  const { t } = useT();
  if (steps.length === 0) return null;
  return (
    <div className="mt-3 flex flex-col items-center gap-2" data-testid="hotel-loosen">
      <p className="text-sm text-on-surface-variant">{t('Şunlardan birini deneyin:')}</p>
      {steps.map(s => <button key={s.key} type="button" className={btn} onClick={() => onPick(s)}>{loosenButtonText(s.label, s.count, t)}</button>)}
    </div>
  );
}

/** i3: amenity steps: asks the server how many hotels each search without one amenity finds (at most 4 amenities). */
export function AmenityLoosen({ codes, countWithout, onDrop }: { codes: string[]; countWithout: (codes: string[]) => Promise<number>; onDrop: (code: string) => void }) {
  const { t } = useT();
  const key = codes.join(',');
  // answers belong to one amenity set: a newer set shows nothing until its own answers come, an older answer is dropped
  const [answers, setAnswers] = useState<{ key: string; counts: Record<string, number | null> }>({ key: '', counts: {} });
  const counts = answers.key === key ? answers.counts : {};
  const ask = useEffectEvent((set: string[], k: string, isLive: () => boolean) => {
    set.forEach((c) => countWithout(set.filter((x) => x !== c)).then((n) => {
      if (isLive()) setAnswers((o) => ({ key: k, counts: { ...(o.key === k ? o.counts : {}), [c]: n } }));
    }, () => undefined));
  });
  useEffect(() => {
    const set = key ? key.split(',') : [];
    if (set.length < 2 || set.length > 4) return;
    let live = true;
    ask(set, key, () => live);
    return () => { live = false; };
  }, [key]);
  const steps = amenityLoosenSteps(codes, counts, c => amenityLabel(c, t), t);
  if (steps.length === 0) return null;
  return (
    <div className="mt-3 flex flex-col items-center gap-2" data-testid="amenity-loosen">
      {steps.map(s => <button key={s.code} type="button" className={btn} onClick={() => onDrop(s.code)}>{s.text}</button>)}
    </div>
  );
}
