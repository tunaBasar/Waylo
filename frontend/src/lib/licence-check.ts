/**
 * w1-operasyon-3 (01.01.2027): the employee compares the typed licence data with the picture, field by field, and ticks each
 * one before "Onayla". No automatic reading of the picture: the list only shows what the driver typed.
 */
export type LicenceCheckKey = 'name' | 'birth' | 'country' | 'class' | 'expiry';
export interface LicenceCheckRow { key: LicenceCheckKey; label: string; value: string }

export const LICENCE_CHECK_KEYS: LicenceCheckKey[] = ['name', 'birth', 'country', 'class', 'expiry'];

export function licenceCheckRows(l: { fullName: string; birthDate: string; country?: string | null; licenceClass: string; expiryDate: string },
  fmt: (iso: string) => string, countryName: (c: string | null | undefined) => string, classLabel: (c: string) => string): LicenceCheckRow[] {
  return [
    { key: 'name', label: 'Ad soyad', value: l.fullName },
    { key: 'birth', label: 'Doğum tarihi', value: fmt(l.birthDate) },
    { key: 'country', label: 'Ülke', value: countryName(l.country) },
    { key: 'class', label: 'Sınıf', value: classLabel(l.licenceClass) },
    { key: 'expiry', label: 'Geçerlilik', value: fmt(l.expiryDate) },
  ];
}

/** The first row not ticked yet, or null when all five are ticked. */
export const firstUnticked = (ticked: ReadonlySet<LicenceCheckKey> | undefined): LicenceCheckKey | null =>
  LICENCE_CHECK_KEYS.find(k => !ticked?.has(k)) ?? null;

export const LICENCE_CHECK_MISSING_TEXT = 'Onaylamadan önce görseldeki bilgiyi forma göre kontrol edip işaretleyin: {label}.';
