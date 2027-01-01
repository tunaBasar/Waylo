'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import { docDateTime, docItemText, docMoney } from '@/lib/booking-document';
import { orderItemPolicyText } from '@/lib/cancellation';
import { taxLinesText } from '@/lib/tax-rates';
import { departureMinimumLines, type MinimumDeparture } from '@/lib/tour-minimum';
import { insuranceLine, type TourSale } from '@/lib/tour-trust';
import { trT } from '@/lib/i18n';
import { OrderSummary, type SummaryOrder } from '@/components/legal/OrderSummary';
import { legalAcceptTexts, orderContractSections, type ContractItemFacts, type LegalSection } from '@/lib/legal-texts';
import { sellerFacts } from '@/lib/seller-facts';
import { splitApi } from '@/lib/split';
import { useT } from '@/lib/i18n-context';
import { DraftNote, LegalSections } from '@/components/legal/LegalSections';
import { usePageTitle } from '@/lib/use-page-title';

interface ContractOrderItem {
  id: string; vertical: string; description: string; subtotal: number; currency: string;
  serviceFeeAmount?: number | null; taxLines?: Array<{ type: string; amount: number }> | null;
  cancellationPolicy?: string | null; cancelFreeHoursBefore?: number | null; freeCancellationUntil?: string | null;
  hotelId?: string | null; fulfillmentRef?: string | null; flight?: { airline?: string | null; supplier?: string | null } | null;
  /** TOUR items: the departure read live (minimum, confirmed places, state, decision day) */
  tourDeparture?: MinimumDeparture | null;
  /** TOUR items: what was shown at the sale (TOUR-TRUST-CONTRACT 1, 3) */
  tourSale?: TourSale | null;
}
interface ContractOrder { id: string; currency: string; totalAmount: number; createdAt: string; items?: ContractOrderItem[] | null; shared?: boolean | null }

const KIND: Record<string, string> = { HOTEL: 'Otel', FLIGHT: 'Uçuş', BUS: 'Otobüs', CAR: 'Araç kiralama', TOUR: 'Paket tur' };

const PAGE_CSS = `@media print{body *{visibility:hidden}#order-contract,#order-contract *{visibility:visible}#order-contract{position:absolute;left:0;top:0;width:100%}.no-print{display:none!important}}`;

type State = { kind: 'loading' } | { kind: 'error'; text: string } | { kind: 'ready'; sections: LegalSection[]; title: string; order: ContractOrder };

/** DECISIONS-3112 6.3: the order's own pre-information form and distance sales contract, printable. Owner only (the order API decides). */
export default function OrderContractPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useT();
  const [state, setState] = useState<State>({ kind: 'loading' });
  // the tab title names the documents of this order: a tour-only order never reads "mesafeli satış" (D135)
  usePageTitle(state.kind === 'ready' ? state.title : null);

  useEffect(() => {
    let alive = true;
    api.get<ContractOrder>(`/api/orders/${encodeURIComponent(id)}`)
      .then(async (r) => {
        const o = r.data;
        const items = o.items ?? [];
        // 6.3: in a split the reader accepts only his own share; no split (404) leaves the whole order
        const [sellers, split] = await Promise.all([sellerFacts(o.shared ? items.map(i => (i.vertical === 'BUS' ? { ...i, fulfillmentRef: null } : i)) : items), splitApi.get(o.id).then((x) => x.data).catch(() => null)]);
        const myShare = split?.myShareId ? split.shares.find((x) => x.shareId === split.myShareId) : null;
        const facts: ContractItemFacts[] = items.map((i) => ({
          vertical: i.vertical,
          title: `${KIND[i.vertical] ?? 'Hizmet'}: ${docItemText(i.description)}`,
          provider: sellers[i.id]?.provider ?? null,
          licence: sellers[i.id]?.licence ?? null,
          supplier: i.flight?.supplier ?? null,
          carTerms: sellers[i.id]?.carTerms ?? null,
          amountText: docMoney(i.subtotal, i.currency),
          taxText: taxLinesText(i.taxLines, i.currency) || null,
          feeText: i.serviceFeeAmount && i.serviceFeeAmount > 0 ? `Waylo hizmet bedeli: ${docMoney(i.serviceFeeAmount, i.currency)}` : null,
          cancelText: orderItemPolicyText(i),
          // the contract text is Turkish (9.4): the minimum and decision day of this departure in Turkish
          tourMinimum: i.tourDeparture ? departureMinimumLines(i.tourDeparture, trT, (d) => d.slice(0, 10).split('-').reverse().join('.')) : null,
          tourInsurance: insuranceLine(trT, i.tourSale?.insurance),
        }));
        const sections = orderContractSections({
          orderId: o.id, createdText: docDateTime(o.createdAt), totalText: docMoney(o.totalAmount, o.currency), items: facts,
          shareText: myShare ? docMoney(myShare.amount, myShare.currency ?? o.currency) : null,
        });
        if (alive) setState({ kind: 'ready', sections, title: legalAcceptTexts(items.map((i) => i.vertical)).title, order: o });
      })
      .catch((err: unknown) => {
        if (!alive) return;
        const missing = err instanceof ApiError && (err.status === 403 || err.status === 404);
        setState({ kind: 'error', text: missing ? 'Bu sipariş hesabınızda bulunamadı.' : 'Belge oluşturulamadı. Lütfen tekrar deneyin.' });
      });
    return () => { alive = false; };
  }, [id]);

  return (
    <div className="mx-auto max-w-2xl space-y-space-md">
      <style>{PAGE_CSS}</style>
      <div className="no-print flex flex-wrap items-center gap-3">
        <Link href="/orders" className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
          {t('Seyahatlerime dön')}
        </Link>
        {state.kind === 'ready' && (
          <button type="button" onClick={() => window.print()} data-testid="order-contract-print"
            className="min-h-11 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:opacity-90 active:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
            {t('Yazdır veya PDF olarak kaydedin')}
          </button>
        )}
      </div>
      {state.kind === 'ready' && <div className="no-print mb-space-md"><OrderSummary order={state.order as SummaryOrder} /></div>}
      <article id="order-contract" className="space-y-space-md" data-testid="order-contract" lang="tr">
        <h1 className="text-2xl font-semibold tracking-tight text-on-surface">{state.kind === 'ready' ? state.title : t('Sözleşme')}</h1>
        <DraftNote />
        {state.kind === 'loading' && <p className="text-sm text-on-surface-variant" role="status">{t('Hazırlanıyor...')}</p>}
        {state.kind === 'error' && <p className="text-sm text-error" role="alert">{t(state.text)}</p>}
        {state.kind === 'ready' && <LegalSections sections={state.sections} />}
      </article>
    </div>
  );
}
