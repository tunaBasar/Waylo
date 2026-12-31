/**
 * DECISIONS-3112-CONTRACT 7.1 "Fatura: Bireysel / Kurumsal". Pure helpers, twin of mobile/src/features/orders/invoice.ts
 * (same names, same behaviour, same texts as package-booking-service InvoiceRules). A company writes its 10 digit tax
 * number (VKN), a sole trader the 11 digit T.C. kimlik numarası; both carry a checksum.
 */

export type InvoiceKind = 'PERSONAL' | 'COMPANY';

export interface InvoiceForm {
  title: string;
  taxOffice: string;
  taxNumber: string;
  address: string;
  email: string;
}

export type InvoiceField = keyof InvoiceForm;
export type InvoiceErrors = Partial<Record<InvoiceField, string>>;

export interface OrderInvoice {
  orderId: string;
  kind: InvoiceKind;
  title: string | null;
  taxOffice: string | null;
  taxNumber: string | null;
  address: string | null;
  email: string | null;
  locked: boolean;
}

export interface InvoiceProfile {
  title: string;
  taxOffice: string;
  taxNumber: string;
  address: string;
  email: string;
}

export const INVOICE_TITLE = 'Fatura';
export const INVOICE_KIND_LABEL: Record<InvoiceKind, string> = { PERSONAL: 'Bireysel', COMPANY: 'Kurumsal' };
/** Waylo does not issue the invoice: the seller of each service does. */
export const INVOICE_ISSUER_NOTE = 'Faturayı Waylo değil, hizmeti satan firma düzenler ve bu bilgilerle size gönderir.';
export const INVOICE_PERSONAL_NOTE = 'Bireysel fatura ödeme sırasında verdiğiniz ad, adres ve iletişim bilgileriyle düzenlenir.';
export const INVOICE_TAX_NUMBER_HINT = 'Şirket: 10 haneli vergi numarası. Şahıs şirketi: 11 haneli T.C. kimlik numarası.';
export const INVOICE_SAVE_NEXT = 'Bu bilgileri sonraki siparişlerim için kaydet';
export const INVOICE_SAVED = 'Fatura bilgisi bu siparişe kaydedildi.';
export const INVOICE_LOCKED_NOTE = 'Ödeme yapıldığı için bu siparişin fatura bilgisi değiştirilemez.';

export const INVOICE_FIELD_LABEL: Record<InvoiceField, string> = {
  title: 'Unvan',
  taxOffice: 'Vergi dairesi',
  taxNumber: 'Vergi numarası',
  address: 'Fatura adresi',
  email: 'Fatura e-postası',
};

export const EMPTY_INVOICE_FORM: InvoiceForm = { title: '', taxOffice: '', taxNumber: '', address: '', email: '' };

const MESSAGES: Record<InvoiceField, string> = {
  title: 'Unvanı yazın (2 ile 200 karakter).',
  taxOffice: 'Vergi dairesini yazın.',
  taxNumber: 'Vergi numarası geçerli değil. Şirketler 10 haneli vergi numarasını, şahıs şirketleri 11 haneli T.C. kimlik numarasını yazar.',
  address: 'Adres 5 ile 255 karakter arasında olmalı.',
  email: 'Geçerli bir e-posta adresi yazın.',
};

export function invoiceFieldMessage(field: string): string {
  return (MESSAGES as Record<string, string>)[field] ?? 'Fatura bilgisi geçerli değil.';
}

/** Vergi kimlik numarası: 10 digits, GİB checksum on the last digit. */
export function isInvoiceVkn(v: string): boolean {
  if (!/^\d{10}$/.test(v)) return false;
  const d = v.split('').map(Number);
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    const t = (d[i] + (9 - i)) % 10;
    let x = (t * 2 ** (9 - i)) % 9;
    if (t !== 0 && x === 0) x = 9;
    sum += x;
  }
  return (10 - (sum % 10)) % 10 === d[9];
}

