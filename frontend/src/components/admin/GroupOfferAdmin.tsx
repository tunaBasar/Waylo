'use client';

import { Field, inputClass } from '@/components/panel';
import { formatTry, type GroupRequest } from '@/lib/group-request';
import {
  PAYMENT_METHOD_LABEL, PAYMENT_METHODS, ageGroupsText, institutionLines, missingSellerLabels, offerSumsPreview,
  type OfferDetailsDraft, type SumsLineDraft,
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

export function OfferDetailsEditor({ d, onChange }: { d: OfferDetailsDraft; onChange: (d: OfferDetailsDraft) => void }) {
  const set = <K extends keyof OfferDetailsDraft>(k: K, v: OfferDetailsDraft[K]) => onChange({ ...d, [k]: v });
  const area = (k: keyof OfferDetailsDraft, label: string, max: number, hint?: string) => (
    <Field label={label} hint={hint}>
      <textarea value={d[k] as string} onChange={e => set(k, e.target.value as never)} rows={3} maxLength={max} className={inputClass} data-testid={`od-${k}`} />
    </Field>
  );
  return (
    <div className="space-y-3" data-testid="offer-details-editor">
      <div className="grid gap-2 sm:grid-cols-[1fr_7rem_1fr]">
        <Field label="Otel adı (boşsa Belirlenecek)"><input value={d.hotelName} onChange={e => set('hotelName', e.target.value)} maxLength={150} className={inputClass} data-testid="od-hotelName" /></Field>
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
    </div>
  );
}
