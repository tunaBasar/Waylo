/**
 * D142 "Misafire gönder" (notes/feedback/2027-01-01/z5-hediye.md): the booking document of one hotel item for the
 * guests, without any price or payer, in large letters, plus the same facts as a share text. No mail from Waylo to
 * strangers and no public link: the buyer prints it or shares it himself. Twin: mobile/src/features/orders/guestDocument.ts
 * (generated from this file).
 */
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (text, values) => text.replace(/\{(\w+)\}/g, (m, k: string) => (values && k in values ? String(values[k]) : m));

export interface GuestDocItem {
  hotelName?: string | null; address?: string | null; city?: string | null; phone?: string | null;
  checkIn?: string | null; checkOut?: string | null;
  /** lines from the hotel's stated arrival facts ("Giriş 14.00'ten itibaren"), [] when nothing is stated */
  arrivalLines?: string[];
  /** the "not stated" sentence when arrivalLines is empty */
  arrivalMissing?: string | null;
  names: string[];
  /** z5/o3: "26.01.2027 gün sonuna kadar ücretsiz iptal" or "İade edilmez", null when unknown */
  freeCancel?: string | null;
  /** z5: typed by the buyer before sharing, never stored and never sent by Waylo */
  contact?: string | null;
  qrSvg?: string | null; qrCode?: string | null; shortCode?: string | null;
}

export const GUEST_SEND_LABEL = 'Misafire gönder';
export const GUEST_DOC_TITLE = 'Otel rezervasyonunuz';
export const GUEST_ID_HINT = 'Yanınızda kimlik olsun: otel her misafirin kimliğini veya pasaportunu ister.';

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

/** yyyy-MM-dd -> dd.MM.yyyy, anything else unchanged. */
export function guestDate(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? `${m[3]}.${m[2]}.${m[1]}` : (iso ?? '');
}

/** The facts in reading order, each [label, value]; missing facts are left out. Never a price or the payer. */
export function guestFacts(i: GuestDocItem, t: TFn = trT): [string, string][] {
  const out: [string, string][] = [];
  const add = (label: string, value: string | null | undefined) => { if (value && value.trim()) out.push([t(label), value.trim()]); };
  add('Otel', i.hotelName);
  add('Adres', [i.address, i.city].filter((x) => x && x.trim()).join(', '));
  add('Telefon', i.phone || t('Otel telefonu belirtilmemiş.'));
  add('Giriş', guestDate(i.checkIn));
  add('Çıkış', guestDate(i.checkOut));
  const arrival = (i.arrivalLines ?? []).filter(Boolean);
  if (arrival.length) add('Saatler', arrival.join(' · '));
  else add('Saatler', i.arrivalMissing ?? null);
  add('Misafirler', i.names.filter(Boolean).join(', '));
  add('İptal koşulu', i.freeCancel ?? null);
  add('Bir değişiklik olursa arayın', i.contact ?? null);
  return out;
}

export const GUEST_DOC_CSS = `
.gd{color:#000;background:#fff;font-family:"Noto Sans","DejaVu Sans","Segoe UI",Roboto,Arial,sans-serif;font-size:16pt;line-height:1.5;max-width:180mm;margin:0 auto}
.gd h1{font-size:26pt;margin:0 0 12pt}
.gd dl{margin:0}
.gd dt{font-weight:700;font-size:13pt;margin-top:10pt}
.gd dd{margin:0;font-size:18pt;overflow-wrap:anywhere}
.gd .qr{margin-top:16pt;text-align:center}
.gd .qr svg{width:60mm;height:60mm}
.gd .short{font-size:18pt;font-weight:700;margin-top:6pt}
.gd .id{margin-top:16pt;font-size:16pt;font-weight:700;border:2pt solid #000;padding:8pt}
`;

export function guestDocumentBody(i: GuestDocItem, t: TFn = trT): string {
  const facts = guestFacts(i, t).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  const short = i.shortCode && /^[2-9A-HJKMNP-Z]{8}$/.test(i.shortCode) ? `${i.shortCode.slice(0, 4)}-${i.shortCode.slice(4)}` : null;
  const qr = i.qrSvg || short
    ? `<div class="qr">${i.qrSvg ?? ''}${short ? `<div class="short">${esc(t('Kısa kod: {code}', { code: short }))}</div>` : ''}`
      + `<div>${esc(t('Resepsiyonda bu karekodu gösterin.'))}</div></div>` : '';
  return `<div class="gd"><h1>${esc(t(GUEST_DOC_TITLE))}</h1><dl>${facts}</dl>${qr}<p class="id">${esc(t(GUEST_ID_HINT))}</p></div>`;
}

/** The same facts as plain text for WhatsApp, mail or the clipboard. */
export function guestShareText(i: GuestDocItem, t: TFn = trT): string {
  const short = i.shortCode && /^[2-9A-HJKMNP-Z]{8}$/.test(i.shortCode) ? `${i.shortCode.slice(0, 4)}-${i.shortCode.slice(4)}` : null;
  return [t(GUEST_DOC_TITLE), ...guestFacts(i, t).map(([k, v]) => `${k}: ${v}`),
    ...(short ? [t('Kısa kod: {code}', { code: short })] : []), t(GUEST_ID_HINT)].join('\n');
}
