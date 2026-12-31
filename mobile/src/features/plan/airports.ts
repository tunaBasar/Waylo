import type { AirportSuggestion } from '@/api';
import { trT, type TFn } from '@/i18n/i18n';
import { planApi } from '@/features/plan/api';
import { airportByCode, airportDecision, airportsForCity, fallbackPlace } from '@/features/plan/plan';

/**
 * The planner's airport resolution for a town (shared by the transport step and the trip context prefill):
 * (1) airports of the city, (2) the nearest list of the area lookup, (3) the airports of the province.
 */
export async function resolveCityAirports(city: string, t: TFn = trT): Promise<{ list: AirportSuggestion[]; note: string | null }> {
  const list = airportsForCity(await planApi.airports(city), city);
  if (list.length > 0) return { list, note: null };
  try {
    const area = await planApi.area(city);
    const nearest: AirportSuggestion[] = [];
    for (const code of area.airports ?? []) {
      try {
        const hit = airportByCode(await planApi.airports(code), code);
        if (hit) nearest.push(hit);
      } catch { /* silent: skip this code */ }
    }
    const province = fallbackPlace(city, area.province);
    const provinceList = nearest.length === 0 && province ? airportsForCity(await planApi.airports(province), province) : [];
    return airportDecision(city, list, nearest, province, provinceList, t);
  } catch { /* silent: no fallback */ }
  return { list, note: null };
}
