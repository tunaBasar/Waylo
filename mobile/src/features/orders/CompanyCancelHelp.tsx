import { useEffect, useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { api } from '@/api';
import { Button, Card, Muted } from '@/components/ui';
import { subHeading } from '@/components/a11y';
import { itemOutcomeText, money } from '@/features/format';
import { useT } from '@/i18n/LanguageContext';
import { useTheme } from '@/theme/ThemeContext';
import {
  companyCancelWho, dependentItems, dependentText, isCompanyCancel, searchAction, type HelpAction, type HelpItem,
} from './companyCancelHelp';

interface Item extends HelpItem {
  refundAmount?: number | null;
  openTicketCode?: string | null;
  currency: string;
}

/** App route of an action: bus and flights read from/to/date, tours open the tour; hotel and car open their search tab. */
export function appHref(a: HelpAction): Href {
  if (a.vertical === 'TOUR') return `/tur/${encodeURIComponent(a.params.tourId)}` as Href;
  if (a.vertical === 'BUS') return { pathname: '/bus', params: a.params } as Href;
  if (a.vertical === 'FLIGHT') return { pathname: '/flights', params: a.params } as Href;
  return (a.vertical === 'HOTEL' ? '/hotels' : '/cars') as Href;
}

/** COMPANY-CANCEL-HELP-CONTRACT.md (D139): twin of the web's components/CompanyCancelHelp.tsx. */
export function CompanyCancelHelp({ items, cancelButton }: { items: Item[] | null | undefined; cancelButton?: (item: Item) => ReactNode }) {
  const { t, locale } = useT();
  const router = useRouter();
  const { type, color } = useTheme();
  const cancelled = (items ?? []).filter(isCompanyCancel);
  const [cities, setCities] = useState<Record<string, string | undefined>>({});
  const wanted = (items ?? []).filter((i) => (i.vertical === 'HOTEL' && i.hotelId) || (i.vertical === 'CAR' && i.pickupBranchId));
  const key = cancelled.length ? wanted.map((i) => i.id).join(',') : '';
  useEffect(() => {
    if (!key) return;
    let live = true;
    for (const i of wanted) {
      const url = i.vertical === 'HOTEL' ? `/api/hotels/${encodeURIComponent(i.hotelId as string)}` : `/api/car-branches/${encodeURIComponent(i.pickupBranchId as string)}`;
      api.get<{ city?: string | null }>(url)
        .then((r) => { if (live && r?.city) setCities((c) => ({ ...c, [i.id]: r.city ?? undefined })); })
        .catch(() => { /* the city stays unknown: the item is not named */ });
    }
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!cancelled.length) return null;
  const now = new Date();
  return (
    <Card>
      <Text {...subHeading} style={[type.titleMd, { color: color.onSurface }]}>{t('Şimdi ne yapabilirsiniz?')}</Text>
      {cancelled.map((c) => {
        const action = searchAction(c, cities[c.id], t);
        const deps = dependentItems(items ?? [], c, cities);
        return (
          <View key={c.id} style={{ gap: 6 }} testID="company-cancel-item">
            {companyCancelWho(c, t).map((l) => <Muted key={l}>{l}</Muted>)}
            <Muted>{itemOutcomeText(c.cancelOutcome ?? '', money(c.refundAmount ?? 0, c.currency, locale), c.openTicketCode, t)}</Muted>
            {action ? <Button title={action.label} onPress={() => router.push(appHref(action))} /> : null}
            {deps.map((d) => (
              <View key={d.id} style={{ gap: 4 }} testID="company-cancel-dependent">
                <Muted>{dependentText(d, now, locale, t)}</Muted>
                {cancelButton?.(d)}
              </View>
            ))}
          </View>
        );
      })}
    </Card>
  );
}
