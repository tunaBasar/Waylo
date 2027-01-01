'use client';

import { BudgetLine } from '@/components/trip/BudgetLine';
import { useRef, type KeyboardEvent } from 'react';
import { FEE_INCLUDED_TEXT, FREE_DAY_TEXT, type RowKind, type Timeline, type TimelineRow } from '@/lib/trip-timeline';
import { useT } from '@/lib/i18n-context';
import { trT, type TFn } from '@/lib/i18n';

export const TRIP_TABS = ['Plan', 'Otel', 'Ulaşım', 'Bütçe'] as const;
export type TripTab = (typeof TRIP_TABS)[number];

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
const ICON: Record<RowKind, string> = {
  FLIGHT: 'flight', BUS: 'directions_bus', CAR_PICKUP: 'directions_car', CAR_RETURN: 'directions_car', CHECK_IN: 'key', CHECK_OUT: 'bed',
};
const VERTICAL_LABEL: Record<string, string> = { HOTEL: 'Otel', CAR: 'Araç', FLIGHT: 'Uçuş', BUS: 'Otobüs' };

export const money = (amount: number, currency: string, locale = 'tr-TR') => new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(amount);
export const tabId = (t: TripTab) => `trip-tab-${TRIP_TABS.indexOf(t)}`;
export const panelId = 'trip-panel';

/** Plan · Otel · Ulaşım · Bütçe as a WAI-ARIA tablist: roving tabindex, arrows, Home and End. */
export function TripTabs({ tab, onChange }: { tab: TripTab; onChange: (t: TripTab) => void }) {
  const { t: tr } = useT();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const n = TRIP_TABS.length;
    const next = e.key === 'ArrowRight' ? (idx + 1) % n : e.key === 'ArrowLeft' ? (idx - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    onChange(TRIP_TABS[next]);
    refs.current[next]?.focus();
  };
  return (
    <div role="tablist" aria-label={tr('Seyahat planı bölümleri')} className="flex gap-1 rounded-photo bg-surface-container-lowest p-1 shadow-sm">
      {TRIP_TABS.map((k, idx) => {
        const on = k === tab;
        return (
          <button key={k} ref={el => { refs.current[idx] = el; }} type="button" role="tab" id={tabId(k)} aria-selected={on} aria-controls={panelId}
            tabIndex={on ? 0 : -1} onClick={() => onChange(k)} onKeyDown={e => onKey(e, idx)}
            className={`min-h-11 flex-1 rounded-2xl px-3 text-sm font-semibold transition-colors ${FOCUS} ${on
              ? 'bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed'
              : 'text-on-surface-variant hover:bg-surface-container-low active:bg-surface-container'}`}>
            {tr(k)}
          </button>
        );
      })}
    </div>
  );
}

function Row({ row, last }: { row: TimelineRow; last: boolean }) {
  const { t: tr } = useT();
  return (
    <li className="flex gap-3 sm:gap-4">
      <div className="flex w-10 shrink-0 flex-col items-center">
        <span className="mt-3 flex size-10 items-center justify-center rounded-full bg-primary-container text-on-primary-container">
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">{ICON[row.kind]}</span>
        </span>
        {!last && <span className="mt-1 w-0.5 flex-1 bg-outline-variant" aria-hidden="true" />}
      </div>
      <div className="mb-2 flex flex-1 items-center gap-3 rounded-photo bg-surface-container-lowest p-4 shadow-card">
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold text-on-surface">{row.title}</p>
          {row.subtitle && <p className="text-sm text-on-surface-variant">{row.subtitle}</p>}
        </div>
        {row.time && (
          <div className="text-right">
            <p className="num-strong text-base text-primary"><span className="sr-only">{tr('Saat')} </span>{row.time}</p>
            {row.defaultTime && <p className="text-xs text-on-surface-variant">{tr('varsayılan')}</p>}
          </div>
        )}
      </div>
    </li>
  );
}

function Rows({ rows }: { rows: TimelineRow[] }) {
  return <ul className="space-y-0">{rows.map((r, idx) => <Row key={r.key} row={r} last={idx === rows.length - 1} />)}</ul>;
}

