/**
 * w1-operasyon-5 point 6 (01.01.2027): Waylo does not read documents. Beside the preview the employee sees what the
 * application says and ticks each line after comparing it with the file; "Onayla" goes only after every tick, like the
 * licence review (licence-check.ts). Values that the application does not hold read "Başvuruda yok", never guessed.
 * Shared by hotel, car, bus and agency documents.
 */
export interface DocumentCheckRow { key: string; label: string; value: string }

export interface DocumentApplication {
  organizationName?: string | null; legalType?: string | null; ownerName?: string | null;
  documentType: string; documentNumber?: string | null; place?: string | null; taxNumberOnDoc?: boolean;
}

export const NOT_IN_APPLICATION = 'Başvuruda yok';
const LEGAL_LABEL: Record<string, string> = { COMPANY: 'Şirket', INDIVIDUAL: 'Şahıs' };

export function documentCheckRows(a: DocumentApplication): DocumentCheckRow[] {
  const v = (s: string | null | undefined) => (s && s.trim() ? s.trim() : NOT_IN_APPLICATION);
  return [
    { key: 'title', label: 'Unvan ya da işletme adı', value: v(a.organizationName) },
    { key: 'legal', label: 'Tür', value: a.legalType ? (LEGAL_LABEL[a.legalType] ?? a.legalType) : NOT_IN_APPLICATION },
    { key: 'owner', label: 'Sahibi (hesap)', value: v(a.ownerName) },
    { key: 'number', label: a.taxNumberOnDoc ? 'Vergi numarası (yazılan)' : 'Belge numarası (yazılan)', value: v(a.documentNumber) },
    { key: 'type', label: 'Belge türü', value: v(a.documentType) },
    ...(a.place !== undefined ? [{ key: 'place', label: 'Yer', value: v(a.place) }] : []),
  ];
}

/** The first row not ticked yet, or null when all are ticked. */
export function firstUntickedRow(rows: DocumentCheckRow[], ticked: ReadonlySet<string>): DocumentCheckRow | null {
  return rows.find(r => !ticked.has(r.key)) ?? null;
}

export const DOCUMENT_CHECK_MISSING_TEXT = 'Onaylamadan önce belgeyi başvuruyla karşılaştırıp işaretleyin: {label}.';

/** Ready reasons for "Reddet"; the employee can change the text before sending. Shown to the applicant. */
export const DOCUMENT_REJECT_PRESETS = [
  'Belgedeki unvan ya da işletme adı başvurudakiyle aynı değil.',
  'Belgedeki vergi numarası başvuruda yazılan numarayla aynı değil.',
  'Belgedeki kişi başvurudaki işletme sahibiyle aynı değil.',
  'Yüklenen dosya istenen belge türü değil.',
  'Belgenin geçerlilik süresi dolmuş.',
  'Belge okunmuyor. Net ve tam bir kopya yükleyin.',
];
