/**
 * Feedback s6 (item 8): the request was refused for an empty description and a single photo after he had waited. The
 * list ticks itself before he sends. Since D137 the server refuses the same (HOTEL_INCOMPLETE DESCRIPTION, PHOTOS with
 * HotelPublicationService.MIN_PUBLICATION_PHOTOS = 3): keep both numbers equal.
 */
export const MIN_PUBLICATION_PHOTOS = 3;

export interface Requirement { key: string; label: string; ok: boolean; missing: string }

export function publicationRequirements(p: {
  description: string | null | undefined;
  photos: { reviewStatus: string; deleted?: boolean; deletedAt?: string | null }[];
  roomTypes: number | null;
  ratePlans: number | null;
  tourismState: string | null;
}): Requirement[] {
  const photos = p.photos.filter(x => !x.deleted && !x.deletedAt && x.reviewStatus !== 'REJECTED').length;
  const need = Math.max(0, MIN_PUBLICATION_PHOTOS - photos);
  return [
    { key: 'description', label: 'Otel açıklaması', ok: !!p.description?.trim(), missing: 'açıklama' },
    { key: 'photos', label: `En az ${MIN_PUBLICATION_PHOTOS} fotoğraf (${photos} var)`, ok: need === 0, missing: `${need} fotoğraf daha` },
    { key: 'room', label: 'Aktif bir oda tipi', ok: (p.roomTypes ?? 0) > 0, missing: 'oda tipi' },
    { key: 'price', label: 'Aktif bir fiyat seçeneği', ok: (p.ratePlans ?? 0) > 0, missing: 'fiyat seçeneği' },
    { key: 'tourism', label: 'Turizm işletmesi belgesi yüklendi', ok: p.tourismState === 'APPROVED' || p.tourismState === 'PENDING', missing: 'turizm belgesi' },
  ];
}

/** "Siteye koy" (D137 words) or "Önce tamamlayın: açıklama, 2 fotoğraf daha". */
export function submitLabel(reqs: Requirement[]): string {
  const open = reqs.filter(r => !r.ok).map(r => r.missing);
  return open.length ? `Önce tamamlayın: ${open.join(', ')}` : 'Siteye koy';
}
