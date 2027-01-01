/**
 * DECISIONS-3112 8.4: tour departures whose minimum decision is due or overdue (GET /api/admin/tours/departures/min-decisions).
 * The pure part is import-free for test/tour-min-decisions.test.mjs; minDecisionApi lives in tour-min-decisions-api.ts.
 */

export interface MinDecision {
  tourId: string; tourTitle: string; organizationId: string; agencyName: string; departureId: string;
  date: string; time: string; minPeople: number | null; sold: number; decisionDate: string; overdue: boolean;
}

export interface AgencyContact { name?: string | null; contactName?: string | null; contactPhone?: string | null; ownerEmail?: string | null }

function day(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return y && m && d ? `${d}.${m}.${y}` : iso;
}

/** Overdue first, then the earliest decision day, then the departure. */
export function sortDecisions(rows: MinDecision[]): MinDecision[] {
  return [...rows].sort((a, b) => Number(b.overdue) - Number(a.overdue) || a.decisionDate.localeCompare(b.decisionDate)
    || `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
}

export function decisionLine(r: MinDecision): { when: string; sold: string; decision: string } {
  return {
    when: `${day(r.date)} ${r.time.slice(0, 5)}`,
    sold: r.minPeople == null ? `${r.sold} satıldı` : `${r.sold} / en az ${r.minPeople}`,
    decision: r.overdue ? `Karar günü ${day(r.decisionDate)} geçti` : `Karar günü ${day(r.decisionDate)}`,
  };
}

/** "Ayşe Kaya · 0532 ... · owner@..." from the organization list; a dash when nothing is known. */
export function contactLine(c: AgencyContact | undefined): string {
  if (!c) return '-';
  const parts = [c.contactName, c.contactPhone, c.ownerEmail].filter((x): x is string => !!x && !!x.trim());
  return parts.length ? parts.join(' · ') : '-';
}
