/**
 * D150 "Otel otel" (HOTEL-EARNINGS-0150.md): one month of Kazançlar added up per hotel by payment-service. Pure helpers,
 * the network call lives in hotel-reports-api.ts.
 */
type Money = number | string;

export interface HotelEarningsRow {
  hotelId: string | null;
  hotelName: string | null;
  currency: string;
  items: number;
  nights: number;
  gross: Money;
  commission: Money;
  withholding: Money;
  net: Money;
  refunded: Money;
}

export interface HotelEarnings {
  month: string;
  from: string;
  to: string;
  /** false: the caller sees only his own hotels (hotel manager / hotel owner), the total is the sum of those. */
  allHotels: boolean;
  rows: HotelEarningsRow[];
  totals: HotelEarningsRow[];
}

export interface HotelEarningsLine {
  key: string;
  hotel: string;
  total: boolean;
  row: HotelEarningsRow;
}

export const NO_HOTEL_LABEL = 'Otel bilgisi yok';

/** The table rows: the hotels of each currency, then the total of that currency. */
export function hotelEarningsLines(r: HotelEarnings): HotelEarningsLine[] {
  const out: HotelEarningsLine[] = [];
  for (const t of r.totals) {
    r.rows.filter(x => x.currency === t.currency).forEach((x, i) => out.push({
      key: `${t.currency}-${x.hotelId ?? 'none'}-${i}`, hotel: x.hotelId ? (x.hotelName ?? 'Otel') : NO_HOTEL_LABEL, total: false, row: x,
    }));
    out.push({ key: `${t.currency}-total`, hotel: r.allHotels ? 'Toplam' : 'Toplam (otelleriniz)', total: true, row: t });
  }
  return out;
}

/** Under the table: where the total comes from, so it can be checked against Kazançlar. */
export function hotelEarningsNote(r: HotelEarnings): string {
  const day = (iso: string) => iso.split('-').reverse().join('.');
  const range = `${day(r.from)} - ${day(r.to)}`;
  return r.allHotels
    ? `Toplam satırı, Kazançlar sayfasında ${range} aralığını seçtiğinizde gördüğünüz tutarlarla aynıdır (Net = Bekleyen + Serbest bırakılan). Tarih, ödemenin alındığı gündür.`
    : `Yalnızca size verilen otellerin satırları gösterilir. İşletmenin tamamı, bakiye ve ödemeler işletme sahibindedir. Tarih aralığı: ${range}.`;
}
