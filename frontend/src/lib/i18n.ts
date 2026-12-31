// DECISIONS-3112-CONTRACT 9.1: TR or EN. The key is the exact Turkish source text, locales/en.json holds the English.
// Byte-identical twins: frontend/src/lib/i18n.ts and mobile/src/i18n/i18n.ts (a test compares them). Change both together.

export type Lang = 'tr' | 'en';
export const LANGS: readonly Lang[] = ['tr', 'en'];
/** Cookie on the web, AsyncStorage key in the app. */
export const LANG_COOKIE = 'waylo_lang';
export const LANG_STORAGE_KEY = LANG_COOKIE;
/** Web: the browser-detected language was shown once (way-back bar seen); not a choice, so the account still wins. */
export const LANG_AUTO_COOKIE = 'waylo_lang_auto';

/** One English entry: a plain text, or a singular and plural form chosen by the `count` value. */
export type Entry = string | { one: string; other: string };
export type Dictionary = Readonly<Record<string, Entry>>;
export type Values = Readonly<Record<string, string | number>>;

/** A stored value; anything unknown gives null (then the browser or phone decides). */
export function parseLang(raw: string | null | undefined): Lang | null {
  const v = (raw ?? '').trim().toLowerCase();
  return v === 'tr' || v === 'en' ? v : null;
}

/**
 * DECISIONS-3112 9.3: which language to save on the account after sign-in. The account's own choice always wins (null =
 * nothing to send); without one the device's stored choice is sent. A device default (no stored choice) is never sent.
 */
export function languageToSend(account: string | null | undefined, deviceChoice: string | null | undefined): Lang | null {
  return parseLang(account) ? null : parseLang(deviceChoice);
}

/**
 * First visit: the first known language of the browser or phone list ("en-GB,en;q=0.9,tr;q=0.8" or ['de-DE', 'en-US']).
 * Turkish when no listed language is Turkish or English.
 */
export function langFromPreferred(list: string | readonly string[] | null | undefined): Lang {
  const items = typeof list === 'string'
    ? list.split(',').map(part => {
        const [tag, ...params] = part.trim().split(';');
        const q = params.map(p => p.trim()).find(p => p.startsWith('q='));
        return { tag, q: q ? Number(q.slice(2)) : 1 };
      }).filter(i => i.tag && Number.isFinite(i.q) && i.q > 0).sort((a, b) => b.q - a.q).map(i => i.tag)
    : [...(list ?? [])];
  for (const tag of items) {
    const base = tag.trim().toLowerCase().split(/[-_]/)[0];
    if (base === 'tr' || base === 'en') return base;
  }
  return 'tr';
}

/**
 * First visit without a stored choice: follow the browser or phone. Off until every customer screen is wrapped (phase 2),
 * so nobody sees an English header over Turkish pages. One switch for the web server, the head script and the app.
 */
export const DETECT_FIRST_VISIT = true;

/**
 * DECISIONS-3112 9.1/9.3, one order for web and app: the stored choice of this browser or phone, then the language of
 * the signed-in account, then the browser or phone list (when DETECT_FIRST_VISIT is on), then Turkish.
 */
export function chooseLanguage(p: { stored?: string | null; account?: string | null; preferred?: string | readonly string[] | null;
  detect?: boolean }): Lang {
  return parseLang(p.stored) ?? parseLang(p.account) ?? ((p.detect ?? DETECT_FIRST_VISIT) ? langFromPreferred(p.preferred) : 'tr');
}

/** Without an account (server render, before sign-in): the stored choice, then the browser, then Turkish. */
export function resolveLang(stored: string | null | undefined, preferred: string | readonly string[] | null | undefined,
  detect: boolean = DETECT_FIRST_VISIT): Lang {
  return chooseLanguage({ stored, preferred, detect });
}

/**
 * Right after sign-in: `apply` is the account's language when this device has no stored choice (the page switches and
 * stores it), `send` is the device's stored choice when the account differs (the account follows the device).
 */
export function accountLanguageSync(account: string | null | undefined, stored: string | null | undefined):
  { apply: Lang | null; send: Lang | null } {
  const device = parseLang(stored);
  const own = parseLang(account);
  if (device) return { apply: null, send: device !== own ? device : null };
  return { apply: own, send: null };
}

/** Partner, admin and business (/isletme) pages stay Turkish whatever the choice (DECISIONS-3112-CONTRACT 9.3). */
export function isTurkishOnlyPath(path: string | null | undefined): boolean {
  return /^\/(partner|admin|isletme)(\/|$)/.test(path ?? '');
}

/** The helper type: lib functions take `t` and default to Turkish, so their Turkish output never changes. */
export type TFn = (text: string, values?: Values) => string;
/** Turkish `t`: fills the placeholders of the Turkish source text. */
export const trT: TFn = (text, values) => interpolate(text, values);

/** Locale for dates and numbers. */
export function localeOf(lang: Lang): string {
  return lang === 'en' ? 'en-GB' : 'tr-TR';
}

/** Placeholder names in a text, sorted and unique: "{count} gece, {city}" gives ["city", "count"]. */
export function placeholdersOf(text: string): string[] {
  return [...new Set([...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]))].sort();
}

