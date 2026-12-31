import type { CityCard } from '@/lib/home';
import { creditText } from '@/lib/hotel-media';
import { useT } from '@/lib/i18n-context';

/**
 * Full-width hero photo band (PHOTO-LED-DESIGN-CONTRACT 6.2): a real city cover (the app's pickHero) with its credit,
 * greeting and "Nereye gitmek istersiniz?" on photo-scrim. Without a cover the band is plain primary.
 * The search card below overlaps its lower edge (negative margin there), so the text block sits high enough.
 */
export function HomeHero({ greeting, city }: { greeting: string; city: CityCard | null }) {
  const { t } = useT();
  const credit = city?.cover ? creditText(city.credit, t) : null;
  return (
    <section aria-labelledby="home-title"
      className="relative -mt-4 mx-[calc(50%-50vw)] h-80 overflow-hidden bg-primary lg:-mt-6 lg:h-[22rem]">
      {city?.cover && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={city.cover} alt="" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover" />
      )}
      <div className="relative mx-auto flex h-full max-w-[1200px] flex-col justify-start px-4 pt-8 lg:px-6 lg:pt-12">
        <div className="max-w-xl self-start rounded-photo bg-photo-scrim px-5 py-4 text-on-photo">
          <p className="text-base font-semibold">{greeting}</p>
          <h1 id="home-title" className="mt-1 text-3xl font-extrabold tracking-tight lg:text-4xl">{t('Nereye gitmek istersiniz?')}</h1>
        </div>
      </div>
      {credit && (
        // bottom edge of the visible photo: the search card covers the lowest 5rem (6rem on lg), the headline box sits on top
        <p className="absolute bottom-[5.5rem] right-2 max-w-[70%] truncate rounded-full bg-photo-scrim px-3 py-1 text-xs text-on-photo lg:bottom-[6.5rem]"
          title={city?.credit ?? undefined} data-testid="cover-credit">
          {`${credit} · ${t(city?.title ?? '')}`}
        </p>
      )}
    </section>
  );
}
