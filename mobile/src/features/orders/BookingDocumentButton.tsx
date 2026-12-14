import { useState } from 'react';
import { View } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import QRCode from 'qrcode';
import type { Order } from '@/api';
import { Button, Muted } from '@/components/ui';
import { space } from '@/theme/theme';
import { ordersApi } from '@/features/orders/api';
import { useAuth } from '@/features/auth/AuthContext';
import { loadPackageTitle, packageIdOf } from '@/features/orders/OrderPackageTag';
import {
  BOOKING_DOC_BUSY, BOOKING_DOC_ERROR, BOOKING_DOC_SHARE_TITLE, BOOKING_DOC_TITLE, bookingDocumentHtml, canShowBookingDocument, qrSvgFromModules,
} from '@/features/orders/bookingDocument';

const qr = (payload: string) => qrSvgFromModules(QRCode.create(payload, { errorCorrectionLevel: 'M' }).modules);

/** D116: "Rezervasyon belgesi" builds the A4 HTML, prints it to a PDF and opens the share sheet. Paid orders only. */
export function BookingDocumentButton({ order }: { order: Order }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!canShowBookingDocument(order)) return null;
  async function run() {
    setBusy(true); setFailed(false);
    try {
      const vouchers = await ordersApi.vouchers(order.id);
      // the order API has no customer fields; the signed-in owner is the customer (orders are owner-only)
      const owner = user ? { customerName: `${user.firstName} ${user.lastName}`.trim(), customerEmail: user.email } : {};
      const pkgId = packageIdOf(order);
      const packageTitle = pkgId ? await loadPackageTitle(pkgId) : null;
      const html = bookingDocumentHtml({ ...order, ...owner, packageTitle }, vouchers, new Date(), qr);
      const { uri } = await Print.printToFileAsync({ html });
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: BOOKING_DOC_SHARE_TITLE });
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }
  return (
    <View style={{ gap: space.xs }}>
      <Button kind="secondary" title={busy ? BOOKING_DOC_BUSY : BOOKING_DOC_TITLE} disabled={busy} onPress={() => { void run(); }} />
      {failed ? <Muted>{BOOKING_DOC_ERROR}</Muted> : null}
    </View>
  );
}
