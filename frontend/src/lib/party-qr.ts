/**
 * i3 (01.01.2027): one QR for a bus ticket of several passengers. The company ticks each passenger at boarding, the code
 * is scanned once. Pure, no imports: frontend/src/lib/party-qr.ts and mobile/src/features/orders/partyQr.ts are identical.
 */

type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (text, values) => text.replace(/\{(\w+)\}/g, (all, k: string) => (values && k in values ? String(values[k]) : all));

/** Seats of a bus item from its stored line ("Ankara - İstanbul, 20.01.2027 09:00, koltuk 1, 2"); 0 when it names none. */
export function busSeatCount(description: string | null | undefined): number {
  const m = /, koltuk ([0-9A-Za-z]+(?:, [0-9A-Za-z]+)*)$/u.exec(description ?? '');
  return m ? m[1].split(', ').length : 0;
}

/** "Bu kod 2 yolcunun tamamı içindir, binişte bir kez okutulur." for two or more passengers, else null. */
export function partyQrNote(passengers: number, t: TFn = trT): string | null {
  return passengers > 1 ? t('Bu kod {count} yolcunun tamamı içindir, binişte bir kez okutulur.', { count: passengers }) : null;
}
