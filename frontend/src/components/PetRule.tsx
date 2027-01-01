'use client';

// D143: the pet rule of a hotel (hotel page, offer, order) and of a bus or car company (before buying).
import { useEffect, useState } from 'react';
import { useT } from '@/lib/i18n-context';
import { ASK_HOTEL, companyPetLine, hotelPetLines, petRuleIncomplete, type HotelPetRule } from '@/lib/pet-rules';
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
export function HotelPetRuleBlock({ hotelId, petsAllowed, onAsk, compact }: { hotelId: string | null | undefined; petsAllowed?: boolean; onAsk?: () => void; compact?: boolean }) {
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
        ? <button type="button" onClick={onAsk} className="text-primary underline underline-offset-2">{t(ASK_HOTEL)}</button>
        : <p className="text-on-surface-variant">{t(ASK_HOTEL)}</p>)}
    </div>
  );
}

/** Bus or car company: "Evcil hayvan kuralı: …" or nothing when the company said nothing. */
export function CompanyPetRule({ kind, organizationId }: { kind: 'bus' | 'car'; organizationId: string | null | undefined }) {
  const { t } = useT();
  const [rule, setRule] = useState<{ id: string; text: string | null } | null>(null);
  useEffect(() => {
    if (!organizationId) return;
    let cancelled = false;
    (kind === 'bus' ? petRulesApi.bus(organizationId) : petRulesApi.car(organizationId))
      .then(text => { if (!cancelled) setRule({ id: organizationId, text }); })
      .catch(() => { /* nothing shown */ });
    return () => { cancelled = true; };
  }, [kind, organizationId]);
  const line = rule && rule.id === organizationId ? companyPetLine(rule.text, t) : null;
  return line ? <p className="text-sm text-on-surface-variant" data-testid="company-pet-rule">{line}</p> : null;
}
