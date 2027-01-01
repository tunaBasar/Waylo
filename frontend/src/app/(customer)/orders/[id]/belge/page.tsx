'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { invoiceDocHtml, type OrderInvoice } from '@/lib/invoice';
import { costCodeDocHtml, statementPaths } from '@/lib/statement';
import { useT } from '@/lib/i18n-context';
import QRCode from 'qrcode';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  BOOKING_DOC_CSS, BOOKING_DOC_PRINT, BOOKING_DOC_TITLE, bookingDocumentBody, busDocOf, canShowBookingDocument, qrSvgFromModules, type DocOrder, type DocVoucher,
} from '@/lib/booking-document';
import { customerBusApi } from '@/lib/bus';
import { withPlaces, type PlacesFetchers } from '@/lib/booking-document-places';
import { curatedPackagePaths, type CuratedPackage } from '@/lib/curated-packages';
import { specialRequestsApi, specialRequestsDocHtml } from '@/lib/special-requests';
import { hotelArrivalFacts } from '@/lib/guest-arrival';

const qr = (payload: string) => qrSvgFromModules(QRCode.create(payload, { errorCorrectionLevel: 'M' }).modules);

const placeFetchers: PlacesFetchers = {
  hotel: (id) => hotelArrivalFacts(id),
  branch: (id) => api.get<{ name: string; address: string }>(`/api/car-branches/${encodeURIComponent(id)}`).then((r) => r.data),
  bus: (bookingId) => customerBusApi.eTicket(bookingId).then((r) => busDocOf(r.data)),
  rental: (rentalId) => api.get<{ dailyRate: number; priceLines?: { days: number; dailyRate: number }[] | null }>(`/api/rentals/${encodeURIComponent(rentalId)}`).then((r) => r.data),
};

// The app chrome stays on screen but only the document prints (A4, black on white).
const PAGE_CSS = `${BOOKING_DOC_CSS}
@page{size:A4;margin:16mm 15mm}
@media print{
  body *{visibility:hidden}
  #booking-doc,#booking-doc *{visibility:visible}
  #booking-doc{position:absolute;left:0;top:0;width:100%;padding:0;box-shadow:none}
  .no-print{display:none!important}
}`;

type State = { kind: 'loading' } | { kind: 'error'; text: string } | { kind: 'unpaid' } | { kind: 'ready'; html: string };

/** D116 print page: the same document as the app's PDF, printed or saved as PDF by the browser. Owner only (the order API decides). */
export default function BookingDocumentPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { t, lang, locale } = useT();
  const [state, setState] = useState<State>({ kind: 'loading' });
  // the order API has no customer fields; the signed-in owner is the customer (orders are owner-only)
  const ownerName = user ? `${user.firstName} ${user.lastName}`.trim() : null;
  const ownerEmail = user?.email ?? null;

  useEffect(() => {
    let alive = true;
    const enc = encodeURIComponent(id);
    api.get<DocOrder>(`/api/orders/${enc}`)
      .then(async (r) => {
        const order = r.data;
        if (!canShowBookingDocument(order)) { if (alive) setState({ kind: 'unpaid' }); return; }
        const vouchers = (await api.get<DocVoucher[]>(`/api/orders/${enc}/vouchers`)).data ?? [];
        const withOwner = { ...order, customerName: order.customerName ?? ownerName, customerEmail: order.customerEmail ?? ownerEmail };
        const pkgId = (order as DocOrder & { curatedPackageId?: string | null }).curatedPackageId;
        const packageTitle = pkgId
          ? await api.get<CuratedPackage>(curatedPackagePaths.get(pkgId)).then(p => p.data?.title ?? null).catch(() => null)
          : null;
        const placed = await withPlaces(order.items ?? [], placeFetchers);
        // y10-3: the plate of the bus from 24 h before the departure (package-booking decides the window)
        const plates = await api.get<{ orderItemId: string; plate: string }[]>(`/api/orders/${enc}/bus-plates`).then(x => x.data ?? []).catch(() => []);
        const items = placed.map(i => {
          const plate = plates.find(p => p.orderItemId === i.id)?.plate;
          return plate && i.bus ? { ...i, bus: { ...i.bus, plate } } : i;
        });
        const invoice = await api.get<OrderInvoice>(`/api/orders/${enc}/invoice`).then(x => x.data).catch(() => null);
        const special = await specialRequestsApi.forOrder(id).then(x => x.data ?? []).catch(() => []);
        const costCode = await api.get<{ costCode: string | null }>(statementPaths.costCode(id)).then(x => x.data?.costCode ?? null).catch(() => null);
        if (alive) setState({ kind: 'ready', html: bookingDocumentBody({ ...withOwner, packageTitle,
          // i3-3: the further guests typed for an item appear on its guest line too
          items: items.map(i => ({ ...i, otherGuests: special.find(r => r.orderItemId === i.id)?.guestNames?.flat() ?? null })) }, vouchers, new Date(), qr, { t, locale, lang }) + specialRequestsDocHtml(special, order.items ?? [], t) + invoiceDocHtml(invoice, t) + costCodeDocHtml(costCode, t) });
      })
      .catch((err: unknown) => {
        if (!alive) return;
        const missing = err instanceof ApiError && (err.status === 403 || err.status === 404);
        setState({ kind: 'error', text: missing ? t('Bu sipariş hesabınızda bulunamadı.') : t('Belge oluşturulamadı. Lütfen tekrar deneyin.') });
      });
    return () => { alive = false; };
  }, [id, ownerName, ownerEmail, t, locale, lang]);
  // y10: "Bileti telefona kaydet" opens this page with ?print=1: the print dialog (save as PDF) opens once the document is ready
  const ready = state.kind === 'ready';
  useEffect(() => {
    if (ready && new URLSearchParams(window.location.search).get('print') === '1') window.print();
  }, [ready]);

  return (
    <div className="space-y-space-md">
      <style>{PAGE_CSS}</style>
      <div className="no-print flex flex-wrap items-center gap-3">
        <Link href="/orders"
          className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
          {t('Seyahatlerime dön')}
        </Link>
        {state.kind === 'ready' && (
          <button type="button" onClick={() => window.print()} data-testid="booking-doc-print"
            className="min-h-11 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:opacity-90 active:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
            {t(BOOKING_DOC_PRINT)}
          </button>
        )}
      </div>
      {state.kind === 'loading' && <p role="status" className="text-sm text-on-surface-variant">{t('Belge hazırlanıyor...')}</p>}
      {state.kind === 'error' && <p role="alert" className="text-sm text-error">{state.text}</p>}
      {state.kind === 'unpaid' && <p className="text-sm text-on-surface-variant">{t('{title} yalnızca ödemesi tamamlanmış siparişler için hazırlanır.', { title: t(BOOKING_DOC_TITLE) })}</p>}
      {state.kind === 'ready' && (
        <div id="booking-doc" className="rounded-xl bg-white p-6 shadow-sm" data-testid="booking-doc"
          dangerouslySetInnerHTML={{ __html: state.html }} />
      )}
    </div>
  );
}