/** T.C. kimlik numarası: 11 digits, first not 0, digit 10 and 11 checksums. */
export function isInvoiceTckn(v: string): boolean {
  if (!/^[1-9]\d{10}$/.test(v)) return false;
  const d = v.split('').map(Number);
  const odd = d[0] + d[2] + d[4] + d[6] + d[8];
  const even = d[1] + d[3] + d[5] + d[7];
  if ((((odd * 7 - even) % 10) + 10) % 10 !== d[9]) return false;
  return d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
}

export function normalizeTaxNumber(raw: string): string {
  return raw.replace(/\s/g, '');
}

export function isValidInvoiceTaxNumber(raw: string): boolean {
  const v = normalizeTaxNumber(raw);
  return v.length === 10 ? isInvoiceVkn(v) : v.length === 11 ? isInvoiceTckn(v) : false;
}

const squash = (s: string) => s.trim().replace(/\s+/g, ' ');

/** Checks the company form in the server's order; values are trimmed. */
export function validateInvoice(f: InvoiceForm): { values: InvoiceForm | null; errors: InvoiceErrors } {
  const values: InvoiceForm = {
    title: squash(f.title),
    taxOffice: squash(f.taxOffice),
    taxNumber: normalizeTaxNumber(f.taxNumber),
    address: squash(f.address),
    email: f.email.trim().toLowerCase(),
  };
  const errors: InvoiceErrors = {};
  if (values.title.length < 2 || values.title.length > 200) errors.title = MESSAGES.title;
  if (values.taxOffice.length < 2 || values.taxOffice.length > 100) errors.taxOffice = MESSAGES.taxOffice;
  if (!isValidInvoiceTaxNumber(values.taxNumber)) errors.taxNumber = MESSAGES.taxNumber;
  if (values.address.length < 5 || values.address.length > 255) errors.address = MESSAGES.address;
  if (values.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) errors.email = MESSAGES.email;
  return { values: Object.keys(errors).length ? null : values, errors };
}

export function invoiceFormFrom(p: InvoiceProfile | OrderInvoice | null | undefined): InvoiceForm {
  if (!p) return { ...EMPTY_INVOICE_FORM };
  return { title: p.title ?? '', taxOffice: p.taxOffice ?? '', taxNumber: p.taxNumber ?? '', address: p.address ?? '', email: p.email ?? '' };
}

/** Lines of a stored company invoice for the order, the booking document and the seller view. Empty for Bireysel. */
export function invoiceLines(i: OrderInvoice | null | undefined): { label: string; value: string }[] {
  if (!i || i.kind !== 'COMPANY') return [];
  const out: { label: string; value: string }[] = [];
  (['title', 'taxOffice', 'taxNumber', 'address', 'email'] as InvoiceField[]).forEach(k => {
    const v = i[k];
    if (v) out.push({ label: INVOICE_FIELD_LABEL[k], value: v });
  });
  return out;
}

/** The field a server 422 INVOICE_INVALID names (details.field), else null. */
export function invoiceErrorField(details: unknown): InvoiceField | null {
  const f = details && typeof details === 'object' ? (details as { field?: unknown }).field : null;
  return typeof f === 'string' && f in MESSAGES ? (f as InvoiceField) : null;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

/** Invoice section appended to the booking document HTML (web print page and app PDF). Empty without a snapshot. */
export function invoiceDocHtml(i: OrderInvoice | null | undefined): string {
  if (!i) return '';
  const rows = invoiceLines(i).map(l => `<tr><th>${escapeHtml(l.label)}</th><td>${escapeHtml(l.value)}</td></tr>`).join('');
  return `<section class="doc-invoice"><h2>${INVOICE_TITLE}: ${INVOICE_KIND_LABEL[i.kind]}</h2>${rows ? `<table>${rows}</table>` : ''}`
    + `<p>${escapeHtml(INVOICE_ISSUER_NOTE)}</p></section>`;
}
