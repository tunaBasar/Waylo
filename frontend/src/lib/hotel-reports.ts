/**
 * "Raporlar" (D123 4.3): pure helpers. Every number comes from stored rows; the formula is shown next to it.
 * Amounts are what the guest paid for Waylo bookings, before Waylo's commission. What the hotel receives is shown
 * on the Kazançlar page, not here.
 */

export interface ReportMoney { currency: string; amount: number }
export interface LeadTimeBucket { key: string; fromDays: number; toDays: number | null; bookings: number }

export interface MonthReport {
  month: string;
  hotelIds: string[];
  availableNights: number;
  wayloSoldNights: number;
  ownSoldNights: number;
  soldNights: number;
  occupancyPercent: number;
  guestPaidRevenue: ReportMoney[];
  guestPaidPerSoldNight: ReportMoney[];
  guestPaidPerAvailableNight: ReportMoney[];
  wayloBookings: number;
  cancellations: number;
  leadTime: LeadTimeBucket[];
}

export interface ReportLine { key: string; label: string; value: string; formula: string }

const num = (n: number) => n.toLocaleString('tr-TR');
const money = (list: ReportMoney[]) => list.length === 0 ? '0'
  : list.map(m => `${m.amount.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${m.currency}`).join(' + ');

/** The lines of the report, in the order shown, each with its formula. */
export function reportLines(r: MonthReport): ReportLine[] {
  return [
    { key: 'available', label: 'Satılabilir oda gecesi', value: num(r.availableNights), formula: 'Her gece için satışa açık oda - kullanım dışı, ay boyunca toplam' },
    { key: 'waylo', label: 'Waylo ile satılan oda gecesi', value: num(r.wayloSoldNights), formula: 'Onaylı Waylo rezervasyonlarında oda sayısı x gece' },
    { key: 'own', label: 'Sizin sattığınız oda gecesi', value: num(r.ownSoldNights), formula: 'Takvimde girdiğiniz kendi satışlarınızın bu aydaki oda geceleri' },
    { key: 'sold', label: 'Toplam satılan oda gecesi', value: num(r.soldNights), formula: 'Waylo + sizin satışınız' },
    { key: 'occupancy', label: 'Doluluk', value: `%${r.occupancyPercent.toLocaleString('tr-TR')}`, formula: 'Toplam satılan oda gecesi / satılabilir oda gecesi x 100' },
    { key: 'revenue', label: 'Konuğun ödediği tutar (Waylo satışları, komisyon düşülmeden)', value: money(r.guestPaidRevenue),
      formula: 'Konaklama tarihine göre onaylı Waylo rezervasyonlarının gece fiyatları toplamı' },
    { key: 'adr', label: 'Satılan gece başına konuğun ödediği ortalama', value: money(r.guestPaidPerSoldNight),
      formula: 'Konuğun ödediği tutar / Waylo ile satılan oda gecesi (kendi satışlarınızın fiyatı kayıtlı değildir)' },
    { key: 'revpar', label: 'Satılabilir gece başına konuğun ödediği tutar', value: money(r.guestPaidPerAvailableNight),
      formula: 'Konuğun ödediği tutar / satılabilir oda gecesi' },
    { key: 'bookings', label: 'Onaylı Waylo rezervasyonu', value: num(r.wayloBookings), formula: 'Bu ay giriş yapan onaylı rezervasyon sayısı' },
    { key: 'cancellations', label: 'İptal', value: num(r.cancellations), formula: 'Onaylandıktan sonra iptal edilen, bu ay girişli rezervasyonlar' },
  ];
}

export function leadTimeLabel(b: LeadTimeBucket): string {
  return b.toDays == null ? `${b.fromDays} gün ve daha önce` : `${b.fromDays}-${b.toDays} gün önce`;
}

/** Last 24 months and the next 12, newest first after the current month: value YYYY-MM, label "Mart 2027". */
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
export function monthOptions(today: string): { value: string; label: string }[] {
  const [y, m] = today.split('-').map(Number);
  const out: { value: string; label: string }[] = [];
  for (let i = 12; i >= -24; i--) {
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    out.push({ value: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`, label: `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` });
  }
  return out;
}
