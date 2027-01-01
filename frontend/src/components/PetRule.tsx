'use client';

// D143: the pet rule of a hotel (hotel page, offer, order) and of a bus or car company (before buying).
import { useEffect, useState } from 'react';
import { SourceLanguageNote } from '@/components/i18n/SourceLanguageNote';
import { useT } from '@/lib/i18n-context';
import { ASK_HOTEL, ASK_HOTEL_HINT, companyPetLine, hotelPetLines, petFeeNote, petRuleIncomplete, type HotelPetRule } from '@/lib/pet-rules';
import { petRulesApi } from '@/lib/pet-rules-api';

/** GET /api/hotels/{id}/pet-rule; undefined while loading, null after an error (then nothing is claimed). */
export function useHotelPetRule(hotelId: string | null | undefined): HotelPetRule | null | undefined {
  const [state, setState] = useState<{ id: string; rule: HotelPetRule | null } | null>(null);
  useEffect(() => {
    if (!hotelId) return;
    let cancelled = false;
    petRulesApi.hotel(hotelId).then(rule => { if (!cancelled) setState({ id: hotelId, rule }); })
      .catch(() => { if (!cancelled) setState({ id: hotelId, rule: null }); });
    return () => { cancelled = true; };
  }, [hotelId]);
  return state && state.id === hotelId ? state.rule : undefined;
}

/**
 * The hotel's pet lines. Shown when the hotel accepts pets (amenity pets_allowed) or stated a rule. A missing fact
 * gives "Kuralı otele sorun": with `onAsk` a button that prefills the special request, else plain text.
 */
export function HotelPetRuleBlock({ hotelId, petsAllowed, onAsk, compact, totalText = null, askLabel }: { hotelId: string | null | undefined; petsAllowed?: boolean; onAsk?: () => void; compact?: boolean; askLabel?: string; /** z7: "₺5.400" of the offer */ totalText?: string | null }) {
  const { t } = useT();
  const rule = useHotelPetRule(hotelId);
  if (rule === undefined) return null;
  const lines = hotelPetLines(rule, t);
  if (!lines.length && !petsAllowed) return null;
  return (
    <div className={compact ? 'space-y-1 text-sm' : 'space-y-1 rounded-photo bg-surface-container-lowest p-5 text-sm shadow-card lg:p-6'} data-testid="pet-rule">
      <p className="font-semibold text-on-surface">
        <span aria-hidden="true" className="material-symbols-outlined mr-1 align-middle text-[18px] text-primary">pets</span>{t('Evcil hayvan')}
      </p>
      {lines.map(l => <p key={l} className="text-on-surface">{l}</p>)}
      {petRuleIncomplete(rule) && (onAsk
        ? <button type="button" onClick={onAsk} className="min-h-11 text-left text-primary underline underline-offset-2" data-testid="pet-ask">{askLabel ?? t(ASK_HOTEL)}</button>
        : <p className="text-on-surface-variant">{t(ASK_HOTEL_HINT)}</p>)}
      {petFeeNote(rule, totalText, t) && <p className="text-on-surface-variant" data-testid="pet-fee-note">{petFeeNote(rule, totalText, t)}</p>}
    </div>
  );
}

const cache = new Map<string, Promise<string | null>>();
const companyRule = (kind: 'bus' | 'car', org: string) => {
  const k = `${kind}|${org}`;
  if (!cache.has(k)) cache.set(k, (kind === 'bus' ? petRulesApi.bus(org) : petRulesApi.car(org)).catch(e => { cache.delete(k); throw e; }));
  return cache.get(k)!;
};

/**
 * Bus or car company: "Evcil hayvan kuralı: …", or "Evcil hayvan: Firma belirtmedi, özel istekle sorun." (z7: a
 * missing line read as "no"). With `onAsk` the unstated line gets the "Firmaya sor" button that fills the request.
 */
export function CompanyPetRule({ kind, organizationId, onAsk, className = 'text-sm text-on-surface-variant' }: { kind: 'bus' | 'car'; organizationId: string | null | undefined; onAsk?: () => void; className?: string }) {
  const { t } = useT();
  const [rule, setRule] = useState<{ id: string; text: string | null } | null>(null);
  useEffect(() => {
    if (!organizationId) return;
    let cancelled = false;
    companyRule(kind, organizationId).then(text => { if (!cancelled) setRule({ id: organizationId, text }); }).catch(() => { /* nothing shown */ });
    return () => { cancelled = true; };
  }, [kind, organizationId]);
  if (!rule || rule.id !== organizationId) return null;
  const stated = !!rule.text?.trim();
  return (
    <div className={className} data-testid="company-pet-rule">{companyPetLine(rule.text, t)}
      {stated && <SourceLanguageNote by="company" className="not-italic" />}
      {!stated && onAsk && <>{' '}<button type="button" onClick={onAsk} className="font-medium text-primary underline" data-testid="company-pet-ask">{t('Firmaya sor')}</button></>}
    </div>
  );
}
