import { useEffect, useState } from 'react';
import { useRouter, type Href } from 'expo-router';
import { NoBusAlternatives } from '@/components/NoBusAlternatives';
import { busCitySuggestions } from '@/features/places/api';
import { useT } from '@/i18n/LanguageContext';

/** D139 (y5, Samsun, Erzurum): a typed city that no served stop matches. Twin of the web's NO_BUS_FROM_CITY_TEXT. */
export const NO_BUS_FROM_CITY_TEXT = '{city} için Waylo\'da henüz sefer satan otobüs firması yok. Uçak ya da araç kiralama seçeneklerine bakın.';

/**
 * Twin of the web's components/NoBusCityNote.tsx: the "Nereden"/"Nereye" box lists only cities with a stop, so a city without
 * one said just "Sonuç yok". This says so and offers the flight and car searches. No nearest cities (the stops have no coordinates).
 */
export function NoBusCityNote({ text, chosen }: { text: string; chosen: boolean }) {
  const { t } = useT();
  const router = useRouter();
  const [empty, setEmpty] = useState<string | null>(null);
  const q = text.trim();
  useEffect(() => {
    if (chosen || q.length < 3) return;
    let live = true;
    const id = setTimeout(() => {
      busCitySuggestions(q, t).then((o) => { if (live) setEmpty(o.length === 0 ? q : null); }).catch(() => { /* unknown: say nothing */ });
    }, 400);
    return () => { live = false; clearTimeout(id); };
  }, [q, chosen, t]);
  if (chosen || empty !== q) return null;
  return (
    <NoBusAlternatives text={t(NO_BUS_FROM_CITY_TEXT, { city: q })}
      onFlights={() => router.navigate('/flights' as Href)}
      onCars={() => router.navigate('/cars' as Href)} />
  );
}
