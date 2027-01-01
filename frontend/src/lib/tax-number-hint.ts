/**
 * Feedback s3 (item 26): an 11-digit number on a tax certificate is usually the owner's T.C. kimlik number typed by a
 * company. Said at the field as a hint, not an error: a sole proprietorship really uses it (the server accepts both).
 */
export const TAX_NUMBER_11_HINT =
  '11 haneli numara T.C. kimlik numarasıdır, yalnız şahıs firmaları kullanır. Şirketinizin vergi numarası 10 hanelidir.';

export function taxNumberHint(type: string, documentNumber: string): string | null {
  return type === 'TAX_CERTIFICATE' && /^\d{11}$/.test(documentNumber.replace(/\s/g, '')) ? TAX_NUMBER_11_HINT : null;
}

/**
 * y8 (D137 item 5): the number of the vergi levhası is asked once, in the application. The payout form takes it from
 * there: 11 digits are the T.C. kimlik number, 10 digits the vergi number; anything else fills nothing.
 */
export function numbersFromTaxDocument(documentNumber: string | null | undefined): { identityNumber?: string; taxNumber?: string } {
  const n = (documentNumber ?? '').replace(/\s/g, '');
  if (/^\d{11}$/.test(n)) return { identityNumber: n };
  if (/^\d{10}$/.test(n)) return { taxNumber: n };
  return {};
}
