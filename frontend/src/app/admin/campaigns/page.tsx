'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Button, DataTable, EmptyState, Field, LoadingRows, PageHeader, Section, StatusChip, focusRing, inputClass } from '@/components/panel';
import { ApiError } from '@/lib/api';
import { useSingleFlight } from '@/lib/use-single-flight';
import {
  campaignActive, discountLabel, FUNDED_BY_LABEL, pricingApi, VERTICAL_LABEL,
  type Campaign, type DiscountType, type PricingVertical, type PromoCode, type TaxRate,
} from '@/lib/pricing';

const fmt = (iso: string) => new Date(iso).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' });
const inputCls = inputClass;

/** datetime-local gives "YYYY-MM-DDTHH:mm", the API wants seconds too. */
const withSeconds = (v: string) => (v.length === 16 ? `${v}:00` : v);

function errorText(cause: unknown, fallback: string): string {
  return cause instanceof ApiError ? cause.message || fallback : fallback;
}

function CodesPanel({ campaign }: { campaign: Campaign }) {
  const flight = useSingleFlight();
  const [codes, setCodes] = useState<PromoCode[] | null>(null);
  const [code, setCode] = useState('');
  const [maxUses, setMaxUses] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setCodes((await pricingApi.promoCodes(campaign.id)).data);
    } catch (cause) {
      setError(errorText(cause, 'Kodlar yüklenemedi'));
    }
  }, [campaign.id]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  async function add(event: FormEvent) {
    event.preventDefault();
    await flight(`promo-create:${campaign.id}`, async () => {
      setError('');
      try {
        await pricingApi.createPromoCode(campaign.id, code.trim().toUpperCase(), campaign.startAt, campaign.endAt,
          maxUses ? Number(maxUses) : undefined);
        setCode('');
        setMaxUses('');
        await load();
      } catch (cause) {
        setError(errorText(cause, 'Kod oluşturulamadı'));
      }
    });
  }

  return (
    <div className="space-y-3">
      {error && <p role="alert" className="text-xs text-error">{error}</p>}
      {codes === null ? <LoadingRows rows={1} /> : codes.length === 0
        ? <p className="text-sm text-on-surface-variant">Bu kampanyada kod yok.</p>
        : (
          <ul className="divide-y divide-outline-variant rounded-lg border border-outline-variant text-sm text-on-surface">
            {codes.map(c => (
              <li key={c.id} className="flex justify-between gap-3 px-3 py-2"><span className="font-semibold">{c.code}</span><span className="tabular-nums text-on-surface-variant">kullanım {c.usesCount}{c.maxUsesTotal != null ? ` / ${c.maxUsesTotal}` : ''}</span></li>
            ))}
          </ul>
        )}
      <form onSubmit={add} className="flex flex-wrap items-end gap-3">
        <div className="w-40"><Field label="Kod"><input value={code} onChange={e => setCode(e.target.value)} placeholder="KOD" required maxLength={50} className={inputCls} /></Field></div>
        <div className="w-40"><Field label="Toplam limit"><input value={maxUses} onChange={e => setMaxUses(e.target.value)} placeholder="Toplam limit" type="number" min="1" className={inputCls} /></Field></div>
        <Button type="submit" icon="add">Kod ekle</Button>
      </form>
    </div>
  );
}

