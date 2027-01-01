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
  alternativeActions, busParty, busRoute, companyCancelWho, declinedRequestAction, flightPlaceCode, type RouteAlternatives, dependentItems, dependentText, isCompanyCancel, searchAction, type HelpAction, type HelpItem,
} from './companyCancelHelp';
import { specialRequestsApi } from '@/features/specialRequests/api';
import type { SpecialRequestView } from '@/features/specialRequests/specialRequests';

interface Item extends HelpItem {
  refundAmount?: number | null;
  openTicketCode?: string | null;
  currency: string;
}

/** App route of an action: bus, flight, car and hotel get their search prefilled, tours open the tour. */
export function appHref(a: HelpAction): Href {
  if (a.vertical === 'TOUR') return `/tur/${encodeURIComponent(a.params.tourId)}` as Href;
  if (a.vertical === 'BUS') return { pathname: '/bus', params: a.params } as Href;
  if (a.vertical === 'FLIGHT') return { pathname: '/flights', params: a.params } as Href;
  if (a.vertical === 'CAR') {
    // the cars tab reads pickup, ret, pickupAt and returnAt (features/returnState.ts parseCarsReturn)
    const p = a.params;
    return { pathname: '/cars', params: { pickup: p.branch, ...(p.returnBranch ? { ret: p.returnBranch } : {}),
      ...(p.pickupTime ? { pickupAt: `${p.pickup}T${p.pickupTime}` } : {}), ...(p.returnTime ? { returnAt: `${p.return}T${p.returnTime}` } : {}) } } as Href;
  }
  if (a.vertical === 'HOTEL') {
    return { pathname: '/hotels', params: { city: a.params.city, checkIn: a.params.checkIn, checkOut: a.params.checkOut,
      ...(a.params.amenities ? { amenities: a.params.amenities } : {}) } } as Href;
  }
  return '/hotels' as Href;
}

/** COMPANY-CANCEL-HELP-CONTRACT.md (D139): twin of the web's components/CompanyCancelHelp.tsx. */
export function CompanyCancelHelp({ items, cancelButton, orderId, orderStatus }: {
  items: Item[] | null | undefined; cancelButton?: (item: Item) => ReactNode; orderId?: string; orderStatus?: string;
}) {
  const { t, locale } = useT();
  const router = useRouter();
  const { type, color } = useTheme();
  const cancelled = (items ?? []).filter(isCompanyCancel);
  const [cities, setCities] = useState<Record<string, string | undefined>>({});
  const [requests, setRequests] = useState<SpecialRequestView[]>([]);
  const askable = orderStatus === 'CONFIRMED' && !!orderId && (items ?? []).some((i) => !i.cancelOutcome && ['HOTEL', 'CAR', 'BUS', 'TOUR'].includes(i.vertical));
  useEffect(() => {
    if (!askable || !orderId) return;
    let live = true;
    specialRequestsApi.forOrder(orderId).then((r) => { if (live) setRequests(r ?? []); }).catch(() => { /* no block without the answer */ });
    return () => { live = false; };
  }, [askable, orderId]);
  const declined = (items ?? []).filter((i) => !i.cancelOutcome && requests.some((r) => r.orderItemId === i.id && r.status === 'DECLINED'));
  const wanted = (items ?? []).filter((i) => (i.vertical === 'HOTEL' && i.hotelId) || (i.vertical === 'CAR' && i.pickupBranchId));
  const key = cancelled.length || declined.length ? wanted.map((i) => i.id).join(',') : '';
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
  // y5: a flight on the same route and day and a car at the destination, only what our own search sells (read when shown)
  const allGone = (items ?? []).length > 0 && (items ?? []).every((i) => !!i.cancelOutcome);
  const [alts, setAlts] = useState<Record<string, RouteAlternatives>>({});
  const busKey = allGone ? '' : cancelled.filter((c) => c.vertical === 'BUS').map((c) => c.id).join(',');
  useEffect(() => {
    if (!busKey) return;
    let live = true;
    for (const c of cancelled.filter((x) => x.vertical === 'BUS')) {
      const r = busRoute(c.description);
      if (!r) continue;
      const put = (patch: RouteAlternatives) => { if (live) setAlts((a) => ({ ...a, [c.id]: { ...a[c.id], ...patch } })); };
      const place = (q: string) => api.get<{ iataCode: string; type?: string | null }[]>(`/api/flight-places?q=${encodeURIComponent(q)}`)
        .then((x) => flightPlaceCode(x)).catch(() => null);
      void Promise.all([place(r.from), place(r.to)]).then(async ([from, to]) => {
        if (!from || !to || from === to) return;
        const cal = await api.get<{ minPrice?: number | null }[]>(
          `/api/flight-offers/calendar?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&start=${r.date}&days=1&adults=${busParty(c.description)}`).catch(() => null);
        if (cal?.some((d) => d.minPrice != null)) put({ flight: { from, to } });
      });
      api.get<{ id: string }[]>(`/api/car-branches?city=${encodeURIComponent(r.to)}`)
        .then((x) => { const first = (x ?? [])[0]; if (first) put({ carCity: r.to, carBranchId: first.id }); })
        .catch(() => { /* nothing offered */ });
    }
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busKey]);
  if (!cancelled.length && !declined.length) return null;
  // y5: once everything of the order is cancelled (the hotel too) there is nothing left to act on: the box goes
  if (allGone) return null;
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
            {alternativeActions(c, alts[c.id], t).map((a) => (
              <Button key={a.vertical} kind="secondary" title={a.label} onPress={() => router.push(appHref(a))} />
            ))}
            {deps.map((d) => (
              <View key={d.id} style={{ gap: 4 }} testID="company-cancel-dependent">
                <Muted>{dependentText(d, now, locale, t)}</Muted>
                {cancelButton?.(d)}
              </View>
            ))}
          </View>
        );
      })}
      {declined.map((d) => {
        const row = requests.find((r) => r.orderItemId === d.id);
        const action = declinedRequestAction(d, row?.text, cities[d.id], t);
        return (
          <View key={d.id} style={{ gap: 6 }} testID="company-declined-request">
            <Muted>{row?.answerNote ? t('Firma özel isteğinizi karşılayamıyor: {note}', { note: row.answerNote }) : t('Firma özel isteğinizi karşılayamıyor.')}</Muted>
            <Muted>{dependentText(d, now, locale, t)}</Muted>
            {cancelButton?.(d)}
            {action ? <Button title={action.label} onPress={() => router.push(appHref(action))} /> : null}
          </View>
        );
      })}
    </Card>
  );
}
