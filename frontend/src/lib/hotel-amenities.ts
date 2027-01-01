// Hotel amenities and accessibility (DECISIONS-3112-CONTRACT section 5): pure helpers, no imports, no I/O.
// Twin of mobile/src/features/hotels/amenities.ts (same names, same behaviour). The catalogue mirrors
// hotel-service V24__amenities.sql (a test compares both). URL: amenities=code,code (all of them must be there).

export type AmenityGroup = 'GENERAL' | 'POOL_WELLNESS' | 'FAMILY' | 'ROOM' | 'FOOD' | 'BUSINESS' | 'ACCESSIBILITY';
export type AmenityLevel = 'HOTEL' | 'ROOM';

export interface Amenity { code: string; group: AmenityGroup; level: AmenityLevel; label: string }

export const AMENITY_GROUPS: { key: AmenityGroup; label: string }[] = [
  { key: 'GENERAL', label: 'Genel' },
  { key: 'POOL_WELLNESS', label: 'Havuz ve sağlık' },
  { key: 'FAMILY', label: 'Aile' },
  { key: 'ROOM', label: 'Oda' },
  { key: 'FOOD', label: 'Yiyecek' },
  { key: 'BUSINESS', label: 'İş' },
  { key: 'ACCESSIBILITY', label: 'Erişilebilirlik' },
];

const a = (code: string, group: AmenityGroup, level: AmenityLevel, label: string): Amenity => ({ code, group, level, label });

export const AMENITIES: Amenity[] = [
  a('free_wifi', 'GENERAL', 'HOTEL', 'Ücretsiz Wi-Fi'),
  a('parking', 'GENERAL', 'HOTEL', 'Otopark'),
  a('airport_shuttle', 'GENERAL', 'HOTEL', 'Havalimanı servisi'),
  a('reception_24h', 'GENERAL', 'HOTEL', '24 saat açık resepsiyon'),
  a('pets_allowed', 'GENERAL', 'HOTEL', 'Evcil hayvan kabul edilir'),
  a('private_beach', 'GENERAL', 'HOTEL', 'Özel plaj'),
  a('laundry', 'GENERAL', 'HOTEL', 'Çamaşır hizmeti'),
  a('outdoor_pool', 'POOL_WELLNESS', 'HOTEL', 'Açık havuz'),
  a('indoor_pool', 'POOL_WELLNESS', 'HOTEL', 'Kapalı havuz'),
  a('thermal_spa', 'POOL_WELLNESS', 'HOTEL', 'Kaplıca (termal)'),
  a('spa', 'POOL_WELLNESS', 'HOTEL', 'Spa'),
  a('hammam', 'POOL_WELLNESS', 'HOTEL', 'Hamam'),
  a('sauna', 'POOL_WELLNESS', 'HOTEL', 'Sauna'),
  a('fitness', 'POOL_WELLNESS', 'HOTEL', 'Fitness merkezi'),
  a('kids_club', 'FAMILY', 'HOTEL', 'Çocuk kulübü'),
  a('kids_pool', 'FAMILY', 'HOTEL', 'Çocuk havuzu'),
  a('playground', 'FAMILY', 'HOTEL', 'Oyun alanı'),
  a('babysitting', 'FAMILY', 'HOTEL', 'Çocuk bakım hizmeti'),
  a('baby_cot', 'FAMILY', 'HOTEL', 'Bebek yatağı'),
  a('air_conditioning', 'ROOM', 'ROOM', 'Klima'),
  a('balcony', 'ROOM', 'ROOM', 'Balkon'),
  a('sea_view', 'ROOM', 'ROOM', 'Deniz manzarası'),
  a('kitchenette', 'ROOM', 'ROOM', 'Mini mutfak'),
  a('minibar', 'ROOM', 'ROOM', 'Minibar'),
  a('in_room_safe', 'ROOM', 'ROOM', 'Oda kasası'),
  a('bathtub', 'ROOM', 'ROOM', 'Küvet'),
  a('family_room', 'ROOM', 'ROOM', 'Aile odası'),
  a('work_desk', 'ROOM', 'ROOM', 'Çalışma masası'),
  a('restaurant', 'FOOD', 'HOTEL', 'Restoran'),
  a('bar', 'FOOD', 'HOTEL', 'Bar'),
  a('room_service', 'FOOD', 'HOTEL', 'Oda servisi'),
  a('vegetarian_menu', 'FOOD', 'HOTEL', 'Vejetaryen menü'),
  a('meeting_room', 'BUSINESS', 'HOTEL', 'Toplantı salonu'),
  a('business_centre', 'BUSINESS', 'HOTEL', 'İş merkezi'),
  a('step_free_entrance', 'ACCESSIBILITY', 'HOTEL', 'Basamaksız giriş'),
  a('ramp', 'ACCESSIBILITY', 'HOTEL', 'Rampa'),
  a('elevator', 'ACCESSIBILITY', 'HOTEL', 'Asansör'),
  a('accessible_room', 'ACCESSIBILITY', 'ROOM', 'Engelli odası'),
  a('grab_bar_bathroom', 'ACCESSIBILITY', 'ROOM', 'Tutunma barlı banyo'),
  a('roll_in_shower', 'ACCESSIBILITY', 'ROOM', 'Eşiksiz duş'),
  a('shower_seat', 'ACCESSIBILITY', 'ROOM', 'Duşta oturak'),
  a('wide_bathroom_door', 'ACCESSIBILITY', 'ROOM', 'Banyo kapısı en az 80 cm'),
  a('accessible_parking', 'ACCESSIBILITY', 'HOTEL', 'Engelli otoparkı'),
  a('braille_signage', 'ACCESSIBILITY', 'HOTEL', 'Kabartma yazı'),
  a('hearing_loop', 'ACCESSIBILITY', 'HOTEL', 'İşitme döngüsü'),
  a('guide_dog_welcome', 'ACCESSIBILITY', 'HOTEL', 'Rehber köpek kabul edilir'),
  a('visual_alarm', 'ACCESSIBILITY', 'HOTEL', 'Işıklı uyarı'),
];

