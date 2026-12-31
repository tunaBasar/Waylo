/**
 * Passenger identity (U-ETDS) rules shared by the bus checkout and the partner manifest.
 * Mirrors bus-service PassengerIdentity: TCKN with checksum, or passport with an ISO nationality (not TR).
 * Pure, no DOM. Identity values are personal data: keep them in component state only, never persist them.
 */
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);
// Customer texts are Turkish source keys: constants are translated where shown, functions take `t` last.
const t: TFn = trT;

export type IdentityType = 'TCKN' | 'PASSPORT';

export interface IdentityInput { identityType: IdentityType; identityNumber: string; nationality?: string | null }

export const TCKN_ERROR = t('Geçerli bir T.C. kimlik numarası girin.');
export const PASSPORT_ERROR = t('Geçerli bir pasaport numarası girin (5-20 harf veya rakam).');
export const NATIONALITY_ERROR = t('Uyruk seçin.');

/** Common nationalities (Turkiye excluded). code is ISO 3166-1 alpha-2. */
export const NATIONALITIES: { code: string; name: string }[] = [
  { code: 'AF', name: t('Afganistan') }, { code: 'DE', name: t('Almanya') }, { code: 'US', name: t('Amerika Birleşik Devletleri') },
  { code: 'AZ', name: t('Azerbaycan') }, { code: 'BE', name: t('Belçika') }, { code: 'BA', name: t('Bosna Hersek') },
  { code: 'BG', name: t('Bulgaristan') }, { code: 'CN', name: t('Çin') }, { code: 'DK', name: t('Danimarka') },
  { code: 'ID', name: t('Endonezya') }, { code: 'FR', name: t('Fransa') }, { code: 'ZA', name: t('Güney Afrika') },
  { code: 'GE', name: t('Gürcistan') }, { code: 'IN', name: t('Hindistan') }, { code: 'NL', name: t('Hollanda') },
  { code: 'GB', name: t('Birleşik Krallık') }, { code: 'IR', name: t('İran') }, { code: 'ES', name: t('İspanya') },
  { code: 'SE', name: t('İsveç') }, { code: 'CH', name: t('İsviçre') }, { code: 'IT', name: t('İtalya') },
  { code: 'JP', name: t('Japonya') }, { code: 'KZ', name: t('Kazakistan') }, { code: 'KG', name: t('Kırgızistan') },
  { code: 'CY', name: t('Kıbrıs') }, { code: 'KR', name: t('Güney Kore') }, { code: 'XK', name: t('Kosova') },
  { code: 'HU', name: t('Macaristan') }, { code: 'MK', name: t('Kuzey Makedonya') }, { code: 'EG', name: t('Mısır') },
  { code: 'NO', name: t('Norveç') }, { code: 'UZ', name: t('Özbekistan') }, { code: 'PK', name: t('Pakistan') },
  { code: 'PL', name: t('Polonya') }, { code: 'RO', name: t('Romanya') }, { code: 'RU', name: t('Rusya') },
  { code: 'SA', name: t('Suudi Arabistan') }, { code: 'RS', name: t('Sırbistan') }, { code: 'SY', name: t('Suriye') },
  { code: 'TM', name: t('Türkmenistan') }, { code: 'UA', name: t('Ukrayna') }, { code: 'IQ', name: t('Irak') },
  { code: 'GR', name: t('Yunanistan') }, { code: 'AT', name: t('Avusturya') }, { code: 'AL', name: t('Arnavutluk') },
  { code: 'CA', name: t('Kanada') }, { code: 'AU', name: t('Avustralya') }, { code: 'LB', name: t('Lübnan') },
].sort((a, b) => a.name.localeCompare(b.name, 'tr'));

/** Filters nationalities by name or code, ignoring case. */
export function filterNationalities(query: string, shown: (name: string) => string = (x) => x): { code: string; name: string }[] {
  const q = query.trim().toLocaleLowerCase('tr');
  if (!q) return NATIONALITIES;
  return NATIONALITIES.filter(n => n.name.toLocaleLowerCase('tr').includes(q) || shown(n.name).toLocaleLowerCase('tr').includes(q)
    || n.code.toLowerCase() === q);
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
export function identityError(i: IdentityInput, t: TFn = trT): string | null {
  if (i.identityType === 'TCKN') return isValidTckn(i.identityNumber.trim()) ? null : t(TCKN_ERROR);
  if (!/^[A-Z0-9]{5,20}$/.test(normalizePassport(i.identityNumber))) return t(PASSPORT_ERROR);
  const nat = (i.nationality ?? '').toUpperCase();
  return nat !== 'TR' && NATIONALITIES.some(n => n.code === nat) ? null : t(NATIONALITY_ERROR);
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

export const IDENTITY_TYPE_LABEL: Record<IdentityType, string> = { TCKN: t('T.C. Kimlik No'), PASSPORT: t('Pasaport') };

function csvCell(v: string | number | null | undefined): string {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // spreadsheet formula injection guard
  return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Optional fields come from the trip manifest endpoint (BUS-COMPLIANCE section 7); blank when missing. */
export interface ManifestRow {
  seatNo: number; passengerName: string | null; identityType: string | null; identityNumber: string | null;
  nationality: string | null; gender: string | null; price: number | null;
  disabled?: boolean; contactPhone?: string | null; contactEmail?: string | null;
  boardingStop?: string | null; alightingStop?: string | null; bookedAt?: string | null; status?: string | null;
  /** DECISIONS-3112 3.1: age on the boarding day, guardian of a minor; null on old tickets */
  age?: number | null; guardianName?: string | null; guardianPhone?: string | null;
  /** DECISIONS-3112 3.3: a seat the company sold itself ("Firma satışı"), no identity and no Waylo price */
  companySale?: boolean;
}

const MANIFEST_STATUS: Record<string, string> = { CONFIRMED: 'Satıldı', CANCELLED: 'İptal edildi' };

/**
 * U-ETDS CSV of a manifest: seat, name, identity type, identity number, nationality, gender, fare, then disability,
 * contact, stops, booking time and status (section 7).
 */
export function manifestCsv(rows: ManifestRow[]): string {
  const head = ['Koltuk', 'Ad Soyad', 'Kimlik Tipi', 'Kimlik No', 'Uyruk', 'Cinsiyet', 'Ücret',
    'Engelli', 'Telefon', 'E-posta', 'Biniş', 'İniş', 'Bilet zamanı', 'Durum', 'Yaş', 'Veli', 'Veli telefonu'];
  const lines = [head.join(',')];
  for (const r of [...rows].sort((a, b) => a.seatNo - b.seatNo)) {
    lines.push([r.seatNo, r.passengerName, r.identityType ?? '', r.identityNumber ?? '', r.nationality ?? '',
      r.gender ?? '', r.price == null ? '' : r.price.toFixed(2), r.disabled ? 'Evet' : 'Hayır', r.contactPhone ?? '', r.contactEmail ?? '',
      r.boardingStop ?? '', r.alightingStop ?? '', r.bookedAt ?? '', r.companySale ? 'Firma satışı' : r.status ? (MANIFEST_STATUS[r.status] ?? r.status) : '',
      typeof r.age === 'number' ? r.age : '', r.guardianName ?? '', r.guardianPhone ?? '',
    ].map(csvCell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}