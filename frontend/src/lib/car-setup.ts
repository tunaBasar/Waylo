/**
 * s2-3 (01.01.2027): the set-up list of the car partner start page says only what is really missing and disappears when
 * nothing is. Pure, so node --test can load it; the caller passes the document labels of lib/partner-car.
 */
export interface SetupInput {
  missingOrgDocuments: string[];
  branches: number;
  vehicles: { id: string; plateNumber: string; active: boolean }[];
  documents: { vehicleId: string | null; type: string; status: string; validUntil: string | null }[];
  rates: number;
  today: string;
}

export interface SetupStep { href: string; title: string; text: string }

const VEHICLE_DOCS = ['VEHICLE_REGISTRATION', 'RENTAL_INSURANCE', 'TRAFFIC_INSURANCE'];

/** Open steps in screen order; an empty list means the set-up is complete. */
export function carSetupSteps(s: SetupInput, label: (type: string) => string): SetupStep[] {
  const out: SetupStep[] = [];
  if (s.missingOrgDocuments.length) {
    out.push({ href: '/partner/car/documents', title: 'Belgeler', text: `Eksik: ${s.missingOrgDocuments.map(label).join(', ')}.` });
  }
  if (s.branches === 0) out.push({ href: '/partner/car/branches', title: 'Şubeler', text: 'Araçların teslim alınacağı bir şube ekleyin.' });
  const active = s.vehicles.filter(v => v.active);
  if (active.length === 0) {
    out.push({ href: '/partner/car/vehicles', title: 'Filo', text: 'Satışa açık bir araç ekleyin.' });
  } else {
    const missing = active.map(v => {
      const lacks = VEHICLE_DOCS.filter(t => !s.documents.some(d => d.vehicleId === v.id && d.type === t && d.status !== 'REJECTED'
        && (d.validUntil == null || d.validUntil.slice(0, 10) >= s.today)));
      return lacks.length ? `${v.plateNumber}: ${lacks.map(label).join(', ')}` : null;
    }).filter((x): x is string => x != null);
    if (missing.length) out.push({ href: '/partner/car/vehicles', title: 'Filo', text: `Belgesi eksik araçlar: ${missing.join('; ')}.` });
  }
  if (s.rates === 0) out.push({ href: '/partner/car/rates', title: 'Fiyatlar', text: 'Günlük fiyatları girin.' });
  return out;
}
