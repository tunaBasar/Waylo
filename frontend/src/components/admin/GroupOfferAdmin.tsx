'use client';

import { useState } from 'react';
import { Button, Field, inputClass } from '@/components/panel';
import { api, ApiError } from '@/lib/api';
import { formatTry, type GroupRequest } from '@/lib/group-request';
import {
  PAYMENT_METHOD_LABEL, PAYMENT_METHODS, ageGroupsText, beyondPublicSearch, catalogueSearchPath, GROUP_SIZE_PRICE_NOTE, filterCatalogue, institutionLines,
  missingSellerLabels, offerSumsPreview, pickHotel, type CatalogueHotel, type OfferDetailsDraft, type SumsLineDraft,
} from '@/lib/group-offer';
import { COMPANY_LABELS, LEGAL_COMPANY } from '@/lib/legal-company';

/**
 * COMPANY-CUSTOMERS-CONTRACT 1 on the operations page "Grup talepleri" (Turkish only): what the customer sent besides the
 * old fields, the seller warning, the sums preview with the rule of the server and the purchasing-file fields of the offer.
 */
export function AdminRequestExtras({ r }: { r: GroupRequest }) {
  const inst = institutionLines(r.institution);
  return (
    <>
      {r.ageGroups && <><dt className="text-on-surface-variant">Yaş grupları</dt><dd>{ageGroupsText(r.ageGroups)}</dd></>}
      {inst.map(l => <div key={l.label} className="contents"><dt className="text-on-surface-variant">Kurum {l.label.toLocaleLowerCase('tr-TR')}</dt><dd>{l.value}</dd></div>)}
      {r.people != null && <><dt className="text-on-surface-variant">Kişi başı hesabı</dt><dd>{r.people} kişi</dd></>}
    </>
  );
}

export function SellerWarning() {
  const missing = missingSellerLabels(LEGAL_COMPANY, COMPANY_LABELS);
  if (!missing.length) return null;
  return (
    <p role="status" className="rounded-lg bg-warning-container px-3 py-2 text-sm text-on-warning-container" data-testid="seller-missing">
      Şirket bilgisi eksik: {missing.join(', ')}. Teklifte satıcı olarak yalnız bilinen bilgiler görünür. Bilgiler
      legal-company dosyasına girilene kadar müşteriye bunları ayrıca yazılı iletin, tahmin etmeyin.
    </p>
  );
}

export function SumsPreview({ lines, people }: { lines: SumsLineDraft[]; people: number }) {
  const s = offerSumsPreview(lines, people);
  if (!s) return <p className="text-sm text-on-surface" data-testid="offer-draft-total">Toplam (vergiler dahil): satırları tamamlayın</p>;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 text-sm text-on-surface" data-testid="offer-draft-total">
      <dt>Matrah</dt><dd className="num">{formatTry(s.base)}</dd>
      {s.vat.map(v => <div key={v.rate} className="contents"><dt>KDV %{v.rate}</dt><dd className="num">{formatTry(v.amount)}</dd></div>)}
      {s.accommodationTax > 0 && <><dt>Konaklama vergisi</dt><dd className="num">{formatTry(s.accommodationTax)}</dd></>}
      <dt className="font-semibold">Toplam (vergiler dahil)</dt><dd className="num font-semibold">{formatTry(s.total)}</dd>
      {s.perPerson != null && <><dt>Kişi başı ({s.people} kişi)</dt><dd className="num">{formatTry(s.perPerson)}</dd></>}
    </dl>
  );
}

/** The stay the picker prices: the request's dates, rooms and people. */
export interface PickerStay { city: string; checkIn: string; checkOut: string; rooms: number; adults: number }

/**
 * D152 (1): "Waylo'daki otelden seç" over the public hotel search (published hotels only). The price is today's public
 * price of the stay, a hint for operations, never copied into a line.
 */
