/**
 * Persona i6: on a phone the "Sepete ekle" and "Kirala" buttons at the foot of a long car card looked as if they
 * belonged to the next card, and "Kirala" ordered at once, so she rented another company's car. The buttons name the
 * car for screen readers and "Kirala" asks once with the car, the company, the dates and the amount. Pure, unit tested.
 */
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

/** The company of a car offer card (the city list has one, a branch search may not). */
export const companyOf = (o: object): string | null => {
  const c = (o as { companyName?: unknown }).companyName;
  return typeof c === 'string' && c.trim() ? c : null;
};

/** "Renault Clio veya benzeri, Lacivert Rent" (the company only when the card has one). */
export const carActionName = (model: string, company?: string | null): string => (company ? `${model}, ${company}` : model);

export const rentButtonLabel = (name: string, t: TFn = trT): string => t('Kirala: {car}', { car: name });
export const addCarToCartLabel = (name: string, t: TFn = trT): string => t('Sepete ekle: {car}', { car: name });

/** The question before a direct rental. */
export function rentConfirmText(name: string, pickup: string, ret: string, amount: string, t: TFn = trT): string {
  return t('{car} kiralansın mı? Alış {pickup}, teslim {ret}, toplam {amount}.', { car: name, pickup, ret, amount });
}
