/**
 * "Kanal bağlantısı" (D123 4.4): API keys of the organization for a channel connection. Pure helpers.
 * The full key is shown once, right after it is created; the server keeps only its hash.
 */

export type ChannelPermission = 'AVAILABILITY_READ' | 'AVAILABILITY_WRITE' | 'RATES_READ' | 'RATES_WRITE' | 'RESERVATIONS_READ';

export const CHANNEL_PERMISSIONS: { value: ChannelPermission; label: string }[] = [
  { value: 'AVAILABILITY_READ', label: 'Müsaitliği okuma' },
  { value: 'AVAILABILITY_WRITE', label: 'Müsaitliği değiştirme' },
  { value: 'RATES_READ', label: 'Fiyatları okuma' },
  { value: 'RATES_WRITE', label: 'Fiyatları değiştirme' },
  { value: 'RESERVATIONS_READ', label: 'Waylo rezervasyonlarını okuma' },
];

export interface ChannelKey {
  id: string;
  name: string;
  prefix: string;
  permissions: ChannelPermission[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface CreatedChannelKey { key: ChannelKey; secret: string }

export function permissionsText(list: ChannelPermission[]): string {
  return CHANNEL_PERMISSIONS.filter(p => list.includes(p.value)).map(p => p.label).join(', ');
}

export function keyFormErrors(name: string, permissions: ChannelPermission[]): { name?: string; permissions?: string } {
  const e: { name?: string; permissions?: string } = {};
  if (!name.trim()) e.name = 'Anahtara bir ad verin (örn. kullandığınız programın adı).';
  else if (name.trim().length > 80) e.name = 'En fazla 80 karakter.';
  if (permissions.length === 0) e.permissions = 'En az bir yetki seçin.';
  return e;
}

const tr = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** "Son kullanım: 05.01.2027 14:30" or "Henüz kullanılmadı" */
export function lastUsedText(k: Pick<ChannelKey, 'lastUsedAt'>): string {
  return k.lastUsedAt ? `Son kullanım: ${tr(k.lastUsedAt)}` : 'Henüz kullanılmadı';
}

export function keyStatus(k: Pick<ChannelKey, 'revokedAt'>): { label: string; tone: 'success' | 'neutral' } {
  return k.revokedAt ? { label: `İptal edildi (${tr(k.revokedAt)})`, tone: 'neutral' } : { label: 'Etkin', tone: 'success' };
}