const BY_CODE = new Map(AMENITIES.map(x => [x.code, x]));

/** Same shape as TFn of lib/i18n (kept local so this file stays import free and identical on web and app). */
export type AmenityT = (text: string, values?: Readonly<Record<string, string | number>>) => string;
/** Turkish default: fills the placeholders of the Turkish text. */
const trT: AmenityT = (text, values) => text.replace(/\{(\w+)\}/g, (all, name: string) => (values && name in values ? String(values[name]) : all));

/** The catalogue name; English comes from the catalogue's English names (en.json mirrors V24 name_en, a test checks). */
export const amenityLabel = (code: string, t: AmenityT = trT): string => {
  const a = BY_CODE.get(code);
  return a ? t(a.label) : code;
};

/** Group heading in the language. */
export const amenityGroupLabel = (group: AmenityGroup, t: AmenityT = trT): string =>
  t(AMENITY_GROUPS.find(g => g.key === group)?.label ?? group);

/** Catalogue entries of one group, in catalogue order; level narrows to hotel or room level. */
export const amenitiesOfGroup = (group: AmenityGroup, level?: AmenityLevel): Amenity[] =>
  AMENITIES.filter(x => x.group === group && (!level || x.level === level));

/**
 * Reads the `amenities` value(s) of an address: comma separated or repeated. Unknown codes are dropped
 * (the server answers them with 400), duplicates removed, catalogue order kept.
 */
export function parseAmenityParam(raw: string | readonly (string | null | undefined)[] | null | undefined): string[] {
  const values = raw == null ? [] : typeof raw === 'string' ? [raw] : raw;
  const want = new Set<string>();
  for (const v of values) for (const part of (v ?? '').split(',')) want.add(part.trim());
  return AMENITIES.filter(x => want.has(x.code)).map(x => x.code);
}

/** The value for `amenities=`; '' when nothing is chosen (then the key is left out). */
export const amenityParam = (codes: readonly string[]): string => parseAmenityParam(codes.join(',')).join(',');

export const toggleAmenity = (codes: readonly string[], code: string): string[] =>
  parseAmenityParam(codes.includes(code) ? codes.filter(c => c !== code) : [...codes, code]);

/** Button text of the filter sheet: "Olanaklar" or "Olanaklar (2)". */
export const amenityButtonText = (codes: readonly string[], t: AmenityT = trT): string =>
  codes.length === 0 ? t('Olanaklar') : t('Olanaklar ({count})', { count: codes.length });

// --- Hotel page rooms (the choice carried from the results) ---

/** "Seçtiğiniz olanaklar: Ücretsiz Wi-Fi, Engelli odası"; '' without a choice. */
export const amenityHintText = (codes: readonly string[], t: AmenityT = trT): string => {
  const known = parseAmenityParam(codes);
  return known.length === 0 ? '' : t('Seçtiğiniz olanaklar: {list}', { list: known.map(c => amenityLabel(c, t)).join(', ') });
};

/** The chosen room level codes (only these decide which room types match). */
export const roomLevelAmenities = (codes: readonly string[]): string[] =>
  parseAmenityParam(codes).filter(c => BY_CODE.get(c)?.level === 'ROOM');

