/** Pure picks for the D103 home (PHOTO-LED-DESIGN-CONTRACT 2.1, 6.2), ported from mobile/src/features/plan/home.ts. */
export type CityCard = { value: string; title: string; cover: string | null; credit: string | null; price: string; total: number | null; /** lira amount for the foreign estimate, null when not in TRY */ amount?: number | null };

/** "Popüler tatil şehirleri": the same cities as the app (mobile/src/features/plan/PopularCities.tsx). */
export const POPULAR_CITIES: ReadonlyArray<{ value: string; title: string }> = [
  { value: 'Antalya', title: 'Antalya' }, { value: 'Muğla', title: 'Muğla / Bodrum' },
  { value: 'İzmir', title: 'İzmir' }, { value: 'Nevşehir', title: 'Nevşehir / Kapadokya' },
];

/** "Öne çıkan": the city with the most bookable hotels (discover total); ties keep list order. Null when no city has any. */
export function pickFeatured<T extends Pick<CityCard, 'total'>>(cards: T[]): T | null {
  let best: T | null = null;
  for (const c of cards) if ((c.total ?? 0) > 0 && (best === null || (c.total ?? 0) > (best.total ?? 0))) best = c;
  return best;
}

/** Hero photo: the first city with a cover that is not the featured one (no repeated photo), else any city with a cover. */
export function pickHero<T extends Pick<CityCard, 'value' | 'cover'>>(cards: T[], featured: string | null): T | null {
  return cards.find((c) => c.cover && c.value !== featured) ?? cards.find((c) => c.cover) ?? null;
}

/** Hero greeting: the first name of a signed-in user, guests get the planning line. */
export function homeGreeting(user: { firstName?: string | null; name?: string | null; fullName?: string | null } | null,
  t: (text: string, values?: Readonly<Record<string, string | number>>) => string = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (a, k: string) => (k in v ? String(v[k]) : a)) : s)): string {
  if (!user) return t('Seyahatinizi planlayın');
  const name = (user.firstName ?? user.name ?? user.fullName ?? '').trim().split(/\s+/)[0];
  return name ? t('Merhaba, {name}', { name }) : t('Merhaba');
}

/** Cart badge text: nothing for an empty cart, 99+ above 99. */
export const cartBadge = (count: number): string | null => (count <= 0 ? null : count > 99 ? '99+' : String(count));
