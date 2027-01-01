'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '@/lib/api';
import { pricingApi } from '@/lib/pricing';
import { useSingleFlight } from '@/lib/use-single-flight';
import { useUsers, userLabel } from '@/components/admin/useUsers';
import { Button, Field, inputClass, LoadingRows, PageHeader, Section } from '@/components/panel';
import {
  dmy, groupRows, NO_RATE_TEXT, parsePercent, pct, splitInclusive, TAX_TYPE_LABEL, TAX_TYPES, TAX_VERTICAL_LABEL,
  TAX_VERTICALS, taxLinesText, todayIstanbul, upcomingChanges, type TaxRow, type TaxType, type TaxVertical,
} from '@/lib/tax-rates';

const errorText = (cause: unknown, fallback: string) => (cause instanceof ApiError ? cause.message || fallback : fallback);
const money = (v: number) => v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The split of 1.000,00 TL with the rates in effect today, "Vergiler dahil" wording as on the order screens. */
function Example({ rows, vertical }: { rows: TaxRow[]; vertical: TaxVertical }) {
  const today = useMemo(() => new Date(), []);
  const active = TAX_TYPES.map(t => groupRows(rows, vertical, t, today).current).filter((r): r is TaxRow => r !== null);
  if (active.length === 0) return <p className="text-sm text-on-surface-variant">{NO_RATE_TEXT}</p>;
  const s = splitInclusive(1000, active.map(r => ({ type: r.taxType, rate: r.rate })));
  return (
    <p className="text-sm text-on-surface-variant" data-testid={`tax-example-${vertical}`}>
      1.000,00 TL tutarında matrah {money(s.base)} TL. Vergiler dahil: {taxLinesText(s.lines)}.
    </p>
  );
}

