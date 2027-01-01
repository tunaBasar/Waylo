'use client';

// Amenity filter sheet (DECISIONS-3112-CONTRACT 5.4) for /hotels and the planner results. Controlled: the page keeps
// the chosen codes in the address and asks the server again; the server returns only hotels with all of them.
import { useEffect, useId, useRef, useState } from 'react';
import {
  AMENITY_GROUPS, amenitiesOfGroup, amenityButtonText, amenityLabel, toggleAmenity,
} from '@/lib/hotel-amenities';
import { useT } from '@/lib/i18n-context';

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

export function AmenityFilterButton({ value, onChange }: { value: string[]; onChange: (codes: string[]) => void }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>(value);
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  const close = () => { setOpen(false); opener.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>('input, button')?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button ref={opener} type="button" data-testid="amenity-filter-open" aria-haspopup="dialog" aria-expanded={open}
        onClick={() => { setDraft(value); setOpen(true); }}
        className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition active:scale-95 ${focus} ${
          value.length > 0 ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:border-outline'}`}>
        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">tune</span>
        {amenityButtonText(value, t)}
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-scrim sm:items-center sm:p-4" onClick={close}>
          <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} onClick={e => e.stopPropagation()}
            className="flex max-h-[85dvh] w-full max-w-lg flex-col rounded-t-photo bg-surface-container-lowest shadow-card sm:rounded-photo">
            <div className="flex items-center justify-between gap-4 border-b border-outline-variant px-5 py-3">
              <h2 id={`${id}-title`} className="text-lg font-bold text-on-surface">{t('Olanaklar')}</h2>
              <button type="button" onClick={close} aria-label={t('Kapat')}
                className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full hover:bg-surface-container-high active:bg-surface-container-highest ${focus}`}>
                <span aria-hidden="true" className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              <p className="text-sm text-on-surface-variant">{t('Seçtiğiniz olanakların hepsi olan oteller gösterilir.')}</p>
              {AMENITY_GROUPS.map(g => (
                <fieldset key={g.key} className="space-y-1">
                  <legend className="mb-1 text-sm font-semibold text-on-surface">{t(g.label)}</legend>
                  {amenitiesOfGroup(g.key).map(a => (
                    <label key={a.code} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 text-sm text-on-surface hover:bg-surface-container active:bg-surface-container-high">
                      <input type="checkbox" checked={draft.includes(a.code)} onChange={() => setDraft(d => toggleAmenity(d, a.code))}
                        data-testid={`amenity-${a.code}`} className="h-5 w-5 accent-primary" />
                      {t(a.label)}
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>
            <div className="flex gap-3 border-t border-outline-variant px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <button type="button" onClick={() => setDraft([])} disabled={draft.length === 0}
                className={`min-h-11 flex-1 rounded-xl border border-outline-variant px-4 text-sm font-semibold text-primary disabled:opacity-50 active:bg-surface-container-high ${focus}`}>
                {t('Temizle')}
              </button>
              <button type="button" data-testid="amenity-filter-apply" onClick={() => { onChange(draft); close(); }}
                className={`min-h-11 flex-1 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-hover active:scale-[0.98] ${focus}`}>
                {t('Uygula')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** Empty state when the amenity filter hides every hotel, with the button that removes it. */
export function AmenityEmpty({ onClear, codes = [] }: { onClear: () => void; codes?: string[] }) {
  const { t } = useT();
  // y2: name the filter that removes everything; the facts are the hotels' own, nothing is guessed
  const names = codes.map(c => amenityLabel(c, t)).join(', ');
  return (
    <div className="py-12 text-center" data-testid="amenity-empty">
      <span aria-hidden="true" className="material-symbols-outlined mb-3 block text-5xl text-outline">hotel</span>
      <p className="text-sm text-on-surface-variant">{codes.length === 1 ? t('Bu aramada hiçbir otel şu olanağı belirtmedi: {names}.', { names }) : codes.length > 1 ? t('Bu aramada hiçbir otel şu olanakların hepsini belirtmedi: {names}.', { names }) : t('Seçtiğiniz olanakların hepsine sahip otel bulunamadı.')}</p>
      <p className="mt-1 text-sm text-on-surface-variant">{t('Bilgiler otellerin beyanıdır. Filtreyi kaldırıp bir otelin sayfasından özel istekle sorabilirsiniz.')}</p>
      <button type="button" onClick={onClear} data-testid="amenity-clear"
        className={`mt-3 min-h-11 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary active:scale-[0.98] ${focus}`}>
        {t('Olanak filtresini kaldır')}
      </button>
    </div>
  );
}
