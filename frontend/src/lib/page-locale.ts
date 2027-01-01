/** i7-6: the language of the open page for helpers without a t(): "en-GB" on an English page, else "tr-TR" (also on the server). */
export function pageLocale(): string {
  return typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'en-GB' : 'tr-TR';
}
