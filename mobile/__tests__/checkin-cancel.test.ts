import { CHECKED_IN_NO_CANCEL_TEXT, hasCheckedInFlight } from '@/features/checkin/api';

describe('checked-in flights block cancelling (D67-D71)', () => {
  const items = [{ id: 'h1', vertical: 'HOTEL' }, { id: 'f1', vertical: 'FLIGHT' }];

  it('hides the cancel button for a completed flight check-in', () => {
    expect(hasCheckedInFlight(items, [{ orderItemId: 'f1', status: 'CHECKED_IN' }])).toBe(true);
    expect(hasCheckedInFlight(items, [{ orderItemId: 'f1', status: 'BOARDING_PASS_ISSUED' }])).toBe(true);
    expect(hasCheckedInFlight(items, [{ orderItemId: 'f1', status: 'BOARDED' }])).toBe(true);
  });

  it('keeps the button when nothing is checked in or the check-in is cancelled or not a flight', () => {
    expect(hasCheckedInFlight(items, [{ orderItemId: 'f1', status: 'CANCELLED' }])).toBe(false);
    expect(hasCheckedInFlight(items, [{ orderItemId: 'h1', status: 'CHECKED_IN' }])).toBe(false);
    expect(hasCheckedInFlight(items, [])).toBe(false);
    expect(hasCheckedInFlight(items, null)).toBe(false);
    expect(hasCheckedInFlight(items, undefined)).toBe(false);
  });

  it('shows the Turkish note', () => {
    expect(CHECKED_IN_NO_CANCEL_TEXT).toBe('Check-in yapıldı, bu uçuş artık iptal edilemez.');
  });
});
