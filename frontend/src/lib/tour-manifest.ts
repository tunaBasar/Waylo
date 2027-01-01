/**
 * Participant list of a tour departure (feedback s4, item 23), like the bus manifest: the number masked on the screen
 * ("Göster" shows it), full in the print view and the CSV because guide, hotel and insurance need it. CSV as the bus
 * manifest (lib/identity.ts manifestCsv): BOM, comma, a leading = + - @ neutralised.
 */
export interface TourManifestCsvRow {
  name: string; age: number; identityType?: string | null; identityNumber?: string | null; identity: string;
  nationality?: string | null; birthDate?: string | null; guardian: string | null; contactPhone: string | null;
  contactEmail?: string | null; singleRooms?: number | null; orderId: string;
  /** z3: own phone of an adult (optional at the purchase), single room of this person, purchase number on the departure */
  phone?: string | null; singleRoom?: boolean | null; group?: number | null; holdId?: string;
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

/**
 * The room of one person (z3 item 5, y7 item 8): "Tek kişilik oda", "Çift kişilik oda" shared inside the purchase, or,
 * when single rooms were booked without naming the person, how many of this purchase's rooms are single.
 */
export function personRoomText(r: Pick<TourManifestCsvRow, 'singleRoom' | 'singleRooms'>, groupSize: number): string {
  if (r.singleRoom === true) return 'Tek kişilik oda';
  if (r.singleRoom === false || !r.singleRooms) return groupSize > 1 ? 'Çift kişilik oda, grubuyla' : 'Çift kişilik oda';
  return `Grupta ${r.singleRooms} tek kişilik oda (kişi yazılmadı)`;
}

/** Size of each purchase (group) on the list, by group number. */
export function groupSizes(rows: Pick<TourManifestCsvRow, 'group'>[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const r of rows) if (r.group != null) m.set(r.group, (m.get(r.group) ?? 0) + 1);
  return m;
}

/** "Grup 2 · 3 kişi": who booked together (one purchase = one group). */
export const groupText = (group: number | null | undefined, sizes: Map<number, number>): string =>
  group == null ? '' : `Grup ${group} · ${sizes.get(group) ?? 1} kişi`;

/** The number to call for this person: own phone, else (a minor) the guardian's is in the guardian column, else the buyer's. */
export function callPhone(r: Pick<TourManifestCsvRow, 'phone' | 'contactPhone'>): { phone: string | null; own: boolean } {
  if (r.phone?.trim()) return { phone: r.phone.trim(), own: true };
  return { phone: r.contactPhone?.trim() || null, own: false };
}

/** withRooms false (z3): a tour without a night has no room column, "Çift kişilik oda" made no sense there. */
export function tourManifestCsv(rows: TourManifestCsvRow[], withRooms = true): string {
  const head = ['Grup', 'Ad Soyad', 'Yaş', 'Doğum tarihi', 'Kimlik Tipi', 'Kimlik No', 'Uyruk', 'Telefon', 'Veli (ad, telefon)', ...(withRooms ? ['Oda'] : []), 'Alıcı telefonu', 'E-posta', 'Sipariş'];
  const lines = [head.join(',')];
  const sizes = groupSizes(rows);
  for (const r of rows) {
    lines.push([groupText(r.group, sizes), r.name, r.age, r.birthDate ? r.birthDate.split('-').reverse().join('.') : '', ID_TYPE_LABEL[r.identityType ?? ''] ?? r.identityType ?? '',
      r.identityNumber ?? r.identity, r.nationality ?? '', r.phone ?? '', r.guardian ?? '',
      ...(withRooms ? [r.group != null ? personRoomText(r, sizes.get(r.group) ?? 1) : roomText(r.singleRooms)] : []), r.contactPhone ?? '', r.contactEmail ?? '',
      `#${r.orderId.slice(0, 8)}`].map(cell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

/** The CSV as a file to share from the phone (Web Share API level 2), or null when the browser cannot share files. */
export function manifestShareFile(csv: string, depId: string, nav: { canShare?: (d: { files: File[] }) => boolean } | undefined): File | null {
  if (!nav?.canShare || typeof File === 'undefined') return null;
  const file = new File([csv], `katilimci-listesi-${depId.slice(0, 8)}.csv`, { type: 'text/csv' });
  return nav.canShare({ files: [file] }) ? file : null;
}