/**
 * Splits the room groups of an offer list by room type: matching = the room type has every chosen room level code,
 * others = the rest (still bookable). Order inside each part is kept. Without a chosen room level code every group
 * matches. `label` is the line a matching room carries (the chosen room level codes, all on its own room type).
 */
export function splitRoomsByAmenities<T>(
  groups: readonly T[], chosen: readonly string[], roomCodes: Record<string, readonly string[]>, roomTypeIdOf: (g: T) => string, t: AmenityT = trT,
): { roomLevel: string[]; matching: T[]; others: T[]; label: string } {
  const roomLevel = roomLevelAmenities(chosen);
  if (roomLevel.length === 0) return { roomLevel, matching: [...groups], others: [], label: '' };
  const fits = (g: T) => roomLevel.every(c => (roomCodes[roomTypeIdOf(g)] ?? []).includes(c));
  return {
    roomLevel,
    matching: groups.filter(fits),
    others: groups.filter(g => !fits(g)),
    label: roomLevel.map(c => amenityLabel(c, t)).join(', '),
  };
}

/**
 * Offers whose room has every chosen room-level amenity (live run 5.2): the "from" price of the hotel page must belong to
 * such a room. Without a room-level choice, or before the amenity data has loaded, all offers.
 */
export function offersForAmenities<T extends { roomTypeId: string }>(offers: readonly T[], chosen: readonly string[], d: HotelAmenitiesData | null): T[] {
  const roomLevel = roomLevelAmenities(chosen);
  if (roomLevel.length === 0 || !d) return [...offers];
  const codes = new Map(d.roomTypes.map(r => [r.roomTypeId, r.codes]));
  return offers.filter(o => roomLevel.every(c => (codes.get(o.roomTypeId) ?? []).includes(c)));
}

// --- Hotel page blocks ---

export interface HotelAmenitiesData {
  hotelCodes: string[];
  roomTypes: { roomTypeId: string; name: string; codes: string[] }[];
  access: { accessibleRooms: number | null; narrowestDoorCm: number | null; entranceSteps: number | null; /** V27: last save by the hotel */ updatedAt?: string | null };
  accessibilityEntered: boolean;
}

/** Room type id to its codes, from GET /api/hotels/{id}/amenities. */
export const roomCodesOf = (d: HotelAmenitiesData | null | undefined): Record<string, string[]> =>
  Object.fromEntries((d?.roomTypes ?? []).map(r => [r.roomTypeId, r.codes]));

/** "Olanaklar" block: hotel level codes by group (accessibility has its own block), then room types with their codes. */
export function amenityBlock(d: HotelAmenitiesData, t: AmenityT = trT): {
  groups: { label: string; items: string[] }[];
  rooms: { name: string; items: string[] }[];
} {
  const have = new Set(d.hotelCodes);
  const groups = AMENITY_GROUPS.filter(g => g.key !== 'ACCESSIBILITY')
    .map(g => ({ label: t(g.label), items: amenitiesOfGroup(g.key, 'HOTEL').filter(x => have.has(x.code)).map(x => t(x.label)) }))
    .filter(g => g.items.length > 0);
  const rooms = d.roomTypes
    .map(r => ({ name: r.name, items: parseAmenityParam(r.codes).filter(c => BY_CODE.get(c)?.group !== 'ACCESSIBILITY').map(c => amenityLabel(c, t)) }))
    .filter(r => r.items.length > 0);
  return { groups, rooms };
}

/**
 * "Erişilebilirlik" block: only what the hotel entered, never derived from other fields. null means the hotel
 * entered nothing (the page then says "Bu otel erişilebilirlik bilgisi girmedi." with the help link).
 */
export function accessibilityBlock(d: HotelAmenitiesData, t: AmenityT = trT): { lines: string[]; rooms: { name: string; items: string[] }[]; missing: string | null } | null {
  if (!d.accessibilityEntered) return null;
  const lines: string[] = [];
  const { accessibleRooms, narrowestDoorCm, entranceSteps } = d.access;
  if (accessibleRooms != null) lines.push(t('Engelli odası sayısı: {count}', { count: accessibleRooms }));
  if (narrowestDoorCm != null) lines.push(t('En dar kapı genişliği: {width} cm', { width: narrowestDoorCm }));
  if (entranceSteps != null) lines.push(entranceSteps === 0 ? t('Girişte basamak yok') : t('Girişte {count} basamak var', { count: entranceSteps }));
  // Live run 5.3: a wheelchair user has to see which of the three facts the hotel left open, never assume them.
  const open = [
    accessibleRooms == null ? t('engelli odası sayısı') : null,
    narrowestDoorCm == null ? t('kapı genişliği') : null,
    entranceSteps == null ? t('girişteki basamak sayısı') : null,
  ].filter((x): x is string => x != null);
  const missing = open.length > 0 ? t('Otel şu bilgileri girmedi: {facts}.', { facts: open.join(', ') }) : null;
  const have = new Set(d.hotelCodes);
  for (const x of amenitiesOfGroup('ACCESSIBILITY', 'HOTEL')) if (have.has(x.code)) lines.push(t(x.label));
  const rooms = d.roomTypes
    .map(r => ({ name: r.name, items: parseAmenityParam(r.codes).filter(c => BY_CODE.get(c)?.group === 'ACCESSIBILITY').map(c => amenityLabel(c, t)) }))
    .filter(r => r.items.length > 0);
  return { lines, rooms, missing };
}

