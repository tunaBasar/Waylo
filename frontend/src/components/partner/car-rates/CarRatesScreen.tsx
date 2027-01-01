'use client';

/**
 * D125 partner "Fiyatlar" (CAR-SEASON-PRICES-CONTRACT 4): the rates as a list per branch (category, transmission, daily
 * price, seasons as short lines), one form open at a time, "Sezon fiyatı ekle" per rate and "Tüm fiyatlara sezon uygula"
 * above the list. Past seasons are folded.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePartner } from '@/lib/partner-context';
import {
  partnerCarApi, availableCombinations, formatMoney, sortRatesByOrder,
  type CategoryRate, type CategoryRateItem,
} from '@/lib/partner-car';
import { carSeasonApi } from '@/lib/car-seasons-api';
import { seasonLabel, splitSeasons, type RateSeason } from '@/lib/car-seasons';
import { istanbulToday } from '@/lib/trip-context';
import { Button, EmptyState, LoadingRows, PageHeader, Section } from '@/components/partner/ui';
import { BulkSeasonForm, RateForm, SeasonForm, rateTitle } from './RateForms';

type Open =
  | { kind: 'bulk' }
  | { kind: 'rate'; rateId: string }
  | { kind: 'newRate'; branchId: string }
  | { kind: 'season'; rateId: string; seasonId: string | null };

type BranchLite = { id: string; name: string; city: string };

function SeasonLine({ s, currency, onEdit, muted }: { s: RateSeason; currency: string; onEdit: () => void; muted?: boolean }) {
  return (
    <li>
      <button type="button" onClick={onEdit}
        className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-2 text-left text-sm hover:bg-surface-container-low active:bg-surface-container ${muted ? 'text-on-surface-variant' : 'text-on-surface'}`}
        aria-label={`Sezonu düzenleyin: ${seasonLabel(s)}, ${formatMoney(s.dailyRate, currency)}`}>
        <span className="min-w-0">{seasonLabel(s)}</span>
        <span className="num shrink-0 font-medium">{formatMoney(s.dailyRate, currency)}</span>
      </button>
    </li>
  );
}

export default function CarRatesScreen() {
  const { organizationId, loading: workspaceLoading, setHasUnsavedChanges } = usePartner();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rates, setRates] = useState<CategoryRate[]>([]);
  const [seasons, setSeasons] = useState<RateSeason[]>([]);
  const [branches, setBranches] = useState<BranchLite[]>([]);
  const [open, setOpenState] = useState<Open | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const today = istanbulToday();

  useEffect(() => {
    let alive = true;
    if (!organizationId) return;
    Promise.all([
      partnerCarApi.rates(organizationId),
      partnerCarApi.branches(organizationId),
      carSeasonApi.all(organizationId),
    ]).then(([r, b, s]) => {
      if (!alive) return;
      setRates(r.data ?? []);
      setBranches(b.data ?? []);
      setSeasons(s.data ?? []);
      setError(null);
    }).catch(e => {
      if (alive) setError(e instanceof Error ? e.message : 'Fiyatlar yüklenemedi.');
    }).finally(() => {
      if (alive) setLoading(false);
    });
    return () => { alive = false; };
  }, [organizationId]);

  // one form at a time; closing it drops its unsaved input
  const setOpen = useCallback((next: Open | null) => {
    setOpenState(next);
    setHasUnsavedChanges(false);
    if (next) setNotice(null);
  }, [setHasUnsavedChanges]);
  useEffect(() => () => setHasUnsavedChanges(false), [setHasUnsavedChanges]);
  const onDirty = useCallback((dirty: boolean) => setHasUnsavedChanges(dirty), [setHasUnsavedChanges]);

  const reloadSeasons = useCallback(async () => {
    if (!organizationId) return;
    setSeasons((await carSeasonApi.all(organizationId)).data ?? []);
  }, [organizationId]);

  const seasonsOf = useMemo(() => {
    const m = new Map<string, RateSeason[]>();
    for (const s of seasons) m.set(s.rateId, [...(m.get(s.rateId) ?? []), s]);
    return m;
  }, [seasons]);

  if (workspaceLoading || loading) return <LoadingRows />;
  if (error) return <EmptyState icon="error" title="Fiyatlar yüklenemedi" description={error} />;
  const orgId = organizationId!;

  const saveRate = async (item: CategoryRateItem) => {
    const res = await partnerCarApi.upsertRates(orgId, { items: [item] });
    setRates(res.data ?? []);
    setOpen(null);
    setNotice(`${rateTitle(item)} fiyatı kaydedildi.`);
  };

  return (
    <div className="space-y-space-lg">
      <PageHeader title="Fiyatlar" subtitle="Şube, kategori ve vites başına günlük fiyat ve sezon fiyatları" />

      {branches.length === 0 ? (
        <EmptyState icon="attach_money" title="Şube yok" description="Fiyat tanımlamak için önce bir şube oluşturun." />
      ) : (
        <>
          {open?.kind === 'bulk' ? (
            <BulkSeasonForm branches={branches} rates={rates} today={today} onDirty={onDirty} onCancel={() => setOpen(null)}
              preview={async f => (await carSeasonApi.bulk(orgId, f, true)).data?.items ?? []}
              apply={async f => {
                const res = await carSeasonApi.bulk(orgId, f, false);
                await reloadSeasons();
                setOpen(null);
                setNotice(`${res.data?.items.length ?? 0} fiyata sezon eklendi.`);
              }} />
          ) : rates.length > 0 && (
            <Button variant="secondary" icon="date_range" className="w-full sm:w-auto" onClick={() => setOpen({ kind: 'bulk' })}>
              Tüm fiyatlara sezon uygula
            </Button>
          )}
          {notice && <p role="status" className="text-sm font-medium text-success">{notice}</p>}

          {branches.map(branch => {
            const own = rates.filter(r => r.branchId === branch.id);
            const sorted = sortRatesByOrder(own) as CategoryRate[];
            const choices = availableCombinations(own);
            const adding = open?.kind === 'newRate' && open.branchId === branch.id;
            return (
              <Section key={branch.id} title={`${branch.name} (${branch.city})`} bodyClassName="space-y-3"
                actions={choices.length > 0 && !adding ? (
                  <Button variant="ghost" icon="add" onClick={() => setOpen({ kind: 'newRate', branchId: branch.id })}>Fiyat ekle</Button>
                ) : undefined}>
                {adding && (
                  <RateForm isNew choices={choices} onDirty={onDirty} onCancel={() => setOpen(null)} onSave={saveRate}
                    initial={{ branchId: branch.id, category: choices[0].category, transmission: choices[0].transmission, currency: own[0]?.currency ?? 'TRY',
                      dailyRate: 0, depositAmount: 0, kmLimitPerDay: null, extraKmFee: null, minDriverAge: 21, minLicenseYears: 2 }} />
                )}
                {sorted.length === 0 && !adding && (
                  <EmptyState bare icon="price_check" title="Henüz fiyat yok" description="Bu şube için Fiyat ekle ile ilk fiyatı tanımlayın." />
                )}
                <ul className="space-y-3">
                  {sorted.map(rate => {
                    const { current, past } = splitSeasons(seasonsOf.get(rate.id) ?? [], today);
                    const editing = open?.kind === 'rate' && open.rateId === rate.id;
                    const seasonOpen = open?.kind === 'season' && open.rateId === rate.id ? open : null;
                    const editedSeason = seasonOpen?.seasonId ? (seasonsOf.get(rate.id) ?? []).find(s => s.id === seasonOpen.seasonId) ?? null : null;
                    if (editing) {
                      return <li key={rate.id}><RateForm isNew={false} choices={[]} initial={rate} onDirty={onDirty} onCancel={() => setOpen(null)} onSave={saveRate} /></li>;
                    }
                    return (
                      <li key={rate.id} className="rounded-lg border border-outline-variant p-3">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                          <h3 className="text-sm font-semibold text-on-surface">{rateTitle(rate)}</h3>
                          <p className="text-sm text-on-surface-variant">
                            <span className="num-strong text-base text-on-surface">{formatMoney(rate.dailyRate, rate.currency)}</span> / gün
                          </p>
                        </div>
                        <p className="mt-0.5 text-xs text-on-surface-variant">
                          Depozito {formatMoney(rate.depositAmount, rate.currency)}, {rate.kmLimitPerDay == null ? 'sınırsız km' : `günde ${rate.kmLimitPerDay} km`}, en az {rate.minDriverAge} yaş
                        </p>
                        {current.length > 0 && (
                          <ul className="mt-2 border-t border-outline-variant pt-1" aria-label="Sezon fiyatları">
                            {current.map(s => <SeasonLine key={s.id} s={s} currency={rate.currency} onEdit={() => setOpen({ kind: 'season', rateId: rate.id, seasonId: s.id })} />)}
                          </ul>
                        )}
                        {past.length > 0 && (
                          <details className="mt-1 text-sm">
                            <summary className="flex min-h-11 cursor-pointer items-center px-2 text-on-surface-variant">Geçmiş sezonlar ({past.length})</summary>
                            <ul>{past.map(s => <SeasonLine key={s.id} s={s} muted currency={rate.currency} onEdit={() => setOpen({ kind: 'season', rateId: rate.id, seasonId: s.id })} />)}</ul>
                          </details>
                        )}
                        {seasonOpen ? (
                          <div className="mt-3">
                            <SeasonForm key={seasonOpen.seasonId ?? 'new'} rate={rate} season={editedSeason} today={today} onDirty={onDirty}
                              onCancel={() => setOpen(null)}
                              onSave={async f => {
                                if (editedSeason) await carSeasonApi.update(orgId, rate.id, editedSeason.id, f);
                                else await carSeasonApi.create(orgId, rate.id, f);
                                await reloadSeasons();
                                setOpen(null);
                                setNotice(`${rateTitle(rate)} için sezon kaydedildi.`);
                              }}
                              onDelete={editedSeason ? async () => {
                                await carSeasonApi.remove(orgId, rate.id, editedSeason.id);
                                await reloadSeasons();
                                setOpen(null);
                                setNotice('Sezon silindi.');
                              } : null} />
                          </div>
                        ) : (
                          <div className="mt-2 flex flex-wrap gap-2">
                            <Button variant="secondary" icon="add" onClick={() => setOpen({ kind: 'season', rateId: rate.id, seasonId: null })}>Sezon fiyatı ekle</Button>
                            <Button variant="ghost" icon="edit" onClick={() => setOpen({ kind: 'rate', rateId: rate.id })}>Fiyatı düzenle</Button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </Section>
            );
          })}
        </>
      )}
    </div>
  );
}
