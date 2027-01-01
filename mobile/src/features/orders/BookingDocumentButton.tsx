import { useState } from 'react';
import { Platform, View } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import QRCode from 'qrcode';
import { api, type Order, type OrderItem } from '@/api';
import { Button, Muted } from '@/components/ui';
import { space } from '@/theme/theme';
import { ordersApi } from '@/features/orders/api';
import { useAuth } from '@/features/auth/AuthContext';
import { hotelsApi } from '@/features/hotels/api';
import { arrivalFacts, arrivalLinesLite } from '@/features/orders/guestArrival';
import { carsApi } from '@/features/cars/api';
import { loadPackageTitle, packageIdOf } from '@/features/orders/OrderPackageTag';
import {
  BOOKING_DOC_BUSY, BOOKING_DOC_ERROR, BOOKING_DOC_SHARE_TITLE, BOOKING_DOC_TITLE, bookingDocumentHtml, busDocOf, canShowBookingDocument, qrSvgFromModules, type DocItem,
} from '@/features/orders/bookingDocument';
import { busApi } from '@/features/bus/api';
import { invoiceApi } from '@/features/orders/OrderInvoiceBlock';
import { invoiceDocHtml } from '@/features/orders/invoice';
import { costCodeDocHtml, statementPaths } from '@/features/orders/statement';
import { specialRequestsDocHtml } from '@/features/specialRequests/specialRequests';
import { specialRequestsApi } from '@/features/specialRequests/api';
import { useT } from '@/i18n/LanguageContext';

const qr = (payload: string) => qrSvgFromModules(QRCode.create(payload, { errorCorrectionLevel: 'M' }).modules);

const settled = <T,>(r: PromiseSettledResult<T>): T | null => (r.status === 'fulfilled' ? r.value : null);

/** D120: hotel and branch facts, best effort in parallel; a failed fetch only leaves its rows out. */
export async function withPlaces(items: OrderItem[]): Promise<DocItem[]> {
  return Promise.all(items.map(async (i) => {
    if (i.vertical === 'HOTEL' && i.hotelId) {
      const [h, a] = await Promise.allSettled([hotelsApi.get(i.hotelId), arrivalFacts(i.hotelId)]);
      const hotel = settled(h);
      // D142: the hotel's stated phone and hours, only when it stated them
      const f = settled(a);
      const lines = arrivalLinesLite(f);
      return { ...i, hotel: hotel ? { name: hotel.name, address: hotel.address, city: hotel.city, ...(f?.phone ? { phone: f.phone } : {}), ...(lines.length ? { arrivalLines: lines } : {}) } : null };
    }
    if (i.vertical === 'CAR' && (i.pickupBranchId || i.returnBranchId)) {
      const same = i.pickupBranchId === i.returnBranchId;
      const [p, r, c] = await Promise.allSettled([
        i.pickupBranchId ? carsApi.branch(i.pickupBranchId) : Promise.reject(new Error('none')),
        i.returnBranchId && !same ? carsApi.branch(i.returnBranchId) : Promise.reject(new Error('none')),
        // D125: the rental's price lines for the document
        i.fulfillmentRef ? carsApi.rental(i.fulfillmentRef) : Promise.reject(new Error('none')),
      ]);
      const pickup = settled(p);
      const ret = same ? pickup : settled(r);
      return {
        ...i,
        pickupBranch: pickup ? { name: pickup.name, address: pickup.address } : null,
        returnBranch: ret ? { name: ret.name, address: ret.address } : null,
        carPrice: settled(c) ?? null,
      };
    }
    if (i.vertical === 'BUS' && i.fulfillmentRef) {
      // PERSONA-FIXES 9.3: every passenger with seat and the booking code, from the bus e-ticket
      const [b] = await Promise.allSettled([busApi.eTicket(i.fulfillmentRef)]);
      const t = settled(b);
      return { ...i, bus: t ? busDocOf(t) : null };
    }
    return i;
  }));
}

/** D116: "Rezervasyon belgesi" builds the A4 HTML, prints it to a PDF and opens the share sheet. Paid orders only. */
export function BookingDocumentButton({ order }: { order: Order }) {
  const { user } = useAuth();
  const { t, lang, locale } = useT();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!canShowBookingDocument(order)) return null;
  async function run() {
    setBusy(true); setFailed(false);
    // Browser build (no expo-print file there): the browser's own print window, opened on the tap so no popup blocker stops it.
    const win = Platform.OS === 'web' && typeof window !== 'undefined' ? window.open('', '_blank') : null;
    try {
      const vouchers = await ordersApi.vouchers(order.id);
      // the order API has no customer fields; the signed-in owner is the customer (orders are owner-only)
      const owner = user ? { customerName: `${user.firstName} ${user.lastName}`.trim(), customerEmail: user.email } : {};
      const pkgId = packageIdOf(order);
      const packageTitle = pkgId ? await loadPackageTitle(pkgId) : null;
      // i1-3: a payer may not read the owner's bus booking (404), so no bus booking id is asked for him
      const items = await withPlaces((order.items ?? []).map((i) => (order.shared && i.vertical === 'BUS' ? { ...i, fulfillmentRef: null } : i)));
      const invoice = await invoiceApi.get(order.id).catch(() => null); // DECISIONS-3112 7.1
      const special = await specialRequestsApi.forOrder(order.id).catch(() => []);
      const costCode = await api.get<{ costCode: string | null }>(statementPaths.costCode(order.id)).then((x) => x?.costCode ?? null).catch(() => null);
      // i3-3: the further guests typed for an item appear on its guest line too
      const withGuests = items.map((i) => ({ ...i, otherGuests: (special ?? []).find((r) => r.orderItemId === i.id)?.guestNames?.flat() ?? null }));
      const html = bookingDocumentHtml({ ...order, ...owner, items: withGuests, packageTitle }, vouchers, new Date(), qr, { t, locale, lang }).replace('</body>', `${specialRequestsDocHtml(special ?? [], order.items ?? [], t)}${invoiceDocHtml(invoice, t)}${costCodeDocHtml(costCode, t)}</body>`);
      if (Platform.OS === 'web') {
        if (!win) throw new Error('popup blocked');
        win.document.open(); win.document.write(html); win.document.close();
        win.focus(); setTimeout(() => win.print(), 300);
        return;
      }
      const { uri } = await Print.printToFileAsync({ html });
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: t(BOOKING_DOC_SHARE_TITLE) });
    } catch { win?.close(); setFailed(true); }
    finally { setBusy(false); }
  }
  return (
    <View style={{ gap: space.xs }}>
      <Button kind="secondary" title={busy ? t(BOOKING_DOC_BUSY) : t(BOOKING_DOC_TITLE)} disabled={busy} onPress={() => { void run(); }} />
      {failed ? <Muted>{t(BOOKING_DOC_ERROR)}</Muted> : null}
    </View>
  );
}
