'use client';

import { useT } from '@/lib/i18n-context';
import { Fragment } from 'react';
import { GROUP_PAYMENT_NOTE, formatDay, formatTry, type GroupOffer, type GroupRequest } from '@/lib/group-request';
import {
  OFFER_BINDING_NOTE, PASSENGER_LIST_WHEN, PAYMENT_METHOD_LABEL, TO_BE_DECIDED, institutionLines, offerHotelPath, sellerLines, termDay,
} from '@/lib/group-offer';
import { COMPANY_LABELS, LEGAL_COMPANY } from '@/lib/legal-company';
import { GroupSteps } from '@/components/group/GroupSteps';
import type { GroupStepKey } from '@/lib/group-request';

/**
 * DECISIONS-3112-CONTRACT 7.3 and COMPANY-CUSTOMERS-CONTRACT 1: the offer as a printable purchasing file. Seller (known
 * company values only) and buyer, lines, base, VAT per rate, accommodation tax, total, per person, hotel, transport,
 * programme, included and not included, terms, payment, contact, signing, validity. Printed alone on A4.
 */
export function GroupOfferDocument({ request, offer, onTick, busy }: {
  request: GroupRequest; offer: GroupOffer;
  /** D152 (3): operations tick the steps after acceptance. */
  onTick?: (key: GroupStepKey, done: boolean) => void; busy?: boolean;
}) {
  const { t, lang } = useT();
  const d = offer.details;
  const s = offer.sums;
  const seller = sellerLines(LEGAL_COMPANY, COMPANY_LABELS);
  const buyer = institutionLines(request.institution);
  const pct = (n: number) => t('%{rate}', { rate: Number(n).toLocaleString(lang === 'en' ? 'en-GB' : 'tr-TR') });
  const hotelPath = offerHotelPath(d);
  /** D152 (2): the real calendar day of a "30 gün öncesine kadar" sentence, counted from the departure day. */
  const dayNote = (value: string | null | undefined) => {
    const day = termDay(value, request.startDate);
    return day ? <p className="font-semibold" data-testid="offer-term-day">{t('{date} gün sonuna kadar', { date: formatDay(day, lang) })}</p> : null;
  };
  const text = (title: string, value: string | null | undefined, withDay = false) => value ? (
    <section className="break-inside-avoid">
      <h4 className="font-semibold">{t(title)}</h4>
      <p className="whitespace-pre-line break-words">{value}</p>
      {withDay && dayNote(value)}
    </section>
  ) : null;
  return (
    <article id="group-offer" className="space-y-3 rounded-xl bg-white p-4 text-sm text-neutral-900 shadow-sm sm:p-6" data-testid="group-offer">
      <header className="space-y-1">
        <h3 className="text-lg font-semibold">{offer.versionNo ? t('Grup teklifi, sürüm {n}', { n: offer.versionNo }) : t('Grup teklifi')}</h3>
        <p>{request.organizationName}, {request.destination}, {formatDay(request.startDate, lang)} - {formatDay(request.endDate, lang)}</p>
        <p className="text-neutral-600">{t('Teklif tarihi {date}, son geçerlilik günü {until}', { date: formatDay(offer.createdAt, lang), until: formatDay(offer.validUntil, lang) })}</p>
      </header>

      <div className="grid gap-3 sm:grid-cols-2">
        <section className="break-inside-avoid" data-testid="offer-seller">
          <h4 className="font-semibold">{t('Teklifi veren')}</h4>
          {seller.length ? (
            <dl lang="tr">{seller.map(l => <div key={l.label} className="flex flex-wrap gap-x-1"><dt>{l.label}:</dt><dd>{l.value}</dd></div>)}</dl>
          ) : <p>Waylo</p>}
        </section>
        <section className="break-inside-avoid" data-testid="offer-buyer">
          <h4 className="font-semibold">{t('Teklif verilen')}</h4>
          <p>{request.organizationName}</p>
          {buyer.length > 0 && <dl>{buyer.map(l => <div key={l.label} className="flex flex-wrap gap-x-1"><dt>{t(l.label)}:</dt><dd>{l.value}</dd></div>)}</dl>}
          <p>{request.contactName}, {request.contactPhone}, {request.contactEmail}</p>
        </section>
      </div>

      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t('Teklif satırları')}>
        <table className="w-full min-w-[480px] border-collapse text-left">
          <caption className="sr-only">{t('Teklif satırları')}</caption>
          <thead>
            <tr className="border-b border-neutral-300">
              <th scope="col" className="py-2 pr-2 font-semibold">{t('Açıklama')}</th>
              <th scope="col" className="py-2 pr-2 text-right font-semibold">{t('Adet')}</th>
              <th scope="col" className="py-2 pr-2 text-right font-semibold">{t('Birim fiyat (vergiler dahil)')}</th>
              <th scope="col" className="py-2 pr-2 text-right font-semibold">{t('KDV')}</th>
              <th scope="col" className="py-2 text-right font-semibold">{t('Tutar')}</th>
            </tr>
          </thead>
          <tbody>
            {offer.lines.map(l => (
              <Fragment key={l.position}>
                <tr className="break-inside-avoid border-b border-neutral-200">
                  <td className="whitespace-normal break-words py-2 pr-2">{l.description}{l.accommodationTaxRate ? <span className="block text-xs text-neutral-600">{t('Konaklama vergisi {rate} dahil', { rate: pct(l.accommodationTaxRate) })}</span> : null}</td>
                  <td className="num py-2 pr-2 text-right">{l.quantity}</td>
                  <td className="num py-2 pr-2 text-right">{formatTry(l.unitPrice, lang)}</td>
                  <td className="num py-2 pr-2 text-right">{pct(l.vatRate)}</td>
                  <td className="num py-2 text-right">{formatTry(l.amount, lang)}</td>
                </tr>
                {l.base != null && l.vat != null && (
                  <tr className="break-inside-avoid border-b border-neutral-200 text-xs text-neutral-600" data-testid="offer-line-taxes">
                    <td colSpan={5} className="num pb-2 pr-2 text-right">
                      {l.accommodationTax ? t('Matrah {base}, KDV {vat}, konaklama vergisi {tax}', { base: formatTry(l.base, lang), vat: formatTry(l.vat, lang), tax: formatTry(l.accommodationTax, lang) })
                        : t('Matrah {base}, KDV {vat}', { base: formatTry(l.base, lang), vat: formatTry(l.vat, lang) })}
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
          <tfoot className="break-inside-avoid">
            {s && (
              <>
                <tr><th scope="row" colSpan={4} className="py-1 pr-2 text-right font-normal">{t('Matrah (vergiler hariç)')}</th><td className="num py-1 text-right" data-testid="offer-base">{formatTry(s.base, lang)}</td></tr>
                {s.vat.map(v => (
                  <tr key={v.rate}><th scope="row" colSpan={4} className="py-1 pr-2 text-right font-normal">{t('KDV {rate} (matrah {base})', { rate: pct(v.rate), base: formatTry(v.base, lang) })}</th><td className="num py-1 text-right">{formatTry(v.amount, lang)}</td></tr>
                ))}
                {s.accommodationTax > 0 && <tr><th scope="row" colSpan={4} className="py-1 pr-2 text-right font-normal">{t('Konaklama vergisi')}</th><td className="num py-1 text-right">{formatTry(s.accommodationTax, lang)}</td></tr>}
              </>
            )}
            <tr>
              <th scope="row" colSpan={4} className="py-2 pr-2 text-right font-semibold">{t('Toplam (vergiler dahil)')}</th>
              <td className="num-strong py-2 text-right font-semibold" data-testid="group-offer-total">{formatTry(offer.total, lang)}</td>
            </tr>
            {s?.perPerson != null && (
              <tr><th scope="row" colSpan={4} className="py-1 pr-2 text-right font-normal">{t('Kişi başı ({count} kişi)', { count: s.people })}</th><td className="num py-1 text-right" data-testid="offer-per-person">{formatTry(s.perPerson, lang)}</td></tr>
            )}
          </tfoot>
        </table>
      </div>

      {d && (
        <dl className="grid grid-cols-1 gap-x-4 gap-y-1 break-inside-avoid sm:grid-cols-[auto_1fr]">
          <dt className="text-neutral-600">{t('Otel')}</dt>
          <dd>
            {d.hotelName ? `${d.hotelName}${d.hotelStars ? `, ${t('{count} yıldız', { count: d.hotelStars })}` : ''}` : t(TO_BE_DECIDED)}
            {d.hotelName && hotelPath && (
              <> <a href={hotelPath} className="text-primary underline" data-testid="offer-hotel-link">{t('Oteli görün')}</a></>
            )}
          </dd>
          <dt className="text-neutral-600">{t('Ulaşım firması')}</dt><dd>{d.transportCompany || t(TO_BE_DECIDED)}</dd>
          {d.paymentMethods.length > 0 && <><dt className="text-neutral-600">{t('Ödeme yolu')}</dt><dd>{d.paymentMethods.map(m => t(PAYMENT_METHOD_LABEL[m])).join(', ')}</dd></>}
          {d.contactPerson && <><dt className="text-neutral-600">{t('Waylo iletişim kişisi')}</dt><dd>{d.contactPerson}</dd></>}
        </dl>
      )}
      {text('Program', d?.programme)}
      {text('Fiyata dahil olanlar', d?.included)}
      {text('Fiyata dahil olmayanlar', d?.excluded)}
      {text('İptal koşulları', d?.cancellationTerms, true)}
      {text('Değişiklik koşulları', d?.changeTerms)}
      {text('Ödeme ve vade', d?.paymentTerms, true)}
      {text('Sözleşme ve imza', d?.signing)}
      {text('Koşullar', offer.conditions)}
      {offer.status === 'ACCEPTED' && <GroupSteps request={request} onTick={onTick} busy={busy} />}
      {(offer.status === 'SENT' && !offer.expired) || offer.status === 'ACCEPTED' ? (
        <>
          <p className="text-neutral-700">{t(GROUP_PAYMENT_NOTE)} {t(OFFER_BINDING_NOTE)}</p>
          <p className="text-neutral-700">{t(PASSENGER_LIST_WHEN)}</p>
        </>
      ) : null}
    </article>
  );
}

/** Print only the offer (A4, black on white), like the booking document; rows and blocks do not break inside. */
export const GROUP_OFFER_PRINT_CSS = `@page{size:A4;margin:16mm 15mm}
@media print{body *{visibility:hidden}#group-offer,#group-offer *{visibility:visible}#group-offer{position:absolute;left:0;top:0;width:100%;box-shadow:none;padding:0}#group-offer tr,#group-offer section,#group-offer dl{break-inside:avoid}#group-offer .overflow-x-auto{overflow:visible}#group-offer table{min-width:0}}`;
