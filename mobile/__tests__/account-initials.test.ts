import { initials } from '@/components/explore/initials';

describe('account avatar initials (PHOTO-LED-DESIGN-CONTRACT 7.3)', () => {
  it('takes the first letters in Turkish upper case', () => {
    expect(initials('deniz', 'yılmaz')).toBe('DY');
    expect(initials('ilker', 'işık')).toBe('İİ');
  });
  it('skips blanks and falls back to ?', () => {
    expect(initials('  Ayşe ', '')).toBe('A');
    expect(initials(null, undefined)).toBe('?');
  });
});
