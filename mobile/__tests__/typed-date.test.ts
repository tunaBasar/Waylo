import { typedDate, typedLocalDate } from '@/features/typedDate';

test('a typed date counts only with a complete year', () => {
  for (const half of ['0001-05-21', '0019-05-21', '0198-05-21', '1899-12-31', '', '2025-02-31', '2025-13-01']) expect(typedDate(half)).toBeNull();
  expect(typedDate('1985-05-21')).toEqual({ y: 1985, m: 5, d: 21, hh: 0, mm: 0 });
  expect(typedDate('2027-01-15T09:30')).toEqual({ y: 2027, m: 1, d: 15, hh: 9, mm: 30 });
  const d = typedLocalDate('1900-01-01')!;
  expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([1900, 0, 1]);
  expect(typedLocalDate('0001-01-01')).toBeNull();
});
