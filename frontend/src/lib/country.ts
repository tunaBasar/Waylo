const TURKEY = new Set(['turkey', 'tr', 'turkiye', 'türkiye']);

/** Display name of a hotel country (web uses ASCII Turkish). Other values are unchanged. */
export function countryLabel(country: string | null | undefined): string {
  if (!country) return '';
  const key = country.trim().toLocaleLowerCase('en-US');
  return TURKEY.has(key) ? 'Turkiye' : country;
}

/** "city, country" line of a hotel, skipping empty parts. */
export function cityCountryLine(city: string | null | undefined, country: string | null | undefined): string {
  return [city, countryLabel(country)].filter(Boolean).join(', ');
}
