// i6 (hog 01.01): twin of frontend/test/flight-local-hours.test.mjs. Hours written by hand: Köln UTC+1 in February, London UTC+0, Türkiye UTC+3.
import { arrOf, clockText, depOf } from '../src/features/flights/group';
import { arrivalDayOffset } from '../src/features/travelTime';

const cgnAyt = { departureTime: '2027-02-05T22:55:00Z', arrivalTime: '2027-02-06T02:35:00Z', departureLocal: '2027-02-05T23:55:00', arrivalLocal: '2027-02-06T05:35:00' };
const istLhr = { departureTime: '2027-02-06T05:00:00Z', arrivalTime: '2027-02-06T09:50:00Z', departureLocal: '2027-02-06T08:00:00', arrivalLocal: '2027-02-06T09:50:00' };
const istAyt = { departureTime: '2027-02-06T20:55:00Z', arrivalTime: '2027-02-06T22:20:00Z', departureLocal: '2027-02-06T23:55:00', arrivalLocal: '2027-02-07T01:20:00' };
const row = (o: typeof cgnAyt) => [clockText(depOf(o)), clockText(arrOf(o)), arrivalDayOffset(depOf(o), arrOf(o))];

describe.each(['Europe/Istanbul', 'Europe/Berlin', 'America/New_York'])('airport hours on a device in %s', (zone) => {
  const before = process.env.TZ;
  beforeAll(() => { process.env.TZ = zone; });
  afterAll(() => { process.env.TZ = before; });
  it('shows each airport its own hour and +1 across midnight', () => {
    expect(row(cgnAyt)).toEqual(['23:55', '05:35', 1]);
    expect(row(istLhr)).toEqual(['08:00', '09:50', 0]);
    expect(row(istAyt)).toEqual(['23:55', '01:20', 1]);
    expect(depOf(cgnAyt).slice(0, 10)).toBe('2027-02-05');
  });
});

it('without local hours reads the instant in Turkish time', () => {
  expect(clockText(depOf({ departureTime: istAyt.departureTime }))).toBe('23:55');
});
