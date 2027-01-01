export type ReconciliationTone = 'success' | 'neutral' | 'warning';

export const RECONCILIATION_STATUS_LABEL: Record<string, string> = {
  ESCROW_REPAIRED: 'Emanet onarıldı',
  PROVIDER_CANCELLED: 'Ödeme iptal edildi',
  MANUAL_REVIEW: 'Manuel inceleme',
};

export const RECONCILIATION_STATUS_TONE: Record<string, ReconciliationTone> = {
  ESCROW_REPAIRED: 'success',
  PROVIDER_CANCELLED: 'neutral',
  MANUAL_REVIEW: 'warning',
};

export function reconciliationLabel(status: string): string {
  return RECONCILIATION_STATUS_LABEL[status] ?? status;
}

/** Payment intent statuses (payment-service PaymentIntentStatus) as shown in the reconciliation list. */
export const INTENT_STATUS_LABEL: Record<string, string> = {
  REQUIRES_PAYMENT: 'Ödeme bekleniyor',
  PROCESSING: 'İşleniyor',
  AUTHORIZED: 'Provizyon alındı',
  PARTIALLY_RELEASED: 'Kısmen aktarıldı',
  RELEASED: 'Aktarıldı',
  REFUNDED: 'İade edildi',
  PARTIALLY_REFUNDED: 'Kısmen iade edildi',
  FAILED: 'Başarısız',
  CANCELLED: 'İptal edildi',
};

/** Turkish label of a payment intent status; empty for a missing one, the raw value only for an unknown one. */
export function intentStatusText(status: string | null | undefined): string {
  if (!status) return '';
  return INTENT_STATUS_LABEL[status] ?? status;
}

export function reconciliationTone(status: string): ReconciliationTone {
  return RECONCILIATION_STATUS_TONE[status] ?? 'neutral';
}

export function reconciliationPath(status: string, page: number, size: number): string {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  params.set('page', String(page));
  params.set('size', String(size));
  return `/api/admin/payment-reconciliation?${params.toString()}`;
}

export function shortId(uuid: string): string {
  return uuid.slice(0, 8);
}

/** D136 4: order states inside the English detail, in Turkish. */
const ORDER_WORD: Record<string, string> = {
  PENDING: 'ödeme bekliyor', CONFIRMED: 'onaylandı', CANCELLED: 'iptal edildi', EXPIRED: 'süresi doldu', FAILED: 'başarısız', unknown: 'bilinmiyor',
};
const FIELD_WORD: Record<string, string> = {
  // keys in lower case: the icon subset check reads every lower-case word of src/
  conversationid: 'işlem numarası', paidprice: 'ödenen tutar', price: 'tutar', currency: 'para birimi', basketid: 'sepet numarası', paymentid: 'ödeme numarası',
};

export interface ReconciliationExplanation { what: string; todo: string }

/**
 * D136 4: every kind of finding in Turkish (what happened) and what the employee does about it. The English detail of
 * the job stays visible below for support; unknown details get the status' generic text.
 */
