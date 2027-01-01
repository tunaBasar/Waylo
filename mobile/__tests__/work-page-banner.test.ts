jest.mock('@/api', () => ({ api: { get: jest.fn() } }));
jest.mock('@/config', () => ({ WEB_URL: 'https://waylo.test', API_URL: '' }));
import { showsWorkBanner } from '../src/components/home/WorkPageBanner';

describe('z3 #7 work page banner', () => {
  it('shows for an active work account without customer orders only', () => {
    expect(showsWorkBanner([{ status: 'ACTIVE' }], [])).toBe(true);
    expect(showsWorkBanner([{ status: 'ACTIVE' }], [{ id: 'o1' }])).toBe(false);
    expect(showsWorkBanner([{ status: 'REVOKED' }], [])).toBe(false);
    expect(showsWorkBanner(null, [])).toBe(false);
  });
});