function RateCard({ rows, vertical, type, onChanged, setError }: {
  rows: TaxRow[]; vertical: TaxVertical; type: TaxType; onChanged: () => Promise<void>; setError: (m: string) => void;
}) {
  const flight = useSingleFlight();
  const g = groupRows(rows, vertical, type);
  const today = todayIstanbul();
  const [editId, setEditId] = useState<string | null>(null);
  const users = useUsers(rows.map(r => r.createdBy));
  const [editRate, setEditRate] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editNote, setEditNote] = useState('');

  function startEdit(r: TaxRow) {
    setEditId(r.id);
    setEditRate(String(Math.round(r.rate * 10000) / 100).replace('.', ','));
    setEditDate(r.validFrom.slice(0, 10));
    setEditNote(r.note ?? '');
  }

  async function save(r: TaxRow) {
    const rate = parsePercent(editRate);
    if (rate === null) { setError('Oran 0 ile 100 arasında bir yüzde olmalı, örneğin 1 ya da 1,5.'); return; }
    await flight(`tax-edit:${r.id}`, async () => {
      setError('');
      try {
        await pricingApi.updateTaxRate(r.id, { rate, validFrom: `${editDate}T00:00:00`, note: editNote });
        setEditId(null);
        await onChanged();
      } catch (cause) { setError(errorText(cause, 'Oran güncellenemedi')); }
    });
  }

  async function remove(r: TaxRow) {
    await flight(`tax-del:${r.id}`, async () => {
      setError('');
      try { await pricingApi.deleteTaxRate(r.id); await onChanged(); } catch (cause) { setError(errorText(cause, 'Oran silinemedi')); }
    });
  }

  if (g.history.length === 0) return null;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h4 className="text-sm font-semibold text-on-surface">{TAX_TYPE_LABEL[type]}</h4>
        <p className="num-strong text-lg text-primary" data-testid={`tax-current-${vertical}-${type}`}>{g.current ? pct(g.current.rate) : 'Yürürlükte oran yok'}</p>
        {g.next && <p className="text-xs text-on-surface-variant">{dmy(g.next.validFrom)} tarihinde {pct(g.next.rate)} olacak</p>}
      </div>
      <ul className="divide-y divide-outline-variant text-sm">
        {g.history.map(r => {
          const started = r.validFrom.slice(0, 10) <= today;
          return (
            <li key={r.id} className="py-2">
              {editId === r.id ? (
                <div className="grid gap-2 sm:grid-cols-4">
                  <input aria-label="Oran (%)" value={editRate} onChange={e => setEditRate(e.target.value)} className={inputClass} inputMode="decimal" />
                  <input aria-label="Başlangıç" type="date" min={today} value={editDate} onChange={e => setEditDate(e.target.value)} className={inputClass} />
                  <input aria-label="Not" value={editNote} onChange={e => setEditNote(e.target.value)} maxLength={300} className={inputClass} />
                  <div className="flex gap-2">
                    <Button onClick={() => void save(r)}>Kaydet</Button>
                    <Button variant="ghost" onClick={() => setEditId(null)}>Vazgeç</Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="num-strong text-on-surface">{pct(r.rate)}</span>
                    <span className="ml-3 text-on-surface-variant">{dmy(r.validFrom)} tarihinden itibaren</span>
                    {r.note && <p className="text-xs text-on-surface-variant">{r.note}</p>}
                    <p className="text-xs text-on-surface-variant">{r.createdBy ? `Ekleyen ${userLabel(users, r.createdBy) ?? 'bir yönetici'}` : 'Ekleyen bilinmiyor'}{r.createdAt ? `, ${new Date(r.createdAt).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' })}` : ''}</p>
                  </div>
                  {!started && (
                    <div className="flex gap-2">
                      <Button variant="secondary" onClick={() => startEdit(r)}>Düzenle</Button>
                      <Button variant="danger" onClick={() => void remove(r)}>Sil</Button>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function AdminTaxRatesPage() {
  const flight = useSingleFlight();
  const [rows, setRows] = useState<TaxRow[] | null>(null);
  const [error, setError] = useState('');
  const [vertical, setVertical] = useState<TaxVertical>('HOTEL');
  const [taxType, setTaxType] = useState<TaxType>('KDV');
  const [rate, setRate] = useState('');
  const [validFrom, setValidFrom] = useState(todayIstanbul());
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    try { setRows((await pricingApi.taxRates()).data as TaxRow[]); } catch (cause) { setError(errorText(cause, 'Vergi oranları yüklenemedi')); setRows([]); }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  const today = todayIstanbul();
  const hasRows = (rows ?? []).some(r => r.vertical === vertical && r.taxType === taxType && r.scopeOrgId == null);
  const banners = rows ? upcomingChanges(rows) : [];

  async function add(event: FormEvent) {
    event.preventDefault();
    const parsed = parsePercent(rate);
    if (parsed === null) { setError('Oran 0 ile 100 arasında bir yüzde olmalı, örneğin 1 ya da 1,5.'); return; }
    await flight('tax-create', async () => {
      setError('');
      try {
        await pricingApi.createTaxRate({ vertical, taxType, rate: parsed, validFrom: `${validFrom}T00:00:00`, ...(note.trim() ? { note: note.trim() } : {}) });
        setRate(''); setNote('');
        await load();
      } catch (cause) { setError(errorText(cause, 'Oran eklenemedi')); }
    });
  }

  return (
    <div className="space-y-space-md">
      <PageHeader title="Vergi oranları" subtitle="Tarihli oran tablosu: yürürlükteki satır değişmez, değişiklik yeni tarihli satırla yapılır." />
      {error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
      {banners.map(b => <p key={b} className="rounded-lg bg-warning-container px-3 py-2 text-sm text-on-warning-container">{b}</p>)}

      <Section id="tax-new" title="Yeni oran ekle">
        <form onSubmit={add} className="grid gap-4 md:grid-cols-6">
          <Field label="Ürün türü">
            <select value={vertical} onChange={e => setVertical(e.target.value as TaxVertical)} className={inputClass}>
              {TAX_VERTICALS.map(v => <option key={v} value={v}>{TAX_VERTICAL_LABEL[v]}</option>)}
            </select>
          </Field>
          <Field label="Vergi">
            <select value={taxType} onChange={e => setTaxType(e.target.value as TaxType)} className={inputClass}>
              {TAX_TYPES.map(t => <option key={t} value={t}>{TAX_TYPE_LABEL[t]}</option>)}
            </select>
          </Field>
          <Field label="Oran (%)" hint="1 yazarsanız %1 olur">
            <input value={rate} onChange={e => setRate(e.target.value)} required inputMode="decimal" className={inputClass} />
          </Field>
          <Field label="Başlangıç" hint={hasRows ? 'Bugün ya da sonrası' : 'İlk satır geçmiş tarihli olabilir'}>
            <input type="date" value={validFrom} min={hasRows ? today : undefined} onChange={e => setValidFrom(e.target.value)} required className={inputClass} />
          </Field>
          <div className="md:col-span-2">
            <Field label="Not (yasal dayanak)">
              <input value={note} onChange={e => setNote(e.target.value)} maxLength={300} className={inputClass} placeholder="11263 sayılı CK, RG 01.05.2026" />
            </Field>
          </div>
          <div className="flex justify-end border-t border-outline-variant pt-4 md:col-span-6"><Button type="submit">Oranı ekle</Button></div>
        </form>
      </Section>

      {rows === null ? <LoadingRows rows={4} /> : TAX_VERTICALS.map(v => {
        const any = TAX_TYPES.some(t => groupRows(rows, v, t).history.length > 0);
        return (
          <Section key={v} id={`tax-${v.toLowerCase()}`} title={TAX_VERTICAL_LABEL[v]} bodyClassName="space-y-4">
            {any ? TAX_TYPES.map(t => <RateCard key={t} rows={rows} vertical={v} type={t} onChanged={load} setError={setError} />)
              : <p className="text-sm text-on-surface-variant" data-testid={`tax-empty-${v}`}>{NO_RATE_TEXT}</p>}
            {any && <Example rows={rows} vertical={v} />}
          </Section>
        );
      })}
    </div>
  );
}
