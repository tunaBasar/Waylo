import assert from 'node:assert/strict';
import test from 'node:test';
import { loadLib } from './_i18n.mjs';

const m = await loadLib('car-setup.ts');
const label = t => ({ VEHICLE_REGISTRATION: 'Ruhsat', RENTAL_INSURANCE: 'Kasko', TRAFFIC_INSURANCE: 'Trafik sigortası' })[t] ?? t;
const base = { missingOrgDocuments: [], branches: 1, rates: 2, today: '2027-01-01',
  vehicles: [{ id: 'v', plateNumber: '34 AB 1', active: true }],
  documents: ['VEHICLE_REGISTRATION', 'RENTAL_INSURANCE', 'TRAFFIC_INSURANCE'].map(type => ({ vehicleId: 'v', type, status: 'APPROVED', validUntil: null })) };

test('s2-3: complete set-up shows no list', () => {
  assert.deepEqual(m.carSetupSteps(base, label), []);
});

test('s2-3: says which vehicle lacks which document, expired counts as missing', () => {
  const docs = base.documents.map(d => d.type === 'RENTAL_INSURANCE' ? { ...d, validUntil: '2026-12-31' } : d);
  const s = m.carSetupSteps({ ...base, documents: docs, rates: 0 }, label);
  assert.deepEqual(s.map(x => x.title), ['Filo', 'Fiyatlar']);
  assert.equal(s[0].text, 'Belgesi eksik araçlar: 34 AB 1: Kasko.');
});
