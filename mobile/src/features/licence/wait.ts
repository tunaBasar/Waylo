// DECISIONS-3112 section 2 (lane ehliyet): ordering while the licence is under review, the 24 hour deadline and foreign
// licences. Twin of frontend/src/lib/licence-wait.ts: same names, same behaviour, only the i18n import differs.
import { trT, type TFn } from '@/i18n/i18n';

export interface LicenceLike {
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  rejectReason?: string | null;
  waitingRentals?: number;
  nearestDeadline?: string | null;
}

export interface RentalLicenceLike {
  licencePending?: boolean;
  licenceDeadlineAt?: string | null;
  cancelReason?: string | null;
}

/** A pending licence may order only while the pickup is more than this many hours away. */
export const LICENCE_LEAD_HOURS = 24;
export const LICENCE_REQUIRED_TEXT = 'Araç kiralamak için onaylı ehliyet gerekir. Ehliyetinizi yükleyin.';
/** DRIVER_LICENCE_PENDING of the hold gate: the pickup is within 24 hours. */
export const LICENCE_PENDING_LATE_TEXT = 'Araç alışına 24 saatten az kaldı. Ehliyetiniz onaylanmadan bu araç ayrılamaz.';
/** Order and partner rental while the licence is under review. */
export const LICENCE_WAITING_LABEL = 'Ehliyet onayı bekleniyor';

/** 2.5: what an official Turkish source says (NVİ, Sürücü Belgeleri Hizmetleri SSS), with its link. */
export const FOREIGN_LICENCE_NOTE =
  'Nüfus ve Vatandaşlık İşleri Genel Müdürlüğüne göre yurt dışından alınan sürücü belgesiyle yabancılar 6 ay süreyle Türkiye\'de araç kullanabilir. Bu sürenin sonunda Türkiye\'de araç kullanabilmek için sürücü belgesi almak gerekir.';
export const FOREIGN_LICENCE_SOURCE_URL = 'https://www.nvi.gov.tr/sss-surucu-belgeleri-hizmetleri';
export const FOREIGN_LICENCE_SOURCE_LABEL = 'Kaynak: nvi.gov.tr';
export const LICENCE_EXTRA_FILE_LABEL = 'Tercüme veya uluslararası sürücü belgesi (isteğe bağlı)';
/** 2.6: the KVKK note names every kind of data the form takes. */
export const LICENCE_KVKK_NOTE_WITH_COUNTRY =
  'Ehliyet bilgileriniz (ad soyad, sınıf, tarihler, veren ülke) ve fotoğraflarınız (ön yüz, arka yüz, varsa tercüme veya uluslararası sürücü belgesi) yalnızca araç kiralama doğrulaması için kullanılır.';
export const LICENCE_CLASS_OTHER_LABEL = 'Diğer';

/** Countries of the form, TR first; "OTHER" class only for a country other than TR. ISO 3166 alpha-2. */
export const LICENCE_COUNTRIES: readonly { code: string; name: string }[] = [
  { code: 'TR', name: 'Türkiye' },
  { code: 'DE', name: 'Almanya' }, { code: 'US', name: 'Amerika Birleşik Devletleri' }, { code: 'AT', name: 'Avusturya' },
  { code: 'AZ', name: 'Azerbaycan' }, { code: 'BE', name: 'Belçika' }, { code: 'AE', name: 'Birleşik Arap Emirlikleri' },
  { code: 'GB', name: 'Birleşik Krallık' }, { code: 'BG', name: 'Bulgaristan' }, { code: 'DK', name: 'Danimarka' },
  { code: 'FR', name: 'Fransa' }, { code: 'GE', name: 'Gürcistan' }, { code: 'NL', name: 'Hollanda' },
  { code: 'IQ', name: 'Irak' }, { code: 'IR', name: 'İran' }, { code: 'ES', name: 'İspanya' }, { code: 'SE', name: 'İsveç' },
  { code: 'CH', name: 'İsviçre' }, { code: 'IT', name: 'İtalya' }, { code: 'CA', name: 'Kanada' }, { code: 'KZ', name: 'Kazakistan' },
  { code: 'CY', name: 'Kıbrıs' }, { code: 'NO', name: 'Norveç' }, { code: 'PL', name: 'Polonya' }, { code: 'RO', name: 'Romanya' },
  { code: 'RU', name: 'Rusya' }, { code: 'SA', name: 'Suudi Arabistan' }, { code: 'UA', name: 'Ukrayna' }, { code: 'GR', name: 'Yunanistan' },
];

export function countryName(code: string | null | undefined, t: TFn = trT): string {
  const c = (code ?? 'TR').toUpperCase();
  const name = LICENCE_COUNTRIES.find(x => x.code === c)?.name;
  return name ? t(name) : c;
}

export const isForeignCountry = (code: string | null | undefined): boolean => !!code && code.toUpperCase() !== 'TR';

