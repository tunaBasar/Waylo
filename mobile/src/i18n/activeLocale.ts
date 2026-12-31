// The number and date locale of the language the customer chose, for pure helpers that are called from many places
// (money, dates). LanguageProvider sets it before the screens render; without a provider (tests) it stays Turkish.
let active = 'tr-TR';

export const setActiveLocale = (locale: string): void => { active = locale; };
export const getActiveLocale = (): string => active;
export const isTurkishLocale = (locale: string = active): boolean => locale.startsWith('tr');
