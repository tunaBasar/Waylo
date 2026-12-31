// The browser tab title in English: the Turkish metadata stays the source ("Sepet | Waylo"), the part before the
// " | Waylo" suffix (or the whole default title) goes through the dictionary; a missing key stays Turkish.
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;

export const TITLE_SUFFIX = ' | Waylo';

export function translateTitle(title: string, t: TFn): string {
  if (title.endsWith(TITLE_SUFFIX)) return t(title.slice(0, -TITLE_SUFFIX.length)) + TITLE_SUFFIX;
  return t(title);
}
