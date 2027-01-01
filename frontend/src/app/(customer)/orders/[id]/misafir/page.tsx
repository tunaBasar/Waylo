'use client';

/**
 * D142 "Misafire gönder": the guest version of one hotel item's booking document, without any price or payer, large
 * letters, printable, plus the same facts as text to share. Owner only (the order API decides). No mail, no public link.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import QRCode from 'qrcode';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/i18n-context';
import { canShowBookingDocument, freeCancelUntilText, qrSvgFromModules, type DocOrder, type DocVoucher } from '@/lib/booking-document';
import { GUEST_DOC_CSS, GUEST_DOC_TITLE, guestDocumentBody, guestShareText, type GuestDocItem } from '@/lib/guest-document';
import { hotelArrivalFacts } from '@/lib/guest-arrival';
import { specialRequestsApi } from '@/lib/special-requests';
import { ShareSheet } from '@/components/ShareSheet';

/** z5/o3: the cancel rule for the guest, no price: the free day, or "İade edilmez". */
function guestCancelLine(item: { cancelOutcome?: string | null; freeCancellationUntil?: string | null; cancellationPolicy?: string | null }, t: (s: string) => string): string | null {
  if (item.cancelOutcome) return null;
  if (item.cancellationPolicy === 'NON_REFUNDABLE') return t('İade edilmez');
  const until = freeCancelUntilText(item.freeCancellationUntil);
  return until ? `${until} ${t('ücretsiz iptal')}` : null;
}

const qr = (payload: string) => qrSvgFromModules(QRCode.create(payload, { errorCorrectionLevel: 'M' }).modules, 220);

const PAGE_CSS = `${GUEST_DOC_CSS}
@page{size:A4;margin:16mm 15mm}
@media print{
  body *{visibility:hidden}
  #guest-doc,#guest-doc *{visibility:visible}
  #guest-doc{position:absolute;left:0;top:0;width:100%;padding:0;box-shadow:none}
  .no-print{display:none!important}
}`;

type State = { kind: 'loading' } | { kind: 'error'; text: string } | { kind: 'ready'; doc: GuestDocItem };

export default function GuestDocumentPage() {
  const { id } = useParams<{ id: string }>();
  const itemId = useSearchParams()?.get('item') ?? null;
  const { t } = useT();
  const [state, setState] = useState<State>({ kind: 'loading' });
  // z5: typed here only, goes into the printed page and the shared text, never saved or sent by us
  const [contact, setContact] = useState('');

  useEffect(() => {
    let alive = true;
    const enc = encodeURIComponent(id);
    (async () => {
      const order = (await api.get<DocOrder>(`/api/orders/${enc}`)).data;
      const item = (order.items ?? []).find(i => i.vertical === 'HOTEL' && (!itemId || i.id === itemId));
      if (!canShowBookingDocument(order) || !item) throw new Error('none');
      const vouchers = (await api.get<DocVoucher[]>(`/api/orders/${enc}/vouchers`)).data ?? [];
      const v = vouchers.find(x => x.orderItemId === item.id && x.payload && x.status !== 'VOID');
      const hotel = item.hotelId ? await hotelArrivalFacts(item.hotelId, t).catch(() => null) : null;
      const special = await specialRequestsApi.forOrder(id).then(x => x.data ?? []).catch(() => []);
      const more = special.find(r => r.orderItemId === item.id)?.guestNames ?? [];
      const lead = [item.guestFirstName, item.guestLastName].filter(Boolean).join(' ');
      const names = [...new Set([lead, ...more.flat()].map(n => (n ?? '').trim()).filter(Boolean))];
      const doc: GuestDocItem = {
        hotelName: hotel?.name ?? null, address: hotel?.address ?? null, city: hotel?.city ?? null, phone: hotel?.phone ?? null,
        checkIn: item.checkIn, checkOut: item.checkOut, arrivalLines: hotel?.lines ?? [], arrivalMissing: hotel?.missing ?? null,
        names, freeCancel: guestCancelLine(item, t), qrSvg: v?.payload && !item.cancelOutcome ? qr(v.payload) : null, shortCode: item.cancelOutcome ? null : v?.shortCode ?? null,
      };
      if (alive) setState({ kind: 'ready', doc });
    })().catch((err: unknown) => {
      if (!alive) return;
      const missing = err instanceof ApiError && (err.status === 403 || err.status === 404);
      setState({ kind: 'error', text: missing ? t('Bu sipariş hesabınızda bulunamadı.') : t('Belge oluşturulamadı. Lütfen tekrar deneyin.') });
    });
    return () => { alive = false; };
  }, [id, itemId, t]);

  return (
    <div className="space-y-space-md">
      <style>{PAGE_CSS}</style>
      <div className="no-print flex flex-wrap items-start gap-3">
        <Link href="/orders" className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-primary underline-offset-4 hover:underline">
          {t('Seyahatlerime dön')}
        </Link>
        {state.kind === 'ready' && (
          <>
            <button type="button" onClick={() => window.print()} data-testid="guest-doc-print"
              className="min-h-11 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:opacity-90">
              {t('Yazdır veya PDF olarak kaydedin')}
            </button>
            <ShareSheet testId="guest-share" label={t('Metni paylaş')}
              data={() => ({ title: t(GUEST_DOC_TITLE), text: guestShareText({ ...state.doc, contact: contact.trim() || null }, t) })} />
          </>
        )}
      </div>
      {state.kind === 'ready' && (
        <label className="no-print block max-w-xl space-y-1 text-sm text-on-surface">
          <span className="block text-xs font-medium text-on-surface-variant">{t('Bir değişiklik olursa arayın: ad, telefon (isteğe bağlı, kaydedilmez)')}</span>
          <input className="w-full rounded-lg border border-outline/30 bg-surface px-3 py-2" maxLength={80} value={contact} onChange={e => setContact(e.target.value)} data-testid="guest-contact" />
        </label>
      )}
      {state.kind === 'ready' && <p className="no-print text-sm text-on-surface-variant">{t('Fiyat ve ödeyen bilgisi bu belgede yoktur. Waylo misafire e-posta göndermez.')}</p>}
      {state.kind === 'loading' && <p role="status" className="text-sm text-on-surface-variant">{t('Belge hazırlanıyor...')}</p>}
      {state.kind === 'error' && <p role="alert" className="text-sm text-error">{state.text}</p>}
      {state.kind === 'ready' && (
        <div id="guest-doc" className="rounded-xl bg-white p-6 shadow-sm" data-testid="guest-doc"
          dangerouslySetInnerHTML={{ __html: guestDocumentBody({ ...state.doc, contact: contact.trim() || null }, t) }} />
      )}
    </div>
  );
}
