// 12.20: a car search lives in the address of /vehicles (like /hotels), so it survives a sign-in or the licence form.
// Filters (sort, company, ...) stay in the same query and are handled by car-filters.ts.

export interface CarSearchParams {
  city: string;
  pickupBranchId: string;
  returnBranchId: string;
  pickupDate: string;
  pickupTime: string;
  returnDate: string;
  returnTime: string;
  driverAge: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const validDate = (s: string | null): s is string => {
  if (!s || !DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

/** Writes the search into a fresh query (filters start from the defaults on a new search). Empty values are left out. */
export function encodeCarSearch(s: Partial<CarSearchParams>): URLSearchParams {
  const q = new URLSearchParams();
  const put = (k: string, v: string | undefined) => { if (v) q.set(k, v); };
  put('city', s.city);
  put('branch', s.pickupBranchId);
  put('returnBranch', s.returnBranchId);
  put('pickup', s.pickupDate);
  put('pickupTime', s.pickupTime);
  put('return', s.returnDate);
  put('returnTime', s.returnTime);
  put('age', s.driverAge);
  return q;
}

/**
 * Reads the search from the query. Dates that are not real yyyy-MM-dd days or lie before `today`, and a return day before
 * the pickup day, are ignored; so are bad times and an age outside 18-99. Missing fields come back empty.
 */
export function decodeCarSearch(q: URLSearchParams, today: string): Partial<CarSearchParams> {
  const out: Partial<CarSearchParams> = {};
  const city = q.get('city')?.trim();
  if (city) out.city = city;
  const branch = q.get('branch')?.trim();
  if (branch) out.pickupBranchId = branch;
  const back = q.get('returnBranch')?.trim();
  if (back) out.returnBranchId = back;
  const pickup = q.get('pickup');
  if (validDate(pickup) && pickup >= today) out.pickupDate = pickup;
  const ret = q.get('return');
  if (validDate(ret) && ret >= today && (!out.pickupDate || ret >= out.pickupDate)) out.returnDate = ret;
  const pt = q.get('pickupTime');
  if (pt && TIME.test(pt)) out.pickupTime = pt;
  const rt = q.get('returnTime');
  if (rt && TIME.test(rt)) out.returnTime = rt;
  const age = q.get('age');
  if (age && /^\d{2}$/.test(age) && Number(age) >= 18) out.driverAge = age;
  return out;
}

/** The page searches again on arrival only when the place and both days are there. */
export const isCompleteCarSearch = (s: Partial<CarSearchParams>): boolean =>
  !!s.pickupDate && !!s.returnDate && (!!s.city || (!!s.pickupBranchId && !!s.returnBranchId));

/** Link to the licence form that remembers the search (same-site path only). */
export function licenceHrefFrom(licencePath: string, from: string): string {
  const [path, hash = ''] = licencePath.split('#');
  return `${path}?from=${encodeURIComponent(from)}${hash ? `#${hash}` : ''}`;
}

/** The `from` value of the licence page if it is a /vehicles path of this site, else null. */
export function carSearchReturnPath(from: string | null | undefined): string | null {
  if (!from || !from.startsWith('/vehicles') || from.startsWith('//') || from.includes('\\')) return null;
  const rest = from.slice('/vehicles'.length);
  return rest === '' || rest.startsWith('?') ? from : null;
}