export default function CampaignsPage() {
  const flight = useSingleFlight();
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [taxRates, setTaxRates] = useState<TaxRate[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState('');
  const [vertical, setVertical] = useState<PricingVertical>('ARAÇ');
  const [discountType, setDiscountType] = useState<DiscountType>('PERCENTAGE');
  const [discountValue, setDiscountValue] = useState('');
  const [startAt, setStartAt] = useState('');
  const [endAt, setEndAt] = useState('');
  const [maxGlobal, setMaxGlobal] = useState('');
  const [maxPerUser, setMaxPerUser] = useState('');
  const [minOrder, setMinOrder] = useState('');

  const load = useCallback(async () => {
    try {
      setCampaigns((await pricingApi.campaigns()).data);
    } catch (cause) {
      setError(errorText(cause, 'Kampanyalar yüklenemedi'));
    }
    try {
      setTaxRates((await pricingApi.taxRates()).data);
    } catch {
      setTaxRates(null);
    }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  async function create(event: FormEvent) {
    event.preventDefault();
    await flight('campaign-create', async () => {
      setBusy(true);
      setError('');
      try {
        // Partner funded campaigns need the partner's consent (PRICING-CONTRACT.md section 9): admin creates PLATFORM only.
        await pricingApi.createCampaign({
          name: name.trim(), vertical, discountType, discountValue: Number(discountValue), fundedBy: 'PLATFORM',
          startAt: withSeconds(startAt), endAt: withSeconds(endAt),
          ...(maxGlobal ? { maxUsesGlobal: Number(maxGlobal) } : {}),
          ...(maxPerUser ? { maxUsesPerUser: Number(maxPerUser) } : {}),
          ...(minOrder ? { minOrderAmount: Number(minOrder) } : {}),
        });
        setName(''); setDiscountValue(''); setMaxGlobal(''); setMaxPerUser(''); setMinOrder('');
        await load();
      } catch (cause) {
        setError(errorText(cause, 'Kampanya oluşturulamadı'));
      } finally {
        setBusy(false);
      }
    });
  }

  async function end(id: string) {
    await flight(`campaign-end:${id}`, async () => {
      setError('');
      try {
        await pricingApi.endCampaign(id);
        await load();
      } catch (cause) {
        setError(errorText(cause, 'Kampanya sonlandırılamadı'));
      }
    });
  }

  const openCampaign = campaigns?.find(c => c.id === open) ?? null;

  return (
    <div className="space-y-space-md">
      <PageHeader title="Kampanyalar" />
      {error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
      {taxRates !== null && taxRates.length === 0 && (
        <p className="rounded-lg bg-warning-container px-3 py-2 text-sm text-on-warning-container">Vergi oranları tanımlı değil. Fiyatlar vergiler dahil gösterilir, fatura dökümü için <a href="/admin/tax-rates" className={`rounded font-semibold underline hover:no-underline ${focusRing}`}>oran tanımlayın</a>.</p>
      )}

      <Section id="campaign-new" title="Yeni kampanya (platform fonlu)">
      <form onSubmit={create} className="grid gap-4 md:grid-cols-3">
        <Field label="Ad">
          <input value={name} onChange={e => setName(e.target.value)} required className={inputCls} /></Field>
        <Field label="Dikey">
          <select value={vertical} onChange={e => setVertical(e.target.value as PricingVertical)} className={inputCls}>
            {(Object.keys(VERTICAL_LABEL) as PricingVertical[]).map(v => <option key={v} value={v}>{VERTICAL_LABEL[v]}</option>)}
          </select></Field>
        <Field label="İndirim türü">
          <select value={discountType} onChange={e => setDiscountType(e.target.value as DiscountType)} className={inputCls}>
            <option value="PERCENTAGE">Yüzde</option><option value="FIXED">Sabit tutar</option>
          </select></Field>
        <Field label="Değer">
          <input value={discountValue} onChange={e => setDiscountValue(e.target.value)} type="number" step="0.01" min="0.01" required className={inputCls} /></Field>
        <Field label="Başlangıç">
          <input value={startAt} onChange={e => setStartAt(e.target.value)} type="datetime-local" required className={inputCls} /></Field>
        <Field label="Bitiş">
          <input value={endAt} onChange={e => setEndAt(e.target.value)} type="datetime-local" required className={inputCls} /></Field>
        <Field label="Toplam kullanım limiti">
          <input value={maxGlobal} onChange={e => setMaxGlobal(e.target.value)} type="number" min="1" className={inputCls} /></Field>
        <Field label="Kullanıcı başına limit">
          <input value={maxPerUser} onChange={e => setMaxPerUser(e.target.value)} type="number" min="1" className={inputCls} /></Field>
        <Field label="Minimum tutar">
          <input value={minOrder} onChange={e => setMinOrder(e.target.value)} type="number" step="0.01" min="0" className={inputCls} /></Field>
        <div className="flex justify-end border-t border-outline-variant pt-4 md:col-span-3">
          <Button type="submit" disabled={busy}>
            {busy ? 'Kaydediliyor...' : 'Kampanya oluştur'}
          </Button>
        </div>
      </form>
      </Section>

      {campaigns === null ? <LoadingRows /> : (
        <DataTable<Campaign>
          caption="Kampanyalar"
          rows={campaigns}
          rowKey={c => c.id}
          empty={<EmptyState bare icon="sell" title="Kampanya yok." />}
          columns={[
            {
              key: 'name', header: 'Kampanya', primary: true,
              cell: c => (
                <span className="block">
                  <span className="block font-semibold">{c.name}</span>
                  <span className="block text-xs font-normal text-on-surface-variant">
                    {VERTICAL_LABEL[c.vertical] ?? c.vertical} · {discountLabel(c)} · {c.scopeOrgId ? 'İşletmeye özel' : 'Tüm platform'} · {FUNDED_BY_LABEL[c.fundedBy] ?? c.fundedBy} fonlu
                  </span>
                </span>
              ),
            },
            { key: 'dates', header: 'Tarih', cell: c => <span className="text-xs">{fmt(c.startAt)} - {fmt(c.endAt)}</span> },
            { key: 'status', header: 'Durum', cell: c => (campaignActive(c) ? <StatusChip tone="success">Aktif</StatusChip> : <StatusChip tone="neutral">Pasif</StatusChip>) },
          ]}
          actions={c => (
            <>
              <Button variant="secondary" aria-expanded={open === c.id} aria-controls="campaign-codes" onClick={() => setOpen(open === c.id ? null : c.id)}>Kodlar</Button>
              {campaignActive(c) && <Button variant="danger" onClick={() => void end(c.id)}>Sonlandır</Button>}
            </>
          )}
        />
      )}
      {openCampaign && (
        <Section id="campaign-codes" title={`Kodlar: ${openCampaign.name}`}
          actions={<Button variant="ghost" icon="close" onClick={() => setOpen(null)}>Kapat</Button>}>
          <CodesPanel key={openCampaign.id} campaign={openCampaign} />
        </Section>
      )}
    </div>
  );
}