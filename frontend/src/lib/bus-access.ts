/**
 * y2 (01.01.2027): what the bus company states per bus for a wheelchair user: a place for the chair and a ramp or lift
 * (YES, NO, null = not stated). Shown on the trip card, the seat page and in a filter; Waylo promises nothing beyond the
 * company's statement. Twin of mobile/src/features/bus/access.ts, keep both identical below this comment.
 */
type T = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fill: T = (s, v) => s.replace(/\{(\w+)\}/g, (a, k: string) => (v && k in v ? String(v[k]) : a));

export type AccessAnswer = 'YES' | 'NO' | null | undefined;
export interface BusAccess { wheelchairSpace?: AccessAnswer; rampOrLift?: AccessAnswer }

export const ACCESS_NOT_STATED_TEXT = 'Firma belirtmedi, özel istekle sorun.';
export const ACCESS_SOURCE_TEXT = 'Bilgi firmanın beyanıdır.';
export const ACCESS_ASK_TEXT = 'Tekerlekli sandalye ile seyahat ediyorum. Otobüste sandalye yeri ve rampa ya da lift var mı?';
export const ACCESS_FILTER_LABEL = 'Tekerlekli sandalye yeri olan otobüsler';

const word = (a: AccessAnswer, t: T) => (a === 'YES' ? t('var') : a === 'NO' ? t('yok') : t('belirtilmedi'));

/** "Tekerlekli sandalye yeri: var · Rampa ya da lift: yok", or null when the company stated neither. */
export function accessLine(b: BusAccess, t: T = fill): string | null {
  if (!b.wheelchairSpace && !b.rampOrLift) return null;
  return `${t('Tekerlekli sandalye yeri: {answer}', { answer: word(b.wheelchairSpace, t) })} · ${t('Rampa ya da lift: {answer}', { answer: word(b.rampOrLift, t) })}`;
}

/** The filter keeps only buses whose company stated a wheelchair place. */
export const hasWheelchairSpace = (b: BusAccess): boolean => b.wheelchairSpace === 'YES';

/** Options of the company's form. */
export const ACCESS_OPTIONS: { value: '' | 'YES' | 'NO'; label: string }[] = [
  { value: '', label: 'Belirtmiyorum' }, { value: 'YES', label: 'Var' }, { value: 'NO', label: 'Yok' },
];
