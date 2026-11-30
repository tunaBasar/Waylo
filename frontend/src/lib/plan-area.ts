/** Import-free helpers for the district to province fallback of the transport step (SEARCH-DISCOVERY-CONTRACT 24.2). */

const ASCII_MAP: Record<string, string> = { 'İ': 'I', 'ı': 'i', 'Ş': 'S', 'ş': 's', 'Ğ': 'G', 'ğ': 'g', 'Ü': 'U', 'ü': 'u', 'Ö': 'O', 'ö': 'o', 'Ç': 'C', 'ç': 'c' };

function asciiText(text: string): string {
  return text.replace(/[İıŞşĞğÜüÖöÇç]/g, ch => ASCII_MAP[ch] ?? ch);
}

function fold(text: string | null | undefined): string {
  if (!text) return '';
  return asciiText(text.trim()).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** The province to retry with, only when it is present and differs from the city after folding. */
export function fallbackPlace(city: string, province: string | null | undefined): string | null {
  const p = province?.trim();
  if (!p) return null;
  return fold(p) !== fold(city) ? p : null;
}

export function airportFallbackNote(city: string, province: string): string {
  return `${asciiText(city.trim())} icin ${asciiText(province.trim())} havalimanlari gosteriliyor.`;
}

export function terminalFallbackNote(city: string, province: string): string {
  return `${asciiText(city.trim())} icin ${asciiText(province.trim())} otogarlari gosteriliyor.`;
}
