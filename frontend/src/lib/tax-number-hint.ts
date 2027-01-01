/**
 * Feedback s3 (item 26): an 11-digit number on a tax certificate is usually the owner's T.C. kimlik number typed by a
 * company. Said at the field as a hint, not an error: a sole proprietorship really uses it (the server accepts both).
 */
export const TAX_NUMBER_11_HINT =
  '11 haneli numara T.C. kimlik numarasıdır, yalnız şahıs firmaları kullanır. Şirketinizin vergi numarası 10 hanelidir.';

export function taxNumberHint(type: string, documentNumber: string): string | null {
  return type === 'TAX_CERTIFICATE' && /^\d{11}$/.test(documentNumber.replace(/\s/g, '')) ? TAX_NUMBER_11_HINT : null;
}
