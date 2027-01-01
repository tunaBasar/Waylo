/** The things the server lists in 409 HOTEL_INCOMPLETE (body.details.missing) when a hotel is sent for review too early. */
export const MISSING_LABEL: Record<string, string> = {
  DESCRIPTION: 'Otel açıklamasını yazın',
  PHOTOS: 'En az 3 fotoğraf yükleyin (reddedilenler sayılmaz)',
  ROOM_TYPE: 'Aktif bir oda tipi ekleyin',
  RATE_PLAN: 'Aktif bir fiyat seçeneği ekleyin',
  INVENTORY: 'Satışa açık oda sayısı ve fiyat girin',
};

export const HOTEL_INCOMPLETE_MESSAGE = 'Otel henüz incelemeye gönderilemez, aşağıdaki eksikleri tamamlayın.';

/** Known missing codes of an API error body, in the order the server sent them (unknown codes are dropped). */
export function publicationMissing(body: unknown): string[] {
  const details = (body as { details?: { missing?: unknown } } | null)?.details;
  const list = Array.isArray(details?.missing) ? details.missing : [];
  return list.filter((k): k is string => typeof k === 'string' && k in MISSING_LABEL);
}
