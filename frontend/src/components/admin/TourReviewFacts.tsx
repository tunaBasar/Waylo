'use client';

/** The sold content of a tour in review (lib/tour-review.ts): prices, departures, cancellation, agency and documents. */
import { DEPARTURE_STATE_LABEL, type AgencyDocument, type ManagedTour } from '@/lib/tours';
import { agencyReviewFacts, departureReviewRows, tourSaleFacts, type ReviewFact } from '@/lib/tour-review';

function Facts({ facts }: { facts: ReviewFact[] }) {
  return (
    <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[12rem_1fr]">
      {facts.map(f => (
        <div key={`${f.label}-${f.value}`} className="contents">
          <dt className="font-semibold text-on-surface">{f.label}</dt>
          <dd className={f.missing ? 'text-warning' : 'text-on-surface-variant'}>{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-on-surface">{title}</h3>
      {items.length ? <ul className="list-disc space-y-0.5 pl-5 text-sm text-on-surface-variant">{items.map(i => <li key={i}>{i}</li>)}</ul>
        : <p className="text-sm text-warning">Girilmemiş</p>}
    </div>
  );
}

export function TourReviewFacts({ tour, documents, today }: { tour: ManagedTour; documents: AgencyDocument[] | null; today: string }) {
  const rows = departureReviewRows(tour);
  const agency = documents ? agencyReviewFacts(documents, tour.organizationId, today) : null;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <List title="Fiyata dahil" items={tour.included} />
        <List title="Fiyata dahil değil" items={tour.excluded} />
      </div>
      <Facts facts={tourSaleFacts(tour)} />
      <div>
        <h3 className="mb-1 text-sm font-semibold text-on-surface">Kalkışlar</h3>
        {rows.length === 0 ? <p className="text-sm text-warning">Kalkış girilmemiş.</p> : (
          <ul className="space-y-2">
            {rows.map(r => (
              <li key={r.id} className="rounded-xl border border-outline-variant p-3 text-sm">
                <p className="font-semibold text-on-surface">{r.when} · {DEPARTURE_STATE_LABEL[r.state]}</p>
                <p className="text-on-surface-variant">Kontenjan: {r.capacity}</p>
                <p className="text-on-surface-variant">Yetişkin {r.adult}, çocuk {r.child}, tek kişilik oda farkı {r.single}</p>
                <p className="text-on-surface-variant">{r.minimum}</p>
                <p className="text-on-surface-variant">Ücretsiz iptalin son günü: {r.freeCancelUntil}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <h3 className="mb-1 text-sm font-semibold text-on-surface">Acente</h3>
        {agency ? <Facts facts={[agency.tursab, agency.insurance, ...agency.documents]} /> : <p className="text-sm text-on-surface-variant">Belgeler yükleniyor.</p>}
      </div>
    </div>
  );
}
