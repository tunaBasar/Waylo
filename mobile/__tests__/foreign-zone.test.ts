/**
 * hog 01.01: a customer in New York, Köln or London reads the same day and hour as one in Istanbul. Jest's sandbox
 * cannot change the zone, so the outer run starts this same file once more in a process whose zone is New York.
 */
import { execFileSync } from 'child_process';
import path from 'path';
import { dateChangeLabel } from '../src/features/orders/dateChangeFlow';
import { isWorkingNow, expectedReplyText } from '../src/features/support/hours';

const child = process.env.WAYLO_TZ_CHILD === '1';

(child ? describe : describe.skip)('foreign device zone (child run, TZ=America/New_York)', () => {
  it('the device really is in New York', () => {
    expect(new Date('2027-01-20T21:30:00Z').getHours()).toBe(16);
  });
  it('a bus at 21.30 on 20 January stays 20 January', () => {
    expect(dateChangeLabel({ id: 'b', vertical: 'BUS', description: 'Ankara - İzmir, 20.01.2027 21:30', pickupAt: '2027-01-20T21:30:00', returnAt: '2027-01-21T06:30:00' } as never))
      .toBe('Ankara - İzmir, 20-21 Ocak');
  });
  it('support hours and holidays follow Istanbul', () => {
    expect(isWorkingNow(new Date('2027-01-04T10:00:00+03:00'))).toBe(true);
    expect(isWorkingNow(new Date('2027-01-01T11:00:00+03:00'))).toBe(false);
    expect(expectedReplyText(new Date('2027-01-01T05:04:00+03:00'), '42')).toMatch(/pazartesi/);
  });
});

(child ? describe.skip : describe)('foreign device zone', () => {
  it('passes when the device is in New York', () => {
    const jest = path.join(__dirname, '..', 'node_modules', '.bin', 'jest');
    expect(() => execFileSync(jest, [__filename, '--runInBand'], {
      cwd: path.join(__dirname, '..'), env: { ...process.env, TZ: 'America/New_York', WAYLO_TZ_CHILD: '1' }, stdio: 'pipe',
    })).not.toThrow();
  }, 120000);
});
