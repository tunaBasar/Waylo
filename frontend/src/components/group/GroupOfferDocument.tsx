'use client';

import { useT } from '@/lib/i18n-context';
import { Fragment } from 'react';
import { GROUP_PAYMENT_NOTE, formatDay, formatTry, type GroupOffer, type GroupRequest } from '@/lib/group-request';

/**
 * DECISIONS-3112-CONTRACT 7.3 the offer as a printable document: lines (description, quantity, unit price with VAT, VAT
 * rate, amount), total, valid until, conditions and the payment note. Printed alone with the .group-offer-print rules.
 */
export function GroupOfferDocument({ request, offer }: { request: GroupRequest; offer: GroupOffer }) {
  const { t, lang } = useT();
  return (
    <article id="group-offer" className="space-y-3 rounded-xl bg-white p-4 text-sm text-neutral-900 shadow-sm sm:p-6" data-testid="group-offer">
      <header className="space-y-1">
        <h3 className="text-lg font-semibold">{t('Grup teklifi')}</h3>
        <p>{request.organizationName}, {request.destination}, {formatDay(request.startDate, lang)} - {formatDay(request.endDate, lang)}</p>
        <p className="text-neutral-600">{t('Teklif tarihi {date}, son geçerlilik günü {until}', { date: formatDay(offer.createdAt, lang), until: formatDay(offer.validUntil, lang) })}</p>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] border-collapse text-left">
          <caption className="sr-only">{t('Teklif satırları')}</caption>
          <thead>
            <tr className="border-b border-neutral-300">
              <th scope="col" className="py-2 pr-2 font-semibold">{t('Açıklama')}</th>
              <th scope="col" className="py-2 pr-2 text-right font-semibold">{t('Adet')}</th>
              <th scope="col" className="py-2 pr-2 text-right font-semibold">{t('Birim fiyat (KDV dahil)')}</th>
              <th scope="col" className="py-2 pr-2 text-right font-semibold">{t('KDV')}</th>
              <th scope="col" className="py-2 text-right font-semibold">{t('Tutar')}</th>
            </tr>
          </thead>
          <tbody>
            {offer.lines.map(l => (
              <Fragment key={l.position}>
                <tr className="border-b border-neutral-200">
                  <td className="py-2 pr-2">{l.description}</td>
                  <td className="num py-2 pr-2 text-right">{l.quantity}</td>
                  <td className="num py-2 pr-2 text-right">{formatTry(l.unitPrice, lang)}</td>
                  <td className="num py-2 pr-2 text-right">{t('%{rate}', { rate: Number(l.vatRate).toLocaleString(lang === 'en' ? 'en-GB' : 'tr-TR') })}</td>
                  <td className="num py-2 text-right">{formatTry(l.amount, lang)}</td>
                </tr>
              </Fragment>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={4} className="py-2 pr-2 text-right font-semibold">{t('Toplam (KDV dahil)')}</th>
              <td className="num-strong py-2 text-right font-semibold" data-testid="group-offer-total">{formatTry(offer.total, lang)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {offer.conditions && (
        <section>
          <h4 className="font-semibold">{t('Koşullar')}</h4>
          <p className="whitespace-pre-line">{offer.conditions}</p>
        </section>
      )}
      {(offer.status === 'SENT' && !offer.expired) || offer.status === 'ACCEPTED' ? <p className="text-neutral-700">{t(GROUP_PAYMENT_NOTE)}</p> : null}
    </article>
  );
}

/** Print only the offer (A4, black on white), like the booking document. */
export const GROUP_OFFER_PRINT_CSS = `@page{size:A4;margin:16mm 15mm}
@media print{body *{visibility:hidden}#group-offer,#group-offer *{visibility:visible}#group-offer{position:absolute;left:0;top:0;width:100%;box-shadow:none}}`;
