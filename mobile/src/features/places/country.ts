import { fold } from '@/features/places/fold';

/** Customer-facing country name: Turkey / TR / Türkiye / Turkiye show as "Türkiye"; anything else is unchanged. */
export function countryLabel(country: string | null | undefined): string {
  const raw = country ?? '';
  const k = fold(raw);
  return k === 'turkey' || k === 'tr' || k === 'turkiye' ? 'Türkiye' : raw;
}
