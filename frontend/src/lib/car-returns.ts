/**
 * i6 (01.01.2027): where a car can be returned. The pickup branch always; another branch of the same company only where the
 * company set a one-way fee (GET /api/car-branches/{id}/returns), shown with that fee. A branch whose name already says the
 * city is not followed by the city again ("Antalya Havalimanı (AYT)", not "... (Antalya)"). Twin of
 * mobile/src/features/cars/returns.ts, keep both identical below this comment.
 */
type T = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fill: T = (s, v) => s.replace(/\{(\w+)\}/g, (a, k: string) => (v && k in v ? String(v[k]) : a));

export interface ReturnBranch { id: string; name: string; city: string }
export interface ReturnOption { branch: ReturnBranch; oneWayFee: number; currency: string }
export interface ReturnOptions { pickupBranchId: string; oneWay: ReturnOption[] }

export const SAME_BRANCH_ONLY_TEXT = 'Bu firma yalnız aldığınız şubeye teslim alıyor.';
export const CITY_PICK_BRANCH_TEXT = 'Başka bir şubeye teslim için önce alış şubesini seçin.';

/** "Name (City)", or the name alone when it already names the city. */
export function branchLabel(b: { name: string; city: string }): string {
  const name = b.name.trim();
  const city = (b.city ?? '').trim();
  return !city || name.toLocaleLowerCase('tr').includes(city.toLocaleLowerCase('tr')) ? name : `${name} (${city})`;
}

/** Option text of a return branch: the pickup branch as is, a one-way branch with its fee. */
export function returnOptionText(o: ReturnOption, money: (amount: number, currency: string) => string, t: T = fill): string {
  return t('{branch}, tek yön +{fee}', { branch: branchLabel(o.branch), fee: money(o.oneWayFee, o.currency) });
}

/** The chosen return branch still allowed for this pickup (else back to the pickup branch). */
export function keepReturn(pickupId: string, returnId: string | null, options: ReturnOptions | null): string {
  if (!returnId || returnId === pickupId || !options || options.pickupBranchId !== pickupId) return pickupId;
  return options.oneWay.some(o => o.branch.id === returnId) ? returnId : pickupId;
}
