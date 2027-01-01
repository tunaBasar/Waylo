import type { OrgFilter, OrgStatus } from './admin';

/**
 * Filter chips of the admin organisations page. "Onay bekleyen" lists only sent applications, "Taslak" the ones never
 * sent or returned (PERSONA-FIXES-CONTRACT 5.2). "Arşiv" lists the memberless Waylo Arşiv organisation (D76).
 */
export const ORG_STATUSES: Array<{ key: OrgFilter; label: string }> = [
  { key: 'PENDING', label: 'Onay bekleyen' },
  { key: 'DRAFT', label: 'Taslak' },
  { key: 'ACTIVE', label: 'Aktif' },
  { key: 'SUSPENDED', label: 'Askıya alınmış' },
  { key: 'ARCHIVED', label: 'Arşiv' },
];

export const ORG_TONE: Record<OrgStatus, 'success' | 'warning' | 'error' | 'neutral'> = {
  ACTIVE: 'success', PENDING: 'warning', SUSPENDED: 'error', ARCHIVED: 'neutral',
};

/** Label of a row's status: a PENDING organization without a sent application is a draft. */
export function orgStatusLabel(status: OrgStatus, submittedAt?: string | null): string {
  if (status === 'PENDING' && !submittedAt) return 'Taslak';
  return ORG_STATUSES.find(s => s.key === status)?.label ?? status;
}

/**
 * Approve, return and suspend buttons: archived organisations offer no action, "Geri çevir" only for a sent
 * application (5.2).
 */
export function orgActions(status: OrgStatus, submittedAt?: string | null): { approve: boolean; suspend: boolean; giveBack: boolean; reinstate: boolean } {
  return {
    approve: status === 'PENDING',
    suspend: status === 'PENDING' || status === 'ACTIVE',
    giveBack: status === 'PENDING' && !!submittedAt,
    reinstate: status === 'SUSPENDED',
  };
}

/** ORG-SUSPEND (docs/contracts/ORG-SUSPEND-0101.md): what a suspension stops and what goes on, for operations. */
export const SUSPEND_STOPS = [
  'Otel, araç, otobüs ve tur teklifleri aramadan, sayfalardan, şehir ve şube listelerinden, gezi fikirlerinden ve fiyat alarmlarından çıkar (en geç 1 dakika içinde).',
  'Sepette bekleyen veya daha önce alınmış tekliflerin ödemesi alınmaz.',
  'Personel yeni satış (kendi satışı) kaydedemez, fiyat ve takvim yönetemez.',
  'Ödeme talebi yapılamaz, onaylanmış kullanımların parası bakiyede bekler.',
];
export const SUSPEND_GOES_ON = [
  'Ödenmiş siparişler geçerli kalır, müşteriye otomatik bir şey yapılmaz: her siparişe siz karar verirsiniz.',
  'Personel ödenmiş rezervasyonları görür ve hizmet verir (giriş, QR okutma, biniş, teslim).',
  'Askıyı kaldırdığınızda teklifler kendiliğinden geri gelir.',
];
