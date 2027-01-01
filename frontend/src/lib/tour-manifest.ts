/**
 * Participant list of a tour departure (feedback s4, item 23), like the bus manifest: the number masked on the screen
 * ("Göster" shows it), full in the print view and the CSV because guide, hotel and insurance need it. CSV as the bus
 * manifest (lib/identity.ts manifestCsv): BOM, comma, a leading = + - @ neutralised.
 */
export interface TourManifestCsvRow {
  name: string; age: number; identityType?: string | null; identityNumber?: string | null; identity: string;
  nationality?: string | null; birthDate?: string | null; guardian: string | null; contactPhone: string | null;
  contactEmail?: string | null; singleRooms?: number | null; orderId: string;
}

export const ID_TYPE_LABEL: Record<string, string> = { TCKN: 'T.C. kimlik', PASSPORT: 'Pasaport', YKN: 'Yabancı kimlik' };

function cell(v: string | number | null | undefined): string {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** "*******8901": the last 4 stay, like the customer views. */
export function maskNumber(n: string | null | undefined): string {
  if (!n) return '';
  return n.length <= 4 ? n : `${'*'.repeat(n.length - 4)}${n.slice(-4)}`;
}

/** "2 tek kişilik oda" for the purchase, else "Çift kişilik oda". */
export function roomText(singleRooms: number | null | undefined): string {
  return singleRooms && singleRooms > 0 ? `${singleRooms} tek kişilik oda` : 'Çift kişilik oda';
}

/** withRooms false (z3): a tour without a night has no room column, "Çift kişilik oda" made no sense there. */
export function tourManifestCsv(rows: TourManifestCsvRow[], withRooms = true): string {
  const head = ['Ad Soyad', 'Yaş', 'Doğum tarihi', 'Kimlik Tipi', 'Kimlik No', 'Uyruk', 'Veli (ad, telefon)', ...(withRooms ? ['Oda'] : []), 'Alıcı telefonu', 'E-posta', 'Sipariş'];
  const lines = [head.join(',')];
  for (const r of rows) {
    lines.push([r.name, r.age, r.birthDate ? r.birthDate.split('-').reverse().join('.') : '', ID_TYPE_LABEL[r.identityType ?? ''] ?? r.identityType ?? '',
      r.identityNumber ?? r.identity, r.nationality ?? '', r.guardian ?? '', ...(withRooms ? [roomText(r.singleRooms)] : []), r.contactPhone ?? '', r.contactEmail ?? '',
      `#${r.orderId.slice(0, 8)}`].map(cell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}
