import {
  duplicateIdentityIndex, filterNationalities, identityError, identityPayload, isValidTckn, NATIONALITIES,
} from '@/features/bus/identity';

/** Valid TCKN from nine digits with the official algorithm. */
const tckn = (nine: string) => {
  const d = nine.split('').map(Number);
  d.push((((d[0] + d[2] + d[4] + d[6] + d[8]) * 7 - (d[1] + d[3] + d[5] + d[7])) % 10 + 10) % 10);
  d.push(d.reduce((a, b) => a + b, 0) % 10);
  return d.join('');
};

describe('bus passenger identity', () => {
  it('generated TCKNs are valid, off-by-one check digits are not', () => {
    for (const nine of ['123456789', '987654321', '100000000', '246813579']) {
      const ok = tckn(nine);
      expect(isValidTckn(ok)).toBe(true);
      for (const pos of [9, 10]) {
        const bad = ok.slice(0, pos) + ((Number(ok[pos]) + 1) % 10) + ok.slice(pos + 1);
        expect(isValidTckn(bad)).toBe(false);
      }
    }
  });
  it('rejects first digit 0, wrong length and non digits', () => {
    expect(isValidTckn(tckn('023456789'))).toBe(false);
    expect(isValidTckn(`${tckn('123456789')}0`)).toBe(false);
    expect(isValidTckn(tckn('123456789').slice(1))).toBe(false);
    expect(isValidTckn('1234567890a')).toBe(false);
    expect(identityError({ identityType: 'TCKN', identityNumber: '123', nationality: '' })).toBe('Geçerli bir T.C. kimlik numarası girin.');
  });
  it('passport needs 5-20 alphanumerics and a non-TR ISO nationality', () => {
    const ok = { identityType: 'PASSPORT' as const, identityNumber: 'ab 12345', nationality: 'de' };
    expect(identityError(ok)).toBeNull();
    expect(identityPayload(ok)).toEqual({ identityType: 'PASSPORT', identityNumber: 'AB12345', nationality: 'DE' });
    expect(identityError({ ...ok, identityNumber: 'AB1' })).not.toBeNull();
    expect(identityError({ ...ok, identityNumber: 'AB-12345' })).not.toBeNull();
    expect(identityError({ ...ok, nationality: 'TR' })).toBe('Uyruk seçin.');
    expect(identityError({ ...ok, nationality: '' })).toBe('Uyruk seçin.');
    expect(NATIONALITIES.some((n) => n.code === 'TR')).toBe(false);
  });
  it('TCKN payload has no nationality', () => {
    expect(identityPayload({ identityType: 'TCKN', identityNumber: ` ${tckn('123456789')} `, nationality: 'DE' }))
      .toEqual({ identityType: 'TCKN', identityNumber: tckn('123456789') });
  });
  it('detects the same identity twice', () => {
    const a = { identityType: 'TCKN' as const, identityNumber: tckn('123456789'), nationality: '' };
    const b = { ...a, identityNumber: tckn('987654321') };
    expect(duplicateIdentityIndex([a, b])).toBe(-1);
    expect(duplicateIdentityIndex([a, b, { ...a }])).toBe(2);
  });
  it('nationality search ignores case and Turkish diacritics', () => {
    expect(filterNationalities('ALMANYA').map((n) => n.code)).toEqual(['DE']);
    expect(filterNationalities('cin').map((n) => n.code)).toContain('CN');
    expect(filterNationalities('iran').map((n) => n.code)).toContain('IR');
    expect(filterNationalities('us').map((n) => n.code)).toContain('US');
    expect(filterNationalities('')).toHaveLength(NATIONALITIES.length);
  });
});
