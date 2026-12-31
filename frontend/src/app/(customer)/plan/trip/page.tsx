'use client';

/** Seyahat planı (PHOTO-LED-DESIGN-CONTRACT 2.3, 5.3, 6.4): the cart's plan items as a day-by-day timeline. No backend change. */
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { hotelStayApi } from '@/lib/hotel-stay';
import { creditText, hotelCoverUrl } from '@/lib/hotel-media';
import { loadPlan } from '@/lib/plan';
import { agesOf, planPartyText, type PlanAges } from '@/lib/plan-party';
import { tripAgesOfHotel } from '@/lib/trip-context';
import type { PackagePreset } from '@/lib/curated-packages';
import { PackagePlanBanner } from '@/components/packages/PackagePlanBanner';
import { serviceFeeApi } from '@/lib/pricing';
import { effectiveFee } from '@/lib/service-fee';
import { buildTimeline, FEE_INCLUDED_TEXT, hasTripPlan, summaryLine } from '@/lib/trip-timeline';
import type { Hotel } from '@/lib/types';
import { useCartItems } from '@/components/trip/useCartItems';
import { useT } from '@/lib/i18n-context';
import { money, panelId, tabId, totalLabel, TripBudget, TripDays, TripTabs, type TripTab } from '@/components/trip/TripTimeline';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';
const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
const PRIMARY = `inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover active:bg-primary-pressed ${FOCUS}`;
const SECONDARY = `inline-flex min-h-11 items-center justify-center rounded-xl bg-surface-container-high px-5 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container-highest active:brightness-95 ${FOCUS}`;

