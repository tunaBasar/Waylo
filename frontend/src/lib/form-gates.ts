/**
 * Dead buttons (hog 01.01): the texts of the split code and cart gates, pure so a test can prove they are never silent
 * (the button's old disabled conditions imply a text).
 */

export const SPLIT_CODE_GAP_TEXT = 'E-postanıza gelen 6 haneli onay kodunu yazın.';
export const MIXED_CURRENCY_TEXT = 'Sepetteki kalemler farklı para birimlerinde, birlikte satın alınamaz.';
export const NEVER_SILENT_TEXT = 'Eksik ya da hatalı bilgi var, kırmızı alanlara bakın.';

/** the rule of lib/split isValidConsentCode (six digits), kept import-free here */
export const splitCodeGap = (code: string): string | null => (/^\d{6}$/.test(code.trim()) ? null : SPLIT_CODE_GAP_TEXT);

/** mixed currencies first, then the first item without identities; `ready` false with no rule left still speaks. */
export function cartGap(c: { mixed: boolean; identitiesOk: boolean; identityReason: string | null }): string | null {
  if (c.mixed) return MIXED_CURRENCY_TEXT;
  if (!c.identitiesOk) return c.identityReason ?? NEVER_SILENT_TEXT;
  return null;
}
