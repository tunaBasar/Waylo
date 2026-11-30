/**
 * Passenger identity (U-ETDS) rules shared by the bus checkout and the partner manifest.
 * Mirrors bus-service PassengerIdentity: TCKN with checksum, or passport with an ISO nationality (not TR).
 * Pure, no DOM. Identity values are personal data: keep them in component state only, never persist them.
 */
export type IdentityType = 'TCKN' | 'PASSPORT';

export interface IdentityInput { identityType: IdentityType; identityNumber: string; nationality?: string | null }

export const TCKN_ERROR = 'Gecerli bir T.C. kimlik numarasi girin.';
export const PASSPORT_ERROR = 'Gecerli bir pasaport numarasi girin (5-20 harf veya rakam).';
export const NATIONALITY_ERROR = 'Uyruk secin.';

/** Common nationalities (Turkiye excluded). code is ISO 3166-1 alpha-2. */
export const NATIONALITIES: { code: string; name: string }[] = [
  { code: 'AF', name: 'Afganistan' }, { code: 'DE', name: 'Almanya' }, { code: 'US', name: 'Amerika Birlesik Devletleri' },
  { code: 'AZ', name: 'Azerbaycan' }, { code: 'BE', name: 'Belcika' }, { code: 'BA', name: 'Bosna Hersek' },
  { code: 'BG', name: 'Bulgaristan' }, { code: 'CN', name: 'Cin' }, { code: 'DK', name: 'Danimarka' },
  { code: 'ID', name: 'Endonezya' }, { code: 'FR', name: 'Fransa' }, { code: 'ZA', name: 'Guney Afrika' },
  { code: 'GE', name: 'Gurcistan' }, { code: 'IN', name: 'Hindistan' }, { code: 'NL', name: 'Hollanda' },
  { code: 'GB', name: 'Birlesik Krallik' }, { code: 'IR', name: 'Iran' }, { code: 'ES', name: 'Ispanya' },
  { code: 'SE', name: 'Isvec' }, { code: 'CH', name: 'Isvicre' }, { code: 'IT', name: 'Italya' },
  { code: 'JP', name: 'Japonya' }, { code: 'KZ', name: 'Kazakistan' }, { code: 'KG', name: 'Kirgizistan' },
  { code: 'CY', name: 'Kibris' }, { code: 'KR', name: 'Guney Kore' }, { code: 'XK', name: 'Kosova' },
  { code: 'HU', name: 'Macaristan' }, { code: 'MK', name: 'Kuzey Makedonya' }, { code: 'EG', name: 'Misir' },
  { code: 'NO', name: 'Norvec' }, { code: 'UZ', name: 'Ozbekistan' }, { code: 'PK', name: 'Pakistan' },
  { code: 'PL', name: 'Polonya' }, { code: 'RO', name: 'Romanya' }, { code: 'RU', name: 'Rusya' },
  { code: 'SA', name: 'Suudi Arabistan' }, { code: 'RS', name: 'Sirbistan' }, { code: 'SY', name: 'Suriye' },
  { code: 'TM', name: 'Turkmenistan' }, { code: 'UA', name: 'Ukrayna' }, { code: 'IQ', name: 'Irak' },
  { code: 'GR', name: 'Yunanistan' }, { code: 'AT', name: 'Avusturya' }, { code: 'AL', name: 'Arnavutluk' },
  { code: 'CA', name: 'Kanada' }, { code: 'AU', name: 'Avustralya' }, { code: 'LB', name: 'Lubnan' },
].sort((a, b) => a.name.localeCompare(b.name, 'en'));

/** Filters nationalities by name or code, ignoring case. */
export function filterNationalities(query: string): { code: string; name: string }[] {
  const q = query.trim().toLocaleLowerCase('en');
  if (!q) return NATIONALITIES;
  return NATIONALITIES.filter(n => n.name.toLocaleLowerCase('en').includes(q) || n.code.toLowerCase() === q);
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

export function normalizePassport(value: string): string {
  return value.replace(/\s+/g, '').toUpperCase();
}

/** Error text for one passenger identity, or null when valid. */
export function identityError(i: IdentityInput): string | null {
  if (i.identityType === 'TCKN') return isValidTckn(i.identityNumber.trim()) ? null : TCKN_ERROR;
  if (!/^[A-Z0-9]{5,20}$/.test(normalizePassport(i.identityNumber))) return PASSPORT_ERROR;
  const nat = (i.nationality ?? '').toUpperCase();
  return nat !== 'TR' && NATIONALITIES.some(n => n.code === nat) ? null : NATIONALITY_ERROR;
}

/** Request fields for a valid identity (normalized). nationality is omitted for TCKN. */
export function identityPayload(i: IdentityInput):
  { identityType: IdentityType; identityNumber: string; nationality?: string } {
  if (i.identityType === 'TCKN') return { identityType: 'TCKN', identityNumber: i.identityNumber.trim() };
  return { identityType: 'PASSPORT', identityNumber: normalizePassport(i.identityNumber), nationality: (i.nationality ?? '').toUpperCase() };
}

/** Index of a passenger whose identity repeats an earlier one (same type and number), or -1. */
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

export const IDENTITY_TYPE_LABEL: Record<IdentityType, string> = { TCKN: 'T.C. Kimlik No', PASSPORT: 'Pasaport' };

function csvCell(v: string | number | null | undefined): string {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // spreadsheet formula injection guard
  return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export interface ManifestRow {
  seatNo: number; passengerName: string; identityType: string | null; identityNumber: string | null;
  nationality: string | null; gender: string; price: number;
}

/** U-ETDS CSV of a manifest: seat, name, identity type, identity number, nationality, gender, fare. */
export function manifestCsv(rows: ManifestRow[]): string {
  const head = ['Koltuk', 'Ad Soyad', 'Kimlik Tipi', 'Kimlik No', 'Uyruk', 'Cinsiyet', 'Ucret'];
  const lines = [head.join(',')];
  for (const r of [...rows].sort((a, b) => a.seatNo - b.seatNo)) {
    lines.push([r.seatNo, r.passengerName, r.identityType ?? '', r.identityNumber ?? '', r.nationality ?? '',
      r.gender, r.price.toFixed(2)].map(csvCell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}
