import { readFileSync } from 'fs';
import { join } from 'path';
import { accountLanguageSync, chooseLanguage, dictionaryProblems, KEPT_TURKISH_NAMES, resolveLang, translate } from '@/i18n/i18n';
import { foreignAmount } from '@/i18n/fx';
import en from '@/locales/en.json';

const root = join(__dirname, '..', '..');

describe('i18n twins (DECISIONS-3112-CONTRACT 9.1)', () => {
  it('web and app helpers are byte-identical', () => {
    for (const [web, app] of [['frontend/src/lib/i18n.ts', 'mobile/src/i18n/i18n.ts'], ['frontend/src/lib/fx.ts', 'mobile/src/i18n/fx.ts'],
      ['frontend/src/lib/error-text.ts', 'mobile/src/i18n/error-text.ts']]) {
      expect(readFileSync(join(root, app), 'utf8')).toBe(readFileSync(join(root, web), 'utf8'));
    }
  });

  it('app en.json keeps every placeholder, has no empty entry and uses glossary words only', () => {
    expect(Object.keys(en).length).toBeGreaterThan(0);
    const web = JSON.parse(readFileSync(join(root, 'frontend/src/locales/en.json'), 'utf8'));
    expect(dictionaryProblems(en as Record<string, unknown>, web)).toEqual([]);
  });

  it('no English text has a Turkish letter or an em dash', () => {
    const texts = Object.values(en as Record<string, unknown>).flatMap((v) => (typeof v === 'string' ? [v] : Object.values(v as Record<string, string>)));
    expect(texts.filter((t) => /[çğıöşüÇĞİÖŞÜ]/.test(t.replace(KEPT_TURKISH_NAMES, '')))).toEqual([]);
    expect(texts.filter((t) => t.includes('—'))).toEqual([]);
  });

  it('a key whose placeholders differ is caught', () => {
    expect(dictionaryProblems({ '{count} yolcu': '{n} passengers' })).toHaveLength(1);
    expect(dictionaryProblems({ '{count} gece': { one: '{count} night', other: 'nights' } })).toHaveLength(1);
  });

  it('the chrome texts are translated', () => {
    const dict = en as Record<string, unknown>;
    for (const k of ['Ana Sayfa', 'Keşfet', 'Seyahatlerim', 'Favoriler', 'Hesap', 'Ayarlar', 'Geri', 'Dil', 'yaklaşık {amount}']) {
      expect(typeof dict[k]).toBe('string');
    }
  });

  it('translates, falls back and follows the phone on a first start', () => {
    expect(translate(en, 'en', 'Ayarlar')).toBe('Settings');
    expect(translate(en, 'tr', 'Ayarlar')).toBe('Ayarlar');
    expect(translate(en, 'en', 'Hiç olmayan metin')).toBe('Hiç olmayan metin');
    expect(resolveLang(null, ['en-US'], true)).toBe('en');
    expect(resolveLang(null, ['de-DE'], true)).toBe('tr');
    expect(resolveLang('tr', ['en-US'], true)).toBe('tr');
    // Phase 2 (9.1): without a stored choice the phone decides, English only when it ranks above Turkish.
    expect(resolveLang(null, ['en-US'])).toBe('en');
    expect(resolveLang(null, ['tr-TR', 'en-US'])).toBe('tr');
    expect(resolveLang(null, ['de-DE'])).toBe('tr');
    expect(resolveLang('en', ['tr-TR'])).toBe('en');
  });

  it('one order: stored choice, account, phone, Turkish (9.1, 9.3)', () => {
    expect(chooseLanguage({ stored: 'tr', account: 'en', preferred: ['en-GB'] })).toBe('tr');
    expect(chooseLanguage({ account: 'en', preferred: ['tr-TR'] })).toBe('en');
    expect(accountLanguageSync('en', null)).toEqual({ apply: 'en', send: null });
    expect(accountLanguageSync('en', 'tr')).toEqual({ apply: null, send: 'tr' });
  });

  it('a missing or old rate shows no foreign amount', () => {
    const rates = [{ currency: 'EUR', tryPerUnit: 50, date: '2026-12-27' }];
    expect(foreignAmount(3250, 'EUR', rates, '2026-12-31', 'en-GB')).toBe('€ 65');
    expect(foreignAmount(3250, 'EUR', rates, '2027-01-01', 'en-GB')).toBeNull();
    expect(foreignAmount(3250, 'USD', rates, '2026-12-31', 'en-GB')).toBeNull();
  });
});
