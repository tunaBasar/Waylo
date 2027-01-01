/**
 * o3 (01.01.2027): "Satın al" was grey and nothing said why (an empty T.C. number). Like the pay gate, the button stays
 * pressable; a press names the first thing missing and the page moves the focus there. `focus` is a CSS selector
 * of the field on the web (the app announces the text instead). Twin of mobile/src/features/bus/buyGate.ts, keep both identical
 * below this comment.
 */
type T = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const byName = (name: string) => `[aria-label="${name.replace(/"/g, '\\"')}"]`;
const fill: T = (s, v) => s.replace(/\{(\w+)\}/g, (a, k: string) => (v && k in v ? String(v[k]) : a));

export interface BuyGatePassenger { seatNo: number; nameOk: boolean; identityError: string | null; identityType: 'TCKN' | 'PASSPORT'; genderConflict: boolean;
  /** the passenger's birth date error (guardianErrors().birthDate), null when the date is fine */ birthError?: string | null }
export interface BuyGateInput {
  passengers: BuyGatePassenger[];
  duplicateSeatNo: number | null;
  guardian: { seatNo: number; text: string } | null;
  phoneError: string | null; emailError: string | null; consent: boolean;
  /** the page's own ready flag: a gate that finds nothing while ready is false still speaks (never silent) */
  ready?: boolean;
}
export interface BuyGateMissing { text: string; focus: string | null }

/** The last word of every gate: the page is not ready but no rule above names why. */
export const NEVER_SILENT_TEXT = 'Eksik ya da hatalı bilgi var, kırmızı alanlara bakın.';

/** The first missing thing in screen order, or null when the purchase may start. */
export function busBuyMissing(i: BuyGateInput, t: T = fill): BuyGateMissing | null {
  if (i.passengers.length === 0) return { text: t('Önce haritadan koltuk seçin.'), focus: null };
  for (const p of i.passengers) {
    const seat = p.seatNo;
    if (!p.nameOk) return { text: t('Koltuk {seat}: adı ve soyadı yazın.', { seat }), focus: byName(t('Koltuk {seat} ad', { seat })) };
    if (p.genderConflict) return { text: t('Koltuk {seat}: yan koltuk kuralına uymuyor, başka bir koltuk seçin.', { seat }), focus: null };
    if (p.birthError) return { text: t('Koltuk {seat}: Doğum tarihini gg.aa.yyyy olarak yazın.', { seat }), focus: `#bus-g-${seat}-birth` };
    if (p.identityError) {
      return { text: `${t('Koltuk {seat}', { seat })}: ${t(p.identityError)}`,
        focus: byName(t(p.identityType === 'TCKN' ? 'Koltuk {seat} T.C. Kimlik No' : 'Koltuk {seat} Pasaport No', { seat })) };
    }
  }
  if (i.duplicateSeatNo !== null) return { text: t('Aynı kimlik bilgisi başka bir yolcuda var.'), focus: byName(t('Koltuk {seat} T.C. Kimlik No', { seat: i.duplicateSeatNo })) };
  if (i.guardian) return { text: t('Koltuk {seatNo}: {text}', { seatNo: i.guardian.seatNo, text: t(i.guardian.text) }), focus: null };
  if (i.phoneError) return { text: t(i.phoneError), focus: byName(t('İletişim telefonu')) };
  if (i.emailError) return { text: t(i.emailError), focus: byName(t('İletişim e-postası')) };
  if (!i.consent) return { text: t('Yolcu aydınlatma metnini okuduğunuzu işaretleyin.'), focus: '#bus-kvkk' };
  return i.ready === false ? { text: t(NEVER_SILENT_TEXT), focus: null } : null;
}
