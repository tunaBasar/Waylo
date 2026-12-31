// The Turkish source text as a translator: plain helper files take `t: TFn = trText`, so a call without a translator
// (tests, screens not wrapped yet) keeps giving today's Turkish text. Components pass the t of useT().
import { translate, type Values } from './i18n';

export type TFn = (text: string, values?: Values) => string;

export const trText: TFn = (text, values) => translate(null, 'tr', text, values);
