// Web theme choice (WEB-D101 1.3), same rules as mobile/src/theme/theme.ts: light by default, "system" follows the device.

export type Scheme = 'light' | 'dark';
export type ThemePreference = 'light' | 'dark' | 'system';

export const THEME_STORAGE_KEY = 'waylo_theme';
export const THEME_PREFERENCES: readonly ThemePreference[] = ['light', 'dark', 'system'];

/** Parses a stored value; nothing stored (or anything unknown) means light, the default theme. */
export function parsePreference(raw: string | null | undefined): ThemePreference {
  return raw === 'dark' || raw === 'system' ? raw : 'light';
}

/** The scheme to show: light/dark as chosen, "system" follows the device (dark only when the device prefers dark). */
export function resolveScheme(preference: ThemePreference, systemPrefersDark: boolean): Scheme {
  if (preference === 'light' || preference === 'dark') return preference;
  return systemPrefersDark ? 'dark' : 'light';
}

/**
 * Inline script for the root layout <head>: sets data-theme on <html> before the first paint (no flash) and keeps
 * "system" in step with the device. Mirrors parsePreference/resolveScheme; storage errors fall back to light.
 */
export const THEME_INIT_SCRIPT = `(function(){var k=${JSON.stringify(THEME_STORAGE_KEY)};var d=document.documentElement;var m=window.matchMedia?window.matchMedia('(prefers-color-scheme: dark)'):null;function a(){var p='light';try{var r=localStorage.getItem(k);if(r==='dark'||r==='system')p=r;}catch(e){}var s=p==='system'?(m&&m.matches?'dark':'light'):p;d.setAttribute('data-theme',s);d.style.colorScheme=s;}a();if(m&&m.addEventListener)m.addEventListener('change',a);})();`;

/** Stores the choice and applies it at once (browser only). */
export function applyThemePreference(preference: ThemePreference): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Private mode or storage full: the choice still applies to this page.
  }
  const prefersDark = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const scheme = resolveScheme(preference, prefersDark);
  document.documentElement.setAttribute('data-theme', scheme);
  document.documentElement.style.colorScheme = scheme;
}

/** Reads the stored choice (browser only); light when nothing or nothing readable is stored. */
export function readThemePreference(): ThemePreference {
  try {
    return parsePreference(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'light';
  }
}
