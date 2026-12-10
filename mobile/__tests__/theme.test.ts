import { darkTheme, lightTheme, parsePreference, resolveScheme } from '@/theme/theme';

describe('resolveScheme', () => {
  it('explicit choice wins over the device', () => {
    expect(resolveScheme('light', 'dark')).toBe('light');
    expect(resolveScheme('dark', 'light')).toBe('dark');
    expect(resolveScheme('dark', null)).toBe('dark');
  });
  it('system follows the device, light when unknown', () => {
    expect(resolveScheme('system', 'dark')).toBe('dark');
    expect(resolveScheme('system', 'light')).toBe('light');
    expect(resolveScheme('system', null)).toBe('light');
    expect(resolveScheme('system', undefined)).toBe('light');
  });
});

describe('parsePreference', () => {
  it('accepts only known values', () => {
    expect(parsePreference('light')).toBe('light');
    expect(parsePreference('dark')).toBe('dark');
    expect(parsePreference('system')).toBe('system');
    expect(parsePreference('blue')).toBe('light');
    expect(parsePreference(null)).toBe('light');
    expect(parsePreference(undefined)).toBe('light');
  });
});

describe('themes', () => {
  it('have the same color keys', () => {
    expect(Object.keys(darkTheme.color).sort()).toEqual(Object.keys(lightTheme.color).sort());
  });
  it('light is the brand palette, bars docked in both themes', () => {
    expect(lightTheme.color.primary).toBe('#0F766E');
    expect(lightTheme.color.primaryContainer).toBe('#CCFBF1');
    expect(darkTheme.color.primary).toBe('#2DD4BF');
    expect(darkTheme.color.onPrimary).toBe('#042F2E');
    expect(lightTheme.radius.lg).toBe(20);
    expect(lightTheme.color.background).toBe('#F4F5F7');
    expect(lightTheme.floatingBottomBar).toBe(false);
    expect(darkTheme.floatingBottomBar).toBe(false);
    expect(lightTheme.font.body).toBe('FiraSans_400Regular');
    expect(lightTheme.font.label).toBe('FiraSans_600SemiBold');
    expect(darkTheme.font.display).toBe('FiraSans_800ExtraBold');
    expect(darkTheme.font).toEqual(lightTheme.font);
  });
  it('cards: light hairline, dark borderless', () => {
    expect(lightTheme.card.borderWidth).toBe(1);
    expect(darkTheme.card.borderWidth).toBe(0);
  });
});