/** Plan / Otel / Ulaşım: the day-by-day timeline, filtered by group. */
export function TripDays({ t, tab, cartEmpty }: { t: Timeline; tab: Exclude<TripTab, 'Bütçe'>; cartEmpty: boolean }) {
  const { t: tr } = useT();
  const filter = (rows: TimelineRow[]) => (tab === 'Otel' ? rows.filter(r => r.group === 'HOTEL') : tab === 'Ulaşım' ? rows.filter(r => r.group === 'TRANSPORT') : rows);
  const days = t.days.map(d => ({ ...d, shown: filter(d.rows) })).filter(d => tab === 'Plan' || d.shown.length > 0);
  const undated = filter(t.undated);
  return (
    <div className="space-y-6">
      {days.map(d => (
        <section key={d.date} aria-labelledby={`day-${d.date}`} className="space-y-2">
          <h3 id={`day-${d.date}`} className="text-lg font-bold text-on-surface">
            {tr('Gün {index}', { index: d.index })} <span className="ml-2 text-sm font-normal text-on-surface-variant">{d.label}</span>
          </h3>
          {d.shown.length === 0
            ? <p className="rounded-photo border border-dashed border-outline-variant px-4 py-3 text-sm text-on-surface-variant">{tr(FREE_DAY_TEXT)}</p>
            : <Rows rows={d.shown} />}
        </section>
      ))}
      {undated.length > 0 && (
        <section aria-labelledby="day-undated" className="space-y-2">
          <h3 id="day-undated" className="text-lg font-bold text-on-surface">{tr('Tarihi belirtilmemiş')}</h3>
          <Rows rows={undated} />
        </section>
      )}
      {days.length === 0 && undated.length === 0 && (
        <p className="text-sm text-on-surface-variant">{cartEmpty ? tr('Sepetiniz boş.') : tr('Bu bölümde ürün yok.')}</p>
      )}
      {tab !== 'Ulaşım' && t.days.some(d => d.rows.some(r => r.defaultTime)) && (
        <p className="text-xs text-on-surface-variant">{tr('Otel giriş ve çıkış saatleri varsayılan değerlerdir.')}</p>
      )}
    </div>
  );
}

export const totalLabel = (p: Timeline, t: TFn = trT) => (p.partyText ? t('Toplam · {partyText}', { partyText: p.partyText })
  : p.partySize ? t('Toplam · {partySize} kişi', { partySize: p.partySize }) : t('Toplam'));

/** Bütçe: one line per cart item, the service fee on its own line, the total. */
export function TripBudget({ t }: { t: Timeline }) {
  const { t: tr, locale } = useT();
  return (
    <div className="space-y-3 rounded-photo bg-surface-container-lowest p-4 shadow-card sm:p-6">
      <ul className="space-y-3">
        {t.budget.map(b => (
          <li key={b.itemId} className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-on-surface-variant">{VERTICAL_LABEL[b.vertical] ? tr(VERTICAL_LABEL[b.vertical]) : b.vertical}</p>
              <p className="text-sm text-on-surface">{b.title}</p>
            </div>
            {b.amount != null && b.currency
              ? <span className="num-strong text-sm text-on-surface">{money(b.amount, b.currency, locale)}</span>
              : <span className="text-sm text-on-surface-variant">{tr('Fiyat sepette')}</span>}
          </li>
        ))}
        {t.serviceFee > 0 && t.total && (
          <li className="flex items-center gap-3">
            <div className="flex-1">
              <p className="text-xs font-semibold text-on-surface-variant">{tr('Uçuş')}</p>
              <p className="text-sm text-on-surface">{tr('Hizmet bedeli')}</p>
            </div>
            <span className="num-strong text-sm text-on-surface">{money(t.serviceFee, t.total.currency, locale)}</span>
          </li>
        )}
      </ul>
      {t.total && (
        <div className="flex items-center gap-3 border-t border-outline-variant pt-3">
          <div className="flex-1">
            <p className="text-base font-semibold text-on-surface">{totalLabel(t, tr)}</p>
            {t.serviceFee > 0 && <p className="text-xs text-on-surface-variant">{tr(FEE_INCLUDED_TEXT)}</p>}
          </div>
          <span className="num-strong text-lg text-on-surface">{money(t.total.amount, t.total.currency, locale)}</span>
        </div>
      )}
      <BudgetLine total={t.total} />
    </div>
  );
}
