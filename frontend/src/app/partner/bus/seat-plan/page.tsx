'use client';

/**
 * DECISIONS-3112 3.3: "Koltuk planı" of one trip, phone width first. Free, Waylo sold, held and company sold seats;
 * the company marks free seats as sold by itself and takes them back. Waylo tickets cannot be touched here.
 */
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { usePartner } from '@/lib/partner-context';
import { isOrgStaff } from '@/lib/business-staff';
import { ApiError } from '@/lib/api';
import { GENDER_LABEL, busErrorMessage, formatTripTime, seatsPerRow, seatPlaceText, type Gender } from '@/lib/bus';
import { BusFront, BusBack } from '@/components/bus/BusEnds';
import {
  seatPlanApi, missingGenders, mixedNeighbourWarnings, setAllGenders, seatPlanErrorText, segmentLabel, selectable, BLOCK_GENDER_TEXT, MARK_SOLD_TEXT,
  RELEASE_TEXT, SEAT_PLAN_HINT, SEAT_PLAN_TITLE, SEAT_STATE_LABEL, type SeatPlan, type SeatPlanSeat, type SeatPlanState,
} from '@/lib/bus-seat-plan';
import { FormError, useFormError } from '@/lib/form-errors';
import { Button, EmptyState, LoadingRows, PageHeader, Section, focusRing, inputClass } from '@/components/partner/ui';
import { useToast } from '@/components/Toast';
import { cn } from '@/lib/utils';

const STATE_STYLE: Record<SeatPlanState, string> = {
  FREE: 'border border-outline bg-surface-container-lowest text-on-surface hover:bg-surface-container-low active:bg-surface-container',
  WAYLO_SOLD: 'bg-surface-container-highest text-on-surface-variant',
  HELD: 'border-2 border-dashed border-outline text-on-surface-variant',
  COMPANY_SOLD: 'bg-tertiary-container text-on-tertiary-container',
};
const GENDER_LETTER: Record<Gender, string> = { FEMALE: 'K', MALE: 'E' };

function rowsOf(seats: SeatPlanSeat[], per: number): SeatPlanSeat[][][] {
  const out: SeatPlanSeat[][][] = [];
  for (let i = 0; i < seats.length; i += per) { const r = seats.slice(i, i + per); out.push([r.slice(0, 2), r.slice(2)]); }
  return out;
}

