/** Travellers of the outbound leg, reused for the return leg in the planner (device only, never logged). Pure. */
import type { CartItem } from '@/api';
import type { IdentityInput, IdentityType } from '@/features/bus/identity';

export interface Traveller extends IdentityInput { firstName: string; lastName: string; gender?: string; /** child or infant of a flight (yyyy-MM-dd) */ birthDate?: string }

const s = (v: unknown): string => (typeof v === 'string' ? v : '');
const idType = (v: unknown): IdentityType => (v === 'PASSPORT' ? 'PASSPORT' : 'TCKN');

/** "Ayşe Nur Yılmaz" → first "Ayşe Nur", last "Yılmaz". */
export function splitName(full: string): { firstName: string; lastName: string } {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return { firstName: parts[0] ?? '', lastName: '' };
  return { firstName: parts.slice(0, -1).join(' '), lastName: parts[parts.length - 1] };
}

/** Passengers of the latest flight or bus item in the cart (seats are left out), [] when none. */
export function outboundTravellers(items: CartItem[], vertical: 'FLIGHT' | 'BUS'): Traveller[] {
  const hit = [...items].reverse().find((i) => i.vertical === vertical);
  if (!hit) return [];
  const raw = vertical === 'FLIGHT' ? hit.request.flightPassengers : hit.request.passengers;
  if (!Array.isArray(raw)) return [];
  return raw.filter((p): p is Record<string, unknown> => !!p && typeof p === 'object').map((p) => {
    const name = vertical === 'FLIGHT' ? { firstName: s(p.firstName), lastName: s(p.lastName) } : splitName(s(p.name));
    return {
      ...name,
      identityType: idType(p.identityType), identityNumber: s(p.identityNumber), nationality: s(p.nationality),
      ...(typeof p.gender === 'string' ? { gender: p.gender } : {}),
      // persona i2: the child's and the infant's birth dates ride along to the return leg like the names
      ...(typeof p.birthDate === 'string' && p.birthDate ? { birthDate: p.birthDate } : {}),
    };
  });
}
