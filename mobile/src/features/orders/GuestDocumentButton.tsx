// D142 "Misafire gönder" (app): the guest version of a hotel item's booking document, without price or payer, large
// letters. PDF through the share sheet, or the same facts as text (system share: WhatsApp, mail, copy). No mail from
// Waylo, no public link. Twin of the web's orders/[id]/misafir page.
import { useState } from 'react';
import { Platform, Share, TextInput, View } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import QRCode from 'qrcode';
import type { Order, OrderItem } from '@/api';
import { Button, Muted } from '@/components/ui';
import { space } from '@/theme/theme';
import { ordersApi } from '@/features/orders/api';
import { canShowBookingDocument, freeCancelUntilText, qrSvgFromModules } from '@/features/orders/bookingDocument';
import { GUEST_DOC_CSS, GUEST_DOC_TITLE, GUEST_SEND_LABEL, guestDocumentBody, guestShareText, type GuestDocItem } from '@/features/orders/guestDocument';
import { hotelArrivalFacts } from '@/features/orders/guestArrival';
import { specialRequestsApi } from '@/features/specialRequests/api';
import { useT } from '@/i18n/LanguageContext';

const qr = (payload: string) => qrSvgFromModules(QRCode.create(payload, { errorCorrectionLevel: 'M' }).modules, 220);

export function GuestDocumentButton({ order, item }: { order: Order; item: OrderItem }) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // z5: typed here only, into the PDF and the text, never saved or sent by us
  const [contact, setContact] = useState('');
  if (!canShowBookingDocument(order) || item.vertical !== 'HOTEL' || item.cancelOutcome) return null;

  async function build(): Promise<GuestDocItem> {
    const vouchers = await ordersApi.vouchers(order.id);
    const v = vouchers.find((x) => x.orderItemId === item.id && x.payload && x.status !== 'VOID');
    const hotel = item.hotelId ? await hotelArrivalFacts(item.hotelId, t).catch(() => null) : null;
    const special = await specialRequestsApi.forOrder(order.id).catch(() => []);
    const more = (special ?? []).find((r) => r.orderItemId === item.id)?.guestNames ?? [];
    const lead = [item.guestFirstName, item.guestLastName].filter(Boolean).join(' ');
    const names = [...new Set([lead, ...more.flat()].map((n) => (n ?? '').trim()).filter(Boolean))];
    return {
      hotelName: hotel?.name ?? null, address: hotel?.address ?? null, city: hotel?.city ?? null, phone: hotel?.phone ?? null,
      checkIn: item.checkIn ?? null, checkOut: item.checkOut ?? null, arrivalLines: hotel?.lines ?? [], arrivalMissing: hotel?.missing ?? null,
      names, contact: contact.trim() || null,
      freeCancel: item.cancellationPolicy === 'NON_REFUNDABLE' ? t('İade edilmez') : (freeCancelUntilText(item.freeCancellationUntil) ? `${freeCancelUntilText(item.freeCancellationUntil)} ${t('ücretsiz iptal')}` : null),
      qrSvg: v?.payload ? qr(v.payload) : null, shortCode: v?.shortCode ?? null,
    };
  }

  async function pdf() {
    setBusy(true); setFailed(false);
    const win = Platform.OS === 'web' && typeof window !== 'undefined' ? window.open('', '_blank') : null;
    try {
      const doc = await build();
      const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${t(GUEST_DOC_TITLE)}</title><style>${GUEST_DOC_CSS}</style></head><body>${guestDocumentBody(doc, t)}</body></html>`;
      if (Platform.OS === 'web') {
        if (!win) throw new Error('popup blocked');
        win.document.open(); win.document.write(html); win.document.close(); win.focus(); setTimeout(() => win.print(), 300);
        return;
      }
      const { uri } = await Print.printToFileAsync({ html });
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: t(GUEST_SEND_LABEL) });
    } catch { win?.close(); setFailed(true); }
    finally { setBusy(false); }
  }

  async function text() {
    setFailed(false);
    try { await Share.share({ title: t(GUEST_DOC_TITLE), message: guestShareText(await build(), t) }); }
    catch { setFailed(true); }
  }

  return (
    <View style={{ gap: space.xs }} testID="guest-doc">
      <TextInput value={contact} onChangeText={setContact} maxLength={80} placeholder={t('Bir değişiklik olursa arayın: ad, telefon (isteğe bağlı, kaydedilmez)')} accessibilityLabel={t('Bir değişiklik olursa arayın: ad, telefon (isteğe bağlı, kaydedilmez)')} style={{ minHeight: 44, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12 }} testID="guest-contact" />
      <Button kind="secondary" title={busy ? t('Hazırlanıyor...') : t(GUEST_SEND_LABEL)} disabled={busy} onPress={() => { void pdf(); }} />
      <Button kind="secondary" title={t('Metni paylaş')} onPress={() => { void text(); }} />
      <Muted>{t('Fiyat ve ödeyen bilgisi bu belgede yoktur. Waylo misafire e-posta göndermez.')}</Muted>
      {failed ? <Muted>{t('Belge oluşturulamadı. Lütfen tekrar deneyin.')}</Muted> : null}
    </View>
  );
}
