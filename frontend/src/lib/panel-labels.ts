/** A code never reaches a person: a known code gets its Turkish label, an unknown one "Bilinmiyor". */
export const UNKNOWN_LABEL = 'Bilinmiyor';

export function labelOf(map: Readonly<Record<string, string>>, code: string | null | undefined): string {
  if (!code) return UNKNOWN_LABEL;
  return Object.prototype.hasOwnProperty.call(map, code) ? map[code] : UNKNOWN_LABEL;
}

/** Category and gearbox of a rental in one line, e.g. "Ekonomik / Manuel". */
export function categoryGearboxLabel(
  categories: Readonly<Record<string, string>>, gearboxes: Readonly<Record<string, string>>,
  category: string | null | undefined, gearbox: string | null | undefined,
): string {
  return `${labelOf(categories, category)} / ${labelOf(gearboxes, gearbox)}`;
}

export const PUBLICATION_REQUEST_STATUS_LABEL: Record<string, string> = {
  SUBMITTED: 'İncelemede',
  APPROVED: 'Onaylandı',
  REJECTED: 'Reddedildi',
  WITHDRAWN: 'Geri çekildi',
};

export interface BannerDocument { type: string; status: string; validUntil?: string | null }

/**
 * Document banner (contract 4.5): a type the server still lists as missing is really missing only when nothing
 * was uploaded for it, or the upload was rejected or has expired. Only a PENDING upload is "in review": an APPROVED one
 * that the server still lists as missing (e.g. wrong authorization type) must stay in the missing list.
 */
export function splitDocumentBanner(
  missingTypes: readonly string[], docs: readonly BannerDocument[], today: string,
): { missing: string[]; inReview: string[] } {
  const missing: string[] = [];
  const inReview: string[] = [];
  for (const type of missingTypes) {
    const waiting = docs.some(d => d.type === type && d.status === 'PENDING'
      && !(d.validUntil && d.validUntil < today));
    (waiting ? inReview : missing).push(type);
  }
  return { missing, inReview };
}

export function inReviewDocumentsText(labels: readonly string[]): string {
  return `İncelemede: ${labels.join(', ')}`;
}
