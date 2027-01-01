'use client';

import { dayMonthYearText } from '@/lib/short-date';
import { pageLocale } from '@/lib/page-locale';

import { useId, useState } from 'react';
import { useT } from '@/lib/i18n-context';
import { PriceAlertButton } from '@/components/PriceAlertButton';
import { HOTEL_ALERT_HINT, WISHED_PRICE_LABEL, alertChannelText, hotelAlertRequest, type HotelStayForAlert } from '@/lib/hotel-price-alert';

/** D130: "Fiyat alarmı kur" for the hotel stay on the screen (city list or one hotel), with an optional wished total. */
export function HotelPriceAlert({ stay }: { stay: HotelStayForAlert }) {
  const { t } = useT();
  const id = useId();
  const [wished, setWished] = useState('');
  const amount = Number(wished.replace(/\./g, '').replace(',', '.'));
  return (
    <div className="space-y-2 rounded-xl bg-surface-container-low p-3" data-testid="hotel-price-alert">
      <p className="text-sm text-on-surface-variant">{t(HOTEL_ALERT_HINT)} {alertChannelText('HOTEL', t)}</p>
      <label htmlFor={id} className="block text-xs font-medium text-on-surface">{t(WISHED_PRICE_LABEL)}</label>
      <input id={id} inputMode="decimal" value={wished} onChange={e => setWished(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="₺"
        className="min-h-11 w-40 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm text-on-surface" />
      <PriceAlertButton request={hotelAlertRequest(stay, Number.isFinite(amount) && amount > 0 ? amount : null)}
        context={`${stay.hotelName || stay.city}, ${dayMonthYearText(stay.checkIn, pageLocale())} - ${dayMonthYearText(stay.checkOut, pageLocale())}`} />
    </div>
  );
}
