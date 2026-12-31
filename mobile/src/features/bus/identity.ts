/**
 * Passenger identity (U-ETDS) rules, same as bus-service PassengerIdentity: TCKN with checksum, or a passport with an
 * ISO 3166-1 alpha-2 nationality other than TR. Pure functions. Identity values are personal data: memory only.
 */
export type IdentityType = 'TCKN' | 'PASSPORT';

export interface IdentityInput { identityType: IdentityType; identityNumber: string; nationality: string }

export const TCKN_ERROR = 'Geçerli bir T.C. kimlik numarası girin.';
export const PASSPORT_ERROR = 'Geçerli bir pasaport numarası girin (5-20 harf veya rakam).';
export const NATIONALITY_ERROR = 'Uyruk seçin.';

/** Common nationalities, Türkiye excluded. code is ISO 3166-1 alpha-2. */
export const NATIONALITIES: { code: string; name: string }[] = [
  { code: 'AF', name: 'Afganistan' }, { code: 'DE', name: 'Almanya' }, { code: 'US', name: 'Amerika Birleşik Devletleri' },
  { code: 'AL', name: 'Arnavutluk' }, { code: 'AU', name: 'Avustralya' }, { code: 'AT', name: 'Avusturya' },
  { code: 'AZ', name: 'Azerbaycan' }, { code: 'BE', name: 'Belçika' }, { code: 'GB', name: 'Birleşik Krallık' },
  { code: 'BA', name: 'Bosna Hersek' }, { code: 'BG', name: 'Bulgaristan' }, { code: 'CN', name: 'Çin' },
  { code: 'DK', name: 'Danimarka' }, { code: 'ID', name: 'Endonezya' }, { code: 'FR', name: 'Fransa' },
  { code: 'ZA', name: 'Güney Afrika' }, { code: 'KR', name: 'Güney Kore' }, { code: 'GE', name: 'Gürcistan' },
  { code: 'IN', name: 'Hindistan' }, { code: 'NL', name: 'Hollanda' }, { code: 'IQ', name: 'Irak' },
  { code: 'IR', name: 'İran' }, { code: 'ES', name: 'İspanya' }, { code: 'SE', name: 'İsveç' },
  { code: 'CH', name: 'İsviçre' }, { code: 'IT', name: 'İtalya' }, { code: 'JP', name: 'Japonya' },
  { code: 'CA', name: 'Kanada' }, { code: 'KZ', name: 'Kazakistan' }, { code: 'CY', name: 'Kıbrıs' },
  { code: 'KG', name: 'Kırgızistan' }, { code: 'XK', name: 'Kosova' }, { code: 'MK', name: 'Kuzey Makedonya' },
  { code: 'LB', name: 'Lübnan' }, { code: 'HU', name: 'Macaristan' }, { code: 'EG', name: 'Mısır' },
  { code: 'NO', name: 'Norveç' }, { code: 'UZ', name: 'Özbekistan' }, { code: 'PK', name: 'Pakistan' },
  { code: 'PL', name: 'Polonya' }, { code: 'RO', name: 'Romanya' }, { code: 'RU', name: 'Rusya' },
  { code: 'RS', name: 'Sırbistan' }, { code: 'SA', name: 'Suudi Arabistan' }, { code: 'SY', name: 'Suriye' },
  { code: 'TM', name: 'Türkmenistan' }, { code: 'UA', name: 'Ukrayna' }, { code: 'GR', name: 'Yunanistan' },
];

/** Turkish letters folded to ASCII, lower case, for search. */
function fold(s: string): string {
  return s.replace(/İ/g, 'i').replace(/I/g, 'i').replace(/ı/g, 'i').toLowerCase()
    .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c').trim();
}

/**
 * Nationalities matching the query by name (any case, any Turkish diacritics) or by ISO code. shown: the name the
 * screen shows (t(name) in English), matched too.
 */
export function filterNationalities(query: string, shown: (name: string) => string = (x) => x): { code: string; name: string }[] {
  const q = fold(query);
  if (!q) return NATIONALITIES;
  return NATIONALITIES.filter((n) => fold(n.name).includes(q) || fold(shown(n.name)).includes(q) || n.code.toLowerCase() === q);
}

export function nationalityName(code: string): string | null {
  return NATIONALITIES.find((n) => n.code === code.toUpperCase())?.name ?? null;
}

/** 11 digits, first digit not 0, both check digits correct. */
export function isValidTckn(value: string): boolean {
  if (!/^[1-9][0-9]{10}$/.test(value)) return false;
  const d = value.split('').map(Number);
  const odd = d[0] + d[2] + d[4] + d[6] + d[8];
  const even = d[1] + d[3] + d[5] + d[7];
  if ((((odd * 7 - even) % 10) + 10) % 10 !== d[9]) return false;
  return d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
}

export const normalizePassport = (v: string) => v.replace(/\s+/g, '').toUpperCase();

/** Error text for one passenger identity, or null when valid. */
export function identityError(i: IdentityInput): string | null {
  if (i.identityType === 'TCKN') return isValidTckn(i.identityNumber.trim()) ? null : TCKN_ERROR;
  if (!/^[A-Z0-9]{5,20}$/.test(normalizePassport(i.identityNumber))) return PASSPORT_ERROR;
  const nat = i.nationality.toUpperCase();
  return nat !== 'TR' && NATIONALITIES.some((n) => n.code === nat) ? null : NATIONALITY_ERROR;
}

/** Wire fields of a valid identity (normalized). nationality only for passports. */
export function identityPayload(i: IdentityInput): { identityType: IdentityType; identityNumber: string; nationality?: string } {
  if (i.identityType === 'TCKN') return { identityType: 'TCKN', identityNumber: i.identityNumber.trim() };
  return { identityType: 'PASSPORT', identityNumber: normalizePassport(i.identityNumber), nationality: i.nationality.toUpperCase() };
}

/** Index of the first passenger repeating an earlier identity (same type and number), or -1. */
export function duplicateIdentityIndex(list: IdentityInput[]): number {
  const seen = new Set<string>();
  for (let i = 0; i < list.length; i++) {
    if (!list[i].identityNumber.trim()) continue; // an untyped number is not an identity yet
    const p = identityPayload(list[i]);
    const key = `${p.identityType}:${p.identityNumber}`;
    if (seen.has(key)) return i;
    seen.add(key);
  }
  return -1;
}