function SeatPlanContent() {
  const tripId = useSearchParams().get('trip') ?? '';
  const { organizationId, membership, loading: workspaceLoading } = usePartner();
  const toast = useToast();
  const [plan, setPlan] = useState<SeatPlan | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [segment, setSegment] = useState<{ from: number; to: number } | null>(null);
  const [picked, setPicked] = useState<{ seatNo: number; gender: Gender | null }[]>([]);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const { error, attempt, setError } = useFormError();

  // version: bumped after a change to load the plan again
  useEffect(() => {
    let alive = true;
    if (!organizationId || !tripId) return;
    seatPlanApi.plan(organizationId, tripId, segment?.from, segment?.to)
      .then(r => { if (alive) { setPlan(r.data); setLoadError(null); } })
      .catch(e => { if (alive) setLoadError(busErrorMessage(e, 'Koltuk planı yüklenemedi.')); });
    return () => { alive = false; };
  }, [organizationId, tripId, segment, version]);
  const reload = () => setVersion(v => v + 1);

  const missing = useMemo(() => (plan ? missingGenders(plan.layout, plan.seats, picked) : []), [plan, picked]);
  const mixed = useMemo(() => (plan ? mixedNeighbourWarnings(plan.layout, plan.seats, picked) : []), [plan, picked]);

  if (!tripId) return <EmptyState icon="error" title="Sefer seçilmedi" description="Seferler sayfasından bir sefer seçin." />;
  if (workspaceLoading || (!plan && !loadError)) return <LoadingRows />;
  if (loadError || !plan) return <EmptyState icon="error" title="Yüklenemedi" description={loadError ?? ''} />;
  const cancelled = plan.tripStatus === 'CANCELLED';
  const last = plan.stops.length - 1;

  function toggle(s: SeatPlanSeat) {
    setError('');
    if (!selectable(s) || cancelled) return;
    setPicked(p => (p.some(x => x.seatNo === s.seatNo) ? p.filter(x => x.seatNo !== s.seatNo) : [...p, { seatNo: s.seatNo, gender: null }]));
  }

  async function mark() {
    if (!plan || !organizationId || picked.length === 0) return;
    if (missing.length > 0) { setError(BLOCK_GENDER_TEXT); return; }
    setBusy(true); setError('');
    try {
      await seatPlanApi.block(organizationId, tripId, {
        fromSeq: plan.fromSeq, toSeq: plan.toSeq, seats: picked,
        ...(name.trim() ? { name: name.trim() } : {}), ...(note.trim() ? { note: note.trim() } : {}),
      });
      toast.success(`${picked.length} koltuk satıldı olarak işaretlendi.`);
      setPicked([]); setName(''); setNote('');
      reload();
    } catch (e) {
      setError(seatPlanErrorText(e instanceof ApiError ? e.code : null) ?? busErrorMessage(e, 'Koltuklar işaretlenemedi.'));
      reload();
    } finally { setBusy(false); }
  }

  async function release(blockId: string, seatNo: number) {
    if (!organizationId) return;
    setBusy(true); setError('');
    try {
      await seatPlanApi.release(organizationId, tripId, blockId);
      toast.success(`Koltuk ${seatNo} yeniden satışta.`);
      reload();
    } catch (e) {
      setError(seatPlanErrorText(e instanceof ApiError ? e.code : null) ?? busErrorMessage(e, 'Koltuk geri alınamadı.'));
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-space-lg">
      <PageHeader title={`${SEAT_PLAN_TITLE}: ${plan.code}`} back={isOrgStaff(membership) ? { href: '/partner/bus/boarding', label: 'Binişe dön' } : { href: '/partner/bus/trips', label: 'Seferlere dön' }}
        subtitle={`${formatTripTime(plan.departureAt)} · ${segmentLabel(plan.stops, plan.fromSeq, plan.toSeq)}`} />
      <p className="max-w-prose text-sm text-on-surface-variant">{SEAT_PLAN_HINT}</p>

      {plan.stops.length > 2 && (
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 text-sm text-on-surface">
            Biniş
            <select className={cn(inputClass, 'min-h-11')} value={plan.fromSeq}
              onChange={e => { const from = Number(e.target.value); setPicked([]); setSegment({ from, to: Math.max(from + 1, plan.toSeq) }); }}>
              {plan.stops.slice(0, last).map(s => <option key={s.seq} value={s.seq}>{[s.city, s.terminalName].filter(Boolean).join(' ')}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-on-surface">
            İniş
            <select className={cn(inputClass, 'min-h-11')} value={plan.toSeq}
              onChange={e => { setPicked([]); setSegment({ from: plan.fromSeq, to: Number(e.target.value) }); }}>
              {plan.stops.filter(s => s.seq > plan.fromSeq).map(s => <option key={s.seq} value={s.seq}>{[s.city, s.terminalName].filter(Boolean).join(' ')}</option>)}
            </select>
          </label>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[auto_1fr]">
        <Section title="Koltuklar">
          <div className="mx-auto w-fit space-y-2 rounded-2xl border border-outline-variant px-4 py-5" role="group" aria-label="Koltuk planı">
            <BusFront />
            {rowsOf(plan.seats, seatsPerRow(plan.layout)).map((row, i) => (
              <div key={i} className="flex items-center justify-center gap-6">
                {row.map((block, k) => (
                  <div key={k} className="flex gap-1.5">
                    {block.map(s => {
                      const on = picked.some(p => p.seatNo === s.seatNo);
                      const label = `Koltuk ${s.seatNo}, ${on ? 'seçili' : SEAT_STATE_LABEL[s.state]}${s.gender ? `, ${GENDER_LABEL[s.gender]}` : ''}, ${seatPlaceText(plan.layout, s.seatNo, plan.seats.length)}`;
                      return (
                        <button key={s.seatNo} type="button" aria-label={label} aria-pressed={selectable(s) ? on : undefined}
                          disabled={!selectable(s) || cancelled} onClick={() => toggle(s)}
                          className={cn('relative flex h-11 w-11 flex-col items-center justify-center rounded-lg text-xs font-semibold transition-colors disabled:cursor-not-allowed',
                            on ? 'bg-primary text-on-primary' : STATE_STYLE[s.state], focusRing)}>
                          <span className="num">{s.seatNo}</span>
                          {s.gender && s.state !== 'FREE' && <span aria-hidden className="text-[10px] leading-none">{GENDER_LETTER[s.gender]}</span>}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            ))}
            <BusBack />
          </div>
          <ul className="mt-4 grid grid-cols-2 gap-2 text-xs text-on-surface-variant" aria-label="Renklerin anlamı">
            {(Object.keys(SEAT_STATE_LABEL) as SeatPlanState[]).map(st => (
              <li key={st} className="flex items-center gap-2">
                <span aria-hidden className={cn('inline-block h-4 w-4 rounded', STATE_STYLE[st])} />{SEAT_STATE_LABEL[st]}
              </li>
            ))}
            <li className="col-span-2">K kadın, E erkek yolcu.</li>
          </ul>
        </Section>

        <div className="space-y-6">
          <Section title="Seçilen koltuklar">
            {picked.length === 0 ? (
              <p className="text-sm text-on-surface-variant">{cancelled ? 'Sefer iptal edildi.' : 'Planda boş koltuklara dokunarak seçin.'}</p>
            ) : (
              <div className="space-y-3">
                {picked.length > 1 && (
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Tüm seçilen koltuklar">
                    {(['FEMALE', 'MALE'] as Gender[]).map(g => (
                      <button key={g} type="button" onClick={() => setPicked(all => setAllGenders(all, g))}
                        className={cn('min-h-11 rounded-full border border-outline-variant px-4 text-sm font-medium text-on-surface hover:bg-surface-container-low active:bg-surface-container', focusRing)}>
                        {g === 'FEMALE' ? 'Hepsi kadın' : 'Hepsi erkek'}
                      </button>
                    ))}
                  </div>
                )}
                {picked.map(p => (
                  <fieldset key={p.seatNo} className="flex flex-wrap items-center gap-2">
                    <legend className="sr-only">{`Koltuk ${p.seatNo} cinsiyet`}</legend>
                    <span className="num w-20 text-sm font-semibold text-on-surface">Koltuk {p.seatNo}</span>
                    {(['FEMALE', 'MALE'] as Gender[]).map(g => (
                      <button key={g} type="button" aria-pressed={p.gender === g}
                        onClick={() => setPicked(all => all.map(x => (x.seatNo === p.seatNo ? { ...x, gender: x.gender === g ? null : g } : x)))}
                        className={cn('min-h-11 rounded-full border px-4 text-sm font-medium transition-colors active:bg-surface-container',
                          p.gender === g ? 'border-primary bg-primary-container text-on-primary-container' : 'border-outline-variant text-on-surface hover:bg-surface-container-low', focusRing)}>
                        {GENDER_LABEL[g]}
                      </button>
                    ))}
                    {missing.includes(p.seatNo) && <span className="w-full text-xs text-error" role="alert">{BLOCK_GENDER_TEXT}</span>}
                  </fieldset>
                ))}
                {mixed.map(w => <p key={w} className="text-sm text-on-tertiary-container" data-testid="mixed-neighbour">{w}</p>)}
                <label className="flex flex-col gap-1 text-sm text-on-surface">
                  Yolcu adı (isteğe bağlı)
                  <input value={name} onChange={e => setName(e.target.value)} maxLength={150} autoComplete="off" className={cn(inputClass, 'min-h-11')} />
                </label>
                <label className="flex flex-col gap-1 text-sm text-on-surface">
                  Not (isteğe bağlı)
                  <input value={note} onChange={e => setNote(e.target.value)} maxLength={300} autoComplete="off" className={cn(inputClass, 'min-h-11')} />
                </label>
              </div>
            )}
            <FormError message={error} attempt={attempt} icon="error" className="mt-3 text-sm text-error" />
            <div className="mt-4">
              <Button icon="check" disabled={busy || picked.length === 0 || cancelled} onClick={() => void mark()}>{MARK_SOLD_TEXT}</Button>
            </div>
          </Section>

          <Section title="Sizin satışlarınız">
            {plan.blocks.length === 0 ? (
              <p className="text-sm text-on-surface-variant">Bu güzergahta işaretlediğiniz koltuk yok.</p>
            ) : (
              <ul className="divide-y divide-outline-variant">
                {plan.blocks.map(b => (
                  <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="text-sm text-on-surface">
                      <span className="num font-semibold">Koltuk {b.seatNo}</span>
                      {b.gender ? `, ${GENDER_LABEL[b.gender]}` : ''}
                      {b.name ? `, ${b.name}` : ''}
                      <span className="block text-xs text-on-surface-variant">{segmentLabel(plan.stops, b.fromSeq, b.toSeq)}{b.note ? `. ${b.note}` : ''}</span>
                    </span>
                    <Button variant="ghost" icon="undo" disabled={busy} onClick={() => void release(b.id, b.seatNo)}>{RELEASE_TEXT}</Button>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}

export default function BusSeatPlanPage() {
  return <Suspense fallback={<LoadingRows />}><SeatPlanContent /></Suspense>;
}