/** Separator of a context note in a key ("Açık||talep durumu"): the same Turkish word with two meanings gets two keys. */
export const CONTEXT_MARK = '||';

/** Fills {name} placeholders; an unknown placeholder stays as written so a missing value is visible, never invented. */
export function interpolate(text: string, values?: Values): string {
  const mark = text.indexOf(CONTEXT_MARK);
  if (mark >= 0) text = text.slice(0, mark);
  if (!values) return text;
  return text.replace(/\{(\w+)\}/g, (all, name: string) => (name in values ? String(values[name]) : all));
}

/**
 * The text in the language. Turkish, a missing entry and an empty entry give the Turkish source text. A plural entry
 * takes `one` when the number is 1, otherwise `other`; the number is values.count, else the first numeric value.
 */
export function translate(dict: Dictionary | null | undefined, lang: Lang, text: string, values?: Values): string {
  if (lang === 'tr' || !dict) return interpolate(text, values);
  const entry = Object.prototype.hasOwnProperty.call(dict, text) ? dict[text] : undefined;
  let chosen: string | undefined;
  if (typeof entry === 'string') chosen = entry;
  else if (entry && typeof entry === 'object') {
    const n = values?.count ?? Object.values(values ?? {}).find(v => typeof v === 'number');
    chosen = Number(n) === 1 ? entry.one : entry.other;
  }
  return interpolate(chosen && chosen.trim() ? chosen : text, values);
}

/** Problems of a dictionary against its Turkish keys: placeholders that differ, empty or malformed entries. */
/** English words the glossary does not use (docs/contracts/I18N-GLOSSARY.md, "Words not used"). */
export const AVOIDED_WORDS: readonly (readonly [RegExp, string])[] = [
  [/\bbaskets?\b/i, 'cart'],
  [/\bpickups?\b/i, 'pick-up'],
  [/\bluggage\b/i, 'baggage'],
  [/\blicen[cs]e'?s?\b(?<!licence|licences)|\blicensing\b/i, 'licence'],
  [/\bdriver'?s licen[cs]e/i, 'driving licence'],
  [/\bcancel(ed|ing)\b/i, 'cancelled, cancelling'],
  [/\be-mail/i, 'email'],
  [/\bpre-information\b/i, 'pre-contract information form'],
  [/\b(the|a|at|before|after|of|for|your|online) check in\b|\bcheck in (date|time|day|desk)\b/i, 'check-in'],
];

/** Turkish names that may stay in English texts. */
export const KEPT_TURKISH_NAMES = /Waylo İşletme|İşletme|kuruş|Türkiye|Türkçe|İstanbul|İzmir|Diyarbakır|Muğla|Nevşehir|Eskişehir|Kuşadası|Çeşme|Fethiye|Göreme|Ürgüp|Şanlıurfa|Ağrı|Çanakkale|Uçhisar|TÜRSAB/g;

/** Words that stay the same after a number, so "{count} km" needs no plural object. */
const SAME_AFTER_COUNT = new Set(['km', 'kg', 'cm', 'm', 'min', 'h', 'x', 'tl', 'try', 'eur', 'usd', 'gbp', 'nm', 'kw', 'hp', 'cc', 'l']);

export function dictionaryProblems(dict: Record<string, unknown>, other?: Record<string, unknown>): string[] {
  const out: string[] = [];
  for (const [key, entry] of Object.entries(dict)) {
    const want = placeholdersOf(key).join(',');
    const forms = typeof entry === 'string' ? [entry]
      : entry && typeof entry === 'object' && typeof (entry as { one?: unknown }).one === 'string'
        && typeof (entry as { other?: unknown }).other === 'string'
        ? [(entry as { one: string }).one, (entry as { other: string }).other] : null;
    if (!forms) { out.push(`malformed: ${key}`); continue; }
    for (const f of forms) {
      if (!f.trim()) { out.push(`empty: ${key}`); continue; }
      if (placeholdersOf(f).join(',') !== want) out.push(`placeholders differ: ${key} -> ${f}`);
      const words = f.replace(/\{[^}]*\}/g, ' ');
      for (const [re, use] of AVOIDED_WORDS) if (re.test(words)) out.push(`avoided word (use ${use}): ${key} -> ${f}`);
      if (/[çğıöşüÇĞİÖŞÜ]/.test(words.replace(KEPT_TURKISH_NAMES, ''))) out.push(`Turkish letter: ${key} -> ${f}`);
      if (f.includes('\u2014')) out.push(`em dash: ${key} -> ${f}`);
    }
    if (typeof entry === 'string' && /\{count\}/.test(key)) {
      const after = /\{count\}\s*([A-Za-z]+)/.exec(entry);
      if (after && !SAME_AFTER_COUNT.has(after[1].toLowerCase())) out.push(`needs one/other: ${key} -> ${entry}`);
    }
    if (other && key in other && JSON.stringify(other[key]) !== JSON.stringify(entry)) {
      out.push(`differs from the other app: ${key} -> ${JSON.stringify(entry)} / ${JSON.stringify(other[key])}`);
    }
  }
  return out;
}
