/** Cover photo url of a search result, or null when the hotel has no approved photo. */
export function hotelCoverUrl(
  apiBase: string,
  hotel: { id: string; coverMediaId?: string | null },
): string | null {
  if (!hotel.coverMediaId) return null;
  return `${apiBase.replace(/\/+$/, '')}/api/hotels/${encodeURIComponent(hotel.id)}/media/${encodeURIComponent(hotel.coverMediaId)}`;
}

/**
 * One-line photo credit under a photo: "Fotoğraf: <credit>" without doubling a "Fotoğraf:" / "Fotograf:"
 * prefix the credit already has. Null when there is no credit (OWNED photos, old stored entries).
 */
export function creditText(credit: string | null | undefined, t: (text: string, values?: Readonly<Record<string, string | number>>) => string
  = (text, values) => text.replace('{credit}', String(values?.credit ?? ''))): string | null {
  const c = (credit ?? '').trim().replace(/^Foto[gğ]raf:\s*/i, '').trim();
  return c ? t('Fotoğraf: {credit}', { credit: c }) : null;
}

/** The fields of a partner's own photo (`/media/mine`) that decide the panel cover. */
export interface CoverCandidate {
  id: string;
  sortOrder: number;
  scanStatus: string;
  reviewStatus: string;
  deleted?: boolean;
  deletedAt?: string | null;
}

/**
 * Partner home hotel card cover (PHOTO-LED-DESIGN-CONTRACT 8.3): the first approved, clean, not deleted photo of the
 * hotel in display order. Null means the plain teal band, never a stock photo.
 */
export function pickHotelCover<T extends CoverCandidate>(items: readonly T[]): T | null {
  const usable = items.filter(i => i.reviewStatus === 'APPROVED' && i.scanStatus === 'CLEAN' && !i.deleted && !i.deletedAt);
  if (usable.length === 0) return null;
  return usable.reduce((best, i) => (i.sortOrder < best.sortOrder ? i : best));
}
