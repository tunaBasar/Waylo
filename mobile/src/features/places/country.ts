import { fold } from '@/features/places/fold';
import { trT, type TFn } from '@/i18n/i18n';

/** Customer-facing country name: Turkey / TR / Türkiye / Turkiye show as "Türkiye"; anything else is unchanged. */
export function countryLabel(country: string | null | undefined, t: TFn = trT): string {
  const raw = country ?? '';
  const k = fold(raw);
  return k === 'turkey' || k === 'tr' || k === 'turkiye' ? t('Türkiye') : raw;
}