export default function TripPlanPage() {
  const { t: tr, locale } = useT();
  const { items, ready } = useCartItems();
  const [tab, setTab] = useState<TripTab>('Plan');
  const [feePerPax, setFeePerPax] = useState(0);
  const [info, setInfo] = useState<{ quoteId: string; adults: number | null; ages: PlanAges | null; hotel: Hotel | null } | null>(null);
  const [planInfo, setPlanInfo] = useState<{ adults: number | null; ages: PlanAges; city: string | null }>({ adults: null, ages: {}, city: null });
  const [preset, setPreset] = useState<PackagePreset | null>(null);
  useEffect(() => {
    void Promise.resolve().then(() => setPreset(loadPlan()?.curatedPackage ?? null));
  }, []);

  // Same fee source as the cart page, so the plan total equals the cart total before points and promo codes.
  useEffect(() => {
    let alive = true;
    serviceFeeApi.publicFlight().then(f => { if (alive) setFeePerPax(effectiveFee(f)); }).catch(() => { /* no fee line */ });
    return () => { alive = false; };
  }, []);

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const p = loadPlan();
    setPlanInfo({ adults: p?.adults ?? null, ages: agesOf(p), city: p?.hotel?.city ?? p?.city ?? null });
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  // The hotel item carries only its quote: the quote gives the hotel (cover, credit, city) and the party size.
  const hotelItem = items.find(i => i.vertical === 'HOTEL');
  const quoteId = typeof hotelItem?.request.quoteId === 'string' ? hotelItem.request.quoteId : null;
  useEffect(() => {
    if (!quoteId) return;
    let alive = true;
    void (async () => {
      const q = await hotelStayApi.getQuote(quoteId).then(r => r.data).catch(() => null);
      const h = q ? await api.get<Hotel>(`/api/hotels/${encodeURIComponent(q.hotelId)}`).then(r => r.data ?? null).catch(() => null) : null;
      if (alive) setInfo({ quoteId, adults: q?.adults ?? null, ages: q ? tripAgesOfHotel(q.childrenAges ?? []) : null, hotel: h });
    })();
    return () => { alive = false; };
  }, [quoteId]);
  const current = info && info.quoteId === quoteId ? info : null;

  // PERSONA-FIXES 8.3: the whole party ("2 yetişkin, 1 çocuk, 1 bebek"), the hotel quote's children first, else the plan's.
  const partyAdults = current?.adults ?? planInfo.adults;
  const partyAges = current?.ages ?? planInfo.ages;
  const t = useMemo(() => ({
    ...buildTimeline(items, { adults: partyAdults, feePerPassenger: feePerPax }, tr),
    partyText: partyAdults ? planPartyText(partyAdults, partyAges, tr) : null,
  }), [items, partyAdults, partyAges, feePerPax, tr]);

  if (!ready) return <p role="status" className="text-sm text-on-surface-variant">{tr('Yükleniyor...')}</p>;

  if (!hasTripPlan(items)) {
    return (
      <div className="mx-auto max-w-xl space-y-4 py-8 text-center" data-testid="trip-plan-empty">
        <span className="material-symbols-outlined block text-5xl text-outline" aria-hidden="true">route</span>
        <h2 className="text-xl font-bold text-on-surface">{tr('Seyahat planı')}</h2>
        <p className="text-sm text-on-surface-variant">
          {items.length === 0
            ? tr('Sepetiniz boş. Seyahat planı, sepetinizde bir otel ile bir uçuş, otobüs veya araç olduğunda gün gün gösterilir.')
            : tr('Seyahat planı için sepetinizde bir otel ile bir uçuş, otobüs veya araç olmalıdır.')}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Link href="/plan" className={PRIMARY}>{tr('Tatil planlayın')}</Link>
          {items.length > 0 && <Link href="/cart" className={SECONDARY}>{tr('Sepete git')}</Link>}
        </div>
      </div>
    );
  }

  const hotel = current?.hotel ?? null;
  const city = hotel?.city ?? planInfo.city;
  const cover = hotel ? hotelCoverUrl(API_BASE, hotel) : null;
  const credit = cover ? creditText(hotel?.coverCredit, tr) : null;
  const title = city ? tr('{city} tatili', { city }) : tr('Seyahatiniz');
  const summary = summaryLine(t, tr);

  return (
    <div className="mx-auto max-w-[1200px] space-y-6">
      <h2 className="sr-only">{tr('Seyahat planı')}</h2>
      <PackagePlanBanner preset={preset} />
      <section aria-label={summary ? `${title}. ${summary}` : title}
        className={`relative flex flex-col justify-end overflow-hidden rounded-photo shadow-card ${cover ? 'min-h-44 sm:min-h-56' : 'bg-surface-container-lowest'}`}>
        {cover && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cover} alt="" className="absolute inset-0 size-full object-cover" />
            <div className="absolute inset-0 bg-photo-scrim" aria-hidden="true" />
          </>
        )}
        {credit && (
          <p className="absolute right-2 top-2 max-w-[90%] truncate rounded-full bg-photo-scrim px-2 py-0.5 text-xs text-on-photo" title={credit} data-testid="cover-credit">{credit}</p>
        )}
        <div className="relative space-y-1 p-6">
          <p className={`text-2xl font-bold sm:text-3xl ${cover ? 'text-on-photo' : 'text-on-surface'}`}>{title}</p>
          {summary && <p className={`text-base ${cover ? 'text-on-photo' : 'text-on-surface-variant'}`}>{summary}</p>}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="space-y-6">
          <TripTabs tab={tab} onChange={setTab} />
          <div role="tabpanel" id={panelId} aria-labelledby={tabId(tab)} tabIndex={0} className={`rounded-photo ${FOCUS}`}>
            {tab === 'Bütçe' ? <TripBudget t={t} /> : <TripDays t={t} tab={tab} cartEmpty={items.length === 0} />}
          </div>
        </div>

        <aside aria-label={tr('Özet')} className="space-y-4 rounded-photo bg-surface-container-lowest p-6 shadow-card lg:sticky lg:top-24">
          <dl className="space-y-3 text-sm">
            {t.dateRange && (
              <div>
                <dt className="sr-only">{tr('Tarihler')}</dt>
                <dd className="flex items-center gap-3 text-on-surface"><span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">calendar_month</span>{t.dateRange}{t.dayCount ? ` ${tr('· {dayCount} gün', { dayCount: t.dayCount })}` : ''}</dd>
              </div>
            )}
            {t.partySize && (
              <div>
                <dt className="sr-only">{tr('Kişi sayısı')}</dt>
                <dd className="flex items-center gap-3 text-on-surface"><span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">group</span>{t.partyText ?? tr('{partySize} kişi', { partySize: t.partySize })}</dd>
              </div>
            )}
          </dl>
          {t.total && (
            <div className="border-t border-outline-variant pt-4">
              <p className="text-sm text-on-surface-variant">{totalLabel(t, tr)}</p>
              <p className="num-strong text-2xl text-on-surface" data-testid="trip-total">{money(t.total.amount, t.total.currency, locale)}</p>
              {t.serviceFee > 0 && <p className="text-xs text-on-surface-variant">{tr(FEE_INCLUDED_TEXT)}</p>}
            </div>
          )}
          <Link href="/cart" className={`${PRIMARY} w-full`}>{tr('Sepete git')}</Link>
        </aside>
      </div>
    </div>
  );
}