/**
 * 1c (persona y2): the line under the accessibility block. "Bilgiler otelin beyanıdır, son güncelleme 31.12.2026. Yanlışsa
 * bize yazın."; without a known date the date part is left out (never guessed).
 */
export function accessibilityDeclaration(d: HotelAmenitiesData, t: AmenityT = trT): string {
  const at = d.access.updatedAt ? new Date(d.access.updatedAt) : null;
  const date = at && !Number.isNaN(at.getTime())
    ? at.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Istanbul' }) : null;
  return date ? t('Bilgiler otelin beyanıdır, son güncelleme {date}. Yanlışsa bize yazın.', { date })
    : t('Bilgiler otelin beyanıdır. Yanlışsa bize yazın.');
}

/** 1c: the room row's chip and facts of a room type the hotel marked as accessible; null for any other room. */
export function accessibleRoomFacts(codes: readonly string[] | null | undefined, t: AmenityT = trT): string[] | null {
  const have = new Set(codes ?? []);
  if (!have.has('accessible_room')) return null;
  return ['accessible_room', 'grab_bar_bathroom', 'roll_in_shower', 'shower_seat', 'wide_bathroom_door']
    .filter(c => have.has(c)).map(c => amenityLabel(c, t));
}

// --- Partner form ---

export interface AmenityForm {
  hotelCodes: string[];
  roomCodes: Record<string, string[]>;
  accessibleRooms: string;
  narrowestDoorCm: string;
  entranceSteps: string;
}

export function amenityFormOf(d: HotelAmenitiesData): AmenityForm {
  const n = (v: number | null) => (v == null ? '' : String(v));
  return {
    hotelCodes: parseAmenityParam(d.hotelCodes),
    roomCodes: Object.fromEntries(d.roomTypes.map(r => [r.roomTypeId, parseAmenityParam(r.codes)])),
    accessibleRooms: n(d.access.accessibleRooms),
    narrowestDoorCm: n(d.access.narrowestDoorCm),
    entranceSteps: n(d.access.entranceSteps),
  };
}

const LIMITS = { accessibleRooms: [0, 10000], narrowestDoorCm: [30, 300], entranceSteps: [0, 100] } as const;
const FIELD_ERROR = {
  accessibleRooms: '0 ile 10000 arasında bir tam sayı girin.',
  narrowestDoorCm: '30 ile 300 cm arasında bir tam sayı girin.',
  entranceSteps: '0 ile 100 arasında bir tam sayı girin.',
} as const;
type NumberField = keyof typeof LIMITS;

/** Field errors of the three numbers; an empty field means "not entered" and is valid. */
export function amenityFormErrors(f: AmenityForm): Partial<Record<NumberField, string>> {
  const out: Partial<Record<NumberField, string>> = {};
  for (const k of Object.keys(LIMITS) as NumberField[]) {
    const raw = f[k].trim();
    if (raw === '') continue;
    const v = Number(raw);
    if (!/^\d+$/.test(raw) || v < LIMITS[k][0] || v > LIMITS[k][1]) out[k] = FIELD_ERROR[k];
  }
  return out;
}

/** PUT /api/hotels/{id}/amenities body. */
export function amenityRequest(f: AmenityForm) {
  const n = (s: string) => (s.trim() === '' ? null : Number(s.trim()));
  return {
    hotelCodes: parseAmenityParam(f.hotelCodes).filter(c => BY_CODE.get(c)?.level === 'HOTEL'),
    roomTypes: Object.entries(f.roomCodes).map(([roomTypeId, codes]) => ({
      roomTypeId, codes: parseAmenityParam(codes).filter(c => BY_CODE.get(c)?.level === 'ROOM'),
    })),
    accessibleRooms: n(f.accessibleRooms),
    narrowestDoorCm: n(f.narrowestDoorCm),
    entranceSteps: n(f.entranceSteps),
  };
}
