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
export function orgActions(status: OrgStatus, submittedAt?: string | null): { approve: boolean; suspend: boolean; giveBack: boolean } {
  return {
    approve: status === 'PENDING',
    suspend: status === 'PENDING' || status === 'ACTIVE',
    giveBack: status === 'PENDING' && !!submittedAt,
  };
}