export function reconciliationExplain(status: string, detail: string | null | undefined): ReconciliationExplanation {
  const d = (detail ?? '').trim();
  const state = (m: RegExpMatchArray | null) => (m ? ORDER_WORD[m[1]] ?? m[1] : 'bilinmiyor');
  if (d.startsWith('hosted payment mismatch')) {
    const fields = d.replace(/^hosted payment mismatch:\s*/, '').split(/;\s*/).map(f => FIELD_WORD[f.split(/[\s:=]/)[0].toLowerCase()] ?? f).filter(Boolean);
    return {
      what: `Ödeme sayfasından dönen bilgi siparişle tutmuyor${fields.length ? ` (${fields.join(', ')})` : ''}. Sistem bu yüzden ödemeyi kabul etmedi.`,
      todo: 'Ödeme sağlayıcı panelinde bu siparişin ödemesini bulun. Para çekilmediyse not yazıp kapatın; çekildiyse destekten iade başlatın, sonra not yazıp kapatın.',
    };
  }
  if (/^split order confirmed but escrow and ledger were missing/.test(d)) {
    return { what: 'Bölüşülen sipariş onaylanmıştı ama emanet ve hesap kayıtları eksikti. Sistem kayıtları, ödenen her paydan, onay sırasında yapılacağı gibi tamamladı.', todo: 'Bir şey yapmanız gerekmez. İsterseniz sipariş özetini "Hesap hareketleri"nde kontrol edin.' };
  }
  if (/^order confirmed but escrow and ledger were missing/.test(d)) {
    return { what: 'Sipariş onaylanmıştı ama emanet ve hesap kayıtları eksikti. Sistem kayıtları onay sırasında yapılacağı gibi tamamladı.', todo: 'Bir şey yapmanız gerekmez. İsterseniz sipariş özetini "Hesap hareketleri"nde kontrol edin.' };
  }
  if (/captured shares do not cover/.test(d)) {
    return { what: 'Bölüşülen siparişte alınan paylar sipariş toplamını karşılamıyor.', todo: 'Eksik payın sahibine ulaşın ya da siparişi iptal edip alınan payları iade edin; kararınızı not yazıp kapatın.' };
  }
  let m = d.match(/^split order is (\w+), share payment refunded in full/);
  if (m) return { what: `Bölüşülen sipariş "${state(m)}" durumunda; bu pay ödemesi tamamen iade edildi.`, todo: 'Bir şey yapmanız gerekmez.' };
  m = d.match(/^order is (\w+), provider payment cancelled/);
  if (m) return { what: `Sipariş "${state(m)}" durumunda; ödeme sağlayıcıdaki ödeme iptal edildi, müşteriden para çekilmedi.`, todo: 'Bir şey yapmanız gerekmez.' };
  m = d.match(/^(?:split )?order is (\w+), needs a person/);
  if (m) {
    return {
      what: `Ödeme alındı ama sipariş "${state(m)}" durumunda; otomatik karar verilemedi.`,
      todo: 'Siparişi ve ödeme sağlayıcı panelini karşılaştırın. Sipariş geçerliyse destekle onaylatın, değilse iade başlatın; sonra not yazıp kapatın.',
    };
  }
  if (status === 'ESCROW_REPAIRED') return { what: 'Eksik emanet kaydı sistem tarafından tamamlandı.', todo: 'Bir şey yapmanız gerekmez.' };
  if (status === 'PROVIDER_CANCELLED') return { what: 'Ödeme sağlayıcıdaki ödeme iptal edildi.', todo: 'Bir şey yapmanız gerekmez.' };
  return { what: 'Otomatik karar verilemedi.', todo: 'Ödeme sağlayıcısını ve sipariş durumunu elle kontrol edin, sonra not yazıp kapatın.' };
}

export interface ReconciliationNote { id: string; authorId?: string | null; authorName: string | null; note: string; closes: boolean; createdAt: string }
export const reconciliationNotePath = (id: string) => `/api/admin/payment-reconciliation/${encodeURIComponent(id)}/notes`;
/** D136 5 (Okan): the employee's name (from the user list by authorId), else the stored e-mail, never an id. */
export const noteAuthor = (n: Pick<ReconciliationNote, 'authorId' | 'authorName'>, names: Record<string, string> = {}): string =>
  (n.authorId && names[n.authorId]) || n.authorName || 'Yönetici';
/** Who works on it: the last note's author. */
export const lastNoteAuthor = (notes: readonly ReconciliationNote[] | null | undefined, names: Record<string, string> = {}): string | null =>
  notes && notes.length ? noteAuthor(notes[notes.length - 1], names) : null;
/** Author ids of the notes, once each (for one usersByIds call). */
export const noteAuthorIds = (notes: readonly ReconciliationNote[]): string[] => [...new Set(notes.map(n => n.authorId).filter((x): x is string => !!x))];
