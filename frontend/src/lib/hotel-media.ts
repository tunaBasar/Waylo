/** Cover photo url of a search result, or null when the hotel has no approved photo. */
export function hotelCoverUrl(
  apiBase: string,
  hotel: { id: string; coverMediaId?: string | null },
): string | null {
  if (!hotel.coverMediaId) return null;
  return `${apiBase.replace(/\/+$/, '')}/api/hotels/${encodeURIComponent(hotel.id)}/media/${encodeURIComponent(hotel.coverMediaId)}`;
}

/**
 * One-line photo credit under a photo: "Fotograf: <credit>" without doubling a "Fotoğraf:" / "Fotograf:"
 * prefix the credit already has. Null when there is no credit (OWNED photos, old stored entries).
 */
export function creditText(credit: string | null | undefined): string | null {
  const t = (credit ?? '').trim().replace(/^Foto[gğ]raf:\s*/i, '').trim();
  return t ? `Fotograf: ${t}` : null;
}
