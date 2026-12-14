/**
 * D118: partner orders show which items were bought through a ready-made package. Type-only imports, so
 * test/partner-package-sales.test.mjs can transpile this file on its own.
 */
import type { PartnerOrderItem } from './partner';

/** "Hazır paket: <title>" for a package sale, "Hazır paket" when the title is gone, null for a normal sale. */
export function packageSaleText(i: Pick<PartnerOrderItem, 'curatedPackageId' | 'curatedPackageTitle'>): string | null {
  if (!i.curatedPackageId) return null;
  const title = (i.curatedPackageTitle ?? '').trim();
  return title ? `Hazır paket: ${title}` : 'Hazır paket';
}
