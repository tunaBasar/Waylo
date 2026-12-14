/**
 * D118 package editor form state and pure helpers. Only type imports, so test/curated-packages-panel.test.mjs can
 * transpile this file on its own.
 */
import type { CuratedPackage, CuratedPackageRequest, ManagedCuratedPackage, PackageStatus, PackageTransportMode } from '@/lib/curated-packages';

export interface PackageForm {
  title: string; summary: string; description: string; nights: number;
  startFrom: string; startTo: string;
  city: string; hotelId: string; hotelName: string; hotelStars: number | null;
  /** Cover snapshot of the chosen hotel, only for the card preview (the server stores its own snapshot). */
  hotelCoverMediaId: string | null; hotelCoverCredit: string | null;
  roomTypeId: string; roomTypeName: string;
  transportMode: PackageTransportMode; originCity: string;
  carBranchId: string; carBranchName: string; carCategory: string;
}

export const EMPTY_PACKAGE_FORM: PackageForm = {
  title: '', summary: '', description: '', nights: 3, startFrom: '', startTo: '',
  city: '', hotelId: '', hotelName: '', hotelStars: null, hotelCoverMediaId: null, hotelCoverCredit: null, roomTypeId: '', roomTypeName: '',
  transportMode: 'NONE', originCity: '', carBranchId: '', carBranchName: '', carCategory: '',
};

export function formFrom(p: ManagedCuratedPackage): PackageForm {
  return {
    title: p.title, summary: p.summary, description: p.description ?? '', nights: p.nights,
    startFrom: p.startFrom ?? '', startTo: p.startTo ?? '',
    city: p.city, hotelId: p.hotel.id, hotelName: p.hotel.name, hotelStars: p.hotel.stars,
    hotelCoverMediaId: p.hotel.coverMediaId, hotelCoverCredit: p.hotel.coverCredit,
    roomTypeId: p.hotel.roomTypeId ?? '', roomTypeName: p.hotel.roomTypeName ?? '',
    transportMode: p.transport.mode, originCity: p.transport.originCity ?? '',
    carBranchId: p.car?.branchId ?? '', carBranchName: p.car?.branchName ?? '', carCategory: p.car?.category ?? '',
  };
}

const opt = (s: string) => (s.trim() ? s.trim() : null);

export function requestFrom(f: PackageForm): CuratedPackageRequest {
  const car = !!f.carBranchId;
  return {
    title: f.title.trim(), summary: f.summary.trim(), description: opt(f.description), nights: f.nights,
    startFrom: opt(f.startFrom), startTo: opt(f.startTo),
    hotelId: f.hotelId, roomTypeId: opt(f.roomTypeId), roomTypeName: f.roomTypeId ? opt(f.roomTypeName) : null,
    transportMode: f.transportMode, originCity: f.transportMode === 'NONE' ? null : opt(f.originCity),
    carBranchId: car ? f.carBranchId : null, carBranchName: car ? opt(f.carBranchName) : null,
    carCategory: car ? opt(f.carCategory) : null,
  };
}

/** The shape includedLines needs, built from the form for the live preview. */
export function previewFrom(f: PackageForm) {
  return {
    nights: f.nights,
    hotel: {
      id: f.hotelId, name: f.hotelName || 'Otel seçilmedi', stars: f.hotelStars,
      coverMediaId: f.hotelCoverMediaId, coverCredit: f.hotelCoverCredit,
      roomTypeId: f.roomTypeId || null, roomTypeName: f.roomTypeId ? f.roomTypeName || null : null,
    },
    transport: { mode: f.transportMode, originCity: f.transportMode === 'NONE' ? null : opt(f.originCity) },
    car: f.carBranchId ? { branchId: f.carBranchId, branchName: f.carBranchName, category: opt(f.carCategory) } : null,
  };
}

/** The customer card shape (CuratedPackage) built from the form, for the real PackageCard preview. */
export function cardFrom(f: PackageForm, owner: Pick<CuratedPackage, 'ownerType' | 'creatorName'>, id = 'preview'): CuratedPackage {
  const p = previewFrom(f);
  return {
    id, ownerType: owner.ownerType, creatorName: owner.creatorName,
    title: f.title.trim() || 'Başlık', summary: f.summary.trim(), description: opt(f.description),
    city: f.city.trim(), nights: f.nights, startFrom: opt(f.startFrom), startTo: opt(f.startTo),
    hotel: p.hotel, transport: p.transport, car: p.car, publishedAt: null,
  };
}

/** Owned hotels first (HOTEL organizations), each id once, then the rest in search order. */
export function hotelsOwnFirst<T extends { id: string }>(own: T[], found: T[]): T[] {
  const ids = new Set(own.map(h => h.id));
  return [...own, ...found.filter(h => !ids.has(h.id))];
}

/** Unique city suggestions, case-insensitive, in first-seen order. */
export function uniqueCities(cities: Array<string | null | undefined>, limit = 10): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const c of cities) {
    const t = (c ?? '').trim();
    const k = t.toLocaleLowerCase('tr-TR');
    if (!t || seen.has(k)) continue;
    seen.add(k);
    out.push(t);
    if (out.length >= limit) break;
  }
  return out;
}

export const PACKAGE_STATUS_TONE: Record<PackageStatus, 'success' | 'warning' | 'error' | 'neutral' | 'info'> = {
  DRAFT: 'neutral', PENDING_REVIEW: 'warning', PUBLISHED: 'success', REJECTED: 'error', ARCHIVED: 'neutral',
};

/** Admin status tabs, İncelemede first. */
export const ADMIN_STATUS_TABS: ReadonlyArray<PackageStatus> = ['PENDING_REVIEW', 'PUBLISHED', 'DRAFT', 'REJECTED', 'ARCHIVED'];

export const reasonValid = (r: string) => r.trim().length >= 5 && r.trim().length <= 500;