/** Classes the form offers for a country: B and BE, plus "Diğer" (OTHER) for a foreign licence. */
export function licenceClassesFor(country: string | null | undefined): string[] {
  return isForeignCountry(country) ? ['B', 'BE', 'OTHER'] : ['B', 'BE'];
}

export const licenceClassLabel = (cls: string, t: TFn = trT): string => (cls === 'OTHER' ? t(LICENCE_CLASS_OTHER_LABEL) : cls);

const pad = (n: number) => String(n).padStart(2, '0');

/** Milliseconds of a local Europe/Istanbul time "YYYY-MM-DDTHH:mm[:ss]" (UTC+3 all year). NaN when unreadable. */
export function istanbulLocalToMs(local: string | null | undefined): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(local ?? '');
  if (!m) return NaN;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]) - 3, Number(m[5]));
}

/** "dd.MM.yyyy HH:mm" in Europe/Istanbul; the date pattern of the page language comes from the dictionary (dd/MM/yyyy). */
export function formatIstanbul(ms: number, t: TFn = trT): string {
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms + 3 * 3600 * 1000);
  const date = t('{day}.{month}.{year}', { day: pad(d.getUTCDate()), month: pad(d.getUTCMonth() + 1), year: d.getUTCFullYear() });
  return `${date} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** Deadline (pickup minus 24 h) of a pickup given as Istanbul local time, formatted. */
export function licenceDeadlineText(pickupLocal: string | null | undefined, t: TFn = trT): string {
  return formatIstanbul(istanbulLocalToMs(pickupLocal) - LICENCE_LEAD_HOURS * 3600 * 1000, t);
}

/** True when the pickup is 24 hours away or less, so a pending licence cannot order. */
export function pendingTooLate(pickupLocal: string | null | undefined, nowMs: number = Date.now()): boolean {
  const p = istanbulLocalToMs(pickupLocal);
  return Number.isFinite(p) && p - nowMs <= LICENCE_LEAD_HOURS * 3600 * 1000;
}

/** 2.4: the note before the purchase while the licence is under review. */
export function pendingOrderText(deadline: string, t: TFn = trT): string {
  return t('Ehliyetiniz inceleniyor. Siparişi şimdi verebilirsiniz. {date} tarihine kadar onaylanmazsa araç ücretsiz iptal edilir ve tutar iade edilir.', { date: deadline });
}

function rejectedLine(reason: string | null | undefined, t: TFn): string {
  const r = (reason ?? '').trim().replace(/[.\s]+$/, '');
  return r ? t('Ehliyetiniz onaylanmadı: {reason}. Yeniden yükleyin.', { reason: r }) : t('Ehliyetiniz onaylanmadı. Yeniden yükleyin.');
}

/**
 * What a signed-in person sees before ordering a car with this pickup. `blocked` true: the order would be refused
 * (no licence, rejected, or pending within 24 h); false with a text: pending, ordering is allowed. Null: approved or
 * not known (`undefined` licence never blocks, the server decides).
 */
export function licenceOrderNote(licence: LicenceLike | null | undefined, pickupLocal: string | null | undefined,
                                 nowMs: number = Date.now(), t: TFn = trT): { text: string; blocked: boolean } | null {
  if (licence === undefined) return null;
  if (licence === null) return { text: t(LICENCE_REQUIRED_TEXT), blocked: true };
  if (licence.status === 'REJECTED') return { text: rejectedLine(licence.rejectReason, t), blocked: true };
  if (licence.status === 'PENDING') {
    // names the pickup: with two cars in view (cart, search) the customer sees which one is too close (persona 01.01.2027)
    if (pendingTooLate(pickupLocal, nowMs)) {
      const when = formatIstanbul(istanbulLocalToMs(pickupLocal), t);
      return { text: when ? t('Alışı {time} olan araca 24 saatten az kaldı. Ehliyetiniz onaylanmadan bu araç ayrılamaz.', { time: when }) : t(LICENCE_PENDING_LATE_TEXT), blocked: true };
    }
    return { text: pendingOrderText(licenceDeadlineText(pickupLocal, t), t), blocked: false };
  }
  return null;
}

/** 2.2: said before deleting the licence while a rental waits for it; null when none waits. */
export function deleteLicenceWarning(licence: LicenceLike | null | undefined, t: TFn = trT): string | null {
  const count = licence?.waitingRentals ?? 0;
  if (count <= 0) return null;
  const date = licence?.nearestDeadline ? formatIstanbul(Date.parse(licence.nearestDeadline), t) : '';
  return date
    ? t('Ehliyet onayı bekleyen {count} araç kiralamanız var. Ehliyetinizi silerseniz ve {date} tarihine kadar yeni bir ehliyet onaylanmazsa araç ücretsiz iptal edilir ve tutar iade edilir.', { count, date })
    : t('Ehliyet onayı bekleyen {count} araç kiralamanız var. Ehliyetinizi silerseniz yeni bir ehliyet onaylanmazsa araç ücretsiz iptal edilir ve tutar iade edilir.', { count });
}

/** 2.4: line of a car order item or a partner rental. Null when the licence is not (or no longer) the matter. */
export function rentalLicenceText(rental: RentalLicenceLike | null | undefined, t: TFn = trT): string | null {
  if (!rental) return null;
  if (rental.cancelReason === 'LICENCE_DEADLINE') {
    return t('Ehliyet araç alışından 24 saat öncesine kadar onaylanmadığı için araç Waylo tarafından ücretsiz iptal edildi. Tutarın tamamı iade edilir.');
  }
  if (rental.cancelReason === 'LICENCE_CHECK_FAILED') {
    return t('Onaylanan ehliyet bu aracın koşullarını karşılamadığı için araç Waylo tarafından ücretsiz iptal edildi. Tutarın tamamı iade edilir.');
  }
  if (!rental.licencePending) return null;
  const date = rental.licenceDeadlineAt ? formatIstanbul(Date.parse(rental.licenceDeadlineAt), t) : '';
  return date
    ? t('Ehliyet onayı bekleniyor. {date} tarihine kadar onaylanmazsa araç ücretsiz iptal edilir ve tutar iade edilir.', { date })
    : t('Ehliyet onayı bekleniyor.');
}

/** Hours (rounded down) and minutes left until a deadline, "2 gün 4 saat" / "5 saat 10 dk" / "Süre doldu". */
export function timeLeftText(deadlineIso: string | null | undefined, nowMs: number = Date.now(), t: TFn = trT): string {
  const at = Date.parse(deadlineIso ?? '');
  if (!Number.isFinite(at)) return '';
  const min = Math.floor((at - nowMs) / 60000);
  if (min <= 0) return t('Süre doldu');
  const days = Math.floor(min / 1440), hours = Math.floor((min % 1440) / 60), minutes = min % 60;
  if (days > 0) return t('{days} gün {hours} saat', { days, hours });
  return hours > 0 ? t('{hours} saat {minutes} dk', { hours, minutes }) : t('{minutes} dk', { minutes });
}

/**
 * i6 (01.01.2027): while the licence is under review the car's QR code is not shown; in its place what is missing and until
 * when. The company's scanner says the same first sentence (DRIVER_LICENCE_NOT_APPROVED, LICENCE_NOT_APPROVED_SCAN_TEXT).
 */
export const LICENCE_NOT_APPROVED_SCAN_TEXT = 'Ehliyet henüz onaylanmadı. Araç teslim edilemez.';
export function carQrBlockedText(rental: RentalLicenceLike | null | undefined, t: TFn = trT): string | null {
  if (!rental?.licencePending) return null;
  const date = rental.licenceDeadlineAt ? formatIstanbul(Date.parse(rental.licenceDeadlineAt), t) : '';
  return `${t(LICENCE_NOT_APPROVED_SCAN_TEXT)} ${date
    ? t('Karekod ehliyetiniz onaylanınca burada görünür. Eksik: ehliyet onayı, en geç {date}.', { date })
    : t('Karekod ehliyetiniz onaylanınca burada görünür. Eksik: ehliyet onayı.')}`;
}

/**
 * y4 (01.01.2027): the licence as one plain line with its state, shown at the car choice and in the cart before any
 * press: "Ehliyet: yüklenmedi", "incelemede" (with the deadline), "onaylandı" or "reddedildi". undefined = not known yet.
 */
export type LicenceState = 'GUEST' | 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED';
export function licenceState(signedIn: boolean, licence: LicenceLike | null | undefined): LicenceState | null {
  if (!signedIn) return 'GUEST';
  if (licence === undefined) return null;
  if (licence === null) return 'NONE';
  return licence.status === 'PENDING' ? 'PENDING' : licence.status === 'REJECTED' ? 'REJECTED' : 'APPROVED';
}
export function licenceStateLine(state: LicenceState | null, pickupLocal: string | null | undefined, t: TFn = trT): string | null {
  const deadline = pickupLocal ? licenceDeadlineText(pickupLocal, t) : '';
  switch (state) {
    case 'GUEST': return t('Araç için onaylı ehliyet gerekir. Giriş yapıp ehliyetinizi yükleyin; onay alıştan en geç 24 saat önce tamamlanmalı.');
    case 'NONE': return deadline
      ? t('Ehliyet: yüklenmedi. Sipariş için önce ehliyetinizi yükleyin; onay {date} tarihine kadar tamamlanmalı.', { date: deadline })
      : t('Ehliyet: yüklenmedi. Sipariş için önce ehliyetinizi yükleyin; onay alıştan en geç 24 saat önce tamamlanmalı.');
    case 'PENDING': return deadline
      ? t('Ehliyet: incelemede. {date} tarihine kadar onaylanmalı.', { date: deadline })
      : t('Ehliyet: incelemede. Alıştan en geç 24 saat önce onaylanmalı.');
    case 'APPROVED': return t('Ehliyet: onaylandı.');
    case 'REJECTED': return t('Ehliyet: reddedildi. Yeni bir ehliyet yükleyin.');
    default: return null;
  }
}