export function HotelPicker({ stay, onPick }: { stay: PickerStay; onPick: (h: CatalogueHotel) => void }) {
  const [city, setCity] = useState(stay.city);
  const [name, setName] = useState('');
  const [hits, setHits] = useState<CatalogueHotel[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const search = async () => {
    if (busy || city.trim().length < 2) { setErr('Şehri en az 2 harfle yazın.'); return; }
    setBusy(true); setErr(null);
    try {
      const x = await api.get<CatalogueHotel[]>(catalogueSearchPath(city, stay.checkIn, stay.checkOut, stay.rooms, stay.adults));
      setHits(filterCatalogue(x.data ?? [], name).slice(0, 20));
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Oteller yüklenemedi.');
    } finally { setBusy(false); }
  };
  return (
    <fieldset className="space-y-2 rounded-lg border border-outline-variant/60 p-3" data-testid="hotel-picker">
      <legend className="px-1 text-sm font-semibold text-on-surface">Waylo&apos;daki otelden seç</legend>
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field label="Şehir"><input value={city} onChange={e => setCity(e.target.value)} maxLength={80} className={inputClass} data-testid="hp-city" /></Field>
        <Field label="Otel adı (isteğe bağlı)"><input value={name} onChange={e => setName(e.target.value)} maxLength={150} className={inputClass} data-testid="hp-name" /></Field>
        <Button variant="secondary" disabled={busy} onClick={() => void search()}>Otel ara</Button>
      </div>
      {beyondPublicSearch(stay.rooms, stay.adults) && <p className="text-xs text-on-surface-variant" data-testid="hp-group-note">Bu grup için oteller şehir ve tarihlerle aranır. Oda sayısını ve fiyatı otelle konuşun.</p>}
      {err && <p role="alert" className="text-sm text-error">{err}</p>}
      {hits && !hits.length && <p role="status" className="text-sm text-on-surface-variant">Bu aramada yayındaki otel yok. Otel adını elle yazabilirsiniz.</p>}
      {hits && hits.length > 0 && (
        <ul className="space-y-1" data-testid="hp-results">
          {hits.map(h => (
            <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>{h.name}, {h.city}{h.starRating ? `, ${h.starRating} yıldız` : ''}</span>
              <Button variant="secondary" onClick={() => { onPick(h); setHits(null); }}>Seç</Button>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}

/** D152 (1): today's public price of the chosen hotel for the stay, a hint only. */
export function SitePriceHint({ h, rooms, adults = 0 }: { h: CatalogueHotel | null; rooms: number; adults?: number }) {
  if (!h) return null;
  if (beyondPublicSearch(rooms, adults)) {
    return <p role="status" className="rounded-lg bg-surface-container-high px-3 py-2 text-sm text-on-surface" data-testid="site-price">{GROUP_SIZE_PRICE_NOTE}</p>;
  }
  const o = h.cheapestOffer;
  return (
    <p role="status" className="rounded-lg bg-surface-container-high px-3 py-2 text-sm text-on-surface" data-testid="site-price">
      {o ? `Sitedeki fiyat: ${formatTry(o.totalAmount)} (${o.nights} gece, ${Math.max(1, rooms)} oda, bugünkü en ucuz seçenek${o.roomTypeName ? `: ${o.roomTypeName}` : ''}), grup fiyatını otelle konuşun.`
        : 'Sitede bu tarihler ve oda sayısı için fiyat yok, grup fiyatını otelle konuşun.'}
    </p>
  );
}

export function OfferDetailsEditor({ d, onChange, stay, warnings = {}, confirmed = false, onConfirm }: {
  d: OfferDetailsDraft; onChange: (d: OfferDetailsDraft) => void; stay?: PickerStay;
  /** D152 (2): termDateWarnings per field; the operator changes the sentence or confirms it. */
  warnings?: Record<string, string>; confirmed?: boolean; onConfirm?: (v: boolean) => void;
}) {
  const [picked, setPicked] = useState<CatalogueHotel | null>(null);
  const set = <K extends keyof OfferDetailsDraft>(k: K, v: OfferDetailsDraft[K]) => onChange({ ...d, [k]: v });
  const warn = (k: string) => warnings[k] ? <p role="alert" className="rounded-lg bg-warning-container px-3 py-2 text-sm text-on-warning-container" data-testid={`od-warn-${k}`}>{warnings[k]}</p> : null;
  const area = (k: keyof OfferDetailsDraft, label: string, max: number, hint?: string) => (
    <>
      <Field label={label} hint={hint}>
        <textarea value={d[k] as string} onChange={e => set(k, e.target.value as never)} rows={3} maxLength={max} className={inputClass} data-testid={`od-${k}`} />
      </Field>
      {warn(k)}
    </>
  );
  const anyWarning = Object.keys(warnings).length > 0;
  return (
    <div className="space-y-3" data-testid="offer-details-editor">
      {stay && <HotelPicker stay={stay} onPick={h => { setPicked(h); onChange(pickHotel(d, h)); }} />}
      {d.hotelId && picked?.id === d.hotelId && <SitePriceHint h={picked} rooms={stay?.rooms ?? 1} adults={stay?.adults ?? 0} />}
      <div className="grid gap-2 sm:grid-cols-[1fr_7rem_1fr]">
        <Field label="Otel adı (boşsa Belirlenecek)" hint={d.hotelId ? 'Waylo\'daki otel seçili, müşteri otelin sayfasını görür. Adı değiştirirseniz seçim kalkar.' : undefined}>
          <input value={d.hotelName} onChange={e => { setPicked(null); onChange({ ...d, hotelName: e.target.value, hotelId: '' }); }} maxLength={150} className={inputClass} data-testid="od-hotelName" />
        </Field>
        <Field label="Yıldız (1-5)"><input value={d.hotelStars} onChange={e => set('hotelStars', e.target.value)} inputMode="numeric" maxLength={1} className={inputClass} /></Field>
        <Field label="Ulaşım firması (boşsa Belirlenecek)"><input value={d.transportCompany} onChange={e => set('transportCompany', e.target.value)} maxLength={150} className={inputClass} /></Field>
      </div>
      {area('programme', 'Günlük program', 4000, 'Her gün bir satır: 1. gün: ...')}
      <div className="grid gap-2 sm:grid-cols-2">
        {area('included', 'Fiyata dahil olanlar', 2000)}
        {area('excluded', 'Fiyata dahil olmayanlar', 2000)}
      </div>
      {area('cancellationTerms', 'İptal koşulları', 2000, 'Hazır cümle yalnız başlangıçtır, gerçek koşulu yazın.')}
      {area('changeTerms', 'Değişiklik koşulları', 2000)}
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold text-on-surface">Ödeme yolu</legend>
        <div className="flex flex-wrap gap-2">
          {PAYMENT_METHODS.map(m => {
            const on = d.paymentMethods.includes(m);
            return (
              <button key={m} type="button" aria-pressed={on} onClick={() => set('paymentMethods', on ? d.paymentMethods.filter(x => x !== m) : [...d.paymentMethods, m])}
                className={`min-h-11 rounded-full border px-4 text-sm ${on ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant text-on-surface hover:bg-surface-container active:bg-surface-container-high'}`}>
                {PAYMENT_METHOD_LABEL[m]}
              </button>
            );
          })}
        </div>
      </fieldset>
      {area('paymentTerms', 'Ödeme vadesi ve kapora', 1000)}
      <Field label="Waylo iletişim kişisi (ad, telefon ya da e-posta)"><input value={d.contactPerson} onChange={e => set('contactPerson', e.target.value)} maxLength={200} className={inputClass} /></Field>
      {area('signing', 'Sözleşme: kim imzalar, nasıl gelir', 1000)}
      {anyWarning && onConfirm && (
        <label className="flex min-h-11 items-center gap-2 text-sm text-on-surface">
          <input type="checkbox" checked={confirmed} onChange={e => onConfirm(e.target.checked)} data-testid="od-confirm-dates" />
          Tarih uyarılarını gördüm, cümleleri bilerek böyle gönderiyorum.
        </label>
      )}
    </div>
  );
}
