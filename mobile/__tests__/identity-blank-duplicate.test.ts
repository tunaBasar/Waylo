import { duplicateIdentityIndex } from '@/features/bus/identity';

const tckn = (nine: string) => {
  const d = nine.split('').map(Number);
  d.push((((d[0] + d[2] + d[4] + d[6] + d[8]) * 7 - (d[1] + d[3] + d[5] + d[7])) % 10 + 10) % 10);
  d.push(d.reduce((a, b) => a + b, 0) % 10);
  return d.join('');
};

describe('duplicateIdentityIndex with blank numbers', () => {
  const blank = { identityType: 'TCKN' as const, identityNumber: '  ', nationality: '' };
  const typed = { identityType: 'TCKN' as const, identityNumber: tckn('123456789'), nationality: '' };
  it('two blanks are not duplicates', () => {
    expect(duplicateIdentityIndex([blank, { ...blank, identityNumber: '' }])).toBe(-1);
  });
  it('blank plus typed is not a duplicate', () => {
    expect(duplicateIdentityIndex([blank, typed])).toBe(-1);
  });
  it('two equal typed TCKN flag the second', () => {
    expect(duplicateIdentityIndex([typed, { ...typed }])).toBe(1);
  });
  it('same number as TCKN and PASSPORT differ (key is type:number)', () => {
    expect(duplicateIdentityIndex([typed, { identityType: 'PASSPORT', identityNumber: typed.identityNumber, nationality: 'DE' }])).toBe(-1);
  });
});
