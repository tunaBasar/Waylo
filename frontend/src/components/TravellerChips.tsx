'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n-context';
import { travellersApi } from '@/lib/travellers-api';
import { CHIPS_TITLE, fullName, SAVE_TRAVELLER_TEXT, UPDATE_TRAVELLER_TEXT, type Traveller } from '@/lib/travellers';

/**
 * Saved travellers of the signed-in customer for passenger forms (SAVED-TRAVELLERS-CONTRACT.md 3). Guests (and a
 * failed load) get null: no chips and no save checkbox. Identity numbers stay in component memory.
 */
export function useSavedTravellers(): Traveller[] | null {
  const { user } = useAuth();
  const uid = user?.id ?? null;
  // Keyed by the account so another account never sees the previous list.
  const [loaded, setLoaded] = useState<{ uid: string; list: Traveller[] | null } | null>(null);
  useEffect(() => {
    if (!uid) return undefined;
    let alive = true;
    travellersApi.list()
      .then(list => { if (alive) setLoaded({ uid, list }); })
      .catch(() => { if (alive) setLoaded({ uid, list: null }); });
    return () => { alive = false; };
  }, [uid]);
  return uid && loaded?.uid === uid ? loaded.list : null;
}

/**
 * "Kayıtlı yolcular" chip row above one passenger card. The caller applies `fillCard` on pick; `disabledIds`:
 * travellers used on another card of the same order; pass only travellers that fit the card (`fitsType` on child and
 * infant cards). Renders nothing when there is nothing to offer. Drops into any passenger card with a few lines.
 */
export function TravellerChips({ travellers, selectedId, disabledIds, onPick, label }: {
  travellers: Traveller[] | null;
  selectedId: string | null;
  disabledIds?: Set<string>;
  onPick: (t: Traveller) => void;
  /** Screen reader name of the card, e.g. "Koltuk 12" or "2. yolcu". */
  label?: string;
}) {
  const { t } = useT();
  if (!travellers || travellers.length === 0) return null;
  return (
    <div role="group" aria-label={label ? `${label}: ${t(CHIPS_TITLE)}` : t(CHIPS_TITLE)} className="w-full space-y-1">
      <p className="text-xs font-medium text-on-surface-variant">{t(CHIPS_TITLE)}</p>
      <div className="flex flex-wrap gap-2">
        {travellers.map(tv => {
          const selected = tv.id === selectedId;
          const off = !selected && !!disabledIds?.has(tv.id);
          const name = fullName(tv);
          return (
            <button key={tv.id} type="button" disabled={off} aria-pressed={selected} onClick={() => onPick(tv)}
              aria-label={`${label ? `${label} ` : ''}${off ? t('{title}: {name}, başka bir yolcuda kullanıldı', { title: t(CHIPS_TITLE), name }) : `${t(CHIPS_TITLE)}: ${name}`}`}
              className={`inline-flex min-h-10 max-w-[16rem] items-center gap-1 rounded-full border px-4 text-sm font-medium transition-colors
                focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.98]
                disabled:cursor-not-allowed disabled:opacity-45
                ${selected
                  ? 'border-primary bg-primary-container text-on-primary-container'
                  : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container-low active:bg-surface-container'}`}>
              {selected && <span aria-hidden="true" className="material-symbols-outlined text-[18px]">check</span>}
              <span className="truncate">{name}</span>
            </button>
          );
        })}
      </div>
      {/* y1: a saved traveller without a T.C. number leaves that field empty; say it next to the field */}
      {(() => { const sel = travellers.find(x => x.id === selectedId); return sel && sel.identityType !== 'PASSPORT' && !sel.identityNumber
        ? <p role="status" className="text-xs font-medium text-on-surface" data-testid="traveller-no-tckn">{t('{name} için kayıtlı T.C. kimlik numarası yok. Numarayı aşağıdaki alana yazın.', { name: fullName(sel) })}</p> : null; })()}
    </div>
  );
}

/**
 * Checkbox under a passenger card: "Yolcularıma kaydet" (card not filled from a chip, off by default) or
 * "Kayıtlı yolcuyu güncelle" (chip-filled card whose fields were changed). The caller hides it for guests.
 */
export function SaveTravellerCheck({ mode, checked, onChange, label }: {
  mode: 'save' | 'update'; checked: boolean; onChange: (on: boolean) => void; label?: string;
}) {
  const { t } = useT();
  const text = t(mode === 'save' ? SAVE_TRAVELLER_TEXT : UPDATE_TRAVELLER_TEXT);
  return (
    <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg pr-2 text-sm text-on-surface has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary">
      <input type="checkbox" className="h-5 w-5 accent-primary" checked={checked} onChange={e => onChange(e.target.checked)}
        aria-label={label ? `${label}: ${text}` : text} />
      <span>{text}</span>
    </label>
  );
}
